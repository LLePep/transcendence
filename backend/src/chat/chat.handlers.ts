import type {Namespace} from 'socket.io';
import {recordAttempt} from '../utils/rateLimit.js';
import {
    findUserById,
    findUserByUsername,
    getChatProfile,
    getConversationUsers,
    getGlobalHistory,
    getPrivateHistory,
    saveMessage,
} from '../services/chat.service.js';
import {blockUser, getBlockedUserIds, isBlockedBetween, unblockUser} from '../services/block.service.js';
import {emitToUser} from '../services/presence.service.js';
import {historyPayloadSchema, sendPayloadSchema} from './chat.schema.js';
import {parseChatCommand} from './parseCommand.js';
import {validateMessageText} from './validate.js';
import type {ChatErrorCode, ChatUser, ConversationsResult, HistoryResult, SendResult} from './types.js';

// Anti spam: max 10 messages / commands every 10 seconds
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 10_000;

// Every tab of a player joins this room so we can send to all of them
export function userRoom(userId: string): string {
    return `user:${userId}`;
}

// Player targeted by a command, or an error code if not found / it's you
async function findTarget(userId: string, username: string): Promise<ChatUser | ChatErrorCode> {
    const user = await findUserByUsername(username);
    if (!user) {
        return 'user_not_found';
    }
    if (user.id === userId) {
        return 'self_target';
    }
    return user;
}

// --- chat:send ---

export async function handleSend(chat: Namespace, userId: string, payload: unknown): Promise<SendResult> {
    const rate = recordAttempt(`chat:${userId}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
    if (rate.limited) {
        return {ok: false, error: 'rate_limited'};
    }

    const parsed = sendPayloadSchema.safeParse(payload);
    if (!parsed.success) {
        return {ok: false, error: parsed.error.issues[0].message as ChatErrorCode};
    }

    const command = parseChatCommand(parsed.data);

    switch (command.kind) {
        case 'error':
            return {ok: false, error: command.reason};
        case 'say':
            return sendGlobalMessage(chat, userId, command.text);
        case 'pm':
            return sendPrivateMessage(chat, userId, command.to, command.text);
        case 'block':
            return block(userId, command.target);
        case 'unblock':
            return unblock(userId, command.target);
        case 'invite':
            return invite(chat, userId, command.target);
        case 'profile':
            return showProfile(command.target);
    }
}

async function sendGlobalMessage(chat: Namespace, userId: string, text: string): Promise<SendResult> {
    const valid = validateMessageText(text);
    if (!valid.ok) {
        return {ok: false, error: valid.reason};
    }

    const message = await saveMessage(userId, null, valid.text);

    const blockedIds = await getBlockedUserIds(userId);
    const blockedRooms = blockedIds.map(userRoom);
    chat.except(blockedRooms).emit('chat:message', message);

    return {ok: true};
}

// /pm <username> <message>
async function sendPrivateMessage(
    chat: Namespace,
    userId: string,
    username: string,
    text: string
): Promise<SendResult> {
    const valid = validateMessageText(text);
    if (!valid.ok) {
        return {ok: false, error: valid.reason};
    }

    const target = await findTarget(userId, username);
    if (typeof target === 'string') {
        return {ok: false, error: target};
    }
    if (await isBlockedBetween(userId, target.id)) {
        return {ok: false, error: 'blocked'};
    }

    const message = await saveMessage(userId, target.id, valid.text);

    // only the two players get it
    chat.to(userRoom(userId)).to(userRoom(target.id)).emit('chat:message', message);

    return {ok: true};
}

// /block <username>
async function block(userId: string, username: string): Promise<SendResult> {
    const target = await findTarget(userId, username);
    if (typeof target === 'string') {
        return {ok: false, error: target};
    }

    const done = await blockUser(userId, target.id);
    if (!done) {
        return {ok: false, error: 'already_blocked'};
    }

    // same events as POST /api/friends/block, so the friends pages update too
    emitToUser(target.id, 'notifications:refresh', {reason: 'blocked'});
    emitToUser(userId, 'notifications:refresh', {reason: 'blocked'});

    return {ok: true, info: 'blocked', target: target.username};
}

// /unblock <username>
async function unblock(userId: string, username: string): Promise<SendResult> {
    const target = await findTarget(userId, username);
    if (typeof target === 'string') {
        return {ok: false, error: target};
    }

    const done = await unblockUser(userId, target.id);
    if (!done) {
        return {ok: false, error: 'not_blocked'};
    }

    emitToUser(target.id, 'notifications:refresh', {reason: 'unblocked'});
    emitToUser(userId, 'notifications:refresh', {reason: 'unblocked'});

    return {ok: true, info: 'unblocked', target: target.username};
}

// /invite <username>
async function invite(chat: Namespace, userId: string, username: string): Promise<SendResult> {
    const target = await findTarget(userId, username);
    if (typeof target === 'string') {
        return {ok: false, error: target};
    }
    if (await isBlockedBetween(userId, target.id)) {
        return {ok: false, error: 'blocked'};
    }

    const targetSockets = await chat.in(userRoom(target.id)).fetchSockets();
    if (targetSockets.length === 0) {
        return {ok: false, error: 'offline'};
    }

    const sender = await findUserById(userId);
    chat.to(userRoom(target.id)).emit('chat:invite', {from: sender});

    return {ok: true, info: 'invite_sent', target: target.username};
}

// /profile <username>
async function showProfile(username: string): Promise<SendResult> {
    const user = await findUserByUsername(username);
    if (!user) {
        return {ok: false, error: 'user_not_found'};
    }
    const profile = await getChatProfile(user.id);
    if (!profile) {
        return {ok: false, error: 'user_not_found'};
    }
    return {ok: true, profile};
}

// --- chat:history ---

export async function handleHistory(userId: string, payload: unknown): Promise<HistoryResult> {
    const parsed = historyPayloadSchema.safeParse(payload);
    if (!parsed.success) {
        return {ok: false, error: 'invalid_payload'};
    }
    const otherId = parsed.data.userId;

    if (otherId === null) {
        const blockedIds = await getBlockedUserIds(userId);
        const messages = await getGlobalHistory(blockedIds);
        return {ok: true, messages};
    }

    if (await isBlockedBetween(userId, otherId)) {
        return {ok: false, error: 'blocked'};
    }
    const messages = await getPrivateHistory(userId, otherId);
    return {ok: true, messages};
}

// --- chat:conversations ---

export async function handleConversations(userId: string): Promise<ConversationsResult> {
    const blockedIds = await getBlockedUserIds(userId);
    const users = await getConversationUsers(userId, blockedIds);
    return {ok: true, users};
}
