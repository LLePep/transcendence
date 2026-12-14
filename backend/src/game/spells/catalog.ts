import type { SpellDef } from "./types.js";

export const SPELLS: Record<string, SpellDef> = {
    teleport: {
        id: "teleport",
        cooldownTicks: 300,
        cancelCooldownTicks: 30,
        charge: { minRange: 60, maxRange: 260, fullTicks: 15, maxTicks: 90 },
        onRelease: [{ type: "teleport" }],
    },
};

export const DEFAULT_LOADOUT: string[] = ["teleport"];

export function getSpell(id: string): SpellDef {
    const validSpell: SpellDef | undefined = SPELLS[id];
    if (validSpell === undefined) {
        throw new Error(`Invalid spell ID: ${id}`);
    }
    return validSpell;
}
