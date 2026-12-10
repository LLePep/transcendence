// Same types as backend/src/chat/types.ts

export interface ChatUser {
    id: string;
    username: string;
    avatarUrl: string;
}

export interface ChatMessage {
    id: string;
    text: string;
    createdAt: string;
    sender: ChatUser;
    recipient: ChatUser | null; // null = global channel
}

export type ChatErrorCode =
    | 'not_text'
    | 'empty'
    | 'too_long'
    | 'unknown_command'
    | 'missing_target'
    | 'missing_text'
    | 'user_not_found'
    | 'self_target'
    | 'internal';

export type SendResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true };

export type HistoryResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true; messages: ChatMessage[] };

export type ChatStatus = 'connecting' | 'connected' | 'disconnected';
