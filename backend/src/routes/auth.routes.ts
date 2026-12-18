import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { generateSecret, generateURI } from 'otplib';
import QRCode from 'qrcode';
import { prisma } from '../db.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { generateToken, generateTemp2faToken, verifyTemp2faToken } from '../utils/jwt.js';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/mail.service.js';
import { markUserOfflineImmediately } from '../services/presence.service.js';
import {
  hashCode as hashVerificationCode,
  codesMatch,
  issueTwoFactorEmailCode,
  encryptTotpSecret,
  verifyTotpToken,
  verifyTwoFactorAttempt,
  RESEND_COOLDOWN_MS,
  MAX_CODE_FAILURES,
  CODE_LOCK_WINDOW_MS,
} from '../utils/twoFactor.js';
import {
  isRateLimited,
  recordAttempt,
  recordCodeFailure,
  clearAttempts,
  BoundedTtlMap,
} from '../utils/rateLimit.js';
import {
  isGoogleAuthConfigured,
  getGoogleAuthUrl,
  exchangeCodeForTokens,
  getGoogleUserInfo,
  verifyGoogleIdToken,
  formatGoogleUsername,
  GoogleUserInfo,
} from '../services/googleAuth.service.js';

export const authRouter = Router();

const VERIFICATION_TTL_MS = 15 * 60 * 1000;
const OAUTH_EXCHANGE_TTL_MS = 2 * 60 * 1000;
const FORGOT_PASSWORD_COOLDOWN_MS = 60 * 1000;
const IP_RATE_WINDOW_MS = 15 * 60 * 1000;

type OAuthExchangePayload =
  | {
      message: string;
      token: string;
      user: {
        id: string;
        username: string;
        email: string;
        avatarUrl: string;
        bio: string | null;
        status: string;
      };
    }
  | {
      message: string;
      requires2FA: true;
      tempToken: string;
      twoFactorMethod: 'EMAIL' | 'TOTP';
    };

const oauthExchangeStore = new BoundedTtlMap<OAuthExchangePayload>(5000);
const consumedTempTokens = new BoundedTtlMap<true>(5000);
const inFlightTempTokens = new BoundedTtlMap<true>(5000);

function issueOAuthExchangeCode(payload: OAuthExchangePayload): string {
  const rawCode = crypto.randomBytes(24).toString('hex');
  oauthExchangeStore.set(hashVerificationCode(rawCode), payload, OAUTH_EXCHANGE_TTL_MS);
  return rawCode;
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isSecureRequest(req: Request): boolean {
  return req.secure || req.get('x-forwarded-proto') === 'https';
}

class GoogleAuthConflictError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

class RouteHttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function allocateAvailableGoogleUsername(
  name: string,
  email: string,
  excludeUserId?: string
): Promise<string> {
  const baseUsername = formatGoogleUsername(name, email);
  let candidate = baseUsername;
  let suffix = 1;

  while (
    await prisma.user.findFirst({
      where: {
        username: { equals: candidate, mode: 'insensitive' },
        ...(excludeUserId ? { NOT: { id: excludeUserId } } : {}),
      },
      select: { id: true },
    })
  ) {
    candidate = `${baseUsername.slice(0, 15)}_${suffix}`;
    suffix++;
  }

  return candidate;
}

async function findUserByGoogleOrEmail(googleSub: string, email: string) {
  const byGoogle = await prisma.user.findUnique({ where: { googleId: googleSub } });
  if (byGoogle) return byGoogle;
  return prisma.user.findUnique({ where: { email } });
}

async function linkOrUpdateExistingGoogleUser(
  existingUser: NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>,
  googleSub: string,
  googleUser: GoogleUserInfo
) {
  if (existingUser.googleId && existingUser.googleId !== googleSub) {
    throw new GoogleAuthConflictError(
      'google_account_conflict',
      'This email is already linked to a different Google account.'
    );
  }

  const willHave2FA = existingUser.twoFactorEnabled && existingUser.twoFactorMethod !== 'NONE';
  const isLinkingUnverifiedLocal = !existingUser.googleId && !existingUser.emailVerified;

  const updateData: Prisma.UserUpdateInput = {
    emailVerified: true,
    emailVerificationCodeHash: null,
    emailVerificationExpiry: null,
  };

  if (!existingUser.googleId) {
    updateData.googleId = googleSub;
  }

  // Prevent pre-account takeover if someone pre-registered this email without verifying it
  if (isLinkingUnverifiedLocal) {
    updateData.username = await allocateAvailableGoogleUsername(
      googleUser.name,
      existingUser.email,
      existingUser.id
    );
    updateData.bio = 'Ready to play!';
    updateData.avatarUrl = googleUser.picture || '/uploads/default-avatar.svg';
    updateData.passwordHash = null;
    updateData.passwordResetTokenHash = null;
    updateData.passwordResetExpiry = null;
    updateData.twoFactorEnabled = false;
    updateData.twoFactorMethod = 'NONE';
    updateData.twoFactorSecret = null;
    updateData.twoFactorCodeHash = null;
    updateData.twoFactorCodeExpiry = null;
    updateData.twoFactorLastTotpStep = null;
    updateData.status = 'ONLINE';
  } else {
    if (!willHave2FA) {
      updateData.status = 'ONLINE';
    }
    if (
      googleUser.picture &&
      (existingUser.avatarUrl === '/uploads/default-avatar.svg' || !existingUser.avatarUrl)
    ) {
      updateData.avatarUrl = googleUser.picture;
    }
  }

  return prisma.user.update({
    where: { id: existingUser.id },
    data: updateData,
  });
}

/**
 * Resolves (or creates/links) a local User record from verified Google user info.
 * - Rejects empty subject IDs or unverified emails.
 * - Rejects email matches already linked to a different googleId.
 * - Resets local profile/password/reset/2FA state if linking an unverified local account.
 */
async function resolveGoogleLoginUser(googleUser: GoogleUserInfo) {
  const googleSub = typeof googleUser.id === 'string' ? googleUser.id.trim() : '';
  const email = typeof googleUser.email === 'string' ? googleUser.email.trim().toLowerCase() : '';

  if (!googleSub) {
    throw new GoogleAuthConflictError('missing_google_id', 'Invalid Google account identifier.');
  }
  if (!email || !googleUser.email_verified) {
    throw new GoogleAuthConflictError('unverified_email', 'Google account email must be verified.');
  }

  let user = await findUserByGoogleOrEmail(googleSub, email);

  if (user) {
    user = await linkOrUpdateExistingGoogleUser(user, googleSub, googleUser);
  } else {
    const baseUsername = formatGoogleUsername(googleUser.name, email);
    let finalUsername = await allocateAvailableGoogleUsername(googleUser.name, email);

    // Retry on concurrent username/email/googleId unique constraint (P2002)
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        user = await prisma.user.create({
          data: {
            username: finalUsername,
            email,
            googleId: googleSub,
            emailVerified: true,
            avatarUrl: googleUser.picture || '/uploads/default-avatar.svg',
            status: 'ONLINE',
            stats: {
              create: {
                gamesPlayed: 0,
                wins: 0,
                losses: 0,
                draws: 0,
                kills: 0,
                deaths: 0,
                highestScore: 0,
                xp: 0,
                level: 1,
                rating: 1000,
              },
            },
          },
        });
        break;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          const target = Array.isArray(err.meta?.target) ? err.meta.target : [];
          if (target.includes('username')) {
            finalUsername = `${baseUsername.slice(0, 11)}_${crypto.randomBytes(3).toString('hex')}`;
            continue;
          }
          const existing = await findUserByGoogleOrEmail(googleSub, email);
          if (existing) {
            user = await linkOrUpdateExistingGoogleUser(existing, googleSub, googleUser);
            break;
          }
        }
        throw err;
      }
    }

    if (!user) {
      throw new GoogleAuthConflictError(
        'username_conflict',
        'Unable to allocate a unique username. Please try again.'
      );
    }
  }

  return user;
}

