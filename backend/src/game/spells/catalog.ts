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

// Left by the fireball where it dies: stays 3 s, burns everyone inside every 10 ticks, its caster too.
const FIRE_ZONE: EntityDef = {
    visual: "fire_zone",
    shape: { kind: "circle", radius: 40 },
    motion: { kind: "straight", speed: 0 },
    maxDistance: null,
    ttlTicks: 90,
    hit: { kind: "every", ticks: 10 },
    armTicks: 0,
    stopOnHit: false,
    ignoreOwner: false,
    onHit: [{ type: "damage", amount: 4, to: "target" }],
    onExpire: [],
};

// Slower than the arrow, hurts less, and leaves a fire zone wherever it dies (hit, end of range, arena edge).
const FIREBALL: EntityDef = {
    visual: "fireball",
    shape: { kind: "circle", radius: 10 },
    motion: { kind: "straight", speed: 500 },
    maxDistance: "charge",
    ttlTicks: null,
    hit: { kind: "once" },
    armTicks: 0,
    stopOnHit: true,
    ignoreOwner: true,
    onHit: [{ type: "damage", amount: 15, to: "target" }],
    onExpire: [{ type: "spawn", entity: FIRE_ZONE, at: "here" }],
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
    fireball: {
        id: "fireball",
        cooldownTicks: 150,
        cancelCooldownTicks: 30,
        charge: { minRange: 100, maxRange: 420, fullTicks: 30, maxTicks: 90 },
        onRelease: [{ type: "spawn", entity: FIREBALL, at: "here" }],
    },
};

export const DEFAULT_LOADOUT: string[] = ["arrow", "fireball", "teleport"];

export function getSpell(id: string): SpellDef {
    const validSpell: SpellDef | undefined = SPELLS[id];
    if (validSpell === undefined) {
        throw new Error(`Invalid spell ID: ${id}`);
    }
    return validSpell;
}
