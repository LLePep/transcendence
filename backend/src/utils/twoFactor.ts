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

/**
 * Verifies a 6-digit 2FA code against the user's active 2FA method (TOTP or EMAIL).
 */
export function verifyUserTwoFactorCode(
  user: Omit<TwoFactorUserState, 'id'>,
  code: string
): { valid: boolean; error?: string } {
  if (!user.twoFactorEnabled || user.twoFactorMethod === 'NONE') {
    return { valid: false, error: '2FA is not enabled for this account.' };
  }

  if (!/^\d{6}$/.test(code)) {
    return { valid: false, error: '2FA code must be 6 digits.' };
  }

  if (user.twoFactorMethod === 'TOTP') {
    if (!user.twoFactorSecret) {
      return { valid: false, error: 'TOTP secret not configured.' };
    }
    const result = verifySync({
      token: code,
      secret: user.twoFactorSecret,
      epochTolerance: TOTP_EPOCH_TOLERANCE_SECONDS,
    });
    return result.valid
      ? { valid: true }
      : { valid: false, error: 'Invalid authenticator code.' };
  }

  if (
    !user.twoFactorCodeHash ||
    !user.twoFactorCodeExpiry ||
    user.twoFactorCodeExpiry <= new Date() ||
    !codesMatch(code, user.twoFactorCodeHash)
  ) {
    return { valid: false, error: 'Invalid or expired email 2FA code.' };
  }

  return { valid: true };
}

/**
 * Atomically consumes a matching email 2FA code in DB (prevents concurrent reuse).
 * Returns true if the code was valid and consumed (or if TOTP was verified).
 */
export async function verifyAndConsumeTwoFactorCode(
  user: TwoFactorUserState,
  code: string,
  extraUpdateData: { status?: 'ONLINE' } = {}
): Promise<{ valid: boolean; error?: string }> {
  const check = verifyUserTwoFactorCode(user, code);
  if (!check.valid) {
    return check;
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
      return { valid: false, error: 'Invalid or expired email 2FA code.' };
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
 * Enforces anti-brute-force lockout, verifies the 2FA code, and atomically consumes EMAIL codes.
 */
export async function verifyTwoFactorAttempt(
  user: TwoFactorUserState,
  code: string,
  extraUpdateData: { status?: 'ONLINE' } = {}
): Promise<{ valid: boolean; status: number; error?: string }> {
  const lockKey = `2fa:${user.id}`;
  if (isRateLimited(lockKey, MAX_CODE_FAILURES)) {
    return {
      valid: false,
      status: 429,
      error: 'Too many failed 2FA attempts. Please wait before trying again.',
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
    };
  }

  clearAttempts(lockKey);
  return { valid: true, status: 200 };
}
