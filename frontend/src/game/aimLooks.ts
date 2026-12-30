import type { PlayerState } from "./protocol";

/** What a spell will leave where it lands. Sizes must match backend/src/game/spells/catalog.ts. */
export type Landing =
  | { kind: "circle"; radius: number }
  | { kind: "rect"; halfLength: number; halfWidth: number };

/** How the aim of one spell is drawn. */
export type AimLook = { color: number; landing: Landing };

/** One look per spell id. The haste potion is not here: it is drunk, not aimed. */
export const AIM_LOOKS: Record<string, AimLook> = {
  arrow: { color: 0xfacc15, landing: { kind: "circle", radius: 6 } },
  fireball: { color: 0xf97316, landing: { kind: "circle", radius: 40 } },
  poison_flask: { color: 0x4ade80, landing: { kind: "circle", radius: 50 } },
  slow_field: { color: 0x38bdf8, landing: { kind: "circle", radius: 70 } },
  wall: { color: 0xcbd5e1, landing: { kind: "rect", halfLength: 80, halfWidth: 10 } },
  teleport: { color: 0xa78bfa, landing: { kind: "circle", radius: 16 } },
};

/** The line starts this far from the player's center, just after the sword. */
export const LINE_START = 38;

/** Under this number of ticks left (1 s), the spell is about to be lost. */
export const WARNING_TICKS = 30;

/** Everything needed to draw the aim of a player who is charging. */
export type AimPreview = {
  spellId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** Direction of the aim, in radians. */
  angle: number;
  /** True during the last second, before the server cancels the spell. */
  isUrgent: boolean;
};

/** Where to draw the aim of this player, or null when they are not charging. */
export function aimPreview(player: PlayerState): AimPreview | null {
  if (player.channel === null)
    return null;
  return {
    spellId: player.channel.spellId,
    fromX: player.x + player.facingX * LINE_START,
    fromY: player.y + player.facingY * LINE_START,
    toX: player.channel.aimX,
    toY: player.channel.aimY,
    angle: Math.atan2(player.facingY, player.facingX),
    isUrgent: player.channel.maxTicks - player.channel.ticks < WARNING_TICKS,
  }
}
