import type { EntityState, MoveInputLike} from "../shared/movement.js";
import type { ActiveStatus, ArenaEntity, CancelEvent, CastEvent, ChannelState, DamageSource, Shape, SpellRequest } from "./spells/types.js";
export interface Vec2 { x:number, y:number }

export interface Fighter extends EntityState {
    id:string;
    userId:string | null;
    username:string;
    input:MoveInputLike;
    facing:Vec2;
    hp:number;
    alive:boolean;
    lastAttackTick:number | null;
    attackRequested:boolean;
    kills:number;
    score:number;
    eliminatedAtTick:number|null;
    placement:number | null;
    forfeited: boolean;
    isBot: boolean;
    aim: Vec2 | null;
    loadout: string[];
    cooldownLeft: number[];
    channel: ChannelState | null;
    spellRequest: SpellRequest;
    statuses: ActiveStatus[];
}

export type MatchPhase = "waiting" | "countdown" | "playing" | "ended" | "round_end";
export type GameMode = "ARENA" | "AI";

export interface MatchState {
    id: string;
    gameMode: GameMode;
    phase: MatchPhase;
    tick: number;
    countdownLeft: number;
    fighters: Map<string, Fighter>;
    round: number;
    roundWins: Record<string, number>;
    elapsedTicks: number;
    roundsToWin: number;
    maxRounds: number;
    entities: ArenaEntity[];
    nextEntityId: number;
}

export interface HitEvent {
    attackerId:string;
    targetId:string;
}

export interface DamageEvent {
    attackerId:string;
    targetId:string;
    damage:number;
    hp:number;
    source: DamageSource;
    spellId?: string;
}

export interface EliminationEvent {
    playerId:string;
    by:string[];
    placement:number;
}

export interface RoundEndEvent {
    round:number;
    winnerId:string | null;
    roundWins:Record<string, number>;
}

export type EndReason = "last_alive" | "all_eliminated"| "timeout";

export interface ParticipantResult {
    playerId:string;
    userId:string | null;
    username:string;
    isBot?:boolean;
    placement:number;
    result: "WIN" | "LOSS" | "DRAW";
    kills:number;
    score:number;
}

export interface MatchResult {
    matchId: string;
    gameMode: GameMode;
    endReason: EndReason;
    isDraw: boolean;
    winnerPlayerId: string | null;
    winnerUserId: string | null;
    durationSeconds: number;
    participants: ParticipantResult[];
}

export interface TickEvents {
    hits: DamageEvent[];
    eliminations: EliminationEvent[];
    roundEnd: RoundEndEvent | null;
    result: MatchResult | null;
    casts: CastEvent[];
    roundStart: RoundStartEvent | null;
    attacks: AttackEvent[];
    cancels: CancelEvent[];
}

// "round:start": a new round begins (round 2 and later; round 1 is announced by match:start).
export interface RoundStartEvent {
    round: number;
    countdownTicks: number;
}

// "player:attack": a sword swing, sent whether it hits or not.
export interface AttackEvent {
    attackerId: string;
}

// "match:clock": where the match stands, sent first at every tick.
export interface ClockSnapshot {
    phase: MatchPhase;
    round: number;
    countdownLeft: number;
    tick: number;
}

// What does not change during a match, sent once in match:start and match:resume (for the bot).
export interface MatchInfo {
    arena: { width: number; height: number };
    rules: {
        tickRate: number;
        playerHalf: number;
        playerSpeed: number;
        maxHp: number;
        hitOffset: number;
        hitRadius: number;
        attackDamage: number;
        attackCooldownTicks: number;
        roundDurationTicks: number;
        channelMoveScale: number;
    };
    spells: SpellInfo[];
}

// One spell of the player's loadout, as the bot sees it.
export interface SpellInfo {
    slot: number;
    id: string;
    cooldownTicks: number;
    cancelCooldownTicks: number;
    minRange: number;
    maxRange: number;
    fullTicks: number;
    maxTicks: number;
}

export interface PlayerSeat {
    id: string;
    userId: string | null;
    username: string;
    // The spells chosen with loadout:set; DEFAULT_LOADOUT when missing.
    loadout?: string[];
    isBot?: boolean;
}

export interface StateChannel {
    spellId: string;
    slot: number;
    range: number;
    aimX: number;
    aimY: number;
    ticks: number;
    maxTicks: number;
}

export interface StatePlayer {
    x: number;
    y: number;
    hp: number;
    facingX: number;
    facingY: number;
    channel: StateChannel | null;
    cooldowns: number[];
    // Velocity in px/s (0 on an axis blocked by a wall), and ticks left before the sword can strike again.
    vx: number;
    vy: number;
    attackCooldown: number;
    statuses: StateStatus[];
}

// A status as the screen sees it: its kind, the ticks it still lasts, and for "speed" its factor.
export interface StateStatus {
    kind: string;
    left: number;
    factor?: number;
}

// One entity as the screen sees it, in the "entities" event.
export interface StateEntity {
    id: number;
    visual: string;
    x: number;
    y: number;
    shape: Shape;
    dirX: number;
    dirY: number;
    ownerId: string;
}

// The "entities" event, sent to the room each tick right after "state".
export interface EntitiesSnapshot {
    tick: number;
    list: StateEntity[];
}