/**
 * Generates a 6-digit verification code, stores its SHA-256 hash + 15m expiry, and emails it.
 */
async function issueEmailVerification(userId: string, email: string): Promise<void> {
  const code = crypto.randomInt(100000, 1000000).toString();
  const expiry = new Date(Date.now() + VERIFICATION_TTL_MS);

  await prisma.user.update({
    where: { id: userId },
    data: {
      emailVerificationCodeHash: hashVerificationCode(code),
      emailVerificationExpiry: expiry,
    },
  });

  try {
    await sendVerificationEmail(email, code);
  } catch (err) {
    await prisma.user.updateMany({
      where: { id: userId },
      data: { emailVerificationCodeHash: null, emailVerificationExpiry: null },
    });
    throw err;
  }
}

/**
 * Starts a 2FA login challenge (enforcing lockout and email cooldown) and returns tempToken + method.
 */
async function startTwoFactorChallenge(user: {
  id: string;
  email: string;
  twoFactorMethod: 'NONE' | 'EMAIL' | 'TOTP';
  twoFactorCodeHash: string | null;
  twoFactorCodeExpiry: Date | null;
}): Promise<{ tempToken: string; twoFactorMethod: 'EMAIL' | 'TOTP' }> {
  if (isRateLimited(`2fa:${user.id}`, MAX_CODE_FAILURES)) {
    throw new RouteHttpError(
      429,
      '2FA_LOCKED',
      'Too many failed 2FA attempts. Please wait before trying again.'
    );
  }

  const method = user.twoFactorMethod === 'EMAIL' ? 'EMAIL' : 'TOTP';
  if (method === 'EMAIL') {
    const hasActiveCode =
      Boolean(user.twoFactorCodeHash) &&
      Boolean(user.twoFactorCodeExpiry) &&
      user.twoFactorCodeExpiry! > new Date();

    const cooldownKey = `2fa-email-cooldown:${user.id}`;
    if (isRateLimited(cooldownKey, 1)) {
      if (!hasActiveCode) {
        throw new RouteHttpError(
          429,
          '2FA_COOLDOWN',
          'Please wait a minute before requesting a new 2FA code.'
        );
      }
      // Reuse the still-valid code without spamming SMTP when user re-triggers login within cooldown
    } else {
      recordAttempt(cooldownKey, 1, RESEND_COOLDOWN_MS);
      try {
        await issueTwoFactorEmailCode(user.id, user.email);
      } catch (err) {
        clearAttempts(cooldownKey);
        throw err;
      }
    }
  }

  const tempToken = generateTemp2faToken(user.id, method);
  return { tempToken, twoFactorMethod: method };
}

// 1. Validation schema for registration (Zod)
const registerSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters long')
    .max(20, 'Username cannot exceed 20 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain alphanumeric characters, hyphens, and underscores'),
  email: z.string().email('Invalid email address format'),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters long')
    .max(72, 'Password cannot exceed 72 characters'),
});

// 2. Validation schema for login (Zod)
const loginSchema = z.object({
  identifier: z.string().min(1, 'Email or username is required'),
  password: z
    .string()
    .min(1, 'Password is required')
    .max(72, 'Password cannot exceed 72 characters'),
});

/**
 * Route: POST /api/auth/register
 * Description: Register a new player account
 */
