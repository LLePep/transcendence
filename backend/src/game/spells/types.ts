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
    | { type: "damage"; amount: number; to: "target" | "caster" };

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
    casts: CastEvent[];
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