/** Tick_rate avancement du server par 30tick/seconde */
export const TICK_RATE = 30;

export const ARENA_WIDTH = 800;
export const ARENA_HEIGHT = 600;

/** Half-extent of a player square, used for wall clamping. */
export const PLAYER_HALF = 12;

export const PLAYER_SPEED = 260;

/** Reexported values from game constants to shared */
export const MAX_HP = 100;
export const COUNTDOWN_TICKS = 3 * TICK_RATE;
export const ROUND_DURATION_TICKS = 60 * TICK_RATE;
export const ROUNDS_TO_WIN = 2;
export const MAX_ROUNDS = 5;
// in case it is needed for an animation size or else
export const HIT_OFFSET = 24;
export const HIT_RADIUS = 16;