authRouter.post('/register', async (req: Request, res: Response): Promise<void> => {
  try {
    const ipLimit = recordAttempt(`register-ip:${getClientIp(req)}`, 10, IP_RATE_WINDOW_MS);
    if (ipLimit.limited) {
      res.status(429).json({
        error: 'Too many registration attempts. Please try again later.',
        code: 'TOO_MANY_REQUESTS',
      });
      return;
    }

    // A. Validate input payload
    const parseResult = registerSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.errors[0].message,
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const { username, email, password } = parseResult.data;
    const normalizedEmail = email.toLowerCase();

    // B. Check if username or email is already registered in database (case-insensitive)
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: normalizedEmail },
          { username: { equals: username, mode: 'insensitive' } },
        ],
      },
    });

    if (existingUser) {
      const isEmailConflict = existingUser.email === normalizedEmail;
      res.status(400).json({
        error: `${isEmailConflict ? 'Email' : 'Username'} is already in use.`,
        code: isEmailConflict ? 'EMAIL_TAKEN' : 'USERNAME_TAKEN',
      });
      return;
    }

    // C. Hash password
    const passwordHash = await hashPassword(password);

    // D. Create user (unverified) and initialize statistics in PostgreSQL
    const newUser = await prisma.user.create({
      data: {
        username,
        email: normalizedEmail,
        passwordHash,
        emailVerified: false,
        status: 'OFFLINE',
        stats: {
          create: {
            gamesPlayed: 0,
            wins: 0,
            losses: 0,
            draws: 0,
            kills: 0,
            deaths: 0,
            highestScore: 0,
            xp: 0,
            level: 1,
            rating: 1000, // Default initial ranking score
          },
        },
      },
      select: {
        id: true,
        username: true,
        email: true,
        avatarUrl: true,
        bio: true,
        status: true,
        createdAt: true,
      },
    });

    // E. Issue 6-digit email verification code; roll back created user if SMTP fails
    try {
      await issueEmailVerification(newUser.id, newUser.email);
      recordAttempt(`resend-verif-id:${newUser.email}`, 1, RESEND_COOLDOWN_MS);
    } catch (mailError) {
      console.error('[Auth Error] /register failed to send verification email:', mailError);
      await prisma.user.deleteMany({ where: { id: newUser.id } });
      res.status(503).json({
        error: 'Unable to send verification email right now. Please try again later.',
        code: 'MAIL_UNAVAILABLE',
      });
      return;
    }

    res.status(201).json({
      message: 'Account created! Please verify your email with the code sent to your inbox.',
      requiresVerification: true,
      email: newUser.email,
      user: newUser,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(400).json({
        error: 'Email or username is already in use.',
        code: 'EMAIL_OR_USERNAME_TAKEN',
      });
      return;
    }
    console.error('[Auth Error] /register:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/login
 * Description: Authenticate an existing player
 */
authRouter.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    const ipLimit = recordAttempt(`login-ip:${getClientIp(req)}`, 30, IP_RATE_WINDOW_MS);
    if (ipLimit.limited) {
      res.status(429).json({
        error: 'Too many login attempts. Please try again later.',
        code: 'TOO_MANY_LOGIN_ATTEMPTS',
      });
      return;
    }

    // A. Validate input payload
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.errors[0].message,
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const rawIdentifier = parseResult.data.identifier.trim();
    const { password } = parseResult.data;
    const normalizedIdentifier = rawIdentifier.toLowerCase();
    const loginFailKey = `login-fail:${normalizedIdentifier}`;

    if (isRateLimited(loginFailKey, 10)) {
      res.status(429).json({
        error: 'Too many failed login attempts. Please try again later.',
        code: 'TOO_MANY_LOGIN_ATTEMPTS',
      });
      return;
    }

    // B. Find user by email or username (case-insensitive) in database
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: normalizedIdentifier },
          { username: { equals: rawIdentifier, mode: 'insensitive' } },
        ],
      },
    });

    // C. Verify user existence and local password presence (avoid leaking Google account status)
    if (!user || !user.passwordHash) {
      recordAttempt(loginFailKey, 10, IP_RATE_WINDOW_MS);
      res.status(401).json({ error: 'Invalid credentials.', code: 'INVALID_CREDENTIALS' });
      return;
    }

    // D. Verify password using bcrypt
    const passwordValid = await comparePassword(password, user.passwordHash);
    if (!passwordValid) {
      recordAttempt(loginFailKey, 10, IP_RATE_WINDOW_MS);
      res.status(401).json({ error: 'Invalid credentials.', code: 'INVALID_CREDENTIALS' });
      return;
    }

    clearAttempts(loginFailKey);

    // D2. Enforce email verification for local accounts (without enabling email spam or lockout bypass)
    if (!user.emailVerified) {
      if (isRateLimited(`verify-email:${user.email}`, MAX_CODE_FAILURES)) {
        res.status(429).json({
          error: 'Too many failed verification attempts. Please try again later.',
          code: 'EMAIL_VERIF_LOCKED',
        });
        return;
      }

      const needsFreshCode =
        !user.emailVerificationCodeHash ||
        !user.emailVerificationExpiry ||
        user.emailVerificationExpiry <= new Date();

      if (needsFreshCode) {
        const cooldownKey = `resend-verif-id:${user.email}`;
        const cooldown = recordAttempt(cooldownKey, 1, RESEND_COOLDOWN_MS);
        if (cooldown.limited) {
          res.status(429).json({
            error: 'Please wait a minute before requesting a new code.',
            code: 'RESEND_COOLDOWN',
          });
          return;
        }
        try {
          await issueEmailVerification(user.id, user.email);
        } catch (mailError) {
          clearAttempts(cooldownKey);
          throw mailError;
        }
      }

      res.status(403).json({
        error: 'Please verify your email address with the code sent to your inbox.',
        code: 'EMAIL_NOT_VERIFIED',
        requiresVerification: true,
        email: user.email,
      });
      return;
    }

    // D3. Check if 2FA is enabled for this user
    if (user.twoFactorEnabled && user.twoFactorMethod !== 'NONE') {
      const challenge = await startTwoFactorChallenge(user);
      res.status(200).json({
        message: 'Two-factor authentication required.',
        requires2FA: true,
        ...challenge,
      });
      return;
    }

    // Update user status to ONLINE via Prisma ORM
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: { status: 'ONLINE' },
    });

    // E. Generate JWT session token
    const token = generateToken({
      userId: user.id,
      username: user.username,
    });

    res.status(200).json({
      message: 'Login successful!',
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        email: updatedUser.email,
        avatarUrl: updatedUser.avatarUrl,
        bio: updatedUser.bio,
        status: updatedUser.status,
      },
      token,
    });
  } catch (error) {
    if (error instanceof RouteHttpError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('[Auth Error] /login:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

const verifyEmailSchema = z.object({
  email: z.string().email('Invalid email address format'),
  code: z.string().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
});

const resendVerificationSchema = z.object({
  email: z.string().email('Invalid email address format'),
});

/**
 * Route: POST /api/auth/verify-email
 * Description: Verify user email using the 6-digit code and log the player in
 */
authRouter.post('/verify-email', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = verifyEmailSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message, code: 'VALIDATION_ERROR' });
      return;
    }

    const email = parseResult.data.email.toLowerCase();
    const { code } = parseResult.data;
    const lockKey = `verify-email:${email}`;

    if (isRateLimited(lockKey, MAX_CODE_FAILURES)) {
      res.status(429).json({
        error: 'Too many failed verification attempts. Please try again later.',
        code: 'EMAIL_VERIF_LOCKED',
      });
      return;
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (
      !user ||
      user.emailVerified ||
      !user.emailVerificationCodeHash ||
      !user.emailVerificationExpiry
    ) {
      const failure = recordCodeFailure(lockKey, MAX_CODE_FAILURES, CODE_LOCK_WINDOW_MS);
      if (failure.locked) {
        res.status(429).json({
          error: 'Too many failed verification attempts. Please try again later.',
          code: 'EMAIL_VERIF_LOCKED',
        });
        return;
      }
      res.status(400).json({
        error: 'Invalid or expired verification code.',
        code: 'EMAIL_VERIF_INVALID',
      });
      return;
    }

    if (
      user.emailVerificationExpiry <= new Date() ||
      !codesMatch(code, user.emailVerificationCodeHash)
    ) {
      const failure = recordCodeFailure(lockKey, MAX_CODE_FAILURES, CODE_LOCK_WINDOW_MS);
      if (failure.locked) {
        await prisma.user.updateMany({
          where: { id: user.id },
          data: { emailVerificationCodeHash: null, emailVerificationExpiry: null },
        });
        res.status(429).json({
          error: 'Too many failed verification attempts. Please try again later.',
          code: 'EMAIL_VERIF_LOCKED',
        });
        return;
      }
      res.status(400).json({
        error: 'Invalid or expired verification code.',
        code: 'EMAIL_VERIF_INVALID',
      });
      return;
    }

    const has2FA = user.twoFactorEnabled && user.twoFactorMethod !== 'NONE';
    const consumed = await prisma.user.updateMany({
      where: {
        id: user.id,
        emailVerified: false,
        emailVerificationCodeHash: user.emailVerificationCodeHash,
        emailVerificationExpiry: { gt: new Date() },
      },
      data: {
        emailVerified: true,
        emailVerificationCodeHash: null,
        emailVerificationExpiry: null,
        ...(has2FA ? {} : { status: 'ONLINE' }),
      },
    });

    if (consumed.count === 0) {
      res.status(400).json({
        error: 'Invalid or expired verification code.',
        code: 'EMAIL_VERIF_INVALID',
      });
      return;
    }

    clearAttempts(lockKey);

    if (has2FA) {
      const challenge = await startTwoFactorChallenge(user);
      res.status(200).json({
        message: 'Email verified! Two-factor authentication required.',
        requires2FA: true,
        ...challenge,
      });
      return;
    }

    const token = generateToken({
      userId: user.id,
      username: user.username,
    });

    res.status(200).json({
      message: 'Email verified successfully!',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        status: 'ONLINE',
      },
      token,
    });
  } catch (error) {
    if (error instanceof RouteHttpError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('[Auth Error] /verify-email:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

const RESEND_VERIFICATION_MESSAGE =
  'If an unverified account exists for this email, a new code has been sent.';

/**
 * Route: POST /api/auth/resend-verification
 * Description: Re-send a 6-digit verification code if the account is unverified (anti-enumeration & lockout-safe)
 */
authRouter.post('/resend-verification', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = resendVerificationSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message, code: 'VALIDATION_ERROR' });
      return;
    }

    const ipLimit = recordAttempt(`resend-verif-ip:${getClientIp(req)}`, 10, IP_RATE_WINDOW_MS);
    if (ipLimit.limited) {
      res.status(429).json({ error: 'Too many requests. Please try again later.', code: 'TOO_MANY_REQUESTS' });
      return;
    }

    const email = parseResult.data.email.toLowerCase();
    const cooldownKey = `resend-verif-id:${email}`;
    const cooldownLimit = recordAttempt(cooldownKey, 1, RESEND_COOLDOWN_MS);
    if (cooldownLimit.limited) {
      res.status(429).json({
        error: 'Please wait a minute before requesting a new code.',
        code: 'RESEND_COOLDOWN',
      });
      return;
    }

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.emailVerified || isRateLimited(`verify-email:${email}`, MAX_CODE_FAILURES)) {
      res.status(200).json({ message: RESEND_VERIFICATION_MESSAGE });
      return;
    }

    try {
      await issueEmailVerification(user.id, user.email);
    } catch (mailError) {
      clearAttempts(cooldownKey);
      throw mailError;
    }

    res.status(200).json({ message: RESEND_VERIFICATION_MESSAGE });
  } catch (error) {
    console.error('[Auth Error] /resend-verification:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

const twoFactorVerifySchema = z.object({
  tempToken: z.string().min(1, 'Temporary 2FA token is required'),
  code: z.string().regex(/^\d{6}$/, '2FA code must be 6 digits'),
});

const twoFactorCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, '2FA code must be 6 digits'),
  currentPassword: z.string().max(72, 'Password cannot exceed 72 characters').optional(),
});

