import type {Server, Socket} from 'socket.io';
import {prisma} from '../db.js';
import {verifyToken} from '../utils/jwt.js';
import {handleConversations, handleHistory, handleSend, userRoom} from './chat.handlers.js';
import type {ConversationsResult, HistoryResult, SendResult} from './types.js';

/**
 * Same checks as authenticateToken but for chat sockets
 * The front sends the token with io('/chat', { auth: { token } })
 */
async function authenticateSocket(socket: Socket, next: (err?: Error) => void): Promise<void> {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string') {
        next(new Error('unauthorized'));
        return;
    }

    const payload = verifyToken(token);
    if (!payload) {
        next(new Error('unauthorized'));
        return;
    }

    const user = await prisma.user.findUnique({where: {id: payload.userId}, select: {id: true}});
    if (!user) {
        next(new Error('unauthorized'));
        return;
    }

    socket.data.userId = payload.userId;
    next();
}

function reply(ack: unknown, result: SendResult | HistoryResult | ConversationsResult): void {
    if (typeof ack === 'function') {
        ack(result);
    }
}

// Creates the /chat namespace
export const registerChat = (io: Server): void => {
    const chat = io.of('/chat');

    chat.use((socket, next) => {
        authenticateSocket(socket, next).catch((error) => {
            console.error('[Chat] auth failed:', error);
            next(new Error('unauthorized'));
        });
    });

    chat.on('connection', (socket: Socket): void => {
        const userId: string = socket.data.userId;
        console.log(`[Chat] connected socket ${socket.id} (user ${userId})`);

        socket.join(userRoom(userId));

        socket.on('chat:send', async (payload: unknown, ack: unknown) => {
            try {
                const result = await handleSend(chat, userId, payload);
                reply(ack, result);
            } catch (error) {
                console.error('[Chat] chat:send failed:', error);
                reply(ack, {ok: false, error: 'internal'});
            }
        });

        socket.on('chat:history', async (payload: unknown, ack: unknown) => {
            try {
                const result = await handleHistory(userId, payload);
                reply(ack, result);
            } catch (error) {
                console.error('[Chat] chat:history failed:', error);
                reply(ack, {ok: false, error: 'internal'});
            }
        });

        socket.on('chat:conversations', async (ack: unknown) => {
            try {
                const result = await handleConversations(userId);
                reply(ack, result);
            } catch (error) {
                console.error('[Chat] chat:conversations failed:', error);
                reply(ack, {ok: false, error: 'internal'});
            }
        });

        socket.on('disconnect', (reason: string): void => {
            console.log(`[Chat] disconnected socket ${socket.id}, reason: ${reason}`);
        });
    });
};
