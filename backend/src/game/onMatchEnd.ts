import type { MatchResult } from "./types.js";

export async function onMatchEnd(result: MatchResult): Promise<void> {
    console.log(result);
}
