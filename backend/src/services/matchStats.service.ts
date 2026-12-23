import { MatchResult as PrismaMatchResult, Prisma } from '@prisma/client';
import { prisma } from '../db.js';

export type EndReason = 'last_alive' | 'all_eliminated' | 'timeout' | 'forfeit';

export interface ParticipantResultInput {
  playerId: string;
  userId: string | null;
  username: string;
  isBot?: boolean;
  placement: number;
  result: 'WIN' | 'LOSS' | 'DRAW';
  kills: number;
  score: number;
  deaths?: number;
}

export interface MatchResultInput {
  matchId?: string;
  gameMode?: string;
  endReason?: EndReason;
  isDraw: boolean;
  winnerPlayerId?: string | null;
  winnerUserId: string | null;
  durationSeconds: number;
  participants: ParticipantResultInput[];
}

export interface AchievementDefinition {
  code: string;
  title: string;
  description: string;
  check: (stats: {
    gamesPlayed: number;
    wins: number;
    kills: number;
    highestScore: number;
    rating: number;
  }) => boolean;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    code: 'FIRST_GAME',
    title: 'First Steps',
    description: 'Complete your first match in the arena.',
    check: (s) => s.gamesPlayed >= 1,
  },
  {
    code: 'FIRST_WIN',
    title: 'Champion',
    description: 'Win your first arena match.',
    check: (s) => s.wins >= 1,
  },
  {
    code: 'FIRST_KILL',
    title: 'First Blood',
    description: 'Eliminate your first opponent.',
    check: (s) => s.kills >= 1,
  },
  {
    code: 'FIVE_WINS',
    title: 'Gladiator',
    description: 'Achieve 5 victories in the arena.',
    check: (s) => s.wins >= 5,
  },
  {
    code: 'TEN_GAMES',
    title: 'Veteran',
    description: 'Play 10 matches in the arena.',
    check: (s) => s.gamesPlayed >= 10,
  },
  {
    code: 'SHARPSHOOTER',
    title: 'Heavy Hitter',
    description: 'Reach a score of 100 or more in a single match.',
    check: (s) => s.highestScore >= 100,
  },
  {
    code: 'ARENA_MASTER',
    title: 'Arena Master',
    description: 'Reach an ELO rating of 1200 or higher.',
    check: (s) => s.rating >= 1200,
  },
];

/**
 * Compute XP gained from a single match based on outcome, kills, and damage score.
 */
function calculateXpGain(participant: ParticipantResultInput): number {
  const baseXp = 20;
  const resultBonus =
    participant.result === 'WIN' ? 50 : participant.result === 'DRAW' ? 25 : 0;
  const killBonus = participant.kills * 15;
  const scoreBonus = Math.floor(Math.max(0, participant.score) / 10);
  return baseXp + resultBonus + killBonus + scoreBonus;
}

/**
 * Calculate player level from total career XP (100 XP per level).
 */
export function calculateLevelFromXp(totalXp: number): number {
  return Math.floor(Math.max(0, totalXp) / 100) + 1;
}

/**
 * Compute pairwise ELO rating change for a player against every opponent based on placement.
 * Normalized by opponent count so both 1v1 and multi-player arena matches remain balanced.
 */
function calculatePairwiseEloDelta(
  player: ParticipantResultInput,
  playerRating: number,
  allParticipants: ParticipantResultInput[],
  getRating: (userId: string | null) => number
): number {
  const opponents = allParticipants.filter(
    (other) => other !== player && (other.userId === null || other.userId !== player.userId)
  );

  if (opponents.length === 0) {
    return 0;
  }

  const kFactor = 32;
  let totalDelta = 0;

  for (const opp of opponents) {
    const oppRating = getRating(opp.userId);
    const expectedScore = 1 / (1 + Math.pow(10, (oppRating - playerRating) / 400));

    let actualScore = 0.5;
    if (player.placement < opp.placement) {
      actualScore = 1;
    } else if (player.placement > opp.placement) {
      actualScore = 0;
    }

    totalDelta += actualScore - expectedScore;
  }

  return Math.round((kFactor / opponents.length) * totalDelta);
}

/**
 * Infer whether a participant died in the match if explicit deaths count is omitted.
 */
