export interface GoogleUserInfo {
  id: string; // Google subject ID
  email: string;
  name: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  email_verified?: boolean;
}

const GOOGLE_FETCH_TIMEOUT_MS = 10_000;

export const isGoogleAuthConfigured = (): boolean => {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
};

/**
 * Generate Google OAuth 2.0 authorization URL
 */
export const getGoogleAuthUrl = (state: string): string => {
  const clientId = process.env.GOOGLE_CLIENT_ID || '';
  const redirectUri =
    process.env.GOOGLE_CALLBACK_URL || 'https://localhost:1026/api/auth/google/callback';

  const rootUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
  const options = {
    redirect_uri: redirectUri,
    client_id: clientId,
    response_type: 'code',
    prompt: 'select_account',
    state,
    scope: [
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/userinfo.email',
    ].join(' '),
  };

  const qs = new URLSearchParams(options);
  return `${rootUrl}?${qs.toString()}`;
};

/**
 * Exchange authorization code for Google access and ID tokens
 */
export const exchangeCodeForTokens = async (
  code: string
): Promise<{ access_token: string; id_token: string }> => {
  const clientId = process.env.GOOGLE_CLIENT_ID || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
  const redirectUri =
    process.env.GOOGLE_CALLBACK_URL || 'https://localhost:1026/api/auth/google/callback';

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(GOOGLE_FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[Google OAuth Error] Token exchange failed:', errorText);
    throw new Error('Failed to exchange authorization code with Google.');
  }

  return response.json() as Promise<{ access_token: string; id_token: string }>;
};

/**
 * Retrieve verified user profile from Google using access token
 */
export const getGoogleUserInfo = async (accessToken: string): Promise<GoogleUserInfo> => {
  const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(GOOGLE_FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[Google OAuth Error] UserInfo fetch failed:', errorText);
    throw new Error('Failed to fetch user information from Google.');
  }

  const data = (await response.json()) as any;
  if (typeof data.sub !== 'string' || !data.sub.trim()) {
    throw new Error('Missing Google user subject ID.');
  }

  return {
    id: data.sub.trim(),
    email: typeof data.email === 'string' ? data.email : '',
    name: typeof data.name === 'string' ? data.name : '',
    given_name: data.given_name,
    family_name: data.family_name,
    picture: data.picture,
    email_verified: data.email_verified === true || data.email_verified === 'true',
  };
};

/**
 * Verify Google ID token (for client-side Google Sign-In button)
 */
export const verifyGoogleIdToken = async (idToken: string): Promise<GoogleUserInfo> => {
  const expectedClientId = process.env.GOOGLE_CLIENT_ID;
  if (!expectedClientId) {
    throw new Error('Google OAuth is not configured.');
  }

  const response = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    { signal: AbortSignal.timeout(GOOGLE_FETCH_TIMEOUT_MS) }
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[Google OAuth Error] ID Token verification failed:', errorText);
    throw new Error('Invalid Google ID token.');
  }

  const data = (await response.json()) as any;
  if (data.iss !== 'accounts.google.com' && data.iss !== 'https://accounts.google.com') {
    console.error('[Google OAuth Error] ID Token issuer mismatch:', data.iss);
    throw new Error('Google ID token issuer is invalid.');
  }

  if (data.aud !== expectedClientId) {
    console.error('[Google OAuth Error] ID Token audience mismatch:', data.aud);
    throw new Error('Google ID token was not issued for this application.');
  }

  if (typeof data.sub !== 'string' || !data.sub.trim()) {
    throw new Error('Missing Google user subject ID.');
  }

  const emailVerified = data.email_verified === 'true' || data.email_verified === true;
  if (!emailVerified) {
    throw new Error('Google account email is not verified.');
  }

  return {
    id: data.sub.trim(),
    email: typeof data.email === 'string' ? data.email : '',
    name: typeof data.name === 'string' ? data.name : '',
    given_name: data.given_name,
    family_name: data.family_name,
    picture: data.picture,
    email_verified: emailVerified,
  };
};

/**
 * Helper to generate a valid unique Transcendence username from Google profile
 */
export const formatGoogleUsername = (name: string, email: string): string => {
  // Strip diacritics before keeping URL-safe username characters
  let base = (name || email.split('@')[0])
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 16);

  if (base.length < 3) {
    base = `player_${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return base;
};
