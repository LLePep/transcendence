import 'dotenv/config';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { registerChat } from './chat/chat.socket.js';
import { createApp } from './app.js';
import { prisma } from './db.js';
import { TICK_RATE } from './shared/constants.js';
import { MatchManager } from './game/manager.js';
import { registerGameHandlers } from './game/handlers.js';
import { initPresence, resetAllUsersOffline } from './services/presence.service.js';

const PORT = Number(process.env.BACKEND_PORT || process.env.PORT) || 3000;

// --- Express: REST API routes (/api/health, /api/auth, /api/users, /api/friends) ---
const app = createApp();

// Express and Socket.IO share the same HTTP server (port 3000)
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: true,
    credentials: true
  },
  path: '/socket.io/',
  pingInterval: 15000,
  pingTimeout: 10000,
});

// Chat lives in its own namespace /chat
registerChat(io);

initPresence(io);

// --- Game: queue, matches and the authoritative tick loop ---
const manager = new MatchManager(io);
io.on('connection', (socket) => registerGameHandlers(socket, manager));

// --- Game Loop: TICK_RATE ticks per second ---
setInterval(() => manager.tick(), 1000 / TICK_RATE);

// --- Startup & Database Connection ---
async function main() {
  try {
    await prisma.$connect();
    console.log('[Database] Connected to PostgreSQL via Prisma ORM.');
    await resetAllUsersOffline();

    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`[Server] Backend listening on port ${PORT}`);
    });
  } catch (error) {
    console.error('[Server] Failed to start:', error);
    process.exit(1);
  }
}

main();

// Graceful shutdown
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, async () => {
    console.log(`[Server] ${signal} received, shutting down gracefully...`);
    await resetAllUsersOffline();
    await prisma.$disconnect();
    io.close(() => process.exit(0));
  });
}
