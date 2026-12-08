import {prisma} from '../db.js';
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
