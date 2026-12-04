import type { Socket } from 'socket.io';
import { prisma } from '../db.js';
import { verifyToken } from '../utils/jwt.js';

export interface SocketUser {
  userId: string;
  username: string;
}

function parseBearerOrRawToken(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('Bearer ')) {
    const token = trimmed.slice(7).trim();
    return token || null;
  }
  return trimmed;
}

/**
 * Extracts the JWT from Socket.IO handshake auth or Authorization header.
 */
function extractSocketToken(socket: Socket): string | null {
  const authToken = parseBearerOrRawToken(socket.handshake.auth?.token);
  if (authToken) {
    return authToken;
  }
  return parseBearerOrRawToken(socket.handshake.headers.authorization);
}

/**
 * Returns the authenticated user attached to a socket, or null if missing.
 */
export function getSocketUser(socket: Socket): SocketUser | null {
  const data = socket.data as { user?: SocketUser } | undefined;
  return data?.user ?? null;
}

/**
 * Socket.IO middleware: rejects unauthenticated connections before they enter io.on('connection'),
 * verifies the JWT (rejecting temporary 2FA tokens), confirms the user exists in DB,
 * and attaches { userId, username } to socket.data.user.
 */
export async function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void
): Promise<void> {
  const token = extractSocketToken(socket);
  if (!token) {
    next(new Error('AUTH_NO_TOKEN'));
    return;
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    next(new Error('AUTH_TOKEN_INVALID'));
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, username: true },
    });

    if (!user) {
      next(new Error('AUTH_ACCOUNT_DELETED'));
      return;
    }

    (socket.data as { user?: SocketUser }).user = {
      userId: user.id,
      username: user.username,
    };
    next();
  } catch (error) {
    console.error('[SocketAuth] Failed to verify user in database:', error);
    next(new Error('AUTH_FAILED'));
  }
}
