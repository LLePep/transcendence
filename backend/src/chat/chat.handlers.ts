import type {Namespace} from 'socket.io';
import {getGlobalHistory, saveMessage} from '../services/chat.service.js';
import {sendPayloadSchema} from './chat.schema.js';
import {validateMessageText} from './validate.js';
import type {HistoryResult, SendResult} from './types.js';

// --- chat:send ---

export async function handleSend(chat: Namespace, userId: string, payload: unknown): Promise<SendResult> {
    const parsed = sendPayloadSchema.safeParse(payload);
    if (!parsed.success) {
        return {ok: false, error: 'not_text'};
    }

    const valid = validateMessageText(parsed.data);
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
