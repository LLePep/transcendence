import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import { prisma } from '../db.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { generateToken, generateTemp2faToken, verifyTemp2faToken } from '../utils/jwt.js';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/mail.service.js';
import {
  hashCode as hashVerificationCode,
  codesMatch,
  issueTwoFactorEmailCode,
  verifyUserTwoFactorCode,
  TWO_FACTOR_EMAIL_TTL_MS,
  RESEND_COOLDOWN_MS,
} from '../utils/twoFactor.js';
import {
  isGoogleAuthConfigured,
  getGoogleAuthUrl,
  exchangeCodeForTokens,
  getGoogleUserInfo,
  verifyGoogleIdToken,
  formatGoogleUsername,
} from '../services/googleAuth.service.js';

export const authRouter = Router();

const VERIFICATION_TTL_MS = 15 * 60 * 1000;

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

  await sendVerificationEmail(email, code);
}

/**
 * Starts a 2FA login challenge (sends email OTP if method is EMAIL) and returns tempToken + method.
 */
async function startTwoFactorChallenge(user: {
  id: string;
  email: string;
  twoFactorMethod: 'NONE' | 'EMAIL' | 'TOTP';
}): Promise<{ tempToken: string; twoFactorMethod: 'EMAIL' | 'TOTP' }> {
  const method = user.twoFactorMethod === 'EMAIL' ? 'EMAIL' : 'TOTP';
  if (method === 'EMAIL') {
    await issueTwoFactorEmailCode(user.id, user.email);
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
  password: z.string().min(6, 'Password must be at least 6 characters long')
});

// 2. Validation schema for login (Zod)
const loginSchema = z.object({
  identifier: z.string().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required')
});

/**
 * Route: POST /api/auth/register
 * Description: Register a new player account
 */
