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

export interface ChatProfile extends ChatUser {
    bio: string | null;
    status: string;
    level: number;
    rating: number;
    wins: number;
    losses: number;
}

export type ChatErrorCode =
    | 'not_text'
    | 'empty'
    | 'too_long'
    | 'unknown_command'
    | 'missing_target'
    | 'missing_text'
    | 'rate_limited'
    | 'user_not_found'
    | 'self_target'
    | 'blocked'
    | 'already_blocked'
    | 'not_blocked'
    | 'offline'
    | 'invalid_payload'
    | 'internal';

export type ChatInfoCode = 'blocked' | 'unblocked' | 'invite_sent';

export type SendResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true }
    | { ok: true; info: ChatInfoCode; target: string }
    | { ok: true; profile: ChatProfile };

export type HistoryResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true; messages: ChatMessage[] };

export type ConversationsResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true; users: ChatUser[] };

// Front only types

// A line in the feed that is not a message (error, info, invite, profile)
export type ChatNotice =
    | { kind: 'error'; code: ChatErrorCode }
    | { kind: 'info'; code: ChatInfoCode; target: string }
    | { kind: 'invite'; from: ChatUser }
    | { kind: 'profile'; profile: ChatProfile };

export type ChatItem =
    | { type: 'message'; id: string; message: ChatMessage }
    | { type: 'notice'; id: string; notice: ChatNotice };

export type ChatStatus = 'connecting' | 'connected' | 'disconnected' | 'error';