function resolveParticipantDeaths(
  participant: ParticipantResultInput,
  endReason?: EndReason
): number {
  if (typeof participant.deaths === 'number') {
    return Math.max(0, participant.deaths);
  }
  if (endReason === 'timeout') {
    return 0;
  }
  if (endReason === 'all_eliminated') {
    return 1;
  }
  return participant.result === 'LOSS' ? 1 : 0;
}

/**
 * Persist a completed match and atomically update player stats, ELO, XP, level, and achievements.
 * Matches the MatchResult interface produced by the authoritative game engine.
 */
export async function recordMatchResult(input: MatchResultInput) {
  // AI practice matches never grant ranked ELO, XP, stats, or achievements
  if (input.gameMode === 'AI' || input.participants.some((p) => p.isBot)) {
    return {
      match: null,
      unlockedAchievements: {} as Record<string, string[]>,
    };
  }

  const registeredParticipants = input.participants.filter(
    (p): p is ParticipantResultInput & { userId: string } => Boolean(p.userId)
  );

  // If no registered users participated (e.g. guests only), skip DB persistence
  if (registeredParticipants.length === 0) {
    return {
      match: null,
      unlockedAchievements: {} as Record<string, string[]>,
    };
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const userIds = registeredParticipants.map((p) => p.userId);

    // Verify which users exist in DB and load their current stats
    const existingUsers = await tx.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        stats: true,
        achievements: { select: { code: true } },
      },
    });

    const userMap = new Map(existingUsers.map((u) => [u.id, u]));
    const validParticipants = registeredParticipants.filter((p) => userMap.has(p.userId));

    if (validParticipants.length === 0) {
      return {
        match: null,
        unlockedAchievements: {} as Record<string, string[]>,
      };
    }

    const validWinnerId =
      input.winnerUserId && userMap.has(input.winnerUserId) ? input.winnerUserId : null;

    // 1. Create Match and MatchParticipant rows
    const match = await tx.match.create({
      data: {
        gameMode: input.gameMode || 'ARENA',
        winnerId: input.isDraw ? null : validWinnerId,
        isDraw: input.isDraw,
        durationSeconds: Math.max(0, Math.round(input.durationSeconds)),
        participants: {
          create: input.participants.map((p) => ({
            userId: p.userId && userMap.has(p.userId) ? p.userId : null,
            username: p.username,
            placement: p.placement,
            result: p.result as PrismaMatchResult,
            kills: Math.max(0, p.kills),
            score: Math.max(0, p.score),
          })),
        },
      },
      include: {
        participants: true,
      },
    });

    const unlockedAchievements: Record<string, string[]> = {};

    // 2. Update UserStats and unlock new achievements for each registered participant
    for (const p of validParticipants) {
      const userRecord = userMap.get(p.userId)!;
      const currentStats = userRecord.stats;
      const currentRating = currentStats?.rating ?? 1000;

      const eloDelta = calculatePairwiseEloDelta(
        p,
        currentRating,
        input.participants,
        (uid) => (uid ? userMap.get(uid)?.stats?.rating ?? 1000 : 1000)
      );
      const newRating = Math.max(100, currentRating + eloDelta);

      const gainedXp = calculateXpGain(p);
      const newXp = (currentStats?.xp ?? 0) + gainedXp;
      const newLevel = calculateLevelFromXp(newXp);
      const matchDeaths = resolveParticipantDeaths(p, input.endReason);

      const newGamesPlayed = (currentStats?.gamesPlayed ?? 0) + 1;
      const newWins = (currentStats?.wins ?? 0) + (p.result === 'WIN' ? 1 : 0);
      const newLosses = (currentStats?.losses ?? 0) + (p.result === 'LOSS' ? 1 : 0);
      const newDraws = (currentStats?.draws ?? 0) + (p.result === 'DRAW' ? 1 : 0);
      const newKills = (currentStats?.kills ?? 0) + Math.max(0, p.kills);
      const newDeaths = (currentStats?.deaths ?? 0) + matchDeaths;
      const newHighestScore = Math.max(currentStats?.highestScore ?? 0, Math.max(0, p.score));

      await tx.userStats.upsert({
        where: { userId: p.userId },
        create: {
          userId: p.userId,
          gamesPlayed: newGamesPlayed,
          wins: newWins,
          losses: newLosses,
          draws: newDraws,
          kills: newKills,
          deaths: newDeaths,
          highestScore: newHighestScore,
          xp: newXp,
          level: newLevel,
          rating: newRating,
        },
        update: {
          gamesPlayed: newGamesPlayed,
          wins: newWins,
          losses: newLosses,
          draws: newDraws,
          kills: newKills,
          deaths: newDeaths,
          highestScore: newHighestScore,
          xp: newXp,
          level: newLevel,
          rating: newRating,
        },
      });

      // Check and unlock newly earned achievements
      const alreadyUnlocked = new Set(userRecord.achievements.map((a) => a.code));
      const newlyUnlocked: string[] = [];

      for (const ach of ACHIEVEMENTS) {
        if (
          !alreadyUnlocked.has(ach.code) &&
          ach.check({
            gamesPlayed: newGamesPlayed,
            wins: newWins,
            kills: newKills,
            highestScore: newHighestScore,
            rating: newRating,
          })
        ) {
          newlyUnlocked.push(ach.code);
        }
      }

      if (newlyUnlocked.length > 0) {
        await tx.userAchievement.createMany({
          data: newlyUnlocked.map((code) => ({
            userId: p.userId,
            code,
          })),
          skipDuplicates: true,
        });
      }

      unlockedAchievements[p.userId] = newlyUnlocked;
    }

    return { match, unlockedAchievements };
  });
}

