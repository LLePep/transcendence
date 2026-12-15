import { useState, useEffect } from 'react';
import type { FC, FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MailCheck, ArrowLeft, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { ApiError } from '../services/apiClient';
import { useCooldown } from '../hooks/useCooldown';
import { translateApiError } from '../utils/authError';

export const VerifyEmail: FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, verifyEmail, isAuthenticated, isLoading } = useAuth();
  const { secondsLeft: resendCooldown, startCooldown } = useCooldown(0);

  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const email = emailInput ?? searchParams.get('email') ?? user?.email ?? '';
  const shouldRedirectProfile = !isLoading && isAuthenticated && user?.emailVerified !== false;

  useEffect(() => {
    if (shouldRedirectProfile) {
      navigate('/profile', { replace: true });
    }
  }, [shouldRedirectProfile, navigate]);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
      </div>
    );
  }

  if (shouldRedirectProfile) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const cleanEmail = email.trim();
    const cleanCode = code.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError(t('auth.validationEmailInvalid'));
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      setError(t('auth.verifyEmailInvalidCode'));
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await verifyEmail({ email: cleanEmail, code: cleanCode });
      if (res.requires2FA && res.tempToken && res.twoFactorMethod) {
        navigate('/login', {
          replace: true,
          state: {
            twoFactorChallenge: {
              tempToken: res.tempToken,
              method: res.twoFactorMethod,
            },
          },
        });
        return;
      }
      navigate('/profile', { replace: true });
    } catch (err) {
      setError(translateApiError(err, t, 'auth.verifyEmailFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setInfo(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError(t('auth.verifyEmailResendNeedEmail'));
      return;
    }

    try {
      setIsResending(true);
      await authService.resendVerification(cleanEmail);
      startCooldown(60);
      setInfo(t('auth.verifyEmailResent'));
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.data &&
        typeof err.data === 'object' &&
        err.data.code === 'RESEND_COOLDOWN'
      ) {
        startCooldown(60);
      }
      setError(translateApiError(err, t, 'auth.verifyEmailResendFailed'));
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-12">
      <div className="p-8 sm:p-10 max-w-md w-full bg-slate-900/80 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-6 shadow-lg shadow-cyan-500/10">
          <MailCheck className="w-8 h-8" aria-hidden="true" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-black text-center text-white tracking-wide mb-2">
          {t('auth.verifyEmailTitle')}
        </h1>

        <p className="text-slate-400 text-sm text-center mb-6">
          {t('auth.verifyEmailSubtitle')}
        </p>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 text-sm flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <span>{info}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="verify-email-address"
              className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2"
            >
              {t('auth.emailLabel')}
            </label>
            <input
              id="verify-email-address"
              type="email"
              autoComplete="email"
              dir="ltr"
              required
              value={email}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder={t('auth.emailInputPlaceholder')}
              className="w-full px-4 py-3 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="verify-email-code"
              className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2"
            >
              {t('auth.twoFactorCodeLabel')}
            </label>
            <input
              id="verify-email-code"
              type="text"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={t('settings.codePlaceholder')}
              className="w-full px-4 py-3 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-100 placeholder-slate-500 text-center text-2xl font-bold tracking-[0.4em] focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 font-bold tracking-wide shadow-lg shadow-cyan-500/20 transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                {t('auth.verifyEmailSubmitting')}
              </>
            ) : (
              t('auth.verifyEmailSubmit')
            )}
          </button>
        </form>

        <div className="mt-6 flex flex-col items-center gap-3 text-sm">
          <button
            type="button"
            onClick={handleResend}
            disabled={isResending || resendCooldown > 0}
            className="text-cyan-400 hover:text-cyan-300 font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isResending
              ? t('auth.verifyEmailResending')
              : resendCooldown > 0
              ? t('auth.verifyEmailResendIn', { seconds: resendCooldown })
              : t('auth.verifyEmailResend')}
          </button>

          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-slate-400 hover:text-slate-200 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            {t('auth.verifyEmailBackLogin')}
          </Link>
        </div>
      </div>
    </div>
  );
};
