import {z} from 'zod';
import {MESSAGE_MAX_LENGTH} from './validate.js';

// Text sent with chat:send
export const sendPayloadSchema = z.string().max(MESSAGE_MAX_LENGTH);