const twoFactorPasswordSchema = z.object({
  currentPassword: z.string().max(72, 'Password cannot exceed 72 characters').optional(),
});

async function verifyCurrentPasswordFor2faSetup(
  user: { id: string; passwordHash: string | null },
  rawPassword: string | undefined
): Promise<{ ok: true } | { ok: false; status: number; error: string; code: string }> {
  if (!user.passwordHash) {
    return { ok: true };
  }

  const lockKey = `enable2fa-pw:${user.id}`;
  if (isRateLimited(lockKey, 5)) {
    return {
      ok: false,
      status: 429,
      error: 'Too many failed password attempts. Please try again later.',
      code: 'TOO_MANY_ATTEMPTS',
    };
  }

  if (!rawPassword) {
    return {
      ok: false,
      status: 400,
      error: 'Current password is required to enable 2FA.',
      code: 'CURRENT_PASSWORD_REQUIRED',
    };
  }

  const valid = await comparePassword(rawPassword, user.passwordHash);
  if (!valid) {
    recordAttempt(lockKey, 5, IP_RATE_WINDOW_MS);
    return {
      ok: false,
      status: 401,
      error: 'Current password is incorrect.',
      code: 'INVALID_CURRENT_PASSWORD',
    };
  }

  clearAttempts(lockKey);
  return { ok: true };
}

