import type { Socket } from 'socket.io';
import { prisma } from '../db.js';
import { verifyToken } from '../utils/jwt.js';

export interface SocketUser {
  userId: string;
  username: string;
}

function extractToken(socket: Socket): string | null {
  const raw = socket.handshake.auth?.token ?? socket.handshake.headers.authorization;
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (trimmed.startsWith('Bearer ')) {
    return trimmed.slice(7).trim() || null;
  }
  return trimmed || null;
}

/**
 * Returns the authenticated player attached to a socket, or null.
 */
export function getSocketUser(socket: Socket): SocketUser | null {
  return (socket.data as { user?: SocketUser }).user ?? null;
}

/**
 * Authenticates Socket.IO connections with a valid JWT and stores { userId, username } on socket.data.user.
 */
export async function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void,
  isValidBotToken?: (token: string) => boolean
): Promise<void> {
  const botToken = socket.handshake.auth?.botToken;
  if (typeof botToken === 'string' && isValidBotToken?.(botToken)) {
    socket.data.isBot = true;
    return next();
  }

  const token = extractToken(socket);
  if (!token) return next(new Error('AUTH_NO_TOKEN'));

  const decoded = verifyToken(token);
  if (!decoded) return next(new Error('AUTH_TOKEN_INVALID'));

  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, username: true },
    });
    if (!user) return next(new Error('AUTH_ACCOUNT_DELETED'));

    socket.data.user = { userId: user.id, username: user.username };
    next();
  } catch (error) {
    console.error('[SocketAuth] Database verification failed:', error);
    next(new Error('AUTH_FAILED'));
  }
}
