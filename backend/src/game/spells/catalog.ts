import type { EntityDef, SpellDef } from "./types.js";

const ARROW: EntityDef = {
    visual: "arrow",
    shape: { kind: "circle", radius: 6 },
    motion: { kind: "straight", speed: 900 },
    maxDistance: "charge",
    ttlTicks: null,
    hit: { kind: "once" },
    armTicks: 0,
    stopOnHit: true,
    ignoreOwner: true,
    onHit: [{ type: "damage", amount: 30, to: "target" }],
    onExpire: [],
};

export const SPELLS: Record<string, SpellDef> = {
    teleport: {
        id: "teleport",
        cooldownTicks: 300,
        cancelCooldownTicks: 30,
        charge: { minRange: 60, maxRange: 260, fullTicks: 15, maxTicks: 90 },
        onRelease: [{ type: "teleport" }],
    },
    arrow: {
        id: "arrow",
        cooldownTicks: 90,
        cancelCooldownTicks: 15,
        charge: { minRange: 120, maxRange: 520, fullTicks: 36, maxTicks: 90 },
        onRelease: [{ type: "spawn", entity: ARROW, at: "here" }],
    },
};

export const DEFAULT_LOADOUT: string[] = ["arrow", "teleport"];

export function getSpell(id: string): SpellDef {
    const validSpell: SpellDef | undefined = SPELLS[id];
    if (validSpell === undefined) {
        throw new Error(`Invalid spell ID: ${id}`);
    }
    return validSpell;
}