async function sendEmail2faCodeGuarded(
  userId: string,
  email: string
): Promise<{ ok: true } | { ok: false; status: number; error: string; code: string }> {
  if (isRateLimited(`2fa:${userId}`, MAX_CODE_FAILURES)) {
    return {
      ok: false,
      status: 429,
      error: 'Too many failed 2FA attempts. Please wait before trying again.',
      code: '2FA_LOCKED',
    };
  }

  const cooldownKey = `2fa-email-cooldown:${userId}`;
  const cooldown = recordAttempt(cooldownKey, 1, RESEND_COOLDOWN_MS);
  if (cooldown.limited) {
    return {
      ok: false,
      status: 429,
      error: 'Please wait a minute before requesting a new code.',
      code: '2FA_COOLDOWN',
    };
  }

  try {
    await issueTwoFactorEmailCode(userId, email);
    return { ok: true };
  } catch (err) {
    clearAttempts(cooldownKey);
    throw err;
  }
}

/**
 * Route: POST /api/auth/2fa/verify
 * Description: Verify 2FA code (EMAIL or TOTP) during login and issue full JWT
 */
authRouter.post('/2fa/verify', async (req: Request, res: Response): Promise<void> => {
  let acquiredHash: string | null = null;
  try {
    const parseResult = twoFactorVerifySchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message, code: '2FA_CODE_FORMAT' });
      return;
    }

    const { tempToken, code } = parseResult.data;
    const tempTokenHash = hashVerificationCode(tempToken);

    if (consumedTempTokens.has(tempTokenHash)) {
      res.status(401).json({
        error: '2FA session already used. Please log in again.',
        code: '2FA_SESSION_USED',
      });
      return;
    }

    if (inFlightTempTokens.has(tempTokenHash)) {
      res.status(409).json({
        error: '2FA verification is already in progress.',
        code: '2FA_IN_PROGRESS',
      });
      return;
    }

    inFlightTempTokens.set(tempTokenHash, true, 60_000);
    acquiredHash = tempTokenHash;

    const payload = verifyTemp2faToken(tempToken);
    if (!payload) {
      res.status(401).json({
        error: '2FA session expired. Please log in again.',
        code: '2FA_SESSION_EXPIRED',
      });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.twoFactorEnabled || user.twoFactorMethod === 'NONE') {
      res.status(400).json({ error: '2FA is not enabled for this account.', code: '2FA_NOT_ENABLED' });
      return;
    }

    if (user.twoFactorMethod !== payload.method) {
      res.status(401).json({ error: '2FA method mismatch. Please log in again.', code: '2FA_METHOD_MISMATCH' });
      return;
    }

    const check = await verifyTwoFactorAttempt(user, code, { status: 'ONLINE' });
    if (!check.valid) {
      res.status(check.status).json({
        error: check.error || 'Invalid 2FA code.',
        code: check.code || '2FA_CODE_INVALID',
      });
      return;
    }

    consumedTempTokens.set(tempTokenHash, true, 5 * 60 * 1000);

    const token = generateToken({
      userId: user.id,
      username: user.username,
    });

    res.status(200).json({
      message: 'Login successful!',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        status: 'ONLINE',
      },
      token,
    });
  } catch (error) {
    console.error('[Auth Error] /2fa/verify:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  } finally {
    if (acquiredHash) {
      inFlightTempTokens.delete(acquiredHash);
    }
  }
});

/**
 * Route: POST /api/auth/2fa/resend-email
 * Description: Resend the 2FA email code during login challenge
 */
