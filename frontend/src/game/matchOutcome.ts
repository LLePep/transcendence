import type { MatchResult } from "./protocol";

/** One player, as the victory screen shows him. */
export type VictoryPlayer = {
  id: string;
  name: string;
  isMe: boolean;
  isWinner: boolean;
  kills: number;
  score: number;
};

/** Everything the victory screen needs, from my point of view. */
export type VictoryView = {
  outcome: "WIN" | "LOSS" | "DRAW";
  duration: string;
  players: VictoryPlayer[];
};

/** 65 → "1:05". */
export function formatDuration(seconds: number): string {
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  let end;
  if (sec < 10) {
    end = "0" + sec;
  } else {
    end = sec;
  }
  return min + ":" + end;
}

/** The result seen by myId, or null when myId did not play this match. */
export function buildVictoryView(result: MatchResult, myId: string): VictoryView | null {
  const res = result.participants.find((p) => p.playerId === myId);
  if (res === undefined) {
    return null;
  }
  const players = result.participants.map((p) => {
    return { id: p.playerId, name: p.username, isMe: res.playerId === p.playerId, isWinner: p.result === "WIN", kills: p.kills, score: p.score };
  });
  return {
    outcome: res.result,
    duration: formatDuration(result.durationSeconds),
    players: players,
  };
}
