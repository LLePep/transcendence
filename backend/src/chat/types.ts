// Client -> server:
//   chat:send -> SendResult
//   chat:history -> HistoryResult
//
// Server -> client:
//   chat:message  (ChatMessageDto)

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
}

// chat.errors.<ChatErrorCode> in front
export type ChatErrorCode =
    | 'not_text'
    | 'empty'
    | 'too_long'
    | 'unknown_command'
    | 'missing_target'
    | 'missing_text'
    | 'internal';

export type SendResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true }; // message sent

export type HistoryResult =
    | { ok: false; error: ChatErrorCode }
    | { ok: true; messages: ChatMessageDto[] };
