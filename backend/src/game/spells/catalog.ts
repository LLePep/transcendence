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

// A pool of poison left by the flask: whoever stands in it is poisoned (refreshed every 10 ticks), its thrower too.
const POISON_ZONE: EntityDef = {
    visual: "poison_zone",
    shape: { kind: "circle", radius: 50 },
    motion: { kind: "straight", speed: 0 },
    maxDistance: null,
    ttlTicks: 60,
    hit: { kind: "every", ticks: 10 },
    armTicks: 0,
    stopOnHit: false,
    ignoreOwner: false,
    onHit: [{ type: "status", status: { kind: "dot", damage: 3, everyTicks: 15, durationTicks: 90 }, to: "target" }],
    onExpire: [],
};

// Thrown over the players (it touches nobody), it breaks at the end of its range and leaves its pool.
const POISON_FLASK: EntityDef = {
    visual: "poison_flask",
    shape: { kind: "circle", radius: 8 },
    motion: { kind: "straight", speed: 600 },
    maxDistance: "charge",
    ttlTicks: null,
    hit: null,
    armTicks: 0,
    stopOnHit: false,
    ignoreOwner: true,
    onHit: [],
    onExpire: [{ type: "spawn", entity: POISON_ZONE, at: "here" }],
};

// Laid at the aimed point: slows everyone inside to half speed, except its caster.
const SLOW_FIELD: EntityDef = {
    visual: "slow_field",
    shape: { kind: "circle", radius: 70 },
    motion: { kind: "straight", speed: 0 },
    maxDistance: null,
    ttlTicks: 90,
    hit: { kind: "every", ticks: 5 },
    armTicks: 0,
    stopOnHit: false,
    ignoreOwner: true,
    onHit: [{ type: "status", status: { kind: "speed", factor: 0.5, durationTicks: 15 }, to: "target" }],
    onExpire: [],
};

// A wall laid across the aim: 160 px long, 20 px thick, for 4 s. Players go round it, projectiles break on it.
const WALL: EntityDef = {
    visual: "wall",
    shape: { kind: "rect", halfLength: 80, halfWidth: 10 },
    motion: { kind: "straight", speed: 0 },
    maxDistance: null,
    ttlTicks: 120,
    hit: null,
    armTicks: 0,
    stopOnHit: false,
    ignoreOwner: true,
    onHit: [],
    onExpire: [],
    blocks: true,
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
    poison_flask: {
        id: "poison_flask",
        cooldownTicks: 240,
        cancelCooldownTicks: 30,
        charge: { minRange: 100, maxRange: 400, fullTicks: 30, maxTicks: 90 },
        onRelease: [{ type: "spawn", entity: POISON_FLASK, at: "here" }],
    },
    // Drunk at once (a short press is enough): 140 % speed for 2 s.
    haste_potion: {
        id: "haste_potion",
        cooldownTicks: 360,
        cancelCooldownTicks: 30,
        charge: { minRange: 0, maxRange: 0, fullTicks: 1, maxTicks: 90 },
        onRelease: [{ type: "status", status: { kind: "speed", factor: 1.4, durationTicks: 60 }, to: "caster" }],
    },
    wall: {
        id: "wall",
        cooldownTicks: 360,
        cancelCooldownTicks: 30,
        charge: { minRange: 80, maxRange: 360, fullTicks: 30, maxTicks: 90 },
        onRelease: [{ type: "spawn", entity: WALL, at: "aimPoint" }],
    },
    slow_field: {
        id: "slow_field",
        cooldownTicks: 300,
        cancelCooldownTicks: 30,
        charge: { minRange: 80, maxRange: 350, fullTicks: 24, maxTicks: 90 },
        onRelease: [{ type: "spawn", entity: SLOW_FIELD, at: "aimPoint" }],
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