export interface MatchHistoryOpponent {
  userId: string | null;
  username: string;
  avatarUrl: string;
  placement: number;
  result: 'WIN' | 'LOSS' | 'DRAW';
  kills: number;
  score: number;
}

export interface MatchHistoryEntry {
  matchId: string;
  gameMode: string;
  playedAt: string;
  durationSeconds: number;
  isDraw: boolean;
  result: 'WIN' | 'LOSS' | 'DRAW';
  placement: number;
  kills: number;
  score: number;
  opponents: MatchHistoryOpponent[];
}

export interface AchievementStatus {
  code: string;
  title: string;
  description: string;
  unlocked: boolean;
  unlockedAt: string | null;
}

/**
 * Retrieve recent match history for a player, including opponents, dates, and outcomes.
 */
export async function getUserMatchHistory(
  userId: string,
  limit = 20
): Promise<MatchHistoryEntry[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  const participations = await prisma.matchParticipant.findMany({
    where: { userId },
    orderBy: {
      match: { playedAt: 'desc' },
    },
    take: safeLimit,
    include: {
      match: {
        include: {
          participants: {
            include: {
              user: {
                select: {
                  id: true,
                  username: true,
                  avatarUrl: true,
                },
              },
            },
          },
        },
      },
    },
  });

  return participations.map((p) => {
    const opponents: MatchHistoryOpponent[] = p.match.participants
      .filter((other) => other.userId !== userId)
      .map((other) => ({
        userId: other.user?.id ?? null,
        username: other.user?.username ?? other.username,
        avatarUrl: other.user?.avatarUrl ?? '/uploads/default-avatar.svg',
        placement: other.placement,
        result: other.result,
        kills: other.kills,
        score: other.score,
      }));

    return {
      matchId: p.match.id,
      gameMode: p.match.gameMode,
      playedAt: p.match.playedAt.toISOString(),
      durationSeconds: p.match.durationSeconds,
      isDraw: p.match.isDraw,
      result: p.result,
      placement: p.placement,
      kills: p.kills,
      score: p.score,
      opponents,
    };
  });
}

/**
 * Retrieve all available achievements along with unlock status for a player.
 */
export async function getUserAchievements(userId: string): Promise<AchievementStatus[]> {
  const unlockedRows = await prisma.userAchievement.findMany({
    where: { userId },
    select: { code: true, unlockedAt: true },
  });

  const unlockedMap = new Map(
    unlockedRows.map((row) => [row.code, row.unlockedAt.toISOString()])
  );

  return ACHIEVEMENTS.map((def) => ({
    code: def.code,
    title: def.title,
    description: def.description,
    unlocked: unlockedMap.has(def.code),
    unlockedAt: unlockedMap.get(def.code) ?? null,
  }));
}
