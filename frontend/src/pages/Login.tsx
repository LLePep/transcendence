import { useState, useEffect, useRef } from 'react';
import type { FC, FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { LogIn, ArrowLeft, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { ApiError } from '../services/apiClient';
import { GoogleAuthButton } from '../components/common/GoogleAuthButton';
import { useCooldown } from '../hooks/useCooldown';
import { translateApiError } from '../utils/authError';

function formatGoogleAuthError(
  code: string | null,
  t: (key: string) => string
): string | null {
  if (!code) return null;
  if (code === 'not_configured') return t('auth.googleNotConfigured');
  if (code === 'unverified_email') return t('auth.googleUnverifiedEmail');
  if (code === 'google_account_conflict') return t('auth.googleAccountConflict');
  if (code === 'invalid_state') return t('auth.googleInvalidState');
  if (code === 'access_denied') return t('auth.googleAccessDenied');
  if (code === '2fa_locked') return t('auth.errors.twoFactorLocked');
  if (code === '2fa_cooldown') return t('auth.errors.resendCooldown');
  return t('auth.googleAuthFailed');
}

export const Login: FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { login, verify2FA, isAuthenticated, isLoading, refreshUser } = useAuth();
  const exchangedCodeRef = useRef<string | null>(null);

  const initial2fa = (
    location.state as { twoFactorChallenge?: { tempToken: string; method: 'EMAIL' | 'TOTP' } } | null
  )?.twoFactorChallenge ?? null;

  const { secondsLeft: resendCooldown, startCooldown } = useCooldown(
    initial2fa?.method === 'EMAIL' ? 60 : 0
  );

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<{
    tempToken: string;
    method: 'EMAIL' | 'TOTP';
  } | null>(initial2fa);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorInfo, setTwoFactorInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingGoogle, setIsProcessingGoogle] = useState(false);

  const googleQueryError = formatGoogleAuthError(searchParams.get('googleAuthError'), t);
  const displayedError = error ?? googleQueryError;

  // Redirect once auth bootstrap completes and user is authenticated
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate('/profile', { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate]);

  // Handle Google OAuth callback parameters (single-use opaque oauthCode, never raw tokens in URL)
  useEffect(() => {
    if (isLoading || isAuthenticated) return;

    const oauthCode = searchParams.get('oauthCode');
    if (!oauthCode || exchangedCodeRef.current === oauthCode) return;

    exchangedCodeRef.current = oauthCode;
    navigate('/login', { replace: true });

    Promise.resolve()
      .then(() => {
        setIsProcessingGoogle(true);
        return authService.exchangeGoogleCode(oauthCode);
      })
      .then(async (res) => {
        if (res.requires2FA && res.tempToken && res.twoFactorMethod) {
          setTwoFactorChallenge({ tempToken: res.tempToken, method: res.twoFactorMethod });
          setTwoFactorCode('');
          setTwoFactorInfo(null);
          if (res.twoFactorMethod === 'EMAIL') {
            startCooldown(60);
          }
          return;
        }
        const profile = await refreshUser();
        if (profile) {
          navigate('/profile', { replace: true });
        } else {
          authService.clearLocalSession();
          setError(t('auth.googleAuthFailed'));
        }
      })
      .catch((err) => {
        authService.clearLocalSession();
        setError(translateApiError(err, t, 'auth.googleAuthFailed'));
      })
      .finally(() => {
        setIsProcessingGoogle(false);
      });
  }, [isLoading, isAuthenticated, searchParams, refreshUser, navigate, startCooldown, t]);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
      </div>
    );
  }

  if (isAuthenticated) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (searchParams.toString()) {
      setSearchParams({}, { replace: true });
    }

    if (!identifier.trim() || !password) {
      setError(t('auth.fieldsRequired'));
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await login({ identifier: identifier.trim(), password });
      if (res.requires2FA && res.tempToken && res.twoFactorMethod) {
        setTwoFactorChallenge({ tempToken: res.tempToken, method: res.twoFactorMethod });
        setTwoFactorCode('');
        setTwoFactorInfo(null);
        if (res.twoFactorMethod === 'EMAIL') {
          startCooldown(60);
        }
        return;
      }
      navigate('/profile');
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.data &&
        typeof err.data === 'object' &&
        err.data.requiresVerification
      ) {
        const targetEmail =
          typeof err.data.email === 'string' ? err.data.email : identifier.trim();
        navigate(`/verify-email?email=${encodeURIComponent(targetEmail)}`);
        return;
      }
      setError(translateApiError(err, t, 'auth.loginError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTwoFactorSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!twoFactorChallenge) return;
    setError(null);
    setTwoFactorInfo(null);

    const cleanCode = twoFactorCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError(t('auth.twoFactorCodeInvalid'));
      return;
    }

    try {
      setIsSubmitting(true);
      await verify2FA(twoFactorChallenge.tempToken, cleanCode);
      navigate('/profile');
    } catch (err) {
      setError(translateApiError(err, t, 'auth.twoFactorVerifyFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendTwoFactorEmail = async () => {
    if (!twoFactorChallenge || twoFactorChallenge.method !== 'EMAIL' || resendCooldown > 0) {
      return;
    }
    setError(null);
    setTwoFactorInfo(null);
    try {
      setIsSubmitting(true);
      await authService.resend2FAEmail(twoFactorChallenge.tempToken);
      startCooldown(60);
      setTwoFactorInfo(t('auth.twoFactorResent'));
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.data &&
        typeof err.data === 'object' &&
        (err.data.code === '2FA_COOLDOWN' || err.data.code === 'RESEND_COOLDOWN')
      ) {
        startCooldown(60);
      }
      setError(translateApiError(err, t, 'auth.twoFactorResendFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (twoFactorChallenge) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12">
        <div className="p-8 sm:p-10 max-w-md w-full bg-slate-900/80 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-6 shadow-lg shadow-cyan-500/10">
            <ShieldCheck className="w-8 h-8" aria-hidden="true" />
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-center text-white tracking-wide mb-2">
            {t('auth.twoFactorTitle')}
          </h1>

          <p className="text-slate-400 text-sm text-center mb-6">
            {twoFactorChallenge.method === 'EMAIL'
              ? t('auth.twoFactorPromptEmail')
              : t('auth.twoFactorPromptTotp')}
          </p>

          {displayedError && (
            <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          {twoFactorInfo && (
            <div className="mb-6 p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 text-sm">
              {twoFactorInfo}
            </div>
          )}

          <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-two-factor-code"
                className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2"
              >
                {t('auth.twoFactorCodeLabel')}
              </label>
              <input
                id="login-two-factor-code"
                type="text"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={t('settings.codePlaceholder')}
                className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder-slate-500 text-center text-2xl font-bold tracking-[0.4em] focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-3.5 px-4 rounded-xl font-bold text-sm text-slate-950 bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 shadow-lg shadow-cyan-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : t('auth.twoFactorSubmit')}
            </button>
          </form>

          <div className="mt-6 flex flex-col items-center gap-3 text-sm">
            {twoFactorChallenge.method === 'EMAIL' && (
              <button
                type="button"
                onClick={handleResendTwoFactorEmail}
                disabled={isSubmitting || resendCooldown > 0}
                className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer disabled:opacity-50"
              >
                {resendCooldown > 0
                  ? t('settings.resendIn', { seconds: resendCooldown })
                  : t('auth.twoFactorResendEmail')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTwoFactorChallenge(null);
                setTwoFactorCode('');
                setTwoFactorInfo(null);
                setError(null);
                navigate('/login', { replace: true, state: null });
              }}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              {t('auth.twoFactorCancel')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-12">
      <div className="p-8 sm:p-10 max-w-md w-full bg-slate-900/80 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-6 shadow-lg shadow-cyan-500/10">
          <LogIn className="w-8 h-8 rtl:-scale-x-100" aria-hidden="true" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-black text-center text-white tracking-wide mb-2">
          {t('auth.login')}
        </h1>

        <p className="text-slate-400 text-sm text-center mb-6">
          {t('placeholders.login.description')}
        </p>

        {isProcessingGoogle && (
          <div className="mb-6 p-4 rounded-xl bg-cyan-950/40 border border-cyan-800/60 text-cyan-300 text-sm flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-cyan-400 shrink-0" />
            <span>{t('auth.authenticatingGoogle')}</span>
          </div>
        )}

        {displayedError && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <span>{displayedError}</span>
          </div>
        )}

        {/* Google OAuth Login Button */}
        <div className="mb-6">
          <GoogleAuthButton
            label={t('auth.continueWithGoogle')}
            disabled={isSubmitting || isProcessingGoogle}
          />

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-800"></div>
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-slate-900/95 px-3 text-slate-500 font-semibold tracking-wider">
                {t('auth.orDivider')}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-identifier"
              className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2"
            >
              {t('auth.identifier')}
            </label>
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              dir="auto"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={t('auth.identifierPlaceholder')}
              disabled={isSubmitting || isProcessingGoogle}
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-300 uppercase tracking-wider"
              >
                {t('auth.password')}
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300 transition-colors"
              >
                {t('auth.forgotPasswordLink')}
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              dir="ltr"
              required
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('auth.passwordPlaceholder')}
              disabled={isSubmitting || isProcessingGoogle}
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isProcessingGoogle}
            className="w-full mt-2 py-3.5 px-4 rounded-xl font-bold text-sm text-slate-950 bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('auth.submitting')}</span>
              </>
            ) : (
              <span>{t('auth.submitLogin')}</span>
            )}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-slate-800 text-center text-sm text-slate-400">
          <span>{t('auth.noAccountYet')} </span>
          <Link
            to="/register"
            className="font-semibold text-cyan-400 hover:text-cyan-300 transition-colors"
          >
            {t('auth.goToRegister')}
          </Link>
        </div>

        <div className="mt-4 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t('common.backHome')}</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
