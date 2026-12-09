import type {Namespace} from 'socket.io';
import {getGlobalHistory, saveMessage} from '../services/chat.service.js';
import {sendPayloadSchema} from './chat.schema.js';
import {parseChatCommand} from './parseCommand.js';
import {validateMessageText} from './validate.js';
import type {ChatErrorCode, HistoryResult, SendResult} from './types.js';

// --- chat:send ---

export async function handleSend(chat: Namespace, userId: string, payload: unknown): Promise<SendResult> {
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
        default:
            return {ok: false, error: 'unknown_command'};
    }
}

async function sendGlobalMessage(chat: Namespace, userId: string, text: string): Promise<SendResult> {
    const valid = validateMessageText(text);
    if (!valid.ok) {
        return {ok: false, error: valid.reason};
    }

    const message = await saveMessage(userId, valid.text);
    chat.emit('chat:message', message);

    return {ok: true};
}

// --- chat:history ---

export async function handleHistory(): Promise<HistoryResult> {
    const messages = await getGlobalHistory();
    return {ok: true, messages};
}
