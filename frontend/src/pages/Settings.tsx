import { useState } from 'react';
import type { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  Settings as SettingsIcon,
  ShieldCheck,
  Mail,
  Smartphone,
  Trash2,
  AlertCircle,
  Check,
  Loader2,
  ArrowLeft,
  LogIn,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { ApiError } from '../services/apiClient';
import { useCooldown } from '../hooks/useCooldown';
import { translateApiError } from '../utils/authError';

export const Settings: FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading, refreshUser, deleteAccount } = useAuth();

  const [isUpdating2FA, setIsUpdating2FA] = useState(false);
  const [totpSetup, setTotpSetup] = useState<{ qrCodeUrl: string; secret: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [totpCurrentPassword, setTotpCurrentPassword] = useState('');
  const [confirmEnableEmail2FA, setConfirmEnableEmail2FA] = useState(false);
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [confirmDisable2FA, setConfirmDisable2FA] = useState(false);
  const [disable2FACode, setDisable2FACode] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [delete2FACode, setDelete2FACode] = useState('');
  const [deleteCurrentPassword, setDeleteCurrentPassword] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const { secondsLeft: emailCooldownSeconds, startCooldown: startEmailCooldown } = useCooldown(0);
  const [message, setMessage] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(
    null
  );

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
        <div className="p-8 sm:p-12 max-w-lg w-full bg-slate-900/60 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
          <h1 className="text-2xl font-black text-white mb-3">{t('settings.notConnectedTitle')}</h1>
          <p className="text-slate-400 text-sm mb-6">
            {t('settings.notConnectedText')}
          </p>
          <Link
            to="/login"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-all"
          >
            <LogIn className="w-4 h-4 rtl:-scale-x-100" />
            <span>{t('settings.signIn')}</span>
          </Link>
        </div>
      </div>
    );
  }

  const requiresPassword = user.hasPassword !== false;

  const sendEmailCodeIfNeeded = async (forceResend = false): Promise<boolean> => {
    if (!user.twoFactorEnabled || user.twoFactorMethod !== 'EMAIL') return true;

    if (emailCooldownSeconds > 0) {
      if (!forceResend) {
        setMessage({
          type: 'info',
          text: t('settings.emailAlreadySent', { seconds: emailCooldownSeconds }),
        });
      }
      return true;
    }

    try {
      await authService.sendAction2FACode();
      startEmailCooldown(60);
      setMessage({ type: 'success', text: t('settings.emailCodeSent') });
      return true;
    } catch (err) {
      const errorData =
        err instanceof ApiError && err.data && typeof err.data === 'object' ? err.data : null;
      if (err instanceof ApiError && err.status === 429 && errorData?.code === '2FA_COOLDOWN') {
        startEmailCooldown(60);
        setMessage({
          type: 'info',
          text: t('settings.emailRecentlySent'),
        });
        return true;
      }
      setMessage({
        type: 'error',
        text: translateApiError(err, t, 'settings.emailSendFailed'),
      });
      return false;
    }
  };

  const confirmWord = t('settings.deleteConfirmWord').toUpperCase();
  const canSubmitDelete =
    !isDeleting &&
    deleteConfirmText.trim().toUpperCase() === confirmWord &&
    (user.twoFactorEnabled
      ? delete2FACode.length === 6
      : !requiresPassword || deleteCurrentPassword.length > 0);

  const handleDeleteAccount = async () => {
    if (!canSubmitDelete) return;
    setMessage(null);
    try {
      setIsDeleting(true);
      await deleteAccount(
        user.twoFactorEnabled
          ? { code: delete2FACode }
          : requiresPassword
          ? { currentPassword: deleteCurrentPassword }
          : {}
      );
      navigate('/', { replace: true });
    } catch (err) {
      setMessage({
        type: 'error',
        text: translateApiError(err, t, 'settings.deleteFailed'),
      });
      setIsDeleting(false);
    }
  };

  const handleEnableEmail2FA = async () => {
    if (isUpdating2FA || (requiresPassword && !emailCurrentPassword)) return;
    setMessage(null);
    try {
      setIsUpdating2FA(true);
      await authService.enableEmail2FA(requiresPassword ? emailCurrentPassword : undefined);
      await refreshUser();
      setTotpSetup(null);
      setConfirmEnableEmail2FA(false);
      setEmailCurrentPassword('');
      setMessage({ type: 'success', text: t('settings.enableEmailSuccess') });
    } catch (err) {
      setMessage({
        type: 'error',
        text: translateApiError(err, t, 'settings.enableEmailFailed'),
      });
    } finally {
      setIsUpdating2FA(false);
    }
  };

  const handleDisable2FA = async () => {
    if (isUpdating2FA || disable2FACode.length !== 6) return;
    setMessage(null);
    try {
      setIsUpdating2FA(true);
      await authService.disable2FA(disable2FACode);
      await refreshUser();
      setTotpSetup(null);
      setConfirmDisable2FA(false);
      setDisable2FACode('');
      setMessage({ type: 'success', text: t('settings.disabledSuccess') });
    } catch (err) {
      setMessage({
        type: 'error',
        text: translateApiError(err, t, 'settings.invalid2faCode'),
      });
    } finally {
      setIsUpdating2FA(false);
    }
  };

  const handleEnableTotp2FA = async () => {
    if (isUpdating2FA || totpCode.length !== 6 || (requiresPassword && !totpCurrentPassword)) return;
    setMessage(null);
    try {
      setIsUpdating2FA(true);
      await authService.enableTotp2FA(
        totpCode,
        requiresPassword ? totpCurrentPassword : undefined
      );
      await refreshUser();
      setTotpSetup(null);
      setTotpCode('');
      setTotpCurrentPassword('');
      setMessage({ type: 'success', text: t('settings.enableTotpSuccess') });
    } catch (err) {
      setMessage({
        type: 'error',
        text: translateApiError(err, t, 'settings.invalidTotpCode'),
      });
    } finally {
      setIsUpdating2FA(false);
    }
  };

  return (
    <div className="flex-1 py-8 space-y-8 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-400">
            <SettingsIcon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {t('settings.title')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              {t('settings.subtitle')}
            </p>
          </div>
        </div>

        <Link
          to="/profile"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t('settings.backProfile')}</span>
        </Link>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center gap-3 ${
            message.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
              : message.type === 'info'
              ? 'bg-cyan-950/40 border-cyan-800/60 text-cyan-200'
              : 'bg-red-950/40 border-red-800/60 text-red-300'
          }`}
        >
          {message.type === 'success' ? (
            <Check className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle
              className={`w-5 h-5 shrink-0 ${
                message.type === 'info' ? 'text-cyan-400' : 'text-red-400'
              }`}
            />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Security / Two-Factor Authentication */}
      <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/70 border border-slate-800 shadow-xl backdrop-blur-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">{t('settings.twoFactorTitle')}</h2>
              <p className="text-xs text-slate-400">
                {t('settings.twoFactorSubtitle')}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
              user.twoFactorEnabled
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            {user.twoFactorEnabled
              ? user.twoFactorMethod === 'EMAIL'
                ? t('settings.statusEnabledEmail')
                : t('settings.statusEnabledTotp')
              : t('settings.statusDisabled')}
          </span>
        </div>

        {user.twoFactorEnabled ? (
          !confirmDisable2FA ? (
            <button
              type="button"
              disabled={isUpdating2FA}
              onClick={async () => {
                setMessage(null);
                setConfirmDelete(false);
                setDeleteConfirmText('');
                setDelete2FACode('');
                setDeleteCurrentPassword('');
                setDisable2FACode('');
                const ready = await sendEmailCodeIfNeeded();
                if (ready) {
                  setConfirmDisable2FA(true);
                }
              }}
              className="px-5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('settings.disableButton')}
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleDisable2FA();
              }}
              className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
            >
              <p className="text-sm text-slate-300">
                {user.twoFactorMethod === 'EMAIL'
                  ? t('settings.disablePromptEmail')
                  : t('settings.disablePromptTotp')}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="settings-disable-2fa-code" className="sr-only">
                  {t('auth.twoFactorCodeLabel')}
                </label>
                <input
                  id="settings-disable-2fa-code"
                  name="code"
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={disable2FACode}
                  onChange={(e) => setDisable2FACode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={t('settings.codePlaceholder')}
                  className="w-36 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-center font-bold tracking-widest focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="submit"
                  disabled={isUpdating2FA || disable2FACode.length !== 6}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {isUpdating2FA ? t('settings.disabling') : t('settings.confirm')}
                </button>
                {user.twoFactorMethod === 'EMAIL' && (
                  <button
                    type="button"
                    disabled={isUpdating2FA || emailCooldownSeconds > 0}
                    onClick={() => sendEmailCodeIfNeeded(true)}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-sm font-medium cursor-pointer disabled:opacity-50"
                  >
                    {emailCooldownSeconds > 0
                      ? t('settings.resendIn', { seconds: emailCooldownSeconds })
                      : t('settings.resendCode')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isUpdating2FA}
                  onClick={() => {
                    setConfirmDisable2FA(false);
                    setDisable2FACode('');
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium cursor-pointer"
                >
                  {t('settings.cancel')}
                </button>
              </div>
            </form>
          )
        ) : (
          <div className="space-y-5">
            {user.emailVerified === false && (
              <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-800/50 text-amber-200 text-sm flex flex-wrap items-center justify-between gap-3">
                <span>{t('settings.verifyEmailNotice')}</span>
                <Link
                  to={`/verify-email?email=${encodeURIComponent(user.email)}`}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold text-xs transition-colors"
                >
                  {t('settings.verifyEmailLink')}
                </Link>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={isUpdating2FA || user.emailVerified === false}
                onClick={async () => {
                  setMessage(null);
                  setConfirmDelete(false);
                  setTotpSetup(null);
                  setTotpCode('');
                  setTotpCurrentPassword('');
                  if (!requiresPassword) {
                    await handleEnableEmail2FA();
                  } else {
                    setConfirmEnableEmail2FA(true);
                    setEmailCurrentPassword('');
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Mail className="w-4 h-4 text-cyan-400" />
                <span>{t('settings.enableEmailButton')}</span>
              </button>

              <button
                type="button"
                disabled={isUpdating2FA || user.emailVerified === false}
                onClick={async () => {
                  setMessage(null);
                  setConfirmDelete(false);
                  setConfirmEnableEmail2FA(false);
                  setEmailCurrentPassword('');
                  try {
                    setIsUpdating2FA(true);
                    const setup = await authService.setupTotp2FA();
                    setTotpSetup(setup);
                    setTotpCode('');
                    setTotpCurrentPassword('');
                  } catch (err) {
                    setMessage({
                      type: 'error',
                      text: translateApiError(err, t, 'settings.setupTotpFailed'),
                    });
                  } finally {
                    setIsUpdating2FA(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Smartphone className="w-4 h-4" />
                <span>{t('settings.enableTotpButton')}</span>
              </button>
            </div>

            {confirmEnableEmail2FA && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleEnableEmail2FA();
                }}
                className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
              >
                <p className="text-sm text-slate-300">{t('settings.enableEmailPrompt')}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="settings-enable-email-password" className="sr-only">
                    {t('settings.currentPasswordLabel')}
                  </label>
                  <input
                    id="settings-enable-email-password"
                    name="currentPassword"
                    type="password"
                    autoComplete="current-password"
                    dir="ltr"
                    maxLength={72}
                    value={emailCurrentPassword}
                    onChange={(e) => setEmailCurrentPassword(e.target.value)}
                    placeholder={t('settings.currentPasswordPlaceholder')}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    type="submit"
                    disabled={isUpdating2FA || !emailCurrentPassword}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {t('settings.confirm')}
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating2FA}
                    onClick={() => {
                      setConfirmEnableEmail2FA(false);
                      setEmailCurrentPassword('');
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium cursor-pointer"
                  >
                    {t('settings.cancel')}
                  </button>
                </div>
              </form>
            )}

            {totpSetup && (
              <div className="p-5 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row items-center gap-6">
                <img
                  src={totpSetup.qrCodeUrl}
                  alt={t('settings.totpQrAlt')}
                  className="w-40 h-40 rounded-xl bg-white p-2 shrink-0"
                />
                <div className="flex-1 w-full space-y-3">
                  <p className="text-sm text-slate-300">
                    {t('settings.totpInstructionsBefore')}{' '}
                    <strong>{t('settings.totpInstructionsApp')}</strong>{' '}
                    {t('settings.totpInstructionsMiddle')}{' '}
                    <code dir="ltr" className="inline-block px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 text-xs">
                      {totpSetup.secret}
                    </code>
                    {t('settings.totpInstructionsAfter')}
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleEnableTotp2FA();
                    }}
                    className="flex flex-wrap items-center gap-3"
                  >
                    {requiresPassword && (
                      <>
                        <label htmlFor="settings-totp-password" className="sr-only">
                          {t('settings.currentPasswordLabel')}
                        </label>
                        <input
                          id="settings-totp-password"
                          name="currentPassword"
                          type="password"
                          dir="ltr"
                          autoComplete="current-password"
                          maxLength={72}
                          value={totpCurrentPassword}
                          onChange={(e) => setTotpCurrentPassword(e.target.value)}
                          placeholder={t('settings.currentPasswordPlaceholder')}
                          className="w-48 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-cyan-500"
                        />
                      </>
                    )}
                    <label htmlFor="settings-totp-code" className="sr-only">
                      {t('auth.twoFactorCodeLabel')}
                    </label>
                    <input
                      id="settings-totp-code"
                      name="code"
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder={t('settings.codePlaceholder')}
                      className="w-36 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-center font-bold tracking-widest focus:outline-none focus:border-cyan-500"
                    />
                    <button
                      type="submit"
                      disabled={
                        isUpdating2FA ||
                        totpCode.length !== 6 ||
                        (requiresPassword && !totpCurrentPassword)
                      }
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer disabled:opacity-50"
                    >
                      {t('settings.confirm')}
                    </button>
                    <button
                      type="button"
                      disabled={isUpdating2FA}
                      onClick={() => {
                        setTotpSetup(null);
                        setTotpCode('');
                        setTotpCurrentPassword('');
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium cursor-pointer"
                    >
                      {t('settings.cancel')}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Danger Zone: Delete Account */}
      <div className="p-6 sm:p-8 rounded-3xl bg-red-950/15 border border-red-900/40 shadow-xl backdrop-blur-xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
            <Trash2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">{t('settings.deleteTitle')}</h2>
            <p className="text-xs text-slate-400">
              {t('settings.deleteSubtitle')}
            </p>
          </div>
        </div>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={async () => {
              setMessage(null);
              setConfirmDisable2FA(false);
              setDisable2FACode('');
              setTotpSetup(null);
              setConfirmEnableEmail2FA(false);
              setEmailCurrentPassword('');
              setDeleteConfirmText('');
              setDelete2FACode('');
              setDeleteCurrentPassword('');
              const ready = await sendEmailCodeIfNeeded();
              if (ready) {
                setConfirmDelete(true);
              }
            }}
            className="px-5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-sm font-semibold transition-colors cursor-pointer"
          >
            {t('settings.deleteButton')}
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleDeleteAccount();
            }}
            className="p-4 rounded-2xl bg-slate-950/70 border border-red-900/50 space-y-3"
          >
            <p className="text-sm text-slate-300">
              {t('settings.deletePromptPrefix')}{' '}
              <strong className="text-red-400">{confirmWord}</strong>{' '}
              {user.twoFactorEnabled
                ? user.twoFactorMethod === 'EMAIL'
                  ? t('settings.deletePromptEmail')
                  : t('settings.deletePromptTotp')
                : requiresPassword
                ? t('settings.deletePromptPassword')
                : t('settings.deletePromptPlain')}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="settings-delete-confirm-word" className="sr-only">
                {confirmWord}
              </label>
              <input
                id="settings-delete-confirm-word"
                name="confirmWord"
                type="text"
                autoComplete="off"
                dir="auto"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={confirmWord}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-red-500"
              />
              {user.twoFactorEnabled ? (
                <>
                  <label htmlFor="settings-delete-2fa-code" className="sr-only">
                    {t('settings.deleteCodePlaceholder')}
                  </label>
                  <input
                    id="settings-delete-2fa-code"
                    name="code"
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={delete2FACode}
                    onChange={(e) => setDelete2FACode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={t('settings.deleteCodePlaceholder')}
                    className="w-44 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-center font-bold tracking-widest text-sm focus:outline-none focus:border-red-500"
                  />
                </>
              ) : (
                requiresPassword && (
                  <>
                    <label htmlFor="settings-delete-password" className="sr-only">
                      {t('settings.currentPasswordLabel')}
                    </label>
                    <input
                      id="settings-delete-password"
                      name="currentPassword"
                      type="password"
                      dir="ltr"
                      autoComplete="current-password"
                      maxLength={72}
                      value={deleteCurrentPassword}
                      onChange={(e) => setDeleteCurrentPassword(e.target.value)}
                      placeholder={t('settings.currentPasswordPlaceholder')}
                      className="w-48 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-red-500"
                    />
                  </>
                )
              )}
              <button
                type="submit"
                disabled={!canSubmitDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? t('settings.deleting') : t('settings.deleteConfirmButton')}
              </button>
              {user.twoFactorEnabled && user.twoFactorMethod === 'EMAIL' && (
                <button
                  type="button"
                  disabled={isDeleting || emailCooldownSeconds > 0}
                  onClick={() => sendEmailCodeIfNeeded(true)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-sm font-medium cursor-pointer disabled:opacity-50"
                >
                  {emailCooldownSeconds > 0
                    ? t('settings.resendIn', { seconds: emailCooldownSeconds })
                    : t('settings.resendCode')}
                </button>
              )}
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setDeleteConfirmText('');
                  setDelete2FACode('');
                  setDeleteCurrentPassword('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium cursor-pointer"
              >
                {t('settings.cancel')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
