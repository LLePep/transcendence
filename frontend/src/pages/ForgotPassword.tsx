import { useState } from 'react';
import type { FC, FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { KeyRound, ArrowLeft, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { authService } from '../services/authService';
import { ApiError } from '../services/apiClient';
import { useCooldown } from '../hooks/useCooldown';
import { translateApiError } from '../utils/authError';

export const ForgotPassword: FC = () => {
  const { t } = useTranslation();
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { secondsLeft: cooldown, startCooldown } = useCooldown(0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) {
      setError(t('auth.forgotPasswordRequired'));
      return;
    }

    try {
      setIsSubmitting(true);
      await authService.forgotPassword(cleanIdentifier);
      startCooldown(60);
      setSuccess(t('auth.forgotPasswordSent'));
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.data &&
        typeof err.data === 'object' &&
        err.data.code === 'RESEND_COOLDOWN'
      ) {
        startCooldown(60);
      }
      setError(translateApiError(err, t, 'auth.forgotPasswordFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-12">
      <div className="p-8 sm:p-10 max-w-md w-full bg-slate-900/80 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-6 shadow-lg shadow-cyan-500/10">
          <KeyRound className="w-8 h-8" aria-hidden="true" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-black text-center text-white tracking-wide mb-2">
          {t('auth.forgotPasswordTitle')}
        </h1>

        <p className="text-slate-400 text-sm text-center mb-6">
          {t('auth.forgotPasswordSubtitle')}
        </p>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 text-sm flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="forgot-password-identifier"
              className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2"
            >
              {t('auth.forgotPasswordFieldLabel')}
            </label>
            <input
              id="forgot-password-identifier"
              type="text"
              autoComplete="username"
              dir="auto"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={t('auth.forgotPasswordPlaceholder')}
              disabled={isSubmitting}
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting || cooldown > 0}
            className="w-full py-3.5 px-4 rounded-xl font-bold text-sm text-slate-950 bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 shadow-lg shadow-cyan-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : cooldown > 0 ? (
              t('settings.resendIn', { seconds: cooldown })
            ) : (
              t('auth.forgotPasswordSubmit')
            )}
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-200 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t('auth.verifyEmailBackLogin')}</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