authRouter.post('/2fa/resend-email', async (req: Request, res: Response): Promise<void> => {
  try {
    const ipLimit = recordAttempt(`2fa-resend-ip:${getClientIp(req)}`, 10, IP_RATE_WINDOW_MS);
    if (ipLimit.limited) {
      res.status(429).json({ error: 'Too many requests. Please try again later.', code: 'TOO_MANY_REQUESTS' });
      return;
    }

    const tempToken = typeof req.body?.tempToken === 'string' ? req.body.tempToken : '';
    const payload = verifyTemp2faToken(tempToken);
    if (!payload || payload.method !== 'EMAIL') {
      res.status(401).json({ error: 'Invalid or expired 2FA session.', code: '2FA_SESSION_EXPIRED' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.twoFactorEnabled || user.twoFactorMethod !== 'EMAIL') {
      res.status(400).json({ error: 'Email 2FA is not active for this account.', code: '2FA_EMAIL_NOT_ACTIVE' });
      return;
    }

    const sendResult = await sendEmail2faCodeGuarded(user.id, user.email);
    if (!sendResult.ok) {
      res.status(sendResult.status).json({ error: sendResult.error, code: sendResult.code });
      return;
    }

    res.status(200).json({ message: 'A new 2FA code has been sent to your email.' });
  } catch (error) {
    console.error('[Auth Error] /2fa/resend-email:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/2fa/totp/setup
 * Description: Generate a TOTP secret and QR code for Google Authenticator
 */
authRouter.post('/2fa/totp/setup', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const setupLimit = recordAttempt(`totp-setup:${userId}`, 10, IP_RATE_WINDOW_MS);
    if (setupLimit.limited || isRateLimited(`totp-enable:${userId}`, MAX_CODE_FAILURES)) {
      res.status(429).json({
        error: 'Too many TOTP setup attempts. Please try again later.',
        code: 'TOTP_LOCKED',
      });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      res.status(404).json({ error: 'User not found.', code: 'USER_NOT_FOUND' });
      return;
    }

    if (!user.emailVerified) {
      res.status(400).json({
        error: 'Your email must be verified before enabling Google Authenticator 2FA.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    if (user.twoFactorEnabled) {
      res.status(400).json({
        error: '2FA is already enabled. Disable it first before reconfiguring.',
        code: '2FA_ALREADY_ENABLED',
      });
      return;
    }

    const secret = generateSecret();
    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorSecret: encryptTotpSecret(secret) },
    });

    const otpauthUrl = generateURI({
      issuer: 'Transcendence',
      label: user.email,
      secret,
    });
    const qrCodeUrl = await QRCode.toDataURL(otpauthUrl);

    res.status(200).json({ qrCodeUrl, secret });
  } catch (error) {
    console.error('[Auth Error] /2fa/totp/setup:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/2fa/totp/enable
 * Description: Confirm TOTP setup with current password (if any) and 6-digit code from Google Authenticator
 */
authRouter.post('/2fa/totp/enable', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parseResult = twoFactorCodeSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message, code: '2FA_CODE_FORMAT' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) {
      res.status(404).json({ error: 'User not found.', code: 'USER_NOT_FOUND' });
      return;
    }

    if (!user.emailVerified) {
      res.status(400).json({
        error: 'Your email must be verified before enabling Google Authenticator 2FA.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    if (!user.twoFactorSecret) {
      res.status(400).json({ error: 'Please start TOTP setup first.', code: 'TOTP_SETUP_REQUIRED' });
      return;
    }

    if (user.twoFactorEnabled) {
      res.status(400).json({ error: '2FA is already enabled. Disable it first.', code: '2FA_ALREADY_ENABLED' });
      return;
    }

    const pwCheck = await verifyCurrentPasswordFor2faSetup(user, parseResult.data.currentPassword);
    if (!pwCheck.ok) {
      res.status(pwCheck.status).json({ error: pwCheck.error, code: pwCheck.code });
      return;
    }

    const totpLockKey = `totp-enable:${user.id}`;
    if (isRateLimited(totpLockKey, MAX_CODE_FAILURES)) {
      res.status(429).json({
        error: 'Too many failed TOTP attempts. Please restart setup later.',
        code: 'TOTP_LOCKED',
      });
      return;
    }

    const result = verifyTotpToken(parseResult.data.code, user.twoFactorSecret);
    if (!result.valid) {
      const failure = recordCodeFailure(totpLockKey, MAX_CODE_FAILURES, CODE_LOCK_WINDOW_MS);
      if (failure.locked) {
        await prisma.user.update({
          where: { id: user.id },
          data: { twoFactorSecret: null },
        });
        res.status(429).json({
          error: 'Too many failed TOTP attempts. Setup has been reset; please start again later.',
          code: 'TOTP_LOCKED',
        });
        return;
      }
      res.status(400).json({ error: 'Invalid authenticator code.', code: '2FA_TOTP_INVALID' });
      return;
    }

    clearAttempts(totpLockKey);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorMethod: 'TOTP',
        twoFactorCodeHash: null,
        twoFactorCodeExpiry: null,
        twoFactorLastTotpStep: result.timeStep,
      },
    });

    res.status(200).json({ message: 'Google Authenticator 2FA enabled.', twoFactorMethod: 'TOTP' });
  } catch (error) {
    console.error('[Auth Error] /2fa/totp/enable:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/2fa/email/enable
 * Description: Enable 2FA via verified email address (requires current password when account has one)
 */
authRouter.post('/2fa/email/enable', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parseResult = twoFactorPasswordSchema.safeParse(req.body ?? {});
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message, code: 'VALIDATION_ERROR' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) {
      res.status(404).json({ error: 'User not found.', code: 'USER_NOT_FOUND' });
      return;
    }

    if (user.twoFactorEnabled) {
      res.status(400).json({ error: '2FA is already enabled. Disable it first.', code: '2FA_ALREADY_ENABLED' });
      return;
    }

    if (!user.emailVerified) {
      res.status(400).json({
        error: 'Your email must be verified before enabling Email 2FA.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    const pwCheck = await verifyCurrentPasswordFor2faSetup(user, parseResult.data.currentPassword);
    if (!pwCheck.ok) {
      res.status(pwCheck.status).json({ error: pwCheck.error, code: pwCheck.code });
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorMethod: 'EMAIL',
        twoFactorSecret: null,
        twoFactorCodeHash: null,
        twoFactorCodeExpiry: null,
        twoFactorLastTotpStep: null,
      },
    });

    res.status(200).json({ message: 'Email 2FA enabled.', twoFactorMethod: 'EMAIL' });
  } catch (error) {
    console.error('[Auth Error] /2fa/email/enable:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/2fa/send-action-code
 * Description: Send a 2FA email code for sensitive account actions (disable 2FA, delete account)
 */
authRouter.post('/2fa/send-action-code', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const ipLimit = recordAttempt(`2fa-action-ip:${getClientIp(req)}`, 15, IP_RATE_WINDOW_MS);
    if (ipLimit.limited) {
      res.status(429).json({ error: 'Too many requests. Please try again later.', code: 'TOO_MANY_REQUESTS' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user || !user.twoFactorEnabled || user.twoFactorMethod !== 'EMAIL') {
      res.status(400).json({ error: 'Email 2FA is not active on this account.', code: '2FA_EMAIL_NOT_ACTIVE' });
      return;
    }

    const sendResult = await sendEmail2faCodeGuarded(user.id, user.email);
    if (!sendResult.ok) {
      res.status(sendResult.status).json({ error: sendResult.error, code: sendResult.code });
      return;
    }

    res.status(200).json({ message: 'A verification code has been sent to your email address.' });
  } catch (error) {
    console.error('[Auth Error] /2fa/send-action-code:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/2fa/disable
 * Description: Disable 2FA for the authenticated user (requires valid 2FA code if enabled)
 */
authRouter.post('/2fa/disable', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) {
      res.status(404).json({ error: 'User not found.', code: 'USER_NOT_FOUND' });
      return;
    }

    if (user.twoFactorEnabled && user.twoFactorMethod !== 'NONE') {
      const parseResult = twoFactorCodeSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({
          error: 'A 6-digit 2FA code is required to disable 2FA.',
          code: '2FA_CODE_FORMAT',
        });
        return;
      }
      const check = await verifyTwoFactorAttempt(user, parseResult.data.code);
      if (!check.valid) {
        res.status(check.status).json({
          error: check.error || 'Invalid 2FA code.',
          code: check.code || '2FA_CODE_INVALID',
        });
        return;
      }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: false,
        twoFactorMethod: 'NONE',
        twoFactorSecret: null,
        twoFactorCodeHash: null,
        twoFactorCodeExpiry: null,
        twoFactorLastTotpStep: null,
      },
    });

    res.status(200).json({ message: 'Two-factor authentication disabled.', twoFactorMethod: 'NONE' });
  } catch (error) {
    console.error('[Auth Error] /2fa/disable:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

const forgotPasswordSchema = z
  .object({
    identifier: z.string().trim().min(1, 'Email or username is required').optional(),
    email: z.string().trim().min(1, 'Email or username is required').optional(),
  })
  .refine((data) => Boolean(data.identifier || data.email), {
    message: 'Email or username is required',
  });

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters long')
    .max(72, 'Password cannot exceed 72 characters'),
});

/**
 * Route: POST /api/auth/forgot-password
 * Description: Send a password reset link by email using either email or username
 */
authRouter.post('/forgot-password', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = forgotPasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message, code: 'VALIDATION_ERROR' });
      return;
    }

    const ipLimit = recordAttempt(`forgot-pw-ip:${getClientIp(req)}`, 10, IP_RATE_WINDOW_MS);
    if (ipLimit.limited) {
      res.status(429).json({
        error: 'Too many requests. Please try again in a few minutes.',
        code: 'TOO_MANY_REQUESTS',
      });
      return;
    }

    const rawIdentifier = (parseResult.data.identifier || parseResult.data.email || '').trim();
    const idCooldown = recordAttempt(
      `forgot-pw-id:${rawIdentifier.toLowerCase()}`,
      1,
      FORGOT_PASSWORD_COOLDOWN_MS
    );
    if (idCooldown.limited) {
      res.status(429).json({
        error: 'Please wait a minute before requesting a new reset link.',
        code: 'RESEND_COOLDOWN',
      });
      return;
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: rawIdentifier.toLowerCase() },
          { username: { equals: rawIdentifier, mode: 'insensitive' } },
        ],
      },
    });

    if (user && !isRateLimited(`forgot-pw-user:${user.id}`, 1)) {
      recordAttempt(`forgot-pw-user:${user.id}`, 1, FORGOT_PASSWORD_COOLDOWN_MS);
      const rawToken = crypto.randomBytes(32).toString('hex');
      const expiry = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: hashVerificationCode(rawToken),
          passwordResetExpiry: expiry,
        },
      });

      try {
        await sendPasswordResetEmail(user.email, rawToken);
      } catch (mailError) {
        await prisma.user.updateMany({
          where: { id: user.id },
          data: { passwordResetTokenHash: null, passwordResetExpiry: null },
        });
        clearAttempts(`forgot-pw-id:${rawIdentifier.toLowerCase()}`);
        clearAttempts(`forgot-pw-user:${user.id}`);
        throw mailError;
      }
    }

    res.status(200).json({
      message: 'If an account exists for that email or username, a password reset link has been sent.',
    });
  } catch (error) {
    console.error('[Auth Error] /forgot-password:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/reset-password
 * Description: Reset user password using the single-use email token atomically
 */
authRouter.post('/reset-password', async (req: Request, res: Response): Promise<void> => {
  try {
    const ipLimit = recordAttempt(`reset-pw-ip:${getClientIp(req)}`, 10, IP_RATE_WINDOW_MS);
    if (ipLimit.limited) {
      res.status(429).json({
        error: 'Too many requests. Please try again later.',
        code: 'TOO_MANY_REQUESTS',
      });
      return;
    }

    const parseResult = resetPasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message, code: 'VALIDATION_ERROR' });
      return;
    }

    const { token, password } = parseResult.data;
    const tokenHash = hashVerificationCode(token);

    const user = await prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiry: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!user) {
      res.status(400).json({
        error: 'Invalid or expired password reset link.',
        code: 'RESET_TOKEN_INVALID',
      });
      return;
    }

    const passwordHash = await hashPassword(password);

    const consumed = await prisma.user.updateMany({
      where: {
        id: user.id,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiry: { gt: new Date() },
      },
      data: {
        passwordHash,
        passwordResetTokenHash: null,
        passwordResetExpiry: null,
        emailVerified: true,
        emailVerificationCodeHash: null,
        emailVerificationExpiry: null,
      },
    });

    if (consumed.count === 0) {
      res.status(400).json({
        error: 'Invalid or expired password reset link.',
        code: 'RESET_TOKEN_INVALID',
      });
      return;
    }

    res.status(200).json({
      message: 'Password reset successfully! You can now sign in.',
    });
  } catch (error) {
    console.error('[Auth Error] /reset-password:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: POST /api/auth/logout
 * Description: Log out current player and set status to OFFLINE
 */
authRouter.post('/logout', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (req.user?.userId) {
      await markUserOfflineImmediately(req.user.userId);
    }
    res.status(200).json({ message: 'Logged out successfully.' });
  } catch (error) {
    console.error('[Auth Error] /logout:', error);
    res.status(500).json({ error: 'An internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' });
  }
});

