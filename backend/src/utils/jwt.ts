import jwt from 'jsonwebtoken';

// Secret signing key (configured in .env)
const JWT_SECRET = process.env.JWT_SECRET || 'dev_transcendence_secret_key_change_in_prod';
const JWT_EXPIRES_IN = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];

export interface TokenPayload {
  userId: string;
  username: string;
}

/**
 * Creates a signed JSON Web Token (JWT) containing player's ID and username.
 */
export function generateToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

/**
 * Verifies the authenticity of a JWT token.
 * Returns the payload { userId, username } if valid, or null if expired or tampered.
 */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as Partial<TokenPayload & { pending2fa?: boolean }>;
    if (
      !decoded ||
      decoded.pending2fa === true ||
      typeof decoded.userId !== 'string' ||
      typeof decoded.username !== 'string'
    ) {
      return null;
    }
    return { userId: decoded.userId, username: decoded.username };
  } catch (_error) {
    return null;
  }
}

export interface Temp2faPayload {
  userId: string;
  pending2fa: true;
  method: 'EMAIL' | 'TOTP';
}

/**
 * Creates a short-lived (5m) token used between password/OAuth login and 2FA verification.
 */
export function generateTemp2faToken(userId: string, method: 'EMAIL' | 'TOTP'): string {
  return jwt.sign({ userId, pending2fa: true, method }, JWT_SECRET, { expiresIn: '5m' });
}

/**
 * Verifies a short-lived 2FA challenge token.
 */
export function verifyTemp2faToken(token: string): Temp2faPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as Partial<Temp2faPayload>;
    if (decoded?.pending2fa === true && decoded.userId && (decoded.method === 'EMAIL' || decoded.method === 'TOTP')) {
      return decoded as Temp2faPayload;
    }
    return null;
  } catch {
    return null;
  }
}
