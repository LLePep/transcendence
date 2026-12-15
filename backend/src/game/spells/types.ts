export interface ChargeDef {
    minRange: number;
    maxRange: number;
    fullTicks: number;
    maxTicks: number;
}

export type Effect = { type: "teleport" };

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