import type { MatchState } from "../types.js";
import type { TickOutput } from "./types.js";

export function emptyOutput(): TickOutput {
    return { teleports: [], casts: [] };
}

export function applyOutput(match: MatchState, out: TickOutput): void {

}