// Client -> server:
//   chat:send -> SendResult
//   chat:history -> HistoryResult
//
// Server -> client:
//   chat:message  (ChatMessageDto)
//   chat:invite   ({ from: ChatUser })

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

// chat.errors.<ChatErrorCode> in front
export type ChatErrorCode =
    | 'not_text'
    | 'empty'
    | 'too_long'
    | 'unknown_command'
    | 'missing_target'
    | 'missing_text'
    | 'user_not_found'
    | 'self_target'
    | 'blocked'
    | 'already_blocked'
    | 'not_blocked'
    | 'offline'
    | 'internal';

// chat.info.<ChatInfoCode> in the front
export type ChatInfoCode = 'blocked' | 'unblocked' | 'invite_sent';

export type SendResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true } // message sent
    | { ok: true; info: ChatInfoCode; target: string }; // /block, /unblock, /invite

export type HistoryResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true; messages: ChatMessageDto[] };
