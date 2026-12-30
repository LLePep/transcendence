// Formats of the events sent by the server.
// Must match backend/src/game/types.ts

/** The spell a player is charging. (aimX, aimY) is where it would land if released now. */
export type Channel = { spellId: string; aimX: number; aimY: number; ticks: number; maxTicks: number };

/** An effect that stays on a player: "dot" (poison) or "speed" (slow below 1, haste above 1). left is in ticks. */
export type PlayerStatus = { kind: string; left: number; factor?: number };

/** One player inside "state". channel is null when they are not charging. vx is in px/s. */
export type PlayerState = {x: number, y: number, hp: number, facingX: number, facingY: number, cooldowns: number[], channel: Channel | null, vx: number, statuses: PlayerStatus[]};

/** Event "state": every player, by id. */
export type State = Record<string, PlayerState>;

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
  rules: { roundDurationTicks: number };
  spells: SpellInfo[];
  /** Only in "match:resume": the rounds already won, by player id. */
  roundWins?: Record<string, number>;
};

/** Event "spell:cast": a spell left (x, y) towards (aimX, aimY). */
export type CastMessage = { playerId: string; spellId: string; x: number; y: number; aimX: number; aimY: number };

/** Event "player:attack": sent whether it hits or not. */
export type AttackMessage = {attackerId: string};

/** Event "round:start": a new round begins (from the second one on). */
export type RoundStartMessage = {round: number; countdownTicks: number};

/** Event "round:end": winnerId is null on a draw; roundWins counts rounds won, by player id. */
export type RoundEndMessage = { round: number; winnerId: string | null; roundWins: Record<string, number> };

/** Event "match:end": the match is over. */
export type MatchEndMessage = { result: { winnerPlayerId: string | null; isDraw: boolean } };

/** Event "match:clock": sent every tick. `tick` restarts at 0 when each round starts playing. */
export type ClockMessage = { phase: "waiting" | "countdown" | "playing" | "round_end" | "ended"; round: number; countdownLeft: number; tick: number };

export type Entity = {
  id: number;
  visual: string;
  x: number;
  y: number;
  shape: { kind: "circle"; radius: number; } | { kind: "rect"; halfLength: number; halfWidth: number};
  dirX: number;
  dirY: number;
};

/** Event "entities": every spell object alive, sent at every tick. */
export type EntitiesMessage = { tick: number; list: Entity[] };

/** One of my spells, inside "match:start". */
export type SpellInfo = { id: string; cooldownTicks: number };