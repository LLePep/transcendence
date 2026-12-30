import { PLAYER_HALF } from "../../shared/constants.js";
import { clampToArena } from "../arena.js";
import type { MatchState, Vec2 } from "../types.js";
import type { ArenaEntity } from "./types.js";

// A point of the arena in the wall's own frame: x across the wall (along its direction), y along its length.
export function toWall(e: ArenaEntity, x: number, y: number): Vec2 {
    const dx = x - e.x;
    const dy = y - e.y;
    return {
        x: dx * e.dirX + dy * e.dirY,
        y: dy * e.dirX - dx * e.dirY,
    };
}

// The other way round: a point of the wall's frame, back in the arena.
export function fromWall(e: ArenaEntity, p: Vec2): Vec2 {
    return {
        x: e.x + p.x * e.dirX - p.y * e.dirY,
        y: e.y + p.x * e.dirY + p.y * e.dirX,
    };
}

// The point of the wall closest to p, both in the wall's frame. It is p itself when p is inside.
function closestInWall(p: Vec2, halfWidth: number, halfLength: number): Vec2 {
    return {
        x: Math.min(Math.max(p.x, -halfWidth), halfWidth),
        y: Math.min(Math.max(p.y, -halfLength), halfLength),
    };
}

// True if the circle (x, y, radius) overlaps the rect entity e. False for any other shape.
export function circleTouchesRect(e: ArenaEntity, x: number, y: number, radius: number): boolean {
    const shape = e.def.shape;
    if (shape.kind !== "rect")
        return false;
    const p = toWall(e, x, y);
    const near = closestInWall(p, shape.halfWidth, shape.halfLength);
    return Math.hypot(p.x - near.x, p.y - near.y) < radius;
}

// Where the circle must go to stop touching the rect: the same place if it does not touch it.
export function pushOutOfRect(e: ArenaEntity, x: number, y: number, radius: number): Vec2 {
    const shape = e.def.shape;
    if (shape.kind !== "rect" || !circleTouchesRect(e, x, y, radius))
        return { x: x, y: y };
    const p = toWall(e, x, y);
    const near = closestInWall(p, shape.halfWidth, shape.halfLength);
    const dist = Math.hypot(p.x - near.x, p.y - near.y);

    // The centre is outside: move it away from the closest point, until it is one radius away.
    if (dist > 0) {
        return fromWall(e, {
            x: near.x + (p.x - near.x) / dist * radius,
            y: near.y + (p.y - near.y) / dist * radius,
        });
    }

    // The centre is inside: leave by the nearest side.
    const toSide = shape.halfWidth - Math.abs(p.x);
    const toEnd = shape.halfLength - Math.abs(p.y);
    if (toSide <= toEnd) {
        const side = p.x >= 0 ? 1 : -1;
        return fromWall(e, { x: side * (shape.halfWidth + radius), y: p.y });
    }
    const end = p.y >= 0 ? 1 : -1;
    return fromWall(e, { x: p.x, y: end * (shape.halfLength + radius) });
}

// True if the circle entity e touches a living wall (other than itself).
export function hitsWall(e: ArenaEntity, match: MatchState): boolean {
    if (e.def.shape.kind !== "circle")
        return false;
    for (const w of match.entities) {
        if (!w.dead && w.def.blocks && circleTouchesRect(w, e.x, e.y, e.def.shape.radius))
            return true;
    }
    return false;
}

// Pushes every living player out of every living wall, without leaving the arena.
export function blockFighters(match: MatchState): void {
    for (const f of match.fighters.values()) {
        if (!f.alive)
            continue;
        for (const e of match.entities) {
            if (e.dead || !e.def.blocks)
                continue;
            if (circleTouchesRect(e, f.x, f.y, PLAYER_HALF)) {
                let pos = pushOutOfRect(e, f.x, f.y, PLAYER_HALF);
                pos = clampToArena(pos.x, pos.y, PLAYER_HALF);
                f.x = pos.x;
                f.y = pos.y;
            }
        }
    }
}
