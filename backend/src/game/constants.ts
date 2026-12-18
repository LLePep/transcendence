export { COUNTDOWN_TICKS, MAX_HP, MAX_ROUNDS, ROUND_DURATION_TICKS, ROUNDS_TO_WIN, HIT_OFFSET, HIT_RADIUS } from "../shared/constants.js";

export const ATTACK_DAMAGE = 25;
export const ATTACK_COOLDOWN_TICKS = 15;

export const MATCH_MIN_PLAYERS = 2;
export const MATCH_MAX_PLAYERS = 2;

export const SPAWN_POINTS = [
    { x: 60, y: 60 }, { x: 740, y: 540 }, { x: 740, y: 60 }, { x: 60, y: 540 },
] as const;

/*
* reexport local const to shared const
* as of 01/12
* */

export const RECONNECT_GRACE_TICKS = 300;

export const CHANNEL_MOVE_SCALE = 0.1;

export const SPELL_SLOTS = 3;

// Longest step of a moving entity, in px (half a player): a fast arrow cannot jump over anyone.
export const ENTITY_STEP = 12;
