import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import { prisma } from './db.js';
import { authRouter } from './routes/auth.routes.js';
import { usersRouter } from './routes/users.routes.js';
import { friendsRouter } from './routes/friends.routes.js';

export const createApp = (): Application => {
  const app = express();
  app.set('trust proxy', 1);

  // Allow cross-origin requests with credentials (cookies / Authorization header)
  app.use(cors({
    origin: true,
    credentials: true
  }));

  // Parse incoming JSON and URL-encoded request bodies
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Serve uploaded files (avatars) as static files under /uploads
  const uploadsPath = path.resolve(process.cwd(), 'uploads');
  app.use('/uploads', express.static(uploadsPath));

  // Health check endpoint (compatible with both { ok: true } and { status: 'ok' })
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      status: 'ok',
      service: 'transcendence-backend',
      timestamp: new Date().toISOString()
    });
  });

  // Platform statistics endpoint (players count, total matches played, ongoing matches, latency)
  app.get('/api/stats', async (_req: Request, res: Response) => {
    try {
      const startTime = Date.now();
      const [totalPlayers, inGameUsers, totalMatches] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { status: 'IN_GAME' } }),
        prisma.match.count(),
      ]);
      const ongoingMatches = Math.floor(inGameUsers / 2);
      const dbLatencyMs = Date.now() - startTime;

      res.json({
        activePlayersCount: totalPlayers,
        matchesPlayedTotal: totalMatches,
        ongoingMatches,
        serverLatencyMs: Math.max(dbLatencyMs, 1),
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('[Stats Error]', error);
      res.status(500).json({ error: 'Failed to retrieve stats.', code: 'STATS_FETCH_FAILED' });
    }
  });

  // Authentication routes (/api/auth/register, /api/auth/login)
  app.use('/api/auth', authRouter);

  // User profile & avatar management routes (/api/users/me, /api/users/:id)
  app.use('/api/users', usersRouter);

  // Friendship management routes (/api/friends, /api/friends/request, etc.)
  app.use('/api/friends', friendsRouter);

  // Centralized error handler (catches Multer upload errors cleanly as JSON)
  app.use((err: Error & { code?: string }, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Express Error]', err);
    const message = typeof err?.message === 'string' ? err.message : '';
    if (err?.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: message || 'File too large.', code: 'AVATAR_FILE_TOO_LARGE' });
      return;
    }
    if (message.includes('Invalid file format')) {
      res.status(400).json({ error: message, code: 'AVATAR_INVALID_FORMAT' });
      return;
    }
    res.status(400).json({ error: message || 'Bad request.', code: 'BAD_REQUEST' });
  });

  return app;
};
