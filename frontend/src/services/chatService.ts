import {io, type Socket} from 'socket.io-client';
import type {ConversationsResult, HistoryResult, SendResult} from '../types/chat';

// Max time to wait for the server answer
const TIMEOUT_MS = 5000;

// Connect to the /chat namespace with the JWT
function connect(token: string): Socket {
    return io('/chat', {
        path: '/socket.io/',
        auth: {token},
    });
}

async function send(socket: Socket, text: string): Promise<SendResult> {
    try {
        return await socket.timeout(TIMEOUT_MS).emitWithAck('chat:send', text);
    } catch {
        return {ok: false, error: 'internal'};
    }
}

/**
 * otherUserId = null for the global channel or the id of the other player.
 */
async function getHistory(socket: Socket, otherUserId: string | null): Promise<HistoryResult> {
    try {
        return await socket.timeout(TIMEOUT_MS).emitWithAck('chat:history', {userId: otherUserId});
    } catch {
        return {ok: false, error: 'internal'};
    }
}

async function getConversations(socket: Socket): Promise<ConversationsResult> {
    try {
        return await socket.timeout(TIMEOUT_MS).emitWithAck('chat:conversations');
    } catch {
        return {ok: false, error: 'internal'};
    }
}

export const chatService = {
    connect,
    send,
    getHistory,
    getConversations,
};
