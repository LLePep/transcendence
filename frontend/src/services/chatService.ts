import {io, type Socket} from 'socket.io-client';
import type {HistoryResult, SendResult} from '../types/chat';

// Connect to the /chat namespace with the JWT
function connect(token: string): Socket {
    return io('/chat', {
        path: '/socket.io/',
        auth: {token},
    });
}

async function send(socket: Socket, text: string): Promise<SendResult> {
    return socket.emitWithAck('chat:send', text);
}

/**
 * otherUserId = null for the global channel or the id of the other player.
 */
async function getHistory(socket: Socket, otherUserId: string | null): Promise<HistoryResult> {
    return socket.emitWithAck('chat:history', {userId: otherUserId});
}

export const chatService = {
    connect,
    send,
    getHistory,
};
