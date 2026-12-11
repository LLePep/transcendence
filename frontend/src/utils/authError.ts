import type { TFunction } from 'i18next';
import { ApiError } from '../services/apiClient';

const CODE_TO_KEY: Record<string, string> = {
  INVALID_CREDENTIALS: 'auth.errors.invalidCredentials',
  TOO_MANY_LOGIN_ATTEMPTS: 'auth.errors.tooManyLoginAttempts',
  TOO_MANY_ATTEMPTS: 'auth.errors.tooManyAttempts',
  TOO_MANY_REQUESTS: 'auth.errors.tooManyRequests',
  EMAIL_TAKEN: 'auth.errors.emailTaken',
  USERNAME_TAKEN: 'auth.errors.usernameTaken',
  EMAIL_OR_USERNAME_TAKEN: 'auth.errors.emailOrUsernameTaken',
  EMAIL_NOT_VERIFIED: 'auth.errors.emailNotVerified',
  EMAIL_VERIF_LOCKED: 'auth.errors.emailVerifLocked',
  EMAIL_VERIF_INVALID: 'auth.errors.emailVerifInvalid',
  RESEND_COOLDOWN: 'auth.errors.resendCooldown',
  MAIL_UNAVAILABLE: 'auth.errors.mailUnavailable',
  '2FA_NOT_ENABLED': 'auth.errors.twoFactorNotEnabled',
  '2FA_CODE_FORMAT': 'auth.errors.twoFactorCodeFormat',
  '2FA_SECRET_MISSING': 'auth.errors.twoFactorInvalid',
  '2FA_TOTP_INVALID': 'auth.errors.twoFactorTotpInvalid',
  '2FA_EMAIL_INVALID': 'auth.errors.twoFactorEmailInvalid',
  '2FA_CODE_REUSED': 'auth.errors.twoFactorCodeReused',
  '2FA_CODE_INVALID': 'auth.errors.twoFactorInvalid',
  '2FA_LOCKED': 'auth.errors.twoFactorLocked',
  '2FA_COOLDOWN': 'auth.errors.resendCooldown',
  '2FA_SESSION_USED': 'auth.errors.twoFactorSessionUsed',
  '2FA_IN_PROGRESS': 'auth.errors.twoFactorInProgress',
  '2FA_SESSION_EXPIRED': 'auth.errors.twoFactorSessionExpired',
  '2FA_METHOD_MISMATCH': 'auth.errors.twoFactorMethodMismatch',
  '2FA_EMAIL_NOT_ACTIVE': 'auth.errors.twoFactorEmailNotActive',
  '2FA_ALREADY_ENABLED': 'auth.errors.twoFactorAlreadyEnabled',
  TOTP_LOCKED: 'auth.errors.totpLocked',
  TOTP_SETUP_REQUIRED: 'auth.errors.totpSetupRequired',
  CURRENT_PASSWORD_REQUIRED: 'auth.errors.currentPasswordRequired',
  INVALID_CURRENT_PASSWORD: 'auth.errors.invalidCurrentPassword',
  PASSWORD_TOO_LONG: 'auth.errors.passwordTooLong',
  RESET_TOKEN_INVALID: 'auth.errors.resetTokenInvalid',
  OAUTH_SESSION_EXPIRED: 'auth.errors.oauthSessionExpired',
  GOOGLE_CREDENTIAL_INVALID: 'auth.errors.googleCredentialInvalid',
  GOOGLE_ACCOUNT_CONFLICT: 'auth.errors.googleConflict',
  UNVERIFIED_EMAIL: 'auth.errors.googleUnverifiedEmail',
  MISSING_GOOGLE_ID: 'auth.errors.googleGeneric',
  USERNAME_CONFLICT: 'auth.errors.usernameConflict',
  AUTH_ACCOUNT_DELETED: 'auth.errors.sessionExpired',
  AUTH_TOKEN_INVALID: 'auth.errors.sessionExpired',
  AUTH_NO_TOKEN: 'auth.errors.sessionExpired',
  AUTH_INVALID_FORMAT: 'auth.errors.sessionExpired',
  USER_NOT_FOUND: 'auth.errors.userNotFound',
  PLAYER_NOT_FOUND: 'friends.errors.userNotFound',
  INTERNAL_SERVER_ERROR: 'common.error',
  BAD_REQUEST: 'common.error',
  STATS_FETCH_FAILED: 'common.error',
  AVATAR_FILE_REQUIRED: 'profile.errors.avatarRequired',
  AVATAR_FILE_TOO_LARGE: 'profile.errors.avatarTooLarge',
  AVATAR_INVALID_FORMAT: 'profile.errors.avatarInvalidFormat',
  AVATAR_UPLOAD_FAILED: 'profile.avatarUploadFailed',
  FRIEND_USERNAME_REQUIRED: 'friends.errors.usernameRequired',
  FRIEND_USER_NOT_FOUND: 'friends.errors.userNotFound',
  FRIEND_SELF_REQUEST: 'friends.errors.selfRequest',
  FRIEND_ALREADY_FRIENDS: 'friends.errors.alreadyFriends',
  FRIEND_REQUEST_ALREADY_SENT: 'friends.errors.requestAlreadySent',
  FRIEND_REQUEST_UNABLE: 'friends.errors.blocked',
  FRIEND_BLOCKED: 'friends.errors.blocked',
  FRIEND_BLOCKED_BY_SELF: 'friends.errors.blockedBySelf',
  FRIEND_REQUEST_NOT_FOUND: 'friends.errors.requestNotFound',
  FRIEND_REQUEST_ALREADY_ACCEPTED: 'friends.errors.alreadyAccepted',
  FRIEND_ALREADY_ACCEPTED: 'friends.errors.alreadyAccepted',
  FRIEND_INVALID_STATUS: 'friends.errors.invalidStatus',
  FRIENDSHIP_NOT_FOUND: 'friends.errors.notFound',
  FRIEND_NOT_FOUND: 'friends.errors.notFound',
  FRIEND_SELF_BLOCK: 'friends.errors.selfBlock',
  FRIEND_ALREADY_BLOCKED: 'friends.errors.alreadyBlocked',
  FRIEND_BLOCK_NOT_FOUND: 'friends.errors.blockNotFound',
};

