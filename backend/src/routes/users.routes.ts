import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { comparePassword } from '../utils/password.js';
import { isRateLimited, recordAttempt, clearAttempts } from '../utils/rateLimit.js';
import { verifyTwoFactorAttempt } from '../utils/twoFactor.js';
import { getUserMatchHistory, getUserAchievements } from '../services/matchStats.service.js';
import {
  broadcastPresenceToFriends,
  emitToUser,
  markUserOfflineImmediately,
} from '../services/presence.service.js';

export const usersRouter = Router();

// Ensure upload directory exists
const uploadDir = path.resolve(process.cwd(), 'uploads/avatars');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure Multer storage for avatar image uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req: AuthenticatedRequest, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `avatar-${req.user?.userId || 'unknown'}-${Date.now()}${ext}`;
    cb(null, uniqueName);
  }
});

// Filter allowed raster image types (disallow SVG to prevent stored XSS)
const fileFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedMimeTypes.includes(file.mimetype) && allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file format. Only JPEG, PNG, WEBP, and GIF images are allowed.'));
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024 }, // Max file size: 3MB
  fileFilter
});

// Profile update validation schema
const updateProfileSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters long')
    .max(20, 'Username cannot exceed 20 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain alphanumeric characters, hyphens, and underscores')
    .optional(),
  bio: z.string().max(160, 'Bio cannot exceed 160 characters').optional()
});

/**
 * Route: GET /api/users/me
 * Description: Get current authenticated player profile with stats
 */
