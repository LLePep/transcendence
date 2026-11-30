import crypto from 'crypto';
import { verifySync } from 'otplib';
import { prisma } from '../db.js';
import { sendTwoFactorCodeEmail } from '../services/mail.service.js';

export const TWO_FACTOR_EMAIL_TTL_MS = 10 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;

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

  await sendTwoFactorCodeEmail(email, code);
}

/**
 * Verifies a 6-digit 2FA code against the user's active 2FA method (TOTP or EMAIL).
 */
export function verifyUserTwoFactorCode(
  user: {
    twoFactorEnabled: boolean;
    twoFactorMethod: 'NONE' | 'EMAIL' | 'TOTP';
    twoFactorSecret: string | null;
    twoFactorCodeHash: string | null;
    twoFactorCodeExpiry: Date | null;
  },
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
    const result = verifySync({ token: code, secret: user.twoFactorSecret });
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
