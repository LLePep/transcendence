import type { Server, Socket } from 'socket.io';
import type { MatchResult } from '../game/types.js';
import { recordMatchResult } from '../services/matchStats.service.js';
import { getSocketUser } from './socketAuth.js';
import { isUserConnected, setUserStatus } from './presence.js';

// Maps userId -> active matchId so a reconnecting player can rejoin their match room
const activeMatchByUser = new Map<string, string>();

// Prevents saving the same finished match twice if finishMatchRoom is triggered more than once
const savedMatchIds = new Set<string>();

/**
 * Returns the Socket.IO room name for a given match.
 */
export function matchRoom(matchId: string): string {
  return `match:${matchId}`;
}

/**
 * Updates a player's status when entering or leaving the matchmaking queue.
 */
export async function setLobbyStatus(
  io: Server,
  userId: string,
  inLobby: boolean
): Promise<void> {
  await setUserStatus(io, userId, inLobby ? 'IN_LOBBY' : 'ONLINE');
}

/**
 * Places all match sockets into the match room, records active match membership,
 * and marks connected players as IN_GAME.
 */
export async function enterMatchRoom(
  io: Server,
  matchId: string,
  sockets: Socket[]
): Promise<void> {
  const room = matchRoom(matchId);

  for (const socket of sockets) {
    await socket.join(room);
    const user = getSocketUser(socket);
    if (user) {
      activeMatchByUser.set(user.userId, matchId);
      await setUserStatus(io, user.userId, 'IN_GAME');
    }
  }
}

/**
 * Re-attaches a reconnecting socket to its ongoing match room (if any) and restores IN_GAME status.
 * Returns the matchId if rejoined, or null otherwise.
 */
export async function reconnectSocketToMatch(io: Server, socket: Socket): Promise<string | null> {
  const user = getSocketUser(socket);
  if (!user) {
    return null;
  }

  const matchId = activeMatchByUser.get(user.userId);
  if (!matchId) {
    return null;
  }

  await socket.join(matchRoom(matchId));
  await setUserStatus(io, user.userId, 'IN_GAME');
  return matchId;
}

/**
 * Persists a finished match once in PostgreSQL (stats, ELO, XP, achievements),
 * notifies the match room, clears the room, and restores connected players to ONLINE.
 */
export async function finishMatchRoom(io: Server, result: MatchResult): Promise<void> {
  if (savedMatchIds.has(result.matchId)) {
    return;
  }
  savedMatchIds.add(result.matchId);

  const room = matchRoom(result.matchId);

  try {
    const { unlockedAchievements } = await recordMatchResult(result);

    io.to(room).emit('match:ended', {
      result,
      unlockedAchievements,
    });
  } catch (error) {
    savedMatchIds.delete(result.matchId);
    console.error(`[Rooms] Failed to save match ${result.matchId}:`, error);
  } finally {
    for (const participant of result.participants) {
      if (participant.userId) {
        if (activeMatchByUser.get(participant.userId) === result.matchId) {
          activeMatchByUser.delete(participant.userId);
        }
        if (isUserConnected(participant.userId)) {
          await setUserStatus(io, participant.userId, 'ONLINE');
        }
      }
    }

    io.in(room).socketsLeave(room);
  }
}
