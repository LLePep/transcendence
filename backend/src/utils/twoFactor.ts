import crypto from 'crypto';
import { verifySync } from 'otplib';
import { prisma } from '../db.js';
import { sendTwoFactorCodeEmail } from '../services/mail.service.js';
import { isRateLimited, recordCodeFailure, clearAttempts } from './rateLimit.js';

export const TWO_FACTOR_EMAIL_TTL_MS = 10 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const TOTP_EPOCH_TOLERANCE_SECONDS = 30;
export const MAX_CODE_FAILURES = 5;
export const CODE_LOCK_WINDOW_MS = 15 * 60 * 1000;

export interface TwoFactorUserState {
  id: string;
  twoFactorEnabled: boolean;
  twoFactorMethod: 'NONE' | 'EMAIL' | 'TOTP';
  twoFactorSecret: string | null;
  twoFactorCodeHash: string | null;
  twoFactorCodeExpiry: Date | null;
  twoFactorLastTotpStep: number | null;
}

export function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

export function codesMatch(plainCode: string, expectedHash: string): boolean {
  const actualBuf = Buffer.from(hashCode(plainCode), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Generates a 6-digit 2FA email code, stores its SHA-256 hash + 10m expiry, and emails it.
 */
export async function issueTwoFactorEmailCode(userId: string, email: string): Promise<void> {
  const code = crypto.randomInt(100000, 1000000).toString();
  const expiry = new Date(Date.now() + TWO_FACTOR_EMAIL_TTL_MS);

  await prisma.user.update({
    where: { id: userId },
    data: {
      twoFactorCodeHash: hashCode(code),
      twoFactorCodeExpiry: expiry,
    },
  });

  try {
    await sendTwoFactorCodeEmail(email, code);
  } catch (err) {
    await prisma.user.updateMany({
      where: { id: userId },
      data: { twoFactorCodeHash: null, twoFactorCodeExpiry: null },
    });
    throw err;
  }
}

const TOTP_CIPHER_PREFIX = 'enc:v1:';

function getTotpEncryptionKey(): Buffer {
  const rawSecret =
    process.env.TOTP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    (process.env.NODE_ENV === 'production'
      ? ''
      : 'dev_transcendence_secret_key_change_in_prod');

  if (!rawSecret) {
    throw new Error('TOTP_ENCRYPTION_KEY or JWT_SECRET must be set in production.');
  }

  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(rawSecret, 'utf8'),
      Buffer.alloc(0),
      Buffer.from('transcendence-totp-secret-v1', 'utf8'),
      32
    )
  );
}

/**
 * Encrypts a base32 TOTP secret using AES-256-GCM before storing it in PostgreSQL.
 */