usersRouter.get('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        username: true,
        email: true,
        avatarUrl: true,
        bio: true,
        status: true,
        emailVerified: true,
        twoFactorEnabled: true,
        twoFactorMethod: true,
        createdAt: true,
        stats: true,
        passwordHash: true
      }
    });

    if (!user) {
      res.status(401).json({ error: 'Account no longer exists.', code: 'AUTH_ACCOUNT_DELETED' });
      return;
    }

    // Auto-update user status to ONLINE if they were marked OFFLINE
    if (user.status === 'OFFLINE') {
      await prisma.user.update({
        where: { id: user.id },
        data: { status: 'ONLINE' },
      });
      user.status = 'ONLINE';
      await broadcastPresenceToFriends(user.id, 'ONLINE');
    }

    const { passwordHash, ...safeUser } = user;
    res.status(200).json({
      ...safeUser,
      hasPassword: Boolean(passwordHash),
    });
  } catch (error) {
    console.error('[Users Error] GET /me:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: PATCH /api/users/me
 * Description: Update current player profile (username, bio)
 */
usersRouter.patch('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parseResult = updateProfileSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.errors[0].message,
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const { username, bio } = parseResult.data;

    // Check if new username is already taken by another player (case-insensitive)
    if (username) {
      const existingUser = await prisma.user.findFirst({
        where: {
          username: { equals: username, mode: 'insensitive' },
          NOT: { id: req.user!.userId }
        }
      });

      if (existingUser) {
        res.status(400).json({ error: 'This username is already in use.', code: 'USERNAME_TAKEN' });
        return;
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user!.userId },
      data: {
        ...(username ? { username } : {}),
        ...(bio !== undefined ? { bio } : {})
      },
      select: {
        id: true,
        username: true,
        email: true,
        avatarUrl: true,
        bio: true,
        status: true,
        updatedAt: true
      }
    });

    res.status(200).json({
      message: 'Profile updated successfully!',
      user: updatedUser
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') {
        res.status(401).json({ error: 'Account no longer exists.', code: 'AUTH_ACCOUNT_DELETED' });
        return;
      }
      if (error.code === 'P2002') {
        res.status(400).json({ error: 'This username is already in use.', code: 'USERNAME_TAKEN' });
        return;
      }
    }
    console.error('[Users Error] PATCH /me:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/users/me/avatar
 * Description: Upload a new profile avatar image
 */
usersRouter.post(
  '/me/avatar',
  authenticateToken,
  upload.single('avatar'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select an image file to upload.', code: 'AVATAR_FILE_REQUIRED' });
        return;
      }

      // Public URL path served by Nginx / Express
      const avatarUrl = `/uploads/avatars/${req.file.filename}`;

      const updatedUser = await prisma.user.update({
        where: { id: req.user!.userId },
        data: { avatarUrl },
        select: {
          id: true,
          username: true,
          avatarUrl: true
        }
      });

      res.status(200).json({
        message: 'Avatar uploaded successfully!',
        avatarUrl: updatedUser.avatarUrl
      });
    } catch (error) {
      if (req.file?.path) {
        fs.unlink(req.file.path, () => {});
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        res.status(401).json({ error: 'Account no longer exists.', code: 'AUTH_ACCOUNT_DELETED' });
        return;
      }
      console.error('[Users Error] POST /me/avatar:', error);
      const message = error instanceof Error ? error.message : 'An internal server error occurred.';
      res.status(500).json({ error: message, code: 'AVATAR_UPLOAD_FAILED' });
    }
  }
);

/**
 * Route: GET /api/users/leaderboard
 * Description: Get top players ranked by rating (ELO) using Prisma ORM
 */
usersRouter.get('/leaderboard', async (req: Request, res: Response): Promise<void> => {
  try {
    const requestedLimit = Number(req.query.limit) || 100;
    const limit = Math.min(Math.max(requestedLimit, 1), 100);

    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        status: true,
        stats: {
          select: {
            rating: true,
            wins: true,
            losses: true,
            gamesPlayed: true
          }
        }
      },
      orderBy: {
        stats: {
          rating: 'desc'
        }
      },
      take: limit
    });

    const leaderboard = users.map((u, index) => {
      const wins = u.stats?.wins ?? 0;
      const losses = u.stats?.losses ?? 0;
      const total = wins + losses;
      const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
      return {
        id: u.id,
        rank: index + 1,
        username: u.username,
        avatarUrl: u.avatarUrl,
        elo: u.stats?.rating ?? 1000,
        wins,
        losses,
        winRate,
        isOnline: u.status === 'ONLINE' || u.status === 'IN_GAME' || u.status === 'IN_LOBBY'
      };
    });

    res.status(200).json(leaderboard);
  } catch (error) {
    console.error('[Users Error] GET /leaderboard:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/users/me/history
 * Description: Get match history for the authenticated player
 */
usersRouter.get('/me/history', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const limit = Number(req.query.limit) || 20;
    const history = await getUserMatchHistory(req.user!.userId, limit);
    res.status(200).json(history);
  } catch (error) {
    console.error('[Users Error] GET /me/history:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/users/me/achievements
 * Description: Get achievements and unlock progression for the authenticated player
 */
usersRouter.get('/me/achievements', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const achievements = await getUserAchievements(req.user!.userId);
    res.status(200).json(achievements);
  } catch (error) {
    console.error('[Users Error] GET /me/achievements:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/users/:id/history
 * Description: Get public match history for any player by ID
 */
usersRouter.get('/:id/history', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!exists) {
      res.status(404).json({ error: 'Player not found.', code: 'PLAYER_NOT_FOUND' });
      return;
    }

    const limit = Number(req.query.limit) || 20;
    const history = await getUserMatchHistory(id, limit);
    res.status(200).json(history);
  } catch (error) {
    console.error('[Users Error] GET /:id/history:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/users/:id/achievements
 * Description: Get public achievements for any player by ID
 */
usersRouter.get('/:id/achievements', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!exists) {
      res.status(404).json({ error: 'Player not found.', code: 'PLAYER_NOT_FOUND' });
      return;
    }

    const achievements = await getUserAchievements(id);
    res.status(200).json(achievements);
  } catch (error) {
    console.error('[Users Error] GET /:id/achievements:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/users/:id
 * Description: View public profile and career stats of any player by ID
 */
usersRouter.get('/:id', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        bio: true,
        status: true,
        createdAt: true,
        stats: true
      }
    });

    if (!user) {
      res.status(404).json({ error: 'Player not found.', code: 'PLAYER_NOT_FOUND' });
      return;
    }

    res.status(200).json(user);
  } catch (error) {
    console.error('[Users Error] GET /:id:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

const deleteCodeSchema = z.string().regex(/^\d{6}$/, '2FA code must be 6 digits.');
const deletePasswordSchema = z
  .string()
  .min(1, 'Current password is required.')
  .max(72, 'Password cannot exceed 72 characters');

/**
 * Route: DELETE /api/users/me
 * Description: Permanently delete the authenticated user's account (requires 2FA or password verification)
 */
usersRouter.delete('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        avatarUrl: true,
        passwordHash: true,
        twoFactorEnabled: true,
        twoFactorMethod: true,
        twoFactorSecret: true,
        twoFactorCodeHash: true,
        twoFactorCodeExpiry: true,
        twoFactorLastTotpStep: true,
      },
    });

    if (!user) {
      res.status(404).json({ error: 'Player not found.', code: 'PLAYER_NOT_FOUND' });
      return;
    }

    if (user.twoFactorEnabled && user.twoFactorMethod !== 'NONE') {
      const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      const parsedCode = deleteCodeSchema.safeParse(rawCode);
      if (!parsedCode.success) {
        res.status(400).json({
          error: parsedCode.error.errors[0].message,
          code: '2FA_CODE_FORMAT',
        });
        return;
      }
      const check = await verifyTwoFactorAttempt(user, parsedCode.data);
      if (!check.valid) {
        res.status(check.status).json({
          error: check.error || 'Valid 2FA code required to delete account.',
          code: check.code || '2FA_CODE_INVALID',
        });
        return;
      }
    } else if (user.passwordHash) {
      const rawPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const parsedPw = deletePasswordSchema.safeParse(rawPassword);
      if (!parsedPw.success) {
        res.status(400).json({
          error: parsedPw.error.errors[0].message,
          code: rawPassword ? 'PASSWORD_TOO_LONG' : 'CURRENT_PASSWORD_REQUIRED',
        });
        return;
      }

      const pwLockKey = `delete-pw:${userId}`;
      if (isRateLimited(pwLockKey, 5)) {
        res.status(429).json({
          error: 'Too many failed password attempts. Please try again later.',
          code: 'TOO_MANY_ATTEMPTS',
        });
        return;
      }

      const validPassword = await comparePassword(parsedPw.data, user.passwordHash);
      if (!validPassword) {
        recordAttempt(pwLockKey, 5, 15 * 60 * 1000);
        res.status(401).json({
          error: 'Current password is incorrect.',
          code: 'INVALID_CURRENT_PASSWORD',
        });
        return;
      }
      clearAttempts(pwLockKey);
    }

    const relatedFriendships = await prisma.friendship.findMany({
      where: {
        status: { in: ['ACCEPTED', 'PENDING'] },
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      select: {
        requesterId: true,
        addresseeId: true,
      },
    });

    await markUserOfflineImmediately(userId);

    await prisma.$transaction(async (tx) => {
      await tx.matchParticipant.updateMany({
        where: { userId },
        data: { username: 'Joueur supprimé' },
      });
      await tx.user.deleteMany({ where: { id: userId } });
    });

    for (const rel of relatedFriendships) {
      const otherUserId = rel.requesterId === userId ? rel.addresseeId : rel.requesterId;
      emitToUser(otherUserId, 'notifications:refresh', { reason: 'account_deleted' });
    }

    // Remove custom uploaded avatar if present
    if (user.avatarUrl && user.avatarUrl.startsWith('/uploads/avatars/')) {
      const avatarPath = path.resolve(uploadDir, path.basename(user.avatarUrl));
      fs.unlink(avatarPath, () => {});
    }

    res.status(200).json({ message: 'Account deleted successfully.' });
  } catch (error) {
    console.error('[Users Error] DELETE /me:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});
