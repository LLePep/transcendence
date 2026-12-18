import type { EntityState, MoveInputLike} from "../shared/movement.js";
import type { ArenaEntity, CastEvent, ChannelState, DamageSource, Shape, SpellRequest } from "./spells/types.js";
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
    aim: Vec2 | null;
    loadout: string[];
    cooldownLeft: number[];
    channel: ChannelState | null;
    spellRequest: SpellRequest;
}

export type MatchPhase = "waiting" | "countdown" | "playing" | "ended" | "round_end";

export interface MatchState {
    id: string;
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
    placement:number;
    result: "WIN" | "LOSS" | "DRAW";
    kills:number;
    score:number;
}

export interface MatchResult {
    matchId: string;
    gameMode: "ARENA";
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
}

export interface PlayerSeat {
    id: string;
    userId: string | null;
    username: string;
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
