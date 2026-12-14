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
