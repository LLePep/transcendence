import { Prisma, type UserStatus } from '@prisma/client';
import type { Server, Socket } from 'socket.io';
import { prisma } from '../db.js';
import { getSocketUser } from './socketAuth.js';

export interface FriendStatusPayload {
  userId: string;
  username: string;
  status: UserStatus;
}

// Tracks every active Socket.IO connection per user (supports multiple open browser tabs)
const socketsByUser = new Map<string, Set<string>>();

/**
 * Returns the personal Socket.IO room name for a user (used for direct notifications across all tabs).
 */
export function userRoom(userId: string): string {
  return `user:${userId}`;
}

/**
 * Returns true if the player currently has at least one active Socket.IO connection.
 */
export function isUserConnected(userId: string): boolean {
  const sockets = socketsByUser.get(userId);
  return Boolean(sockets && sockets.size > 0);
}

/**
 * Loads the IDs of all accepted friends for a player.
 */
async function getAcceptedFriendIds(userId: string): Promise<string[]> {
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

  return friendships.map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId));
}

/**
 * Updates a player's status in PostgreSQL and broadcasts the change only to connected accepted friends.
 */
export async function setUserStatus(
  io: Server,
  userId: string,
  status: UserStatus
): Promise<void> {
  if (status === 'OFFLINE' && isUserConnected(userId)) {
    return;
  }
  if (status !== 'OFFLINE' && !isUserConnected(userId)) {
    return;
  }

  try {
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { status },
      select: { id: true, username: true, status: true },
    });

    // Guard against rapid connect/disconnect while the DB write was in flight
    if (status === 'OFFLINE' && isUserConnected(userId)) {
      return;
    }
    if (status !== 'OFFLINE' && !isUserConnected(userId)) {
      return;
    }

    const friendIds = await getAcceptedFriendIds(userId);
    const payload: FriendStatusPayload = {
      userId: updatedUser.id,
      username: updatedUser.username,
      status: updatedUser.status,
    };

    for (const friendId of friendIds) {
      if (isUserConnected(friendId)) {
        io.to(userRoom(friendId)).emit('friend:status', payload);
      }
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return; // Account was deleted
    }
    console.error(`[Presence] Failed to update status for user ${userId}:`, error);
  }
}

/**
 * Registers a newly authenticated socket in its personal room and marks the user ONLINE
 * if this is their first active tab.
 */
export async function handlePresenceConnect(io: Server, socket: Socket): Promise<void> {
  const user = getSocketUser(socket);
  if (!user) {
    return;
  }

  let userSockets = socketsByUser.get(user.userId);
  const isFirstSocket = !userSockets || userSockets.size === 0;
  if (!userSockets) {
    userSockets = new Set<string>();
    socketsByUser.set(user.userId, userSockets);
  }
  userSockets.add(socket.id);

  await socket.join(userRoom(user.userId));

  if (isFirstSocket) {
    await setUserStatus(io, user.userId, 'ONLINE');
  }
}

/**
 * Unregisters a disconnected socket and marks the user OFFLINE only when their last tab closes.
 */
export async function handlePresenceDisconnect(io: Server, socket: Socket): Promise<void> {
  const user = getSocketUser(socket);
  if (!user) {
    return;
  }

  const userSockets = socketsByUser.get(user.userId);
  if (!userSockets) {
    return;
  }

  userSockets.delete(socket.id);
  if (userSockets.size > 0) {
    return;
  }

  socketsByUser.delete(user.userId);
  await setUserStatus(io, user.userId, 'OFFLINE');
}