export function translateApiError(
  err: unknown,
  t: TFunction,
  fallbackKey: string
): string {
  if (err instanceof ApiError) {
    const data = err.data && typeof err.data === 'object' ? err.data : null;
    const code = data && typeof data.code === 'string' ? data.code : undefined;
    if (code && CODE_TO_KEY[code]) {
      return t(CODE_TO_KEY[code]);
    }
    if (err.status === 429) {
      return t('auth.errors.tooManyRequests');
    }
    const msg = err.message;
    if (/at least 3 characters/i.test(msg)) return t('auth.errors.usernameMin');
    if (/cannot exceed 20 characters/i.test(msg)) return t('auth.errors.usernameMax');
    if (/alphanumeric characters, hyphens/i.test(msg)) return t('auth.errors.usernameChars');
    if (/Invalid email address/i.test(msg)) return t('auth.errors.invalidEmail');
    if (/at least 6 characters/i.test(msg)) return t('auth.errors.passwordMin');
    if (/cannot exceed 72 characters/i.test(msg)) return t('auth.errors.passwordTooLong');
    if (/6 digits/i.test(msg)) return t('auth.errors.twoFactorCodeFormat');
    if (/Bio cannot exceed 160 characters/i.test(msg)) return t('profile.errors.bioMax');
    if (/Target username is required/i.test(msg)) return t('friends.usernameRequired');
    if (/Invalid file format/i.test(msg)) return t('profile.errors.avatarInvalidFormat');
    if (/File too large/i.test(msg)) return t('profile.errors.avatarTooLarge');
  }
  return t(fallbackKey);
}
