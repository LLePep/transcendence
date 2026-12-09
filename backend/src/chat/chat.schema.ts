import {z} from 'zod';
import {MESSAGE_MAX_LENGTH} from './validate.js';

// Text sent with chat:send, ex: "hello" or "/pm luca hello".
export const sendPayloadSchema = z
    .string({invalid_type_error: 'not_text'})
    .max(MESSAGE_MAX_LENGTH + 100, 'too_long');