/**
 * Route: GET /api/auth/google/status
 * Description: Check whether Google OAuth is enabled and configured on server
 */
authRouter.get('/google/status', (_req: Request, res: Response): void => {
  res.status(200).json({
    enabled: isGoogleAuthConfigured(),
    clientId: process.env.GOOGLE_CLIENT_ID || null,
  });
});

function getCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Constant-time UTF-8 string comparison safe against different byte lengths.
 */
function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Route: GET /api/auth/google
 * Description: Redirect user to Google OAuth 2.0 consent page with CSRF state cookie
 */
authRouter.get('/google', (req: Request, res: Response): void => {
  if (!isGoogleAuthConfigured()) {
    res.redirect('/login?googleAuthError=not_configured');
    return;
  }
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie('oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    maxAge: 10 * 60 * 1000,
    path: '/api/auth/google',
  });
  const url = getGoogleAuthUrl(state);
  res.redirect(url);
});

/**
 * Route: GET /api/auth/google/callback
 * Description: OAuth 2.0 callback endpoint invoked by Google with authorization code
 */
authRouter.get('/google/callback', async (req: Request, res: Response): Promise<void> => {
  const { code, error, state } = req.query;
  const expectedState = getCookieValue(req.headers.cookie, 'oauth_state');
  res.clearCookie('oauth_state', {
    path: '/api/auth/google',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
  });

  if (error) {
    console.warn('[Google OAuth] Error received in callback:', error);
    const normalizedErr = error === 'access_denied' ? 'access_denied' : 'oauth_error';
    res.redirect(`/login?googleAuthError=${normalizedErr}`);
    return;
  }

  if (
    !state ||
    typeof state !== 'string' ||
    !expectedState ||
    !timingSafeStringEqual(state, expectedState)
  ) {
    res.redirect('/login?googleAuthError=invalid_state');
    return;
  }

  if (!code || typeof code !== 'string') {
    res.redirect('/login?googleAuthError=missing_code');
    return;
  }

  try {
    const { access_token } = await exchangeCodeForTokens(code);
    const googleUser = await getGoogleUserInfo(access_token);
    const user = await resolveGoogleLoginUser(googleUser);

    let exchangePayload: OAuthExchangePayload;
    if (user.twoFactorEnabled && user.twoFactorMethod !== 'NONE') {
      const challenge = await startTwoFactorChallenge(user);
      exchangePayload = {
        message: 'Two-factor authentication required.',
        requires2FA: true,
        ...challenge,
      };
    } else {
      const token = generateToken({
        userId: user.id,
        username: user.username,
      });
      exchangePayload = {
        message: 'Google login successful!',
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          avatarUrl: user.avatarUrl,
          bio: user.bio,
          status: user.status,
        },
      };
    }

    const oauthCode = issueOAuthExchangeCode(exchangePayload);
    res.redirect(`/login?oauthCode=${encodeURIComponent(oauthCode)}`);
  } catch (err) {
    if (err instanceof GoogleAuthConflictError) {
      res.redirect(`/login?googleAuthError=${encodeURIComponent(err.code)}`);
      return;
    }
    if (err instanceof RouteHttpError) {
      res.redirect(`/login?googleAuthError=${encodeURIComponent(err.code.toLowerCase())}`);
      return;
    }
    console.error('[Google OAuth Callback Error]:', err);
    res.redirect('/login?googleAuthError=server_error');
  }
});

