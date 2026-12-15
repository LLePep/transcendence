import {z} from 'zod';
import {MESSAGE_MAX_LENGTH} from './validate.js';

// Text sent with chat:send, ex: "hello" or "/pm luca hello".
export const sendPayloadSchema = z
    .string({invalid_type_error: 'not_text'})
    .max(MESSAGE_MAX_LENGTH + 100, 'too_long');

// chat:history payload: userId = null for the global channel or the id of the other player
export const historyPayloadSchema = z.object({
    userId: z.string().uuid().nullable(),
});
