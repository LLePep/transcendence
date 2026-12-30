import { PLAYER_HALF } from "../../shared/constants.js";
import { clampToArena } from "../arena.js";
import { applyDamages } from "../combat.js";
import { spawnEntity } from "./entities.js";
import { blockFighters } from "./walls.js";
import { applyStatus } from "./status.js";
import type { DamageEvent, MatchState, Vec2 } from "../types.js";
import {Effect, EffectContext, StatusDef, TickOutput} from "./types.js";

export function emptyOutput(): TickOutput {
    return { damages: [], teleports: [], spawns: [], casts: [], cancels: [], statuses: [] };
}

export function assertNever(value: never): never {
    throw new Error("Unknown effect: " + JSON.stringify(value));
}

export function aimPoint(ctx: EffectContext): Vec2 {
    const x = ctx.x + ctx.dirX * ctx.range;
    const y = ctx.y + ctx.dirY * ctx.range;
    return clampToArena(x, y, PLAYER_HALF);
}

export function runEffects(effects: Effect[], ctx: EffectContext, out: TickOutput): void {
    for (const e of effects) {
        switch (e.type) {
            case "teleport": {
                const arrival = aimPoint(ctx);
                out.teleports.push({ fighterId: ctx.ownerId, x: arrival.x, y: arrival.y });
                break;
            }
            case "damage": {
                // "caster" hurts the owner; "target" needs someone who was touched, else it does nothing.
                const targetId = e.to === "caster" ? ctx.ownerId : ctx.targetId;
                if (targetId === null)
                    break;
                out.damages.push({ attackerId: ctx.ownerId, targetId: targetId, amount: e.amount, source: "spell", spellId: ctx.spellId });
                break;
            }
            case "spawn": {
                let arrival: Vec2;
                if (e.at === "here")
                    arrival = ctx;
                else
                    arrival = aimPoint(ctx);
                out.spawns.push({
                    def: e.entity,
                    ownerId: ctx.ownerId,
                    spellId: ctx.spellId,
                    x: arrival.x,
                    y: arrival.y,
                    dirX: ctx.dirX,
                    dirY: ctx.dirY,
                    range: ctx.range,
                });
                break;
            }
            case "status": {
                const targetId = e.to === "caster" ? ctx.ownerId : ctx.targetId;
                if (targetId === null)
                    break;
                out.statuses.push({
                    targetId: targetId,
                    ownerId: ctx.ownerId,
                    spellId: ctx.spellId,
                    def: e.status,
                });
                break;
            }
            default:
                assertNever(e);
        }
    }
}

// Writes the tick: damages first, then teleports. Returns the damages actually dealt.
export function applyOutput(match: MatchState, out: TickOutput): DamageEvent[] {
    const hits = applyDamages(match.fighters, out.damages);
    for (const s of out.statuses) {
        const fighter = match.fighters.get(s.targetId);
        if (fighter)
            applyStatus(fighter, s);
    }
    for (const t of out.teleports) {
        const fighter = match.fighters.get(t.fighterId);
        if (fighter && fighter.alive) {
            fighter.x = t.x;
            fighter.y = t.y;
        }
    }
    for (const s of out.spawns) {
        spawnEntity(match, s);
    }
    // A teleport may land in a wall, a new wall may appear on a player.
    blockFighters(match);
    return hits;
}
