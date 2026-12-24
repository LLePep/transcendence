import { io, type Socket } from "socket.io-client";
import type {
  AttackEvent,
  ClockSnapshot,
  DamageEvent,
  EliminationEvent,
  EntitiesSnapshot,
  MatchResult,
  RoundEndEvent,
  RoundStartEvent,
  StatePlayer,
} from "../game/types.js";
import type { CancelEvent, CastEvent } from "../game/spells/types.js";
import { BeginnerBot, type BotBrain, type BotMoveDecision } from "./bots.js";
import { BotWorldState, type MatchStartPayload } from "./WorldState.js";

export interface BotClientOptions {
  serverUrl: string;
  botToken: string;
  botName?: string;
  loadout?: string[];
  brain?: BotBrain;
  logIntervalMs?: number;
  onFail?: () => void;
}

export class BotClient {
  private socket: Socket;
  private world = new BotWorldState();
  private brain: BotBrain;
  private lastSentInput: BotMoveDecision = { moveX: 0, moveY: 0 };
  private lastSentAim: { x: number; y: number } | null = null;
  private thinkTimer: NodeJS.Timeout | null = null;
  private lastLogMs = 0;
  private readonly logIntervalMs: number;
  private readonly botName: string;
  private closed = false;
  private matchStarted = false;

  constructor(private options: BotClientOptions) {
    this.botName = options.botName ?? "Bot";
    this.brain = options.brain ?? new BeginnerBot();
    this.logIntervalMs = options.logIntervalMs ?? 2000;

    this.socket = io(options.serverUrl, {
      path: "/socket.io/",
      transports: ["websocket"],
      reconnection: false,
      auth: {
        botToken: this.options.botToken,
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
      if (this.options.loadout) {
        this.socket.emit("loadout:set", { spells: this.options.loadout });
      }
      this.socket.emit("bot:join", { token: this.options.botToken });
    });

    this.socket.on("connect_error", (err) => {
      this.log(`Connection error: ${err.message}`);
      const shouldNotifyFail = !this.closed && !this.matchStarted;
      this.disconnect();
      if (shouldNotifyFail) {
        this.options.onFail?.();
      }
    });

    this.socket.on("match:start", (payload: MatchStartPayload) => {
      this.matchStarted = true;
      this.world.onMatchStart(payload);
      this.lastSentInput = { moveX: 0, moveY: 0 };
      this.lastSentAim = null;
      this.log(
        `Match ${payload.matchId} started (you=${payload.you}, players=${payload.players.map((p) => p.username).join(" vs ")}, spells=${this.world.spells.map((s) => s.id).join(",")})`
      );
      this.startLoop();
    });

    this.socket.on("match:resume", (payload: MatchStartPayload) => {
      this.matchStarted = true;
      this.world.onMatchStart(payload);
      this.startLoop();
    });

    this.socket.on("match:clock", (clock: ClockSnapshot) => {
      this.world.onClock(clock);
    });

    this.socket.on("round:start", (payload: RoundStartEvent) => {
      this.world.onRoundStart(payload);
      this.lastSentInput = { moveX: 0, moveY: 0 };
      this.lastSentAim = null;
      this.log(`Round ${payload.round} starting (countdown=${payload.countdownTicks})`);
    });

    this.socket.on("state", (payload: Record<string, StatePlayer>) => {
      this.world.onState(payload);
      this.maybeLogObservation();
    });

    this.socket.on("entities", (snapshot: EntitiesSnapshot) => {
      this.world.onEntities(snapshot);
    });

    this.socket.on("player:attack", (attack: AttackEvent) => {
      this.world.onAttack(attack);
    });

    this.socket.on("player:hit", (hit: DamageEvent) => {
      this.world.onHit(hit);
      this.log(`Hit (${hit.source}): ${hit.attackerId} -> ${hit.targetId} (-${hit.damage} HP, hp=${hit.hp})`);
    });

    this.socket.on("player:eliminated", (elim: EliminationEvent) => {
      this.world.onElimination(elim);
      this.log(`Eliminated: ${elim.playerId} (placement=${elim.placement})`);
    });

    this.socket.on("spell:cast", (cast: CastEvent) => {
      this.world.onCast(cast);
      this.log(`Spell cast: ${cast.playerId} used ${cast.spellId} (range=${Math.round(cast.range)})`);
    });

    this.socket.on("spell:cancel", (cancel: CancelEvent) => {
      this.world.onCancel(cancel);
      this.log(`Spell cancelled: ${cancel.playerId} (${cancel.spellId}, reason=${cancel.reason})`);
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
      const shouldNotifyFail = !this.closed && !this.matchStarted;
      this.disconnect();
      if (shouldNotifyFail) {
        this.options.onFail?.();
      }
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
      ? `enemy=${nearest.enemy.username}(x=${Math.round(nearest.enemy.x)},y=${Math.round(nearest.enemy.y)},vx=${Math.round(nearest.enemy.vx)},vy=${Math.round(nearest.enemy.vy)},hp=${nearest.enemy.hp},dist=${Math.round(nearest.distance)})`
      : "enemy=none";
    this.log(
      `[obs phase=${this.world.phase} r=${this.world.round} t=${this.world.tick}] self=(x=${Math.round(self.x)},y=${Math.round(self.y)},hp=${self.hp},atkCd=${self.attackCooldown}) ${enemyText} entities=${this.world.entities.length}`
    );
  }

  private startLoop(): void {
    if (this.thinkTimer || this.closed) return;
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
    try {
      const decision = this.brain.decide(this.world, Date.now());
      if (
        decision.moveX !== this.lastSentInput.moveX ||
        decision.moveY !== this.lastSentInput.moveY
      ) {
        this.lastSentInput = { moveX: decision.moveX, moveY: decision.moveY };
        this.sendInput(decision.moveX, decision.moveY);
      }

      if (decision.aim) {
        const aimX = Math.round(decision.aim.x);
        const aimY = Math.round(decision.aim.y);
        if (
          !this.lastSentAim ||
          Math.abs(aimX - this.lastSentAim.x) > 1 ||
          Math.abs(aimY - this.lastSentAim.y) > 1
        ) {
          this.lastSentAim = { x: aimX, y: aimY };
          this.sendAim(aimX, aimY);
        }
      }

      if (decision.spell) {
        switch (decision.spell.type) {
          case "start":
            this.sendSpellStart(decision.spell.slot);
            break;
          case "release":
            this.sendSpellRelease();
            break;
          case "cancel":
            this.sendSpellCancel();
            break;
        }
      } else if (decision.attack) {
        this.sendAttack();
      }
    } catch (error) {
      console.error(`[Bot:${this.botName}] Brain error:`, error);
      this.disconnect();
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
