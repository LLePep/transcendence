import { PLAYER_HALF } from "../../shared/constants.js";
import { circleTouchesSquare } from "../hit.js";
import type { Fighter, MatchState } from "../types.js";
import { assertNever, runEffects } from "./effects.js";
import { killEntity } from "./entities.js";
import { circleTouchesRect } from "./walls.js";
import type { ArenaEntity, EffectContext, TickOutput } from "./types.js";

// True if the entity's hitbox touches the fighter's square. One case per shape.
export function entityTouches(e: ArenaEntity, f: Fighter): boolean {
    const shape = e.def.shape;
    switch (shape.kind) {
        case "circle":
            return circleTouchesSquare(e, shape.radius, f, PLAYER_HALF);
        case "rect":
            return circleTouchesRect(e, f.x, f.y, PLAYER_HALF);
        default:
            return assertNever(shape);
    }
}

// True if the entity is allowed to hit this fighter now (alive, armed, owner, hit rule).
export function canHit(e: ArenaEntity, f: Fighter): boolean {
    if (e.dead || e.def.hit === null || !f.alive)
        return false;
    if (e.def.armTicks > e.age)
        return false;
    if (e.ownerId === f.id && e.def.ignoreOwner) {
        return false;
    }
    switch (e.def.hit.kind) {
        case "once": {
            if (e.touched.get(f.id) === undefined)
                return true;
            else
                return false;
        }
        case "every": {
            const nbr = e.touched.get(f.id);
            if (nbr === undefined)
                return true;
            if (e.age - nbr >= e.def.hit.ticks)
                return true;
            return false;
        }
        default: {
            return assertNever(e.def.hit);
        }
    }
}

// The context of the onHit effects: the entity's position, direction and range, and who was touched.
export function entityContext(e: ArenaEntity, targetId: string | null): EffectContext {
    return {
        ownerId: e.ownerId,
        spellId: e.spellId,
        x: e.x,
        y: e.y,
        dirX: e.dirX,
        dirY: e.dirY,
        range: e.range,
        targetId: targetId,
    };
}

// Hits every fighter the entity touches at this step, then kills it if it stops on hit.
export function hitFighters(e: ArenaEntity, match: MatchState, out: TickOutput): void {
    const fighters: Fighter[] = [];
    for (const f of match.fighters.values()) {
        if (entityTouches(e, f) && canHit(e, f))
            fighters.push(f);
    }
    for (const f of fighters) {
        e.touched.set(f.id, e.age);
        runEffects(e.def.onHit, entityContext(e, f.id), out);
    }
    if (fighters.length > 0 && e.def.stopOnHit) {
        killEntity(e, out);
    }
}
