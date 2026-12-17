import { ARENA_HEIGHT, ARENA_WIDTH } from "../shared/constants.js";
import type { Vec2 } from "./types.js";

const clamp = (value: number, min: number, max: number) =>
    (value < min ? min : value > max ? max : value);

export function clampToArena(x: number, y: number, margin: number): Vec2 {
    const nX = clamp(x, margin, ARENA_WIDTH - margin);
    const nY = clamp(y, margin, ARENA_HEIGHT - margin);
    return {x: nX, y: nY};
}