export function encryptTotpSecret(plainSecret: string): string {
  const key = getTotpEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${TOTP_CIPHER_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a stored TOTP secret (keeps legacy unencrypted base32 secrets working).
 */
export function decryptTotpSecret(storedSecret: string): string {
  if (!storedSecret.startsWith(TOTP_CIPHER_PREFIX)) {
    return storedSecret;
  }

  const parts = storedSecret.slice(TOTP_CIPHER_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted TOTP secret.');
  }

  const [ivHex, tagHex, cipherHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(cipherHex, 'hex');
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Invalid encrypted TOTP secret parameters.');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', getTotpEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function verifyTotpToken(
  code: string,
  storedSecret: string
): { valid: true; timeStep: number } | { valid: false } {
  let plainSecret: string;
  try {
    plainSecret = decryptTotpSecret(storedSecret);
  } catch (err) {
    console.error('[2FA Error] Failed to decrypt TOTP secret:', err);
    return { valid: false };
  }

  const result = verifySync({
    token: code,
    secret: plainSecret,
    epochTolerance: TOTP_EPOCH_TOLERANCE_SECONDS,
  });
  if (!result.valid) {
    return { valid: false };
  }
  const raw = result as { timeStep?: unknown; epoch?: unknown };
  const timeStep =
    typeof raw.timeStep === 'number'
      ? raw.timeStep
      : typeof raw.epoch === 'number'
        ? Math.floor(raw.epoch / 30)
        : Math.floor(Date.now() / 30_000);
  return { valid: true, timeStep };
}

/**
 * Verifies a 6-digit 2FA code against the user's active 2FA method (TOTP or EMAIL).
 */
export function verifyUserTwoFactorCode(
  user: Omit<TwoFactorUserState, 'id'>,
  code: string
): { valid: boolean; error?: string; code?: string; totpStep?: number } {
  if (!user.twoFactorEnabled || user.twoFactorMethod === 'NONE') {
    return { valid: false, error: '2FA is not enabled for this account.', code: '2FA_NOT_ENABLED' };
  }

  if (!/^\d{6}$/.test(code)) {
    return { valid: false, error: '2FA code must be 6 digits.', code: '2FA_CODE_FORMAT' };
  }

  if (user.twoFactorMethod === 'TOTP') {
    if (!user.twoFactorSecret) {
      return { valid: false, error: 'TOTP secret not configured.', code: '2FA_SECRET_MISSING' };
    }
    const result = verifyTotpToken(code, user.twoFactorSecret);
    if (!result.valid) {
      return { valid: false, error: 'Invalid authenticator code.', code: '2FA_TOTP_INVALID' };
    }
    if (user.twoFactorLastTotpStep !== null && result.timeStep <= user.twoFactorLastTotpStep) {
      return {
        valid: false,
        error: 'This authenticator code has already been used.',
        code: '2FA_CODE_REUSED',
      };
    }
    return { valid: true, totpStep: result.timeStep };
  }

  if (
    !user.twoFactorCodeHash ||
    !user.twoFactorCodeExpiry ||
    user.twoFactorCodeExpiry <= new Date() ||
    !codesMatch(code, user.twoFactorCodeHash)
  ) {
    return { valid: false, error: 'Invalid or expired email 2FA code.', code: '2FA_EMAIL_INVALID' };
  }

  return { valid: true };
}

/**
 * Atomically consumes a matching 2FA code in DB (prevents concurrent reuse and TOTP replay).
 */
export async function verifyAndConsumeTwoFactorCode(
  user: TwoFactorUserState,
  code: string,
  extraUpdateData: { status?: 'ONLINE' } = {}
): Promise<{ valid: boolean; error?: string; code?: string }> {
  const check = verifyUserTwoFactorCode(user, code);
  if (!check.valid) {
    return { valid: false, error: check.error, code: check.code };
  }

  if (user.twoFactorMethod === 'EMAIL') {
    const consumed = await prisma.user.updateMany({
      where: {
        id: user.id,
        twoFactorEnabled: true,
        twoFactorMethod: 'EMAIL',
        twoFactorCodeHash: user.twoFactorCodeHash,
        twoFactorCodeExpiry: { gt: new Date() },
      },
      data: {
        twoFactorCodeHash: null,
        twoFactorCodeExpiry: null,
        ...extraUpdateData,
      },
    });
    if (consumed.count === 0) {
      return {
        valid: false,
        error: 'Invalid or expired email 2FA code.',
        code: '2FA_EMAIL_INVALID',
      };
    }
  } else if (check.totpStep !== undefined) {
    const consumed = await prisma.user.updateMany({
      where: {
        id: user.id,
        twoFactorEnabled: true,
        twoFactorMethod: 'TOTP',
        OR: [
          { twoFactorLastTotpStep: null },
          { twoFactorLastTotpStep: { lt: check.totpStep } },
        ],
      },
      data: {
        twoFactorLastTotpStep: check.totpStep,
        ...extraUpdateData,
      },
    });
    if (consumed.count === 0) {
      return {
        valid: false,
        error: 'This authenticator code has already been used.',
        code: '2FA_CODE_REUSED',
      };
    }
  } else if (Object.keys(extraUpdateData).length > 0) {
    await prisma.user.update({
      where: { id: user.id },
      data: extraUpdateData,
    });
  }

  return { valid: true };
}

/**
 * Enforces anti-brute-force lockout, verifies the 2FA code, and atomically consumes codes.
 */
export async function verifyTwoFactorAttempt(
  user: TwoFactorUserState,
  code: string,
  extraUpdateData: { status?: 'ONLINE' } = {}
): Promise<{ valid: boolean; status: number; error?: string; code?: string }> {
  const lockKey = `2fa:${user.id}`;
  if (isRateLimited(lockKey, MAX_CODE_FAILURES)) {
    return {
      valid: false,
      status: 429,
      error: 'Too many failed 2FA attempts. Please wait before trying again.',
      code: '2FA_LOCKED',
    };
  }

  const check = await verifyAndConsumeTwoFactorCode(user, code, extraUpdateData);
  if (!check.valid) {
    const failure = recordCodeFailure(lockKey, MAX_CODE_FAILURES, CODE_LOCK_WINDOW_MS);
    if (failure.locked && user.twoFactorMethod === 'EMAIL') {
      await prisma.user.updateMany({
        where: { id: user.id },
        data: { twoFactorCodeHash: null, twoFactorCodeExpiry: null },
      });
    }
    return {
      valid: false,
      status: failure.locked ? 429 : 401,
      error: failure.locked
        ? 'Too many failed 2FA attempts. The current code has been invalidated.'
        : check.error || 'Invalid 2FA code.',
      code: failure.locked ? '2FA_LOCKED' : check.code || '2FA_CODE_INVALID',
    };
  }

  clearAttempts(lockKey);
  return { valid: true, status: 200 };
}
