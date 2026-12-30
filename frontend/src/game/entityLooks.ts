import type { Entity } from "./protocol";

/** How one kind of entity is drawn. */
export type EntityLook = {
  frameWidth: number;
  frameHeight: number;
  frames: number;
  frameRate: number;
  /** Players are at depth 1: zones go under them, projectiles over them. */
  depth: number;
  /** "aim": turned along its direction. "spin": keeps turning in the air. "none": never turned. */
  turn: "aim" | "spin" | "none";
};

const UNDER_PLAYERS = 0;
const OVER_PLAYERS = 3;

/** One look per "visual" sent by the server. The key is also the name of the image. */
export const ENTITY_LOOKS: Record<string, EntityLook> = {
  arrow: { frameWidth: 29, frameHeight: 9, frames: 1, frameRate: 0, depth: OVER_PLAYERS, turn: "aim" },
  fireball: { frameWidth: 48, frameHeight: 26, frames: 4, frameRate: 12, depth: OVER_PLAYERS, turn: "aim" },
  poison_flask: { frameWidth: 18, frameHeight: 18, frames: 1, frameRate: 0, depth: OVER_PLAYERS, turn: "spin" },
  fire_zone: { frameWidth: 84, frameHeight: 84, frames: 6, frameRate: 9, depth: UNDER_PLAYERS, turn: "none" },
  poison_zone: { frameWidth: 104, frameHeight: 104, frames: 6, frameRate: 7, depth: UNDER_PLAYERS, turn: "none" },
  slow_field: { frameWidth: 144, frameHeight: 144, frames: 8, frameRate: 8, depth: UNDER_PLAYERS, turn: "none" },
  wall: { frameWidth: 20, frameHeight: 160, frames: 1, frameRate: 0, depth: UNDER_PLAYERS, turn: "aim" },
};

/** Added to the angle of a "spin" entity at each message, in radians (30 messages per second). */
export const SPIN_STEP = 0.4;

/** The angle to give to the sprite, in radians. current is the angle it has now. */
export function nextRotation(look: EntityLook, entity: Entity, current: number): number {
  let res : number;
  switch (look.turn){
    case "aim":
      res = Math.atan2(entity.dirY, entity.dirX);
      break
    case "spin":
      res = current + SPIN_STEP;
      break
    case "none":
      res = 0;
      break
  }
  return res;
}
