// Formats of the events sent by the server.
// Must match backend/src/game/types.ts

/** Event "state": position and health of each player, by id. */
export type State = Record<string, {x: number, y: number, hp: number, facingX: number, facingY: number}>;

/** Event "player:hit": a hit landed. */
export type HitMessage = {attackerId: string; targetId: string; damage: number; hp: number};

/** Player entry inside "match:start" and "match:resume". */
export type MatchStartPlayer = {id: string; username: string; x: number; y: number};

/** Event "match:start" and "match:resume": the match begins. */
export type MatchStartMessage = {
  you: string;
  countdownTicks: number;
  players: MatchStartPlayer[];
  gameMode?: "ARENA" | "AI";
};

/** Event "player:attack": sent whether it hits or not. */
export type AttackMessage = {attackerId: string};

/** Event "round:start": a new round begins (from the second one on). */
export type RoundStartMessage = {round: number; countdownTicks: number};

/** One player's line in the final result. */
export type ParticipantResult = {
  playerId: string;
  username: string;
  placement: number;
  result: "WIN" | "LOSS" | "DRAW";
  kills: number;
  score: number;
};

/** The final result of a match, best player first. */
export type MatchResult = {
  durationSeconds: number;
  participants: ParticipantResult[];
};

/** Event "match:end": the whole match is over. */
export type MatchEndMessage = {result: MatchResult};
