import type { PlayerStatus } from "./protocol";

/** The effects that stay on a player. Each name is also the name of its image. */
export type StatusEffect = "poisoned" | "slowed" | "haste";

/** How one effect is drawn. */
export type EffectLook = { frameSize: number; frames: number; frameRate: number; depth: number };

/** Players are at depth 1: the haste trail goes under them, the rest over them. */
export const EFFECT_LOOKS: Record<StatusEffect | "teleport", EffectLook> = {
  poisoned: { frameSize: 42, frames: 6, frameRate: 8, depth: 3 },
  slowed: { frameSize: 42, frames: 6, frameRate: 8, depth: 3 },
  haste: { frameSize: 42, frames: 4, frameRate: 12, depth: 0.6 },
  teleport: { frameSize: 56, frames: 6, frameRate: 16, depth: 4 },
};

/** The effect to show for a status sent by the server, or null for an unknown one. */
export function effectOf(status: PlayerStatus): StatusEffect | null {
  switch (status.kind) {
    case "dot":
      return "poisoned";
    case "speed":
      if ((status.factor ?? 1) < 1)
        return "slowed";
      return "haste";
    default:
      return null;
  }
}
