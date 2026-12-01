import jwt from 'jsonwebtoken';

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production.');
  }
  return 'dev_transcendence_secret_key_change_in_prod';
}

function getJwtExpiresIn(): jwt.SignOptions['expiresIn'] {
  return (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
}

export interface TokenPayload {
  userId: string;
  username: string;
}

/**
 * Creates a signed JSON Web Token (JWT) containing player's ID and username.
 */
export function generateToken(payload: TokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: getJwtExpiresIn(),
  });
}

/**
 * Verifies the authenticity of a JWT token.
 * Rejects temporary 2FA challenge tokens and returns { userId, username } if valid.
 */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as Partial<
      TokenPayload & { pending2fa?: boolean }
    >;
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
  return jwt.sign({ userId, pending2fa: true, method }, getJwtSecret(), { expiresIn: '5m' });
}

/**
 * Verifies a short-lived 2FA challenge token.
 */
export function verifyTemp2faToken(token: string): Temp2faPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as Partial<Temp2faPayload>;
    if (
      decoded?.pending2fa === true &&
      typeof decoded.userId === 'string' &&
      decoded.userId.length > 0 &&
      (decoded.method === 'EMAIL' || decoded.method === 'TOTP')
    ) {
      return decoded as Temp2faPayload;
    }
    return null;
  } catch {
    return null;
  }
}
