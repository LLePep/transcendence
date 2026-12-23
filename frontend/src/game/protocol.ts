// Formats of the events sent by the server.
// Must match backend/src/game/types.ts

/** Event "state": position and health of each player, by id. */
export type State = Record<string, {x: number, y: number, hp: number, facingX: number, facingY: number}>;

/** Event "player:hit": a hit landed. */
export type HitMessage = {attackerId: string; targetId: string; damage: number; hp: number};

/** Event "match:start": the match begins. */
export type MatchStartMessage = {you: string; countdownTicks: number};

/** Event "player:attack":  sent whether it hits or not.*/
export type AttackMessage = {attackerId: string};

/**Event "round:start": for all other round start like the second and next one */
export type RoundStartMessage = { round: number; countdownTicks: number };