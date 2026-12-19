import { io, type Socket } from "socket.io-client";
import type { DamageEvent, EliminationEvent, MatchResult, RoundEndEvent } from "../game/types.js";
import type { CastEvent } from "../game/spells/types.js";
import {
  BotWorldState,
  type MatchStartPayload,
  type RawStatePayload,
  type RoundStartPayload,
} from "./WorldState.js";

export interface BotMoveDecision {
  moveX: -1 | 0 | 1;
  moveY: -1 | 0 | 1;
}

export interface BotBrain {
  decide(world: BotWorldState, nowMs: number): BotMoveDecision;
}

/**
 * Placeholder brain: patrols left and right across the arena while observing game state.
 */
export class PatrolLeftRightBrain implements BotBrain {
  private direction: -1 | 1 = 1;
  private lastSwitchMs = 0;
  private readonly switchIntervalMs = 1100;
  private readonly wallMargin = 90;

  decide(world: BotWorldState, nowMs: number): BotMoveDecision {
    const self = world.getSelf();
    if (!self || !self.alive) {
      return { moveX: 0, moveY: 0 };
    }

    if (self.x <= this.wallMargin) {
      this.direction = 1;
      this.lastSwitchMs = nowMs;
    } else if (self.x >= world.arena.width - this.wallMargin) {
      this.direction = -1;
      this.lastSwitchMs = nowMs;
    } else if (nowMs - this.lastSwitchMs >= this.switchIntervalMs) {
      this.direction = this.direction === 1 ? -1 : 1;
      this.lastSwitchMs = nowMs;
    }

    return { moveX: this.direction, moveY: 0 };
  }
}

export interface BotClientOptions {
  serverUrl: string;
  botToken: string;
  botName?: string;
  brain?: BotBrain;
  logIntervalMs?: number;
}

export class BotClient {
  private socket: Socket;
  private world = new BotWorldState();
  private brain: BotBrain;
  private lastSentInput: BotMoveDecision = { moveX: 0, moveY: 0 };
  private thinkTimer: NodeJS.Timeout | null = null;
  private lastLogMs = 0;
  private readonly logIntervalMs: number;
  private readonly botName: string;
  private closed = false;

  constructor(private options: BotClientOptions) {
    this.botName = options.botName ?? "Bot";
    this.brain = options.brain ?? new PatrolLeftRightBrain();
    this.logIntervalMs = options.logIntervalMs ?? 2000;

    this.socket = io(options.serverUrl, {
      path: "/socket.io/",
      transports: ["websocket"],
      reconnection: false,
      auth: {
        botToken: options.botToken,
        botName: this.botName,
      },
    });

    this.registerListeners();
  }

  private log(message: string): void {
    console.log(`[Bot:${this.botName}] ${message}`);
  }

  private registerListeners(): void {
    this.socket.on("connect", () => {
      this.log(`Connected (${this.socket.id}), joining match...`);
      this.socket.emit("bot:join", { token: this.options.botToken });
    });

    this.socket.on("connect_error", (err) => {
      this.log(`Connection error: ${err.message}`);
      this.disconnect();
    });

    this.socket.on("match:start", (payload: MatchStartPayload) => {
      this.world.onMatchStart(payload);
      this.lastSentInput = { moveX: 0, moveY: 0 };
      this.log(
        `Match ${payload.matchId} started (you=${payload.you}, players=${payload.players.map((p) => p.username).join(" vs ")})`
      );
      this.startLoop();
    });

    this.socket.on("match:resume", (payload: MatchStartPayload) => {
      this.world.onMatchStart(payload);
      this.startLoop();
    });

    this.socket.on("round:start", (payload: RoundStartPayload) => {
      this.world.onRoundStart(payload);
      this.log(`Round ${payload.round} starting`);
    });

    this.socket.on("state", (payload: RawStatePayload) => {
      this.world.onState(payload);
      this.maybeLogObservation();
    });

    this.socket.on("player:hit", (hit: DamageEvent) => {
      this.world.onHit(hit);
      this.log(`Hit: ${hit.attackerId} -> ${hit.targetId} (-${hit.damage} HP, hp=${hit.hp})`);
    });

    this.socket.on("player:eliminated", (elim: EliminationEvent) => {
      this.world.onElimination(elim);
      this.log(`Eliminated: ${elim.playerId} (placement=${elim.placement})`);
    });

    this.socket.on("spell:cast", (cast: CastEvent) => {
      this.world.onCast(cast);
      this.log(`Spell cast: ${cast.playerId} used ${cast.spellId} (range=${Math.round(cast.range)})`);
    });

    this.socket.on("round:end", (roundEnd: RoundEndEvent) => {
      this.world.onRoundEnd(roundEnd);
      this.log(`Round ${roundEnd.round} ended (winner=${roundEnd.winnerId ?? "draw"})`);
    });

    this.socket.on("match:end", ({ result }: { result: MatchResult }) => {
      this.world.onMatchEnd(result);
      this.log(`Match ended (winner=${result.winnerPlayerId ?? "draw"})`);
      this.disconnect();
    });

    this.socket.on("match:cancelled", ({ reason }: { reason: string }) => {
      this.world.onMatchCancelled(reason);
      this.log(`Match cancelled (${reason})`);
      this.disconnect();
    });

    this.socket.on("disconnect", () => {
      this.stopLoop();
    });
  }

  private maybeLogObservation(): void {
    const now = Date.now();
    if (now - this.lastLogMs < this.logIntervalMs) return;
    this.lastLogMs = now;

    const self = this.world.getSelf();
    const nearest = this.world.getNearestEnemy();
    if (!self) return;

    const enemyText = nearest
      ? `enemy=${nearest.enemy.username}(x=${Math.round(nearest.enemy.x)},y=${Math.round(nearest.enemy.y)},hp=${nearest.enemy.hp},dist=${Math.round(nearest.distance)})`
      : "enemy=none";
    this.log(
      `[obs phase=${this.world.phase} r=${this.world.round}] self=(x=${Math.round(self.x)},y=${Math.round(self.y)},hp=${self.hp}) ${enemyText}`
    );
  }

  private startLoop(): void {
    if (this.thinkTimer || this.closed) return;
    // Run at ~15 Hz to decide movement without spamming identical input packets.
    this.thinkTimer = setInterval(() => this.step(), 66);
  }

  private stopLoop(): void {
    if (this.thinkTimer) {
      clearInterval(this.thinkTimer);
      this.thinkTimer = null;
    }
  }

  private step(): void {
    if (this.closed || !this.socket.connected) return;
    const decision = this.brain.decide(this.world, Date.now());
    if (
      decision.moveX !== this.lastSentInput.moveX ||
      decision.moveY !== this.lastSentInput.moveY
    ) {
      this.lastSentInput = decision;
      this.sendInput(decision.moveX, decision.moveY);
    }
  }

  sendInput(moveX: -1 | 0 | 1, moveY: -1 | 0 | 1): void {
    this.socket.emit("input", { moveX, moveY });
  }

  sendAim(x: number, y: number): void {
    this.socket.emit("aim", { x, y });
  }

  sendAttack(): void {
    this.socket.emit("attack");
  }

  sendSpellStart(slot: number): void {
    this.socket.emit("spell:start", { slot });
  }

  sendSpellRelease(): void {
    this.socket.emit("spell:release");
  }

  sendSpellCancel(): void {
    this.socket.emit("spell:cancel");
  }

  disconnect(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopLoop();
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}
