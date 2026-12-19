import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  COUNTDOWN_TICKS,
  HIT_OFFSET,
  HIT_RADIUS,
  MAX_HP,
  PLAYER_HALF,
  PLAYER_SPEED,
  ROUND_DURATION_TICKS,
  TICK_RATE,
} from "../shared/constants.js";
import type {
  DamageEvent,
  EliminationEvent,
  MatchPhase,
  MatchResult,
  RoundEndEvent,
  StateChannel,
} from "../game/types.js";
import type { CastEvent } from "../game/spells/types.js";

export interface ObservedArena {
  width: number;
  height: number;
}

export interface ObservedRules {
  tickRate: number;
  playerHalf: number;
  playerSpeed: number;
  maxHp: number;
  hitOffset: number;
  hitRadius: number;
  roundDurationTicks: number;
  attackDamage?: number;
  attackCooldownTicks?: number;
}

export interface ObservedPlayer {
  id: string;
  username: string;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  facingX: number;
  facingY: number;
  vx?: number;
  vy?: number;
  attackCooldown?: number;
  channel: StateChannel | null;
  cooldowns: number[];
}

export interface MatchStartPayload {
  matchId: string;
  you: string;
  players: { id: string; username: string; x: number; y: number }[];
  countdownTicks: number;
  roundsToWin: number;
  arena?: ObservedArena;
  rules?: Partial<ObservedRules>;
  loadout?: unknown[];
}

export interface RoundStartPayload {
  round: number;
  countdownTicks?: number;
}

export interface RawStatePlayer {
  x: number;
  y: number;
  hp: number;
  facingX?: number;
  facingY?: number;
  vx?: number;
  vy?: number;
  attackCooldown?: number;
  alive?: boolean;
  channel?: StateChannel | null;
  cooldowns?: number[];
}

export interface EnrichedStatePayload {
  phase?: MatchPhase;
  round?: number;
  tick?: number;
  countdownLeft?: number;
  players: Record<string, RawStatePlayer>;
}

export type RawStatePayload = Record<string, RawStatePlayer> | EnrichedStatePayload;

function isEnrichedState(payload: RawStatePayload): payload is EnrichedStatePayload {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "players" in payload &&
    typeof (payload as EnrichedStatePayload).players === "object" &&
    (payload as EnrichedStatePayload).players !== null &&
    !("x" in (payload as EnrichedStatePayload).players)
  );
}

/**
 * Maintains the bot's real-time view of the match from server events,
 * tolerating optional protocol fields that may not be sent yet.
 */
export class BotWorldState {
  matchId: string | null = null;
  myId: string | null = null;
  phase: MatchPhase = "waiting";
  round = 1;
  roundsToWin = 2;
  tick = 0;
  countdownLeft = 0;
  roundWins: Record<string, number> = {};
  arena: ObservedArena = { width: ARENA_WIDTH, height: ARENA_HEIGHT };
  rules: ObservedRules = {
    tickRate: TICK_RATE,
    playerHalf: PLAYER_HALF,
    playerSpeed: PLAYER_SPEED,
    maxHp: MAX_HP,
    hitOffset: HIT_OFFSET,
    hitRadius: HIT_RADIUS,
    roundDurationTicks: ROUND_DURATION_TICKS,
  };
  loadout: unknown[] = [];

  players = new Map<string, ObservedPlayer>();
  recentHits: DamageEvent[] = [];
  recentCasts: CastEvent[] = [];
  recentEliminations: EliminationEvent[] = [];
  lastRoundEnd: RoundEndEvent | null = null;
  result: MatchResult | null = null;
  cancelledReason: string | null = null;

  private matchStartTimeMs = 0;
  private countdownDurationMs = (COUNTDOWN_TICKS / TICK_RATE) * 1000;

  onMatchStart(payload: MatchStartPayload): void {
    this.matchId = payload.matchId;
    this.myId = payload.you;
    this.roundsToWin = payload.roundsToWin;
    this.round = 1;
    this.tick = 0;
    this.countdownLeft = payload.countdownTicks;
    this.countdownDurationMs = (payload.countdownTicks / this.rules.tickRate) * 1000;
    this.matchStartTimeMs = Date.now();
    this.phase = payload.countdownTicks > 0 ? "countdown" : "playing";
    this.result = null;
    this.cancelledReason = null;
    this.lastRoundEnd = null;
    this.recentHits = [];
    this.recentCasts = [];
    this.recentEliminations = [];

    if (payload.arena) {
      this.arena = { ...payload.arena };
    }
    if (payload.rules) {
      this.rules = { ...this.rules, ...payload.rules };
    }
    if (payload.loadout) {
      this.loadout = payload.loadout;
    }

    this.players.clear();
    this.roundWins = {};
    for (const p of payload.players) {
      this.roundWins[p.id] = 0;
      this.players.set(p.id, {
        id: p.id,
        username: p.username,
        x: p.x,
        y: p.y,
        hp: this.rules.maxHp,
        alive: true,
        facingX: 1,
        facingY: 0,
        channel: null,
        cooldowns: [],
      });
    }
  }

