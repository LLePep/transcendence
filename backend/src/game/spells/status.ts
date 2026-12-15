import type { MoveInputLike } from "../../shared/movement.js";
import { CHANNEL_MOVE_SCALE } from "../constants.js";
import type { Fighter } from "../types.js";

export function moveScale(f: Fighter): number {
    if (f.channel)
        return (CHANNEL_MOVE_SCALE);
    return 1;
}

export function effectiveInput(f: Fighter): MoveInputLike {
    const Mx= f.input.moveX * moveScale(f);
    const My = f.input.moveY * moveScale(f);
    return {moveX: Mx, moveY: My};
}