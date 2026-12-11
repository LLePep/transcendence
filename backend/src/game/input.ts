import type { MoveInputLike } from "../shared/movement.js";

/** Never trust the client: anything other than -1/0/1 becomes 0. */
export function sanitizeInput(data: unknown): MoveInputLike {
    const d = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
    return { moveX: toAxis(d.moveX), moveY: toAxis(d.moveY) };
}
function toAxis(value: unknown): -1 | 0 | 1 {
    return value === -1 || value === 1 ? value : 0;
}

