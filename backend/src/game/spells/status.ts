import type { MoveInputLike } from "../../shared/movement.js";
import { CHANNEL_MOVE_SCALE } from "../constants.js";
import type { Fighter, MatchState } from "../types.js";
import { assertNever } from "./effects.js";
import type { StatusDef, StatusRequest, TickOutput } from "./types.js";

// Puts the status on the player, or refreshes the one of the same kind (no stacking, its age is kept).
export function applyStatus(f: Fighter, s: StatusRequest): void {
    if (!f.alive)
        return;
    for (const stat of f.statuses) {
        if (stat.def.kind === s.def.kind) {
            // A haste on a slow (or the other way round) replaces it: it takes its own duration.
            if (flipsSpeed(stat.def, s.def) || stat.left < s.def.durationTicks)
                stat.left = s.def.durationTicks;
            stat.def = s.def;
            stat.ownerId = s.ownerId;
            stat.spellId = s.spellId;
            return;
        }
    }
    f.statuses.push({
        def: s.def,
        ownerId: s.ownerId,
        spellId: s.spellId,
        left: s.def.durationTicks,
        age: 0,
    });
}

// True when a speed status goes from slowing to hasting, or from hasting to slowing.
function flipsSpeed(before: StatusDef, after: StatusDef): boolean {
    if (before.kind !== "speed" || after.kind !== "speed")
        return false;
    return (before.factor < 1) !== (after.factor < 1);
}

// One tick of every player's statuses: poison hurts on its rhythm, then every status gets older and shorter.
export function tickStatuses(match: MatchState, out: TickOutput): void {
    for (const f of match.fighters.values()) {
        if (!f.alive)
            continue;
        for (const s of f.statuses) {
            switch (s.def.kind) {
                case "dot":
                    if (s.age % s.def.everyTicks === 0)
                        out.damages.push({
                            attackerId: s.ownerId,
                            targetId: f.id,
                            amount: s.def.damage,
                            source: "dot",
                            spellId: s.spellId,
                        });
                    break;
                case "speed":
                    break;
                default:
                    assertNever(s.def);
            }
            s.age++;
            s.left--;
        }
        f.statuses = f.statuses.filter((stat) => stat.left > 0);
    }
}

// Speed factor: the charge (0.1) times the speed status (0.1 × 0.5 = 0.05, 0.1 × 1.4 = 0.14).
export function moveScale(f: Fighter): number {
    let scale = 1;
    for (const s of f.statuses) {
        if (s.def.kind === "speed")
            scale *= s.def.factor;
    }
    if (f.channel)
        scale *= CHANNEL_MOVE_SCALE;
    return scale;
}

export function effectiveInput(f: Fighter): MoveInputLike {
    const Mx = f.input.moveX * moveScale(f);
    const My = f.input.moveY * moveScale(f);
    return { moveX: Mx, moveY: My };
}
