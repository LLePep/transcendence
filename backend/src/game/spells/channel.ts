import type { ChargeDef } from "./types.js";

export function channelRange(charge: ChargeDef, ticks: number): number {
    let t = ticks;
    if (t >= charge.fullTicks)
        t = charge.fullTicks;
    return charge.minRange + (charge.maxRange - charge.minRange) * (1 - (1 - t / charge.fullTicks) ** 2);
}