const oauthExchangeSchema = z.object({
  code: z.string().min(1, 'OAuth exchange code is required'),
});

/**
 * Route: POST /api/auth/google/exchange
 * Description: Exchange a short-lived single-use opaque OAuth code for JWT or 2FA challenge
 */
authRouter.post('/google/exchange', (req: Request, res: Response): void => {
  const ipLimit = recordAttempt(`oauth-exchange-ip:${getClientIp(req)}`, 20, IP_RATE_WINDOW_MS);
  if (ipLimit.limited) {
    res.status(429).json({ error: 'Too many requests. Please try again later.', code: 'TOO_MANY_REQUESTS' });
    return;
  }

  const parseResult = oauthExchangeSchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({ error: parseResult.error.errors[0].message, code: 'VALIDATION_ERROR' });
    return;
  }

  const payload = oauthExchangeStore.take(hashVerificationCode(parseResult.data.code));
  if (!payload) {
    res.status(401).json({
      error: 'OAuth session expired. Please try signing in with Google again.',
      code: 'OAUTH_SESSION_EXPIRED',
    });
    return;
  }

  res.status(200).json(payload);
});

// Schema for client-side Google ID token authentication (e.g. Google One Tap / Button)
const googleCredentialSchema = z.object({
  credential: z.string().min(1, 'Google credential token is required'),
});

/**
 * Route: POST /api/auth/google
 * Description: Direct authentication with Google ID token from frontend
 */
authRouter.post('/google', async (req: Request, res: Response): Promise<void> => {
  const ipLimit = recordAttempt(`google-token-ip:${getClientIp(req)}`, 20, IP_RATE_WINDOW_MS);
  if (ipLimit.limited) {
    res.status(429).json({ error: 'Too many requests. Please try again later.', code: 'TOO_MANY_REQUESTS' });
    return;
  }

  const parseResult = googleCredentialSchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({ error: parseResult.error.errors[0].message, code: 'VALIDATION_ERROR' });
    return;
  }

  try {
    const googleUser = await verifyGoogleIdToken(parseResult.data.credential);
    const user = await resolveGoogleLoginUser(googleUser);

    if (user.twoFactorEnabled && user.twoFactorMethod !== 'NONE') {
      const challenge = await startTwoFactorChallenge(user);
      res.status(200).json({
        message: 'Two-factor authentication required.',
        requires2FA: true,
        ...challenge,
      });
      return;
    }

    const token = generateToken({
      userId: user.id,
      username: user.username,
    });

    res.status(200).json({
      message: 'Google login successful!',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        status: user.status,
      },
    });
  } catch (err) {
    if (err instanceof GoogleAuthConflictError) {
      res.status(err.code === 'google_account_conflict' ? 409 : 400).json({
        error: err.message,
        code: err.code.toUpperCase(),
      });
      return;
    }
    if (err instanceof RouteHttpError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    console.error('[Google Credential Auth Error]:', err);
    res.status(401).json({ error: 'Failed to verify Google credential.', code: 'GOOGLE_CREDENTIAL_INVALID' });
  }
});
