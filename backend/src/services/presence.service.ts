import type { Namespace, Server } from 'socket.io';
import type { UserStatus } from '@prisma/client';
import { prisma } from '../db.js';
import { verifyToken } from '../utils/jwt.js';

const OFFLINE_GRACE_MS = 1500;

let presenceNs: Namespace | null = null;
const userSockets = new Map<string, Set<string>>();
const disconnectTimers = new Map<string, NodeJS.Timeout>();

/**
 * Notify all currently connected accepted friends about a user's presence status change.
 */
export async function broadcastPresenceToFriends(
  userId: string,
  status: UserStatus
): Promise<void> {
  if (!presenceNs) return;

  try {
    const friendships = await prisma.friendship.findMany({
      where: {
        status: 'ACCEPTED',
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      select: {
        requesterId: true,
        addresseeId: true,
      },
    });

    for (const f of friendships) {
      const friendId = f.requesterId === userId ? f.addresseeId : f.requesterId;
      if (userSockets.has(friendId)) {
        presenceNs.to(`user:${friendId}`).emit('presence:update', { userId, status });
      }
    }
  } catch (error) {
    console.error('[Presence] Failed to broadcast presence update:', error);
  }
}

/**
 * Set a user's status to ONLINE in DB (unless already IN_GAME) and notify friends.
 */
async function markUserOnline(userId: string, isFirstSocket: boolean): Promise<void> {
  try {
    if (!userSockets.has(userId)) return;

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { status: true },
    });
    if (!existing || !userSockets.has(userId)) return;

    if (existing.status === 'OFFLINE') {
      await prisma.user.update({
        where: { id: userId },
        data: { status: 'ONLINE' },
      });
      if (!userSockets.has(userId)) {
        // User disconnected or logged out while DB update was in flight
        if (!disconnectTimers.has(userId)) {
          await setUserOfflineInDb(userId);
        }
        return;
      }
      await broadcastPresenceToFriends(userId, 'ONLINE');
    } else if (isFirstSocket && userSockets.has(userId)) {
      // Login / /users/me may set ONLINE before the socket connects; still notify friends live.
      await broadcastPresenceToFriends(userId, existing.status);
    }
  } catch (error) {
    console.error('[Presence] Failed to mark user online:', error);
  }
}

/**
 * Set a user's status to OFFLINE in DB and notify friends.
 */
async function setUserOfflineInDb(userId: string): Promise<void> {
  try {
    if (userSockets.has(userId)) return;

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { status: true },
    });
    if (!existing || userSockets.has(userId)) return;

    if (existing.status !== 'OFFLINE') {
      await prisma.user.update({
        where: { id: userId },
        data: { status: 'OFFLINE' },
      });
      if (!userSockets.has(userId)) {
        await broadcastPresenceToFriends(userId, 'OFFLINE');
      }
    }
  } catch (error) {
    console.error('[Presence] Failed to mark user offline:', error);
  }
}

/**
 * Immediately mark a user offline and close all of their active presence sockets (e.g. on explicit logout).
 */
export async function markUserOfflineImmediately(userId: string): Promise<void> {
  const pending = disconnectTimers.get(userId);
  if (pending) {
    clearTimeout(pending);
    disconnectTimers.delete(userId);
  }

  userSockets.delete(userId);
  if (presenceNs) {
    presenceNs.in(`user:${userId}`).disconnectSockets(true);
  }

  await setUserOfflineInDb(userId);
}

/**
 * True if the user has at least one tab open on the site.
 */
export function isUserOnline(userId: string): boolean {
  return userSockets.has(userId);
}

/**
 * Emit a real-time event to a specific user's connected presence sockets.
 */
export function emitToUser(userId: string, event: string, payload: unknown): void {
  if (!presenceNs || !userSockets.has(userId)) return;
  presenceNs.to(`user:${userId}`).emit(event, payload);
}

/**
 * Reset all users to OFFLINE on server startup or graceful shutdown so stale statuses never persist.
 */
export async function resetAllUsersOffline(): Promise<void> {
  try {
    await prisma.user.updateMany({
      where: { status: { not: 'OFFLINE' } },
      data: { status: 'OFFLINE' },
    });
  } catch (error) {
    console.error('[Presence] Failed to reset users offline:', error);
  }
}

/**
 * Initialize the authenticated Socket.IO /presence namespace.
 * Tracks active browser tabs/connections and marks users OFFLINE when all connections close or drop.
 */
export function initPresence(io: Server): void {
  presenceNs = io.of('/presence');

  presenceNs.use(async (socket, next) => {
    const rawToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : null;
    if (!rawToken) {
      next(new Error('AUTH_NO_TOKEN'));
      return;
    }

    const decoded = verifyToken(rawToken);
    if (!decoded) {
      next(new Error('AUTH_TOKEN_INVALID'));
      return;
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true },
      });
      if (!user) {
        next(new Error('AUTH_ACCOUNT_DELETED'));
        return;
      }
      socket.data.userId = decoded.userId;
      next();
    } catch {
      next(new Error('INTERNAL_SERVER_ERROR'));
    }
  });

  presenceNs.on('connection', async (socket) => {
    if (socket.disconnected) return;

    const userId = socket.data.userId as string;

    const pendingTimer = disconnectTimers.get(userId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      disconnectTimers.delete(userId);
    }

    let sockets = userSockets.get(userId);
    const isFirstSocket = !sockets || sockets.size === 0;
    if (!sockets) {
      sockets = new Set<string>();
      userSockets.set(userId, sockets);
    }
    sockets.add(socket.id);

    // Register disconnect before any await so fast disconnects cannot leak userSockets entries.
    socket.on('disconnect', () => {
      const active = userSockets.get(userId);
      if (!active || !active.has(socket.id)) return;

      active.delete(socket.id);
      if (active.size > 0) {
        return;
      }

      userSockets.delete(userId);

      // Brief grace period prevents flickering during a quick page reload (F5),
      // while promptly marking the player OFFLINE when closing the page/browser or losing connection.
      const timer = setTimeout(() => {
        disconnectTimers.delete(userId);
        if (!userSockets.has(userId)) {
          void setUserOfflineInDb(userId);
        }
      }, OFFLINE_GRACE_MS);

      disconnectTimers.set(userId, timer);
    });

    await socket.join(`user:${userId}`);
    if (socket.disconnected || !userSockets.get(userId)?.has(socket.id)) {
      return;
    }

    await markUserOnline(userId, isFirstSocket);
  });
}
