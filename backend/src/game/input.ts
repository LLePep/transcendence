import { ARENA_HEIGHT, ARENA_WIDTH } from "../shared/constants.js";
import type { MoveInputLike } from "../shared/movement.js";
import type { Vec2 } from "./types.js";
import { SPELL_SLOTS } from "./constants.js";
import { SPELLS } from "./spells/catalog.js";

/** Never trust the client: anything other than -1/0/1 becomes 0. */
export function sanitizeInput(data: unknown): MoveInputLike {
    const d = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
    return { moveX: toAxis(d.moveX), moveY: toAxis(d.moveY) };
}
function toAxis(value: unknown): -1 | 0 | 1 {
    return value === -1 || value === 1 ? value : 0;
}

/** The mouse point: two finite numbers, brought back into the arena. */
export function sanitizeAim(data: unknown): Vec2 | null {
    const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    if (typeof d.x !== "number" || typeof d.y !== "number")
        return null;
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y))
        return null;
    return { x: Math.min(Math.max(d.x, 0), ARENA_WIDTH), y: Math.min(Math.max(d.y, 0), ARENA_HEIGHT) };
}

/** The spell slot asked by spell:start: an integer from 0 to SPELL_SLOTS - 1. */
export function sanitizeSlot(data: unknown): number | null {
    const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    const slot = d.slot;
    if (typeof slot !== "number" || !Number.isInteger(slot))
        return null;
    if (slot < 0 || slot >= SPELL_SLOTS)
        return null;
    return slot;
}

/** The loadout asked by loadout:set: exactly SPELL_SLOTS known spell ids, all different. Returns a copy, or null. */
export function sanitizeLoadout(data: unknown): string[] | null {
    const res: string[] = [];
    const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    const spells = d.spells;
    if (!Array.isArray(spells)) {
        return null;
    }
    const len = spells.length;
    if (len !== SPELL_SLOTS)
        return null;
    for (let i = 0; i < len; ++i) {
        const id = spells[i];
        if (typeof id !== "string")
            return null;
        if (!Object.hasOwn(SPELLS, id) || res.includes(id))
            return null;
        res[i] = id;
    }
    return res;
}
