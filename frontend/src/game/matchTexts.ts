import type  { RoundEndMessage, MatchEndMessage } from "./protocol";
import i18n from "../i18n";

export function roundEndText(end: RoundEndMessage, myPlayerId: string | null, namesById: Map<string, string>) {
  if (end.winnerId === null) return i18n.t("play.hud.roundDraw", { round: end.round });
  if (end.winnerId === myPlayerId) return i18n.t("play.hud.roundWon");
  return i18n.t("play.hud.roundWonBy", { name: namesById.get(end.winnerId) ?? "?" });
}

export function matchEndText(result: MatchEndMessage["result"], myPlayerId: string | null) {
  if (result.isDraw) return i18n.t("play.hud.matchDraw");
  if (result.winnerPlayerId === myPlayerId) return i18n.t("play.hud.matchWon");
  return i18n.t("play.hud.matchLost");
}

export function scoreText(roundWins: Record<string, number>, myPlayerId: string | null, namesById: Map<string, string>) {
  return [...namesById]
    .map(([id, name]) => `${id === myPlayerId ? i18n.t("play.me") : name} ${roundWins[id] ?? 0}`)
    .join("  —  ");
}
