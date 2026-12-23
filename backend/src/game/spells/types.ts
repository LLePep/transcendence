export interface ChargeDef {
    minRange: number;
    maxRange: number;
    fullTicks: number;
    maxTicks: number;
}

// Where a damage comes from, sent to the screen with player:hit.
export type DamageSource = "melee" | "spell" | "dot";

// A damage waiting to be applied: melee, spells and (later) damage over time all become one.
export interface PendingDamage {
    attackerId: string;
    targetId: string;
    amount: number;
    source: DamageSource;
    spellId?: string;
}

export type Effect =
    | { type: "teleport" }
    | { type: "damage"; amount: number; to: "target" | "caster" }
    | { type: "spawn"; entity: EntityDef; at: "here" | "aimPoint" }
    | { type: "status"; status: StatusDef; to: "target" | "caster" };

// A status put on a player. One of each kind at most: putting it again refreshes it.
export type StatusDef =
    | { kind: "dot"; damage: number; everyTicks: number; durationTicks: number }
    // Speed: the move speed is multiplied by factor (below 1 slows, above 1 hastes).
    | { kind: "speed"; factor: number; durationTicks: number };

// A status living on a player: who put it, how long it still lasts, and its own clock.
export interface ActiveStatus {
    def: StatusDef;
    ownerId: string;
    spellId: string;
    left: number;
    age: number;
}

// A status to put when the tick is written (applyOutput).
export interface StatusRequest {
    targetId: string;
    ownerId: string;
    spellId: string;
    def: StatusDef;
}

// The hitbox of an entity. A rect is turned by the entity's direction:
// halfWidth across that direction (its thickness), halfLength along the perpendicular (its length).
export type Shape =
    | { kind: "circle"; radius: number }
    | { kind: "rect"; halfLength: number; halfWidth: number };

// How an entity moves. speed in px/s, 0 = it stays where it is.
export type Motion = { kind: "straight"; speed: number };

// Who an entity hits: each player once (a projectile), or each player every N ticks (a zone).
export type HitRule = { kind: "once" } | { kind: "every"; ticks: number };

// The model of an entity, written in a spell sheet. Read only.
export interface EntityDef {
    visual: string;
    shape: Shape;
    motion: Motion;
    maxDistance: "charge" | number | null;
    ttlTicks: number | null;
    hit: HitRule | null;
    armTicks: number;
    stopOnHit: boolean;
    ignoreOwner: boolean;
    onHit: Effect[];
    onExpire: Effect[];
    // A wall: players are pushed out of it, moving entities die on it.
    blocks?: boolean;
}

// An entity living in the arena.
export interface ArenaEntity {
    id: number;
    def: EntityDef;
    ownerId: string;
    spellId: string;
    x: number;
    y: number;
    dirX: number;
    dirY: number;
    vx: number;
    vy: number;
    range: number;
    age: number;
    ttlLeft: number | null;
    distanceLeft: number | null;
    touched: Map<string, number>;
    attachedTo: string | null;
    dead: boolean;
}

// An entity to create when the tick is written (applyOutput).
export interface SpawnRequest {
    def: EntityDef;
    ownerId: string;
    spellId: string;
    x: number;
    y: number;
    dirX: number;
    dirY: number;
    range: number;
}

export interface SpellDef {
    id: string;
    cooldownTicks: number;
    cancelCooldownTicks: number;
    charge: ChargeDef;
    onRelease: Effect[];
}

export interface ChannelState {
    slot: number;
    spellId: string;
    ticks: number;
}

export interface SpellRequest {
    startSlot: number | null;
    release: boolean;
    cancel: boolean;
}

export interface CastEvent {
    playerId: string;
    spellId: string;
    slot: number;
    x: number;
    y: number;
    aimX: number;
    aimY: number;
    range: number;
}

export interface TickOutput {
    damages: PendingDamage[];
    teleports: { fighterId: string; x: number; y: number }[];
    spawns: SpawnRequest[];
    casts: CastEvent[];
    cancels: CancelEvent[];
    statuses: StatusRequest[];
}

// "spell:cancel": a charge ended without a cast, asked by the player ("cancel") or held too long ("overcharge").
export interface CancelEvent {
    playerId: string;
    spellId: string;
    slot: number;
    reason: "cancel" | "overcharge";
}

export interface EffectContext {
    ownerId: string;
    spellId: string;
    x: number;
    y: number;
    dirX: number;
    dirY: number;
    range: number;
    targetId: string | null;
}