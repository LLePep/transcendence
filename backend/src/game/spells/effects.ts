import { PLAYER_HALF } from "../../shared/constants.js";
import { clampToArena } from "../arena.js";
import type { MatchState, Vec2 } from "../types.js";
import type { Effect, EffectContext, TickOutput } from "./types.js";

export function emptyOutput(): TickOutput {
    return { teleports: [], casts: [] };
}

function assertNever(value: never): never {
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
            default:
                assertNever(e.type);
        }
    }
}

export function applyOutput(match: MatchState, out: TickOutput): void {
    for (const t of out.teleports) {
        const fighter = match.fighters.get(t.fighterId);
        if (fighter && fighter.alive) {
            fighter.x = t.x;
            fighter.y = t.y;
        }
    }
}