  onRoundStart(payload: RoundStartPayload): void {
    this.round = payload.round;
    this.tick = 0;
    const ticks = payload.countdownTicks ?? COUNTDOWN_TICKS;
    this.countdownLeft = ticks;
    this.countdownDurationMs = (ticks / this.rules.tickRate) * 1000;
    this.matchStartTimeMs = Date.now();
    this.phase = ticks > 0 ? "countdown" : "playing";
    for (const p of this.players.values()) {
      p.alive = true;
      p.hp = this.rules.maxHp;
      p.channel = null;
    }
  }

  onState(payload: RawStatePayload): void {
    let playerMap: Record<string, RawStatePlayer>;

    if (isEnrichedState(payload)) {
      playerMap = payload.players;
      if (payload.phase) this.phase = payload.phase;
      if (typeof payload.round === "number") this.round = payload.round;
      if (typeof payload.tick === "number") this.tick = payload.tick;
      if (typeof payload.countdownLeft === "number") this.countdownLeft = payload.countdownLeft;
    } else {
      playerMap = payload;
      this.tick++;
      // Fallback inference until the server includes match phase in state updates.
      if (
        this.phase === "countdown" &&
        Date.now() - this.matchStartTimeMs >= this.countdownDurationMs
      ) {
        this.phase = "playing";
        this.countdownLeft = 0;
      }
    }

    for (const [id, existing] of this.players) {
      if (!(id in playerMap)) {
        existing.alive = false;
        existing.channel = null;
      }
    }

    for (const [id, state] of Object.entries(playerMap)) {
      const prev = this.players.get(id);
      this.players.set(id, {
        id,
        username: prev?.username ?? id,
        x: state.x,
        y: state.y,
        hp: state.hp,
        alive: state.alive ?? true,
        facingX: state.facingX ?? prev?.facingX ?? 1,
        facingY: state.facingY ?? prev?.facingY ?? 0,
        vx: state.vx,
        vy: state.vy,
        attackCooldown: state.attackCooldown,
        channel: state.channel ?? null,
        cooldowns: state.cooldowns ?? prev?.cooldowns ?? [],
      });
    }
  }

  onHit(hit: DamageEvent): void {
    this.recentHits.push(hit);
    if (this.recentHits.length > 20) this.recentHits.shift();
    const target = this.players.get(hit.targetId);
    if (target) {
      target.hp = hit.hp;
    }
  }

  onElimination(elim: EliminationEvent): void {
    this.recentEliminations.push(elim);
    if (this.recentEliminations.length > 20) this.recentEliminations.shift();
    const player = this.players.get(elim.playerId);
    if (player) {
      player.alive = false;
      player.channel = null;
    }
  }

  onCast(cast: CastEvent): void {
    this.recentCasts.push(cast);
    if (this.recentCasts.length > 20) this.recentCasts.shift();
  }

  onRoundEnd(roundEnd: RoundEndEvent): void {
    this.lastRoundEnd = roundEnd;
    this.roundWins = { ...roundEnd.roundWins };
    this.phase = "round_end";
  }

  onMatchEnd(result: MatchResult): void {
    this.result = result;
    this.phase = "ended";
  }

  onMatchCancelled(reason: string): void {
    this.cancelledReason = reason;
    this.phase = "ended";
  }

  getSelf(): ObservedPlayer | null {
    if (!this.myId) return null;
    return this.players.get(this.myId) ?? null;
  }

  getEnemies(): ObservedPlayer[] {
    const enemies: ObservedPlayer[] = [];
    for (const p of this.players.values()) {
      if (p.id !== this.myId && p.alive) {
        enemies.push(p);
      }
    }
    return enemies;
  }

  getNearestEnemy(): { enemy: ObservedPlayer; distance: number; dx: number; dy: number } | null {
    const self = this.getSelf();
    if (!self) return null;

    let best: { enemy: ObservedPlayer; distance: number; dx: number; dy: number } | null = null;
    for (const enemy of this.getEnemies()) {
      const dx = enemy.x - self.x;
      const dy = enemy.y - self.y;
      const distance = Math.hypot(dx, dy);
      if (!best || distance < best.distance) {
        best = { enemy, distance, dx, dy };
      }
    }
    return best;
  }
}
