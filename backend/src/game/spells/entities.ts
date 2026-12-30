import { TICK_RATE } from "../../shared/constants.js";
import { ENTITY_STEP } from "../constants.js";
import type { MatchState } from "../types.js";
import { clampToArena } from "../arena.js";
import type { ArenaEntity, SpawnRequest, TickOutput } from "./types.js";
import { entityContext, hitFighters } from "./contacts.js";
import { runEffects } from "./effects.js";
import { hitsWall } from "./walls.js";

// How many small steps a move of `travel` px is cut into: at least 1, each at most ENTITY_STEP.
export function stepCount(travel: number): number {
    const res = Math.ceil(travel / ENTITY_STEP);
    if (res === 0)
        return 1;
    return res;
}

// Creates the entity asked for by `s`, adds it to match.entities and returns it.
export function spawnEntity(match: MatchState, s: SpawnRequest): ArenaEntity {
    const entity: ArenaEntity = {
        id: match.nextEntityId,
        def: s.def,
        ownerId: s.ownerId,
        spellId: s.spellId,
        x: s.x,
        y: s.y,
        dirX: s.dirX,
        dirY: s.dirY,
        vx: s.dirX * s.def.motion.speed,
        vy: s.dirY * s.def.motion.speed,
        range: s.range,
        age: 0,
        ttlLeft: s.def.ttlTicks,
        distanceLeft: s.def.maxDistance === "charge" ? s.range : s.def.maxDistance,
        touched: new Map<string, number>(),
        attachedTo: null,
        dead: false,
    };
    match.nextEntityId++;
    match.entities.push(entity);
    return entity;
}

// The only place where an entity dies, whatever the cause: it runs the entity's onExpire effects.
export function killEntity(e: ArenaEntity, out: TickOutput): void {
    if (e.dead)
        return;
    e.dead = true;
    runEffects(e.def.onExpire, entityContext(e, null), out);
}

// Moves the entity for one tick, in small steps. It may die at the arena edge or at the end of its range.
export function moveEntity(e: ArenaEntity, match: MatchState, out: TickOutput): void {
    const dx = e.vx / TICK_RATE;
    const dy = e.vy / TICK_RATE;
    const length = Math.hypot(dx, dy);
    let travel: number;
    if (e.distanceLeft !== null && e.distanceLeft < length) {
        travel = e.distanceLeft;
    }
    else
        travel = length;
    const n = stepCount(travel);
    const scale = length > 0 ? travel / length : 0;
    const stepX = dx * scale / n;
    const stepY = dy * scale / n;
    for (let i = 0; i < n; i++) {
        e.x += stepX;
        e.y += stepY;
        const c = clampToArena(e.x, e.y, 0);
        if (e.x != c.x || e.y != c.y) {
            e.x = c.x;
            e.y = c.y;
            killEntity(e, out);
            return;
        }
        if (e.def.motion.speed > 0 && hitsWall(e, match)) {
            killEntity(e, out);
            return;
        }
        hitFighters(e, match, out);
        if (e.dead)
            return;
    }
    if (e.distanceLeft !== null) {
        e.distanceLeft -= travel;
        if (e.distanceLeft <= 0) {
            killEntity(e, out);
            return;
        }
    }
}

// One tick for every living entity: move, age, time to live. Then the dead ones leave the list.
export function stepEntities(match: MatchState, out: TickOutput): void {
    for (const e of match.entities) {
        if (e.dead) {
            continue;
        }
        moveEntity(e, match, out);
        e.age++;
        if (e.ttlLeft !== null && e.ttlLeft > 0) {
            e.ttlLeft--;
        }
        if (e.ttlLeft !== null && e.ttlLeft <= 0) {
            killEntity(e, out);
        }
    }
    match.entities = match.entities.filter((e) => !e.dead);
}
