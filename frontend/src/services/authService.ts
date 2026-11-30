import {
  apiClient,
  setStoredToken,
  removeStoredToken,
  getStoredToken,
} from './apiClient';
import type {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  VerifyEmailPayload,
} from '../types/auth';

export const authService = {
  /**
   * Register a new player account with username, email, and password.
   */
  async register(payload: RegisterPayload): Promise<AuthResponse> {
    const data = await apiClient<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: false,
    });
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  },

  /**
   * Log into an existing player account using email or username + password.
   */
  async login(payload: LoginPayload): Promise<AuthResponse> {
    const data = await apiClient<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: false,
    });
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  },

  /**
   * Verify user email with the 6-digit code and store the returned JWT token.
   */
  async verifyEmail(payload: VerifyEmailPayload): Promise<AuthResponse> {
    const data = await apiClient<AuthResponse>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: false,
    });
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  },

  /**
   * Request a new 6-digit verification email.
   */
  async resendVerification(email: string): Promise<{ message: string }> {
    return apiClient<{ message: string }>('/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
      requiresAuth: false,
    });
  },

  /**
   * Verify 2FA code during login and store the final JWT token.
   */
  async verify2FA(tempToken: string, code: string): Promise<AuthResponse> {
    const data = await apiClient<AuthResponse>('/api/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ tempToken, code }),
      requiresAuth: false,
    });
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  },

  /**
   * Resend 2FA email code during login challenge.
   */
  async resend2FAEmail(tempToken: string): Promise<{ message: string }> {
    return apiClient<{ message: string }>('/api/auth/2fa/resend-email', {
      method: 'POST',
      body: JSON.stringify({ tempToken }),
      requiresAuth: false,
    });
  },

  /**
   * Start Google Authenticator (TOTP) setup for the current user.
   */
  async setupTotp2FA(): Promise<{ qrCodeUrl: string; secret: string }> {
    return apiClient<{ qrCodeUrl: string; secret: string }>('/api/auth/2fa/totp/setup', {
      method: 'POST',
    });
  },

  /**
   * Confirm TOTP setup with a 6-digit code from Google Authenticator and optional current password.
   */
  async enableTotp2FA(
    code: string,
    currentPassword?: string
  ): Promise<{ message: string; twoFactorMethod: 'TOTP' }> {
    return apiClient<{ message: string; twoFactorMethod: 'TOTP' }>('/api/auth/2fa/totp/enable', {
      method: 'POST',
      body: JSON.stringify(currentPassword ? { code, currentPassword } : { code }),
    });
  },

  /**
   * Enable 2FA via verified email address.
   */
  async enableEmail2FA(
    currentPassword?: string
  ): Promise<{ message: string; twoFactorMethod: 'EMAIL' }> {
    return apiClient<{ message: string; twoFactorMethod: 'EMAIL' }>('/api/auth/2fa/email/enable', {
      method: 'POST',
      body: JSON.stringify(currentPassword ? { currentPassword } : {}),
    });
  },

  /**
   * Request a 2FA email code for sensitive account actions (disable 2FA, delete account).
   */
  async sendAction2FACode(): Promise<{ message: string }> {
    return apiClient<{ message: string }>('/api/auth/2fa/send-action-code', {
      method: 'POST',
    });
  },

  /**
   * Disable 2FA for the current user (requires 2FA code if enabled).
   */
  async disable2FA(code?: string): Promise<{ message: string; twoFactorMethod: 'NONE' }> {
    return apiClient<{ message: string; twoFactorMethod: 'NONE' }>('/api/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify(code ? { code } : {}),
    });
  },

  /**
   * Request a password reset email link using email or username.
   */
  async forgotPassword(identifier: string): Promise<{ message: string }> {
    return apiClient<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
      requiresAuth: false,
    });
  },

  /**
   * Reset password using the token from the email link.
   */
  async resetPassword(token: string, password: string): Promise<{ message: string }> {
    return apiClient<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
      requiresAuth: false,
    });
  },

  /**
   * Remove local JWT token without calling the backend logout endpoint.
   */
  clearLocalSession(): void {
    removeStoredToken();
  },

  /**
   * Clear JWT session from local storage synchronously and notify backend using captured token.
   */
  logout(): void {
    const token = getStoredToken();
    removeStoredToken();
    if (token) {
      void apiClient('/api/auth/logout', {
        method: 'POST',
        requiresAuth: false,
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        // Ignore offline/network failures during logout
      });
    }
  },

  /**
   * Check whether Google OAuth is enabled on the backend.
   */
  async getGoogleAuthStatus(): Promise<{ enabled: boolean; clientId: string | null }> {
    return apiClient<{ enabled: boolean; clientId: string | null }>('/api/auth/google/status', {
      method: 'GET',
      requiresAuth: false,
    });
  },

  /**
   * Set or restore JWT token in storage.
   */
  setStoredToken(token: string): void {
    setStoredToken(token);
  },

  /**
   * Exchange a single-use OAuth redirect code for a JWT or 2FA challenge.
   */
  async exchangeGoogleCode(code: string): Promise<AuthResponse> {
    const data = await apiClient<AuthResponse>('/api/auth/google/exchange', {
      method: 'POST',
      body: JSON.stringify({ code }),
      requiresAuth: false,
    });
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  },

  /**
   * Authenticate with Google credential token (ID token).
   */
  async loginWithGoogle(credential: string): Promise<AuthResponse> {
    const data = await apiClient<AuthResponse>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
      requiresAuth: false,
    });
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  },

  /**
   * Get the current JWT token from storage.
   */
  getToken(): string | null {
    return getStoredToken();
  },
};