authRouter.post('/register', async (req: Request, res: Response): Promise<void> => {
  try {
    // A. Validate input payload
    const parseResult = registerSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.errors[0].message
      });
      return;
    }

    const { username, email, password } = parseResult.data;

    // B. Check if username or email is already registered in database
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: email.toLowerCase() },
          { username: username }
        ]
      }
    });

    if (existingUser) {
      const field = existingUser.email === email.toLowerCase() ? 'Email' : 'Username';
      res.status(400).json({ error: `${field} is already in use.` });
      return;
    }

    // C. Hash password
    const passwordHash = await hashPassword(password);

    // D. Create user (unverified) and initialize statistics in PostgreSQL
    const newUser = await prisma.user.create({
      data: {
        username,
        email: email.toLowerCase(),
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
            rating: 1000 // Default initial ranking score
          }
        }
      },
      select: {
        id: true,
        username: true,
        email: true,
        avatarUrl: true,
        bio: true,
        status: true,
        createdAt: true
      }
    });

    // E. Issue 6-digit email verification code
    await issueEmailVerification(newUser.id, newUser.email);

    res.status(201).json({
      message: 'Account created! Please verify your email with the code sent to your inbox.',
      requiresVerification: true,
      email: newUser.email,
      user: newUser
    });
  } catch (error) {
    console.error('[Auth Error] /register:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/login
 * Description: Authenticate an existing player
 */
authRouter.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    // A. Validate input payload
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.errors[0].message
      });
      return;
    }

    const { identifier, password } = parseResult.data;

    // B. Find user by email or username in database
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier.toLowerCase() },
          { username: identifier }
        ]
      }
    });

    // C. Verify user existence
    if (!user) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    // Check if the user signed up via Google and has no local password
    if (!user.passwordHash) {
      res.status(400).json({
        error: 'Cet utilisateur est associé à un compte Google. Veuillez vous connecter avec Google.',
      });
      return;
    }

    // D. Verify password using bcrypt
    const passwordValid = await comparePassword(password, user.passwordHash);
    if (!passwordValid) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    // D2. Enforce email verification for local accounts
    if (!user.emailVerified) {
      const needsFreshCode =
        !user.emailVerificationCodeHash ||
        !user.emailVerificationExpiry ||
        user.emailVerificationExpiry <= new Date();

      if (needsFreshCode) {
        await issueEmailVerification(user.id, user.email);
      }

      res.status(403).json({
        error: 'Veuillez vérifier votre adresse email avec le code envoyé par mail.',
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
      data: { status: 'ONLINE' }
    });

    // E. Generate JWT session token
    const token = generateToken({
      userId: user.id,
      username: user.username
    });

    res.status(200).json({
      message: 'Login successful!',
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        email: updatedUser.email,
        avatarUrl: updatedUser.avatarUrl,
        bio: updatedUser.bio,
        status: updatedUser.status
      },
      token
    });
  } catch (error) {
    console.error('[Auth Error] /login:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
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
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const email = parseResult.data.email.toLowerCase();
    const { code } = parseResult.data;

    const user = await prisma.user.findUnique({ where: { email } });
    if (
      !user ||
      user.emailVerified ||
      !user.emailVerificationCodeHash ||
      !user.emailVerificationExpiry
    ) {
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    if (user.emailVerificationExpiry <= new Date() || !codesMatch(code, user.emailVerificationCodeHash)) {
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        emailVerificationCodeHash: null,
        emailVerificationExpiry: null,
        status: 'ONLINE',
      },
    });

    const token = generateToken({
      userId: updatedUser.id,
      username: updatedUser.username,
    });

    res.status(200).json({
      message: 'Email verified successfully!',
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
    console.error('[Auth Error] /verify-email:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/resend-verification
 * Description: Re-send a 6-digit verification code if the account is unverified
 */
authRouter.post('/resend-verification', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = resendVerificationSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const email = parseResult.data.email.toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.emailVerified) {
      res.status(200).json({
        message: 'If an unverified account exists for this email, a new code has been sent.',
      });
      return;
    }

    // Enforce cooldown so users cannot spam the SMTP server
    if (user.emailVerificationExpiry) {
      const issuedAtMs = user.emailVerificationExpiry.getTime() - VERIFICATION_TTL_MS;
      if (Date.now() - issuedAtMs < RESEND_COOLDOWN_MS) {
        res.status(429).json({ error: 'Please wait a minute before requesting a new code.' });
        return;
      }
    }

    await issueEmailVerification(user.id, user.email);
    res.status(200).json({ message: 'A new verification code has been sent.' });
  } catch (error) {
    console.error('[Auth Error] /resend-verification:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

const twoFactorVerifySchema = z.object({
  tempToken: z.string().min(1, 'Temporary 2FA token is required'),
  code: z.string().regex(/^\d{6}$/, '2FA code must be 6 digits'),
});

const twoFactorCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, '2FA code must be 6 digits'),
});

/**
 * Route: POST /api/auth/2fa/verify
 * Description: Verify 2FA code (EMAIL or TOTP) during login and issue full JWT
 */
authRouter.post('/2fa/verify', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = twoFactorVerifySchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const { tempToken, code } = parseResult.data;
    const payload = verifyTemp2faToken(tempToken);
    if (!payload) {
      res.status(401).json({ error: '2FA session expired. Please log in again.' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user) {
      res.status(400).json({ error: '2FA is not enabled for this account.' });
      return;
    }

    const check = verifyUserTwoFactorCode(user, code);
    if (!check.valid) {
      res.status(401).json({ error: check.error || 'Invalid 2FA code.' });
      return;
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorCodeHash: null,
        twoFactorCodeExpiry: null,
        status: 'ONLINE',
      },
    });

    const token = generateToken({
      userId: updatedUser.id,
      username: updatedUser.username,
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
    console.error('[Auth Error] /2fa/verify:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/2fa/resend-email
 * Description: Resend the 2FA email code during login challenge
 */
authRouter.post('/2fa/resend-email', async (req: Request, res: Response): Promise<void> => {
  try {
    const tempToken = typeof req.body?.tempToken === 'string' ? req.body.tempToken : '';
    const payload = verifyTemp2faToken(tempToken);
    if (!payload || payload.method !== 'EMAIL') {
      res.status(401).json({ error: 'Invalid or expired 2FA session.' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.twoFactorEnabled || user.twoFactorMethod !== 'EMAIL') {
      res.status(400).json({ error: 'Email 2FA is not active for this account.' });
      return;
    }

    if (user.twoFactorCodeExpiry) {
      const issuedAtMs = user.twoFactorCodeExpiry.getTime() - TWO_FACTOR_EMAIL_TTL_MS;
      if (Date.now() - issuedAtMs < RESEND_COOLDOWN_MS) {
        res.status(429).json({ error: 'Please wait a minute before requesting a new code.' });
        return;
      }
    }

    await issueTwoFactorEmailCode(user.id, user.email);
    res.status(200).json({ message: 'A new 2FA code has been sent to your email.' });
  } catch (error) {
    console.error('[Auth Error] /2fa/resend-email:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/2fa/totp/setup
 * Description: Generate a TOTP secret and QR code for Google Authenticator
 */
authRouter.post('/2fa/totp/setup', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (user.twoFactorEnabled) {
      res.status(400).json({ error: '2FA is already enabled. Disable it first before reconfiguring.' });
      return;
    }

    const secret = generateSecret();
    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorSecret: secret },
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
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/2fa/totp/enable
 * Description: Confirm TOTP setup with a 6-digit code from Google Authenticator
 */
authRouter.post('/2fa/totp/enable', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parseResult = twoFactorCodeSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user || !user.twoFactorSecret) {
      res.status(400).json({ error: 'Please start TOTP setup first.' });
      return;
    }

    if (user.twoFactorEnabled) {
      res.status(400).json({ error: '2FA is already enabled. Disable it first.' });
      return;
    }

    const result = verifySync({ token: parseResult.data.code, secret: user.twoFactorSecret });
    if (!result.valid) {
      res.status(400).json({ error: 'Invalid authenticator code.' });
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorMethod: 'TOTP',
        twoFactorCodeHash: null,
        twoFactorCodeExpiry: null,
      },
    });

    res.status(200).json({ message: 'Google Authenticator 2FA enabled.', twoFactorMethod: 'TOTP' });
  } catch (error) {
    console.error('[Auth Error] /2fa/totp/enable:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/2fa/email/enable
 * Description: Enable 2FA via verified email address
 */
authRouter.post('/2fa/email/enable', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (user.twoFactorEnabled) {
      res.status(400).json({ error: '2FA is already enabled. Disable it first.' });
      return;
    }

    if (!user.emailVerified) {
      res.status(400).json({ error: 'Your email must be verified before enabling Email 2FA.' });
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
      },
    });

    res.status(200).json({ message: 'Email 2FA enabled.', twoFactorMethod: 'EMAIL' });
  } catch (error) {
    console.error('[Auth Error] /2fa/email/enable:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/2fa/send-action-code
 * Description: Send a 2FA email code for sensitive account actions (disable 2FA, delete account)
 */
authRouter.post('/2fa/send-action-code', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user || !user.twoFactorEnabled || user.twoFactorMethod !== 'EMAIL') {
      res.status(400).json({ error: 'Email 2FA is not active on this account.' });
      return;
    }

    if (user.twoFactorCodeExpiry) {
      const issuedAtMs = user.twoFactorCodeExpiry.getTime() - TWO_FACTOR_EMAIL_TTL_MS;
      if (Date.now() - issuedAtMs < RESEND_COOLDOWN_MS) {
        res.status(429).json({ error: 'Please wait a minute before requesting a new code.' });
        return;
      }
    }

    await issueTwoFactorEmailCode(user.id, user.email);
    res.status(200).json({ message: 'Un code de vérification a été envoyé à votre adresse email.' });
  } catch (error) {
    console.error('[Auth Error] /2fa/send-action-code:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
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
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (user.twoFactorEnabled && user.twoFactorMethod !== 'NONE') {
      const parseResult = twoFactorCodeSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({ error: 'Un code 2FA à 6 chiffres est requis pour désactiver le 2FA.' });
        return;
      }
      const check = verifyUserTwoFactorCode(user, parseResult.data.code);
      if (!check.valid) {
        res.status(401).json({ error: check.error || 'Code 2FA invalide.' });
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
      },
    });

    res.status(200).json({ message: 'Two-factor authentication disabled.', twoFactorMethod: 'NONE' });
  } catch (error) {
    console.error('[Auth Error] /2fa/disable:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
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
  password: z.string().min(6, 'Password must be at least 6 characters long'),
});

/**
 * Route: POST /api/auth/forgot-password
 * Description: Send a password reset link by email using either email or username
 */
authRouter.post('/forgot-password', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = forgotPasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const rawIdentifier = (parseResult.data.identifier || parseResult.data.email || '').trim();
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: rawIdentifier.toLowerCase() },
          { username: rawIdentifier },
        ],
      },
    });

    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const expiry = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: hashVerificationCode(rawToken),
          passwordResetExpiry: expiry,
        },
      });

      await sendPasswordResetEmail(user.email, rawToken);
    }

    res.status(200).json({
      message: 'Si un compte existe pour cette adresse email, un lien de réinitialisation a été envoyé.',
    });
  } catch (error) {
    console.error('[Auth Error] /forgot-password:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/reset-password
 * Description: Reset user password using the single-use email token
 */
authRouter.post('/reset-password', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = resetPasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const { token, password } = parseResult.data;
    const tokenHash = hashVerificationCode(token);

    const user = await prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiry: { gt: new Date() },
      },
    });

    if (!user) {
      res.status(400).json({ error: 'Lien de réinitialisation invalide ou expiré.' });
      return;
    }

    const passwordHash = await hashPassword(password);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordResetTokenHash: null,
        passwordResetExpiry: null,
        emailVerified: true,
      },
    });

    res.status(200).json({
      message: 'Mot de passe réinitialisé avec succès ! Vous pouvez maintenant vous connecter.',
    });
  } catch (error) {
    console.error('[Auth Error] /reset-password:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
  }
});

