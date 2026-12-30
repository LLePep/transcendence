import 'dotenv/config';
import {createServer} from 'node:http';
import {Server} from 'socket.io';
import {registerChat} from './chat/chat.socket.js';
import {createApp} from './app.js';
import {prisma} from './db.js';
import {TICK_RATE} from './shared/constants.js';
import {MatchManager} from './game/manager.js';
import {registerGameHandlers} from './game/handlers.js';
import {initPresence, resetAllUsersOffline} from './services/presence.service.js';
import {socketAuthMiddleware, getSocketUser} from './realtime/socketAuth.js';
import {finishMatchRoom, updatePlayerStatus} from './realtime/rooms.js';

const PORT = Number(process.env.BACKEND_PORT || process.env.PORT) || 3000;

// --- Express + Socket.IO on port 3000 ---
const app = createApp();
const httpServer = createServer(app);
const io = new Server(httpServer, {
    cors: {origin: true, credentials: true},
    path: '/socket.io/',
    pingInterval: 15000,
    pingTimeout: 10000,
});

// Chat lives in its own namespace /chat
registerChat(io);

// /presence namespace for live ONLINE/OFFLINE status & friend notifications
initPresence(io);

// Main "/" namespace: JWT authentication (plus one-time internal bot tokens) + authoritative MatchManager
const manager = new MatchManager(
    io,
    (result) => finishMatchRoom(result, (userId) => manager.isBusy(userId)),
    (socket) => {
        const user = getSocketUser(socket);
        if (user && !manager.isBusy(user.userId)) {
            void updatePlayerStatus(user.userId, 'ONLINE');
        }
    }
);
io.use((socket, next) =>
    socketAuthMiddleware(socket, next, (token) => manager.hasPendingBotToken(token))
);

io.on('connection', (socket) => {
    const user = getSocketUser(socket);
    let matchBeforeDisconnect: ReturnType<typeof manager.matchOf>;
    let matchBeforeLeave: ReturnType<typeof manager.matchOf>;

    // Capture match before MatchManager clears a cancelled pre-game match
    socket.on('disconnect', () => {
        matchBeforeDisconnect = manager.matchOf(socket.id);
    });
    socket.on('match:leave', () => {
        matchBeforeLeave = manager.matchOf(socket.id);
    });

    registerGameHandlers(socket, manager);
    if (user && manager.matchOf(socket.id)) {
        void updatePlayerStatus(user.userId, 'IN_GAME');
    }
    console.log(`[Socket.IO] ${user?.username ?? socket.id} connected`);

    const restoreCancelledMatchStatuses = (
        match: ReturnType<typeof manager.matchOf>,
        leavingUser: typeof user
    ) => {
        if (
            match &&
            match.round === 1 &&
            (match.phase === 'waiting' || match.phase === 'countdown')
        ) {
            for (const fighter of match.fighters.values()) {
                if (fighter.userId && !manager.isBusy(fighter.userId)) {
                    void updatePlayerStatus(fighter.userId, 'ONLINE');
                }
            }
        } else if (leavingUser && !manager.isBusy(leavingUser.userId)) {
            void updatePlayerStatus(leavingUser.userId, 'ONLINE');
        }
    };

    socket.on('queue:join', () => {
        if (!user) return;
        const match = manager.matchOf(socket.id);
        if (match) {
            for (const fighter of match.fighters.values()) {
                if (fighter.userId) {
                    void updatePlayerStatus(fighter.userId, 'IN_GAME');
                }
            }
            return;
        }
        if (manager.isInQueue(socket.id)) {
            void updatePlayerStatus(user.userId, 'IN_LOBBY');
        }
    });

    socket.on('queue:join_bot', () => {
        if (!user) return;
        if (!manager.matchOf(socket.id) && manager.hasPendingBot(socket.id)) {
            void updatePlayerStatus(user.userId, 'IN_LOBBY');
        }
    });

    socket.on('bot:join', () => {
        const match = manager.matchOf(socket.id);
        if (!match) return;
        for (const fighter of match.fighters.values()) {
            if (fighter.userId) {
                void updatePlayerStatus(fighter.userId, 'IN_GAME');
            }
        }
    });

    socket.on('queue:leave', () => {
        if (user && !manager.isBusy(user.userId)) {
            void updatePlayerStatus(user.userId, 'ONLINE');
        }
    });

    socket.on('match:leave', (...args: unknown[]) => {
        restoreCancelledMatchStatuses(matchBeforeLeave, user);
        const ack = args[args.length - 1];
        if (typeof ack === 'function') {
            ack();
        }
    });

    socket.on('disconnect', (reason) => {
        restoreCancelledMatchStatuses(matchBeforeDisconnect, user);
        console.log(`[Socket.IO] ${user?.username ?? socket.id} disconnected (${reason})`);
    });
});

// --- Game Loop: TICK_RATE ticks per second ---
const gameLoop = setInterval(() => manager.tick(), 1000 / TICK_RATE);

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
        clearInterval(gameLoop);
        await resetAllUsersOffline();
        await prisma.$disconnect();
        io.close(() => process.exit(0));
    });
}
