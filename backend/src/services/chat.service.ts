import {prisma} from '../db.js';
import {HISTORY_LIMIT} from '../chat/validate.js';
import type {ChatMessageDto, ChatUser} from '../chat/types.js';

const userFields = {id: true, username: true, avatarUrl: true};

// A message row with its sender
interface MessageRow {
    id: string;
    content: string;
    createdAt: Date;
    sender: ChatUser;
}

function toDto(row: MessageRow): ChatMessageDto {
    return {
        id: row.id,
        text: row.content,
        createdAt: row.createdAt.toISOString(),
        sender: row.sender,
    };
}

/**
 * Saves a message in the global channel.
 */
export async function saveMessage(senderId: string, text: string): Promise<ChatMessageDto> {
    const row = await prisma.chatMessage.create({
        data: {senderId, content: text},
        include: {sender: {select: userFields}},
    });
    return toDto(row);
}

// Last HISTORY_LIMIT messages of the global channel with the oldest first
export async function getGlobalHistory(): Promise<ChatMessageDto[]> {
    const rows = await prisma.chatMessage.findMany({
        where: {recipientId: null},
        // take the latest ones, then reverse to show the oldest first
        orderBy: {createdAt: 'desc'},
        take: HISTORY_LIMIT,
        include: {sender: {select: userFields}},
    });
    return rows.reverse().map(toDto);
}
