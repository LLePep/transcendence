// Client -> server:
//   chat:send -> SendResult
//   chat:history -> HistoryResult
//   chat:conversations -> ConversationsResult
//
// Server -> client:
//   chat:message  (ChatMessageDto)
//   chat:invite   ({ from: ChatUser }) on the /presence namespace

// Public info of a player
export interface ChatUser {
    id: string;
    username: string;
    avatarUrl: string;
}

export interface ChatMessageDto {
    id: string;
    text: string;
    createdAt: string;
    sender: ChatUser;
    recipient: ChatUser | null; // null = global chat
}

// Answer of the /profile command
export interface ChatProfile extends ChatUser {
    bio: string | null;
    status: string;
    level: number;
    rating: number;
    wins: number;
    losses: number;
}

// chat.errors.<ChatErrorCode> in front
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

// chat.info.<ChatInfoCode> in the front
export type ChatInfoCode = 'blocked' | 'unblocked' | 'invite_sent';

export type SendResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true } // message sent
    | { ok: true; info: ChatInfoCode; target: string } // /block, /unblock, /invite
    | { ok: true; profile: ChatProfile }; // /profile

export type HistoryResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true; messages: ChatMessageDto[] };

export type ConversationsResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true; users: ChatUser[] };
