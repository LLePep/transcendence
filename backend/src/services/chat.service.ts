import {prisma} from '../db.js';
import {HISTORY_LIMIT} from '../chat/validate.js';
import type {ChatMessageDto, ChatProfile, ChatUser} from '../chat/types.js';

const userFields = {id: true, username: true, avatarUrl: true};

// A message row with its sender and recipient
interface MessageRow {
    id: string;
    content: string;
    createdAt: Date;
    sender: ChatUser;
    recipient: ChatUser | null;
}

function toDto(row: MessageRow): ChatMessageDto {
    return {
        id: row.id,
        text: row.content,
        createdAt: row.createdAt.toISOString(),
        sender: row.sender,
        recipient: row.recipient,
    };
}

/**
 * Saves a message, recipientId = null for the global channel.
 */
export async function saveMessage(
    senderId: string,
    recipientId: string | null,
    text: string
): Promise<ChatMessageDto> {
    const row = await prisma.chatMessage.create({
        data: {senderId, recipientId, content: text},
        include: {sender: {select: userFields}, recipient: {select: userFields}},
    });
    return toDto(row);
}

// Last HISTORY_LIMIT messages of the global channel with the oldest first
export async function getGlobalHistory(hiddenUserIds: string[]): Promise<ChatMessageDto[]> {
    const rows = await prisma.chatMessage.findMany({
        where: {
            recipientId: null,
            senderId: {notIn: hiddenUserIds},
        },
        // take the latest ones, then reverse to show the oldest first
        orderBy: {createdAt: 'desc'},
        take: HISTORY_LIMIT,
        include: {sender: {select: userFields}, recipient: {select: userFields}},
    });
    return rows.reverse().map(toDto);
}

// Last private messages between two players, oldest first
export async function getPrivateHistory(userId: string, otherId: string): Promise<ChatMessageDto[]> {
    const rows = await prisma.chatMessage.findMany({
        where: {
            OR: [
                {senderId: userId, recipientId: otherId},
                {senderId: otherId, recipientId: userId},
            ],
        },
        orderBy: {createdAt: 'desc'},
        take: HISTORY_LIMIT,
        include: {sender: {select: userFields}, recipient: {select: userFields}},
    });
    return rows.reverse().map(toDto);
}

/**
 * Players userId already had a private conversation with, most recent in first
 */
export async function getConversationUsers(userId: string, hiddenUserIds: string[]): Promise<ChatUser[]> {
    const rows = await prisma.chatMessage.findMany({
        where: {
            recipientId: {not: null},
            OR: [{senderId: userId}, {recipientId: userId}],
        },
        orderBy: {createdAt: 'desc'},
        take: 500,
        include: {sender: {select: userFields}, recipient: {select: userFields}},
    });

    const users: ChatUser[] = [];
    for (const row of rows) {
        const other = row.sender.id === userId ? row.recipient : row.sender;
        if (!other) continue;
        if (hiddenUserIds.includes(other.id)) continue;
        if (users.some((user) => user.id === other.id)) continue;
        users.push(other);
    }
    return users;
}

// Finds a player by username (case insensitive)
export async function findUserByUsername(username: string): Promise<ChatUser | null> {
    return prisma.user.findFirst({
        where: {username: {equals: username, mode: 'insensitive'}},
        select: userFields,
    });
}

export async function findUserById(id: string): Promise<ChatUser | null> {
    return prisma.user.findUnique({where: {id}, select: userFields});
}

// Public info shown by the /profile command
export async function getChatProfile(userId: string): Promise<ChatProfile | null> {
    const user = await prisma.user.findUnique({
        where: {id: userId},
        select: {...userFields, bio: true, status: true, stats: true},
    });
    if (!user) {
        return null;
    }
    return {
        id: user.id,
        username: user.username,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        status: user.status,
        level: user.stats?.level ?? 1,
        rating: user.stats?.rating ?? 1000,
        wins: user.stats?.wins ?? 0,
        losses: user.stats?.losses ?? 0,
    };
}
