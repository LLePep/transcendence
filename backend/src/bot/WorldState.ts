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
  AttackEvent,
  ClockSnapshot,
  DamageEvent,
  EliminationEvent,
  EntitiesSnapshot,
  MatchInfo,
  MatchPhase,
  MatchResult,
  RoundEndEvent,
  RoundStartEvent,
  SpellInfo,
  StateChannel,
  StateEntity,
  StatePlayer,
} from "../game/types.js";
import type { CancelEvent, CastEvent } from "../game/spells/types.js";

export interface ObservedPlayer {
  id: string;
  username: string;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  facingX: number;
  facingY: number;
  vx: number;
  vy: number;
  attackCooldown: number;
  channel: StateChannel | null;
  cooldowns: number[];
}

export interface MatchStartPayload extends Partial<MatchInfo> {
  matchId: string;
  you: string;
  players: { id: string; username: string; x: number; y: number }[];
  countdownTicks: number;
  roundsToWin: number;
}

/**
 * Maintains the bot's real-time view of the match from the authoritative server events
 * introduced in main (match:start, match:clock, state, entities, combat & spell events).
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
  arena: MatchInfo["arena"] = { width: ARENA_WIDTH, height: ARENA_HEIGHT };
  rules: MatchInfo["rules"] = {
    tickRate: TICK_RATE,
    playerHalf: PLAYER_HALF,
    playerSpeed: PLAYER_SPEED,
    maxHp: MAX_HP,
    hitOffset: HIT_OFFSET,
    hitRadius: HIT_RADIUS,
    attackDamage: 25,
    attackCooldownTicks: 15,
    roundDurationTicks: ROUND_DURATION_TICKS,
    channelMoveScale: 0.1,
  };
  spells: SpellInfo[] = [];

  players = new Map<string, ObservedPlayer>();
  entities: StateEntity[] = [];
  entitiesTick = 0;
  recentAttacks: AttackEvent[] = [];
  recentHits: DamageEvent[] = [];
  recentCasts: CastEvent[] = [];
  recentCancels: CancelEvent[] = [];
  recentEliminations: EliminationEvent[] = [];
  lastRoundEnd: RoundEndEvent | null = null;
  result: MatchResult | null = null;
  cancelledReason: string | null = null;

  onMatchStart(payload: MatchStartPayload): void {
    this.matchId = payload.matchId;
    this.myId = payload.you;
    this.roundsToWin = payload.roundsToWin;
    this.round = 1;
    this.tick = 0;
    this.countdownLeft = payload.countdownTicks;
    this.phase = payload.countdownTicks > 0 ? "countdown" : "playing";
    this.result = null;
    this.cancelledReason = null;
    this.lastRoundEnd = null;
    this.entities = [];
    this.entitiesTick = 0;
    this.recentAttacks = [];
    this.recentHits = [];
    this.recentCasts = [];
    this.recentCancels = [];
    this.recentEliminations = [];

    if (payload.arena) {
      this.arena = { ...payload.arena };
    }
    if (payload.rules) {
      this.rules = { ...this.rules, ...payload.rules };
    }
    if (payload.spells) {
      this.spells = payload.spells.map((s) => ({ ...s }));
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
        vx: 0,
        vy: 0,
        attackCooldown: 0,
        channel: null,
        cooldowns: this.spells.map(() => 0),
      });
    }
  }

  onClock(clock: ClockSnapshot): void {
    this.phase = clock.phase;
    this.round = clock.round;
    this.countdownLeft = clock.countdownLeft;
    this.tick = clock.tick;
  }

  onRoundStart(payload: RoundStartEvent): void {
    this.round = payload.round;
    this.tick = 0;
    this.countdownLeft = payload.countdownTicks ?? COUNTDOWN_TICKS;
    this.phase = this.countdownLeft > 0 ? "countdown" : "playing";
    this.entities = [];
    for (const p of this.players.values()) {
      p.alive = true;
      p.hp = this.rules.maxHp;
      p.vx = 0;
      p.vy = 0;
      p.attackCooldown = 0;
      p.channel = null;
    }
  }

  onState(playerMap: Record<string, StatePlayer>): void {
    for (const [id, existing] of this.players) {
      if (!(id in playerMap)) {
        existing.alive = false;
        existing.vx = 0;
        existing.vy = 0;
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
        alive: true,
        facingX: state.facingX,
        facingY: state.facingY,
        vx: state.vx,
        vy: state.vy,
        attackCooldown: state.attackCooldown,
        channel: state.channel,
        cooldowns: [...state.cooldowns],
      });
    }
  }

  onEntities(snapshot: EntitiesSnapshot): void {
    this.entitiesTick = snapshot.tick;
    this.entities = snapshot.list;
  }

  onAttack(attack: AttackEvent): void {
    this.recentAttacks.push(attack);
    if (this.recentAttacks.length > 20) this.recentAttacks.shift();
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

  onCancel(cancel: CancelEvent): void {
    this.recentCancels.push(cancel);
    if (this.recentCancels.length > 20) this.recentCancels.shift();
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
