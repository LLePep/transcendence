import type { UserStatus } from '@prisma/client';
import { prisma } from '../db.js';
import type { MatchResult } from '../game/types.js';
import { recordMatchResult } from '../services/matchStats.service.js';
import { broadcastPresenceToFriends, emitToUser } from '../services/presence.service.js';

const savedMatchIds = new Set<string>();

/**
 * Updates a connected player's status (IN_LOBBY / IN_GAME / ONLINE) without overriding OFFLINE,
 * and broadcasts the live update to friends via /presence.
 */
export async function updatePlayerStatus(userId: string, status: UserStatus): Promise<void> {
  try {
    const updated = await prisma.user.updateMany({
      where: { id: userId, status: { notIn: ['OFFLINE', status] } },
      data: { status },
    });
    if (updated.count > 0) {
      await broadcastPresenceToFriends(userId, status);
    }
  } catch (error) {
    console.error(`[Rooms] Failed to update status for ${userId}:`, error);
  }
}

/**
 * Persists a finished match once in PostgreSQL (stats, ELO, XP, achievements),
 * notifies players of unlocked achievements, and restores ONLINE status if not busy.
 */
export async function finishMatchRoom(
  result: MatchResult,
  isUserBusy?: (userId: string) => boolean
): Promise<void> {
  if (savedMatchIds.has(result.matchId)) return;
  savedMatchIds.add(result.matchId);

  try {
    const { unlockedAchievements } = await recordMatchResult(result);
    for (const [userId, codes] of Object.entries(unlockedAchievements)) {
      if (codes.length > 0) {
        emitToUser(userId, 'achievements:unlocked', codes);
      }
    }
  } catch (error) {
    savedMatchIds.delete(result.matchId);
    console.error(`[Rooms] Failed to save match ${result.matchId}:`, error);
  } finally {
    for (const participant of result.participants) {
      if (participant.userId && !isUserBusy?.(participant.userId)) {
        await updatePlayerStatus(participant.userId, 'ONLINE');
      }
    }
  }
}