/**
 * Route: POST /api/auth/logout
 * Description: Log out current player and set status to OFFLINE
 */
authRouter.post('/logout', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (req.user?.userId) {
      await prisma.user.update({
        where: { id: req.user.userId },
        data: { status: 'OFFLINE' }
      });
    }
    res.status(200).json({ message: 'Logged out successfully.' });
  } catch (error) {
    console.error('[Auth Error] /logout:', error);
    res.status(500).json({ error: 'An internal server error occurred.' });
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
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

/**
 * Route: GET /api/auth/google
 * Description: Redirect user to Google OAuth 2.0 consent page with CSRF state cookie
 */
authRouter.get('/google', (_req: Request, res: Response): void => {
  if (!isGoogleAuthConfigured()) {
    res.redirect('/login?googleAuthError=not_configured');
    return;
  }
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie('oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: true,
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
  res.clearCookie('oauth_state', { path: '/api/auth/google' });

  if (error) {
    console.warn('[Google OAuth] Error received in callback:', error);
    res.redirect(`/login?googleAuthError=${encodeURIComponent(String(error))}`);
    return;
  }

  if (
    !state ||
    typeof state !== 'string' ||
    !expectedState ||
    state.length !== expectedState.length ||
    !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(expectedState))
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

    if (!googleUser.email || !googleUser.email_verified) {
      res.redirect('/login?googleAuthError=unverified_email');
      return;
    }

    // Look for existing user by googleId or email
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { googleId: googleUser.id },
          { email: googleUser.email.toLowerCase() },
        ],
      },
    });

    if (user) {
      // Link googleId if not yet set, bypass email verification, set ONLINE, update avatar if default
      const updateData: {
        googleId?: string;
        emailVerified: boolean;
        emailVerificationCodeHash: null;
        emailVerificationExpiry: null;
        status: 'ONLINE';
        avatarUrl?: string;
      } = {
        emailVerified: true,
        emailVerificationCodeHash: null,
        emailVerificationExpiry: null,
        status: 'ONLINE',
      };
      if (!user.googleId) {
        updateData.googleId = googleUser.id;
      }
      if (googleUser.picture && (user.avatarUrl === '/uploads/default-avatar.svg' || !user.avatarUrl)) {
        updateData.avatarUrl = googleUser.picture;
      }

      user = await prisma.user.update({
        where: { id: user.id },
        data: updateData,
      });
    } else {
      // Create a new user with Google profile information
      const baseUsername = formatGoogleUsername(googleUser.name, googleUser.email);
      let finalUsername = baseUsername;
      let suffix = 1;

      // Ensure unique username
      while (await prisma.user.findUnique({ where: { username: finalUsername } })) {
        finalUsername = `${baseUsername.slice(0, 15)}_${suffix}`;
        suffix++;
      }

      user = await prisma.user.create({
        data: {
          username: finalUsername,
          email: googleUser.email.toLowerCase(),
          googleId: googleUser.id,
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
    }

    if (user.twoFactorEnabled && user.twoFactorMethod !== 'NONE') {
      const challenge = await startTwoFactorChallenge(user);
      res.redirect(
        `/login?twoFactorToken=${encodeURIComponent(challenge.tempToken)}&twoFactorMethod=${encodeURIComponent(challenge.twoFactorMethod)}`
      );
      return;
    }

    const token = generateToken({
      userId: user.id,
      username: user.username,
    });

    res.redirect(`/login?googleToken=${encodeURIComponent(token)}`);
  } catch (err) {
    console.error('[Google OAuth Callback Error]:', err);
    res.redirect('/login?googleAuthError=server_error');
  }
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
  const parseResult = googleCredentialSchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({ error: parseResult.error.errors[0].message });
    return;
  }

  try {
    const googleUser = await verifyGoogleIdToken(parseResult.data.credential);
    if (!googleUser.email || !googleUser.email_verified) {
      res.status(400).json({ error: 'Google account email must be verified.' });
      return;
    }

    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { googleId: googleUser.id },
          { email: googleUser.email.toLowerCase() },
        ],
      },
    });

    if (user) {
      const updateData: {
        googleId?: string;
        emailVerified: boolean;
        emailVerificationCodeHash: null;
        emailVerificationExpiry: null;
        status: 'ONLINE';
        avatarUrl?: string;
      } = {
        emailVerified: true,
        emailVerificationCodeHash: null,
        emailVerificationExpiry: null,
        status: 'ONLINE',
      };
      if (!user.googleId) {
        updateData.googleId = googleUser.id;
      }
      if (googleUser.picture && (user.avatarUrl === '/uploads/default-avatar.svg' || !user.avatarUrl)) {
        updateData.avatarUrl = googleUser.picture;
      }

      user = await prisma.user.update({
        where: { id: user.id },
        data: updateData,
      });
    } else {
      const baseUsername = formatGoogleUsername(googleUser.name, googleUser.email);
      let finalUsername = baseUsername;
      let suffix = 1;

      while (await prisma.user.findUnique({ where: { username: finalUsername } })) {
        finalUsername = `${baseUsername.slice(0, 15)}_${suffix}`;
        suffix++;
      }

      user = await prisma.user.create({
        data: {
          username: finalUsername,
          email: googleUser.email.toLowerCase(),
          googleId: googleUser.id,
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
    }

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
    console.error('[Google Credential Auth Error]:', err);
    res.status(401).json({ error: 'Failed to verify Google credential.' });
  }
});
