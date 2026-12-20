// Formats of the events sent by the server.
// Must match backend/src/game/types.ts

/** Event "state": position and health of each player, by id. */
export type State = Record<string, {x: number, y: number, hp: number}>;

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
