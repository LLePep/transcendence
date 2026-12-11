import { Router, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { emitToUser } from '../services/presence.service.js';

export const friendsRouter = Router();

// Validation schema for sending a friend request
const sendRequestSchema = z.object({
  targetUsername: z.string().trim().min(1, 'Target username is required')
});

// Validation schema for blocking a player (by ID or username)
const blockUserSchema = z
  .object({
    targetUserId: z.string().min(1).optional(),
    targetUsername: z.string().trim().min(1).optional(),
  })
  .refine((data) => Boolean(data.targetUserId || data.targetUsername), {
    message: 'Target player is required',
  });

/**
 * Route: GET /api/friends
 * Description: List all accepted friends for the authenticated player,
 * including their avatar and live online status (OFFLINE, ONLINE, IN_GAME).
 */
friendsRouter.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const currentUserId = req.user!.userId;

    // A friendship can be accepted where current user is either requester or addressee
    const friendships = await prisma.friendship.findMany({
      where: {
        status: 'ACCEPTED',
        OR: [
          { requesterId: currentUserId },
          { addresseeId: currentUserId }
        ]
      },
      orderBy: {
        updatedAt: 'desc'
      },
      include: {
        requester: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            status: true,
            stats: {
              select: {
                rating: true,
                wins: true
              }
            }
          }
        },
        addressee: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            status: true,
            stats: {
              select: {
                rating: true,
                wins: true
              }
            }
          }
        }
      }
    });

    // Map friendships to return the other user's profile
    const friends = friendships.map((f) => {
      const friendData = f.requesterId === currentUserId ? f.addressee : f.requester;
      return {
        friendshipId: f.id,
        ...friendData,
        friendsSince: f.updatedAt
      };
    });

    res.status(200).json(friends);
  } catch (error) {
    console.error('[Friends Error] GET /:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/friends/online
 * Description: Get only online accepted friends for the authenticated player using Prisma ORM
 */
friendsRouter.get('/online', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const currentUserId = req.user!.userId;

    const friendships = await prisma.friendship.findMany({
      where: {
        status: 'ACCEPTED',
        OR: [
          {
            requesterId: currentUserId,
            addressee: {
              status: { not: 'OFFLINE' }
            }
          },
          {
            addresseeId: currentUserId,
            requester: {
              status: { not: 'OFFLINE' }
            }
          }
        ]
      },
      orderBy: {
        updatedAt: 'desc'
      },
      include: {
        requester: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            status: true,
            stats: {
              select: {
                rating: true,
                wins: true
              }
            }
          }
        },
        addressee: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            status: true,
            stats: {
              select: {
                rating: true,
                wins: true
              }
            }
          }
        }
      }
    });

    const onlineFriends = friendships.map((f) => {
      const friendData = f.requesterId === currentUserId ? f.addressee : f.requester;
      const statusMap: Record<string, 'online' | 'in_game' | 'offline'> = {
        ONLINE: 'online',
        IN_GAME: 'in_game',
        IN_LOBBY: 'online',
        OFFLINE: 'offline'
      };
      return {
        id: friendData.id,
        username: friendData.username,
        avatarUrl: friendData.avatarUrl,
        status: statusMap[friendData.status] || 'online',
        currentActivity: friendData.status === 'IN_GAME' ? 'En partie' : 'En ligne',
        elo: friendData.stats?.rating ?? 1000
      };
    });

    res.status(200).json(onlineFriends);
  } catch (error) {
    console.error('[Friends Error] GET /online:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/friends/requests
 * Description: List pending incoming and outgoing friend requests
 */
friendsRouter.get('/requests', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const currentUserId = req.user!.userId;

    // Incoming requests (waiting for my approval)
    const incoming = await prisma.friendship.findMany({
      where: {
        addresseeId: currentUserId,
        status: 'PENDING'
      },
      orderBy: {
        createdAt: 'desc'
      },
      include: {
        requester: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            status: true
          }
        }
      }
    });

    // Outgoing requests (sent by me, waiting for their approval)
    const outgoing = await prisma.friendship.findMany({
      where: {
        requesterId: currentUserId,
        status: 'PENDING'
      },
      orderBy: {
        createdAt: 'desc'
      },
      include: {
        addressee: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            status: true
          }
        }
      }
    });

    res.status(200).json({
      incoming: incoming.map((item) => ({
        requestId: item.id,
        createdAt: item.createdAt,
        user: item.requester
      })),
      outgoing: outgoing.map((item) => ({
        requestId: item.id,
        createdAt: item.createdAt,
        user: item.addressee
      }))
    });
  } catch (error) {
    console.error('[Friends Error] GET /requests:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/friends/request
 * Description: Send a friend request to another player by username
 */
friendsRouter.post('/request', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parseResult = sendRequestSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.errors[0].message,
        code: 'FRIEND_USERNAME_REQUIRED',
      });
      return;
    }

    const currentUserId = req.user!.userId;
    const { targetUsername } = parseResult.data;

    // Find target player by username (case-insensitive)
    const targetUser = await prisma.user.findFirst({
      where: {
        username: { equals: targetUsername, mode: 'insensitive' },
      },
    });

    if (!targetUser) {
      res.status(404).json({ error: 'Player not found.', code: 'FRIEND_USER_NOT_FOUND' });
      return;
    }

    // Prevent adding yourself
    if (targetUser.id === currentUserId) {
      res.status(400).json({ error: 'You cannot send a friend request to yourself.', code: 'FRIEND_SELF_REQUEST' });
      return;
    }

    // Check for any BLOCKED relationship in either direction first
    const blockedRelations = await prisma.friendship.findMany({
      where: {
        status: 'BLOCKED',
        OR: [
          { requesterId: currentUserId, addresseeId: targetUser.id },
          { requesterId: targetUser.id, addresseeId: currentUserId },
        ],
      },
    });

    if (blockedRelations.length > 0) {
      const isBlockedBySelf = blockedRelations.some(
        (rel) => rel.requesterId === currentUserId
      );
      res.status(400).json({
        error: isBlockedBySelf
          ? 'You have blocked this player.'
          : 'Unable to send friend request.',
        code: isBlockedBySelf ? 'FRIEND_BLOCKED_BY_SELF' : 'FRIEND_BLOCKED',
      });
      return;
    }

    // Check for existing relationship in either direction
    const existing = await prisma.friendship.findFirst({
      where: {
        OR: [
          { requesterId: currentUserId, addresseeId: targetUser.id },
          { requesterId: targetUser.id, addresseeId: currentUserId }
        ]
      }
    });

    if (existing) {
      if (existing.status === 'ACCEPTED') {
        res.status(400).json({ error: 'You are already friends with this player.', code: 'FRIEND_ALREADY_FRIENDS' });
        return;
      }
      if (existing.status === 'PENDING') {
        if (existing.requesterId === currentUserId) {
          res.status(400).json({ error: 'You have already sent a friend request to this player.', code: 'FRIEND_REQUEST_ALREADY_SENT' });
          return;
        } else {
          // If the other player already sent a request to me, automatically accept it
          const updated = await prisma.friendship.update({
            where: { id: existing.id },
            data: { status: 'ACCEPTED' }
          });
          emitToUser(targetUser.id, 'notifications:refresh', { reason: 'mutual_accepted' });
          emitToUser(currentUserId, 'notifications:refresh', { reason: 'mutual_accepted' });
          res.status(200).json({
            message: 'Mutual friend request detected! You are now friends.',
            code: 'FRIEND_MUTUAL_ACCEPTED',
            mutualAccepted: true,
            friendship: updated
          });
          return;
        }
      }
      if (existing.status === 'BLOCKED') {
        res.status(400).json({ error: 'Unable to send friend request.', code: 'FRIEND_BLOCKED' });
        return;
      }
      if (existing.status === 'DECLINED') {
        const reopened = await prisma.friendship.update({
          where: { id: existing.id },
          data: {
            requesterId: currentUserId,
            addresseeId: targetUser.id,
            status: 'PENDING'
          },
          include: {
            requester: {
              select: { id: true, username: true, avatarUrl: true, status: true },
            },
          },
        });
        emitToUser(targetUser.id, 'friend:request_received', {
          requestId: reopened.id,
          createdAt: reopened.updatedAt,
          user: reopened.requester,
        });
        emitToUser(targetUser.id, 'notifications:refresh', { reason: 'request_received' });
        emitToUser(currentUserId, 'notifications:refresh', { reason: 'request_sent' });
        res.status(201).json({
          message: 'Friend request sent successfully!',
          code: 'FRIEND_REQUEST_SENT',
          friendship: reopened
        });
        return;
      }
    }

    // Create new pending friendship
    const newFriendship = await prisma.friendship.create({
      data: {
        requesterId: currentUserId,
        addresseeId: targetUser.id,
        status: 'PENDING'
      },
      include: {
        requester: {
          select: { id: true, username: true, avatarUrl: true, status: true },
        },
      },
    });

    emitToUser(targetUser.id, 'friend:request_received', {
      requestId: newFriendship.id,
      createdAt: newFriendship.createdAt,
      user: newFriendship.requester,
    });
    emitToUser(targetUser.id, 'notifications:refresh', { reason: 'request_received' });
    emitToUser(currentUserId, 'notifications:refresh', { reason: 'request_sent' });

    res.status(201).json({
      message: 'Friend request sent successfully!',
      code: 'FRIEND_REQUEST_SENT',
      friendship: newFriendship
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        res.status(409).json({ error: 'You have already sent a friend request to this player.', code: 'FRIEND_REQUEST_ALREADY_SENT' });
        return;
      }
      if (error.code === 'P2003') {
        res.status(404).json({ error: 'Player no longer exists.', code: 'FRIEND_USER_NOT_FOUND' });
        return;
      }
    }
    console.error('[Friends Error] POST /request:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/friends/:id/accept
 * Description: Accept an incoming friend request
 */
friendsRouter.post('/:id/accept', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const currentUserId = req.user!.userId;
    const id = String(req.params.id);

    const friendship = await prisma.friendship.findUnique({
      where: { id }
    });

    if (!friendship || friendship.addresseeId !== currentUserId) {
      res.status(404).json({ error: 'Friend request not found or unauthorized.', code: 'FRIEND_REQUEST_NOT_FOUND' });
      return;
    }

    if (friendship.status === 'ACCEPTED') {
      res.status(400).json({ error: 'This friend request has already been accepted.', code: 'FRIEND_ALREADY_ACCEPTED' });
      return;
    }

    if (friendship.status !== 'PENDING') {
      res.status(400).json({ error: 'This friend request is no longer pending.', code: 'FRIEND_INVALID_STATUS' });
      return;
    }

    const updated = await prisma.friendship.update({
      where: { id },
      data: { status: 'ACCEPTED' }
    });

    emitToUser(friendship.requesterId, 'notifications:refresh', { reason: 'request_accepted' });
    emitToUser(currentUserId, 'notifications:refresh', { reason: 'request_accepted' });

    res.status(200).json({
      message: 'Friend request accepted!',
      code: 'FRIEND_REQUEST_ACCEPTED',
      friendship: updated
    });
  } catch (error) {
    console.error('[Friends Error] POST /:id/accept:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/friends/:id/decline
 * Description: Decline an incoming friend request or remove existing friend
 */
friendsRouter.post('/:id/decline', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const currentUserId = req.user!.userId;
    const id = String(req.params.id);

    const friendship = await prisma.friendship.findUnique({
      where: { id }
    });

    if (
      !friendship ||
      (friendship.requesterId !== currentUserId && friendship.addresseeId !== currentUserId)
    ) {
      res.status(404).json({ error: 'Friendship or request not found.', code: 'FRIEND_NOT_FOUND' });
      return;
    }

    if (friendship.status === 'BLOCKED') {
      res.status(403).json({ error: 'Unable to modify a blocked relationship.', code: 'FRIEND_BLOCKED' });
      return;
    }

    await prisma.friendship.delete({
      where: { id }
    });

    emitToUser(friendship.requesterId, 'notifications:refresh', { reason: 'relationship_removed' });
    emitToUser(friendship.addresseeId, 'notifications:refresh', { reason: 'relationship_removed' });

    res.status(200).json({
      message: 'Friend request declined or removed.',
      code: 'FRIEND_REMOVED',
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      res.status(404).json({ error: 'Friendship or request not found.', code: 'FRIEND_NOT_FOUND' });
      return;
    }
    console.error('[Friends Error] POST /:id/decline:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/friends/blocked
 * Description: List all players blocked by the authenticated user
 */
friendsRouter.get('/blocked', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const currentUserId = req.user!.userId;

    const blockedRows = await prisma.friendship.findMany({
      where: {
        requesterId: currentUserId,
        status: 'BLOCKED',
      },
      include: {
        addressee: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            status: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.status(200).json(
      blockedRows.map((row) => ({
        blockId: row.id,
        blockedAt: row.updatedAt,
        id: row.addressee.id,
        username: row.addressee.username,
        avatarUrl: row.addressee.avatarUrl,
        status: row.addressee.status,
      }))
    );
  } catch (error) {
    console.error('[Friends Error] GET /blocked:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/friends/block
 * Description: Block a player by ID or username (also removes any active friendship or pending request)
 */
friendsRouter.post('/block', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parseResult = blockUserSchema.safeParse(req.body ?? {});
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.errors[0].message,
        code: 'FRIEND_USERNAME_REQUIRED',
      });
      return;
    }

    const currentUserId = req.user!.userId;
    const { targetUserId, targetUsername } = parseResult.data;

    const targetUser = await prisma.user.findFirst({
      where: targetUserId
        ? { id: targetUserId }
        : { username: { equals: targetUsername!, mode: 'insensitive' } },
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        status: true,
      },
    });

    if (!targetUser) {
      res.status(404).json({ error: 'Player not found.', code: 'FRIEND_USER_NOT_FOUND' });
      return;
    }

    if (targetUser.id === currentUserId) {
      res.status(400).json({ error: 'You cannot block yourself.', code: 'FRIEND_SELF_BLOCK' });
      return;
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const existingDirect = await tx.friendship.findUnique({
        where: {
          requesterId_addresseeId: {
            requesterId: currentUserId,
            addresseeId: targetUser.id,
          },
        },
      });

      if (existingDirect?.status === 'BLOCKED') {
        return { alreadyBlocked: true as const };
      }

      // Remove any non-blocked relationship in either direction before creating the block
      await tx.friendship.deleteMany({
        where: {
          status: { not: 'BLOCKED' },
          OR: [
            { requesterId: currentUserId, addresseeId: targetUser.id },
            { requesterId: targetUser.id, addresseeId: currentUserId },
          ],
        },
      });

      const blocked = await tx.friendship.upsert({
        where: {
          requesterId_addresseeId: {
            requesterId: currentUserId,
            addresseeId: targetUser.id,
          },
        },
        create: {
          requesterId: currentUserId,
          addresseeId: targetUser.id,
          status: 'BLOCKED',
        },
        update: {
          status: 'BLOCKED',
        },
      });

      return { alreadyBlocked: false as const, blocked };
    });

    if (outcome.alreadyBlocked) {
      res.status(400).json({ error: 'This player is already blocked.', code: 'FRIEND_ALREADY_BLOCKED' });
      return;
    }

    emitToUser(targetUser.id, 'notifications:refresh', { reason: 'blocked' });
    emitToUser(currentUserId, 'notifications:refresh', { reason: 'blocked' });

    res.status(200).json({
      message: 'Player blocked.',
      code: 'USER_BLOCKED',
      blockedUser: {
        blockId: outcome.blocked.id,
        blockedAt: outcome.blocked.updatedAt,
        ...targetUser,
      },
    });
  } catch (error) {
    console.error('[Friends Error] POST /block:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/friends/:userId/unblock
 * Description: Unblock a player previously blocked by the authenticated user
 */
friendsRouter.post('/:userId/unblock', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const currentUserId = req.user!.userId;
    const targetUserId = String(req.params.userId);

    const deleted = await prisma.friendship.deleteMany({
      where: {
        requesterId: currentUserId,
        addresseeId: targetUserId,
        status: 'BLOCKED',
      },
    });

    if (deleted.count === 0) {
      res.status(404).json({ error: 'Blocked player not found.', code: 'FRIEND_BLOCK_NOT_FOUND' });
      return;
    }

    emitToUser(targetUserId, 'notifications:refresh', { reason: 'unblocked' });
    emitToUser(currentUserId, 'notifications:refresh', { reason: 'unblocked' });

    res.status(200).json({
      message: 'Player unblocked.',
      code: 'USER_UNBLOCKED',
    });
  } catch (error) {
    console.error('[Friends Error] POST /:userId/unblock:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});
