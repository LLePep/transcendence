import { useState } from 'react';
import type { FC } from 'react';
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

export const Settings: FC = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading, refreshUser, deleteAccount } = useAuth();

  const [isUpdating2FA, setIsUpdating2FA] = useState(false);
  const [totpSetup, setTotpSetup] = useState<{ qrCodeUrl: string; secret: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [confirmDisable2FA, setConfirmDisable2FA] = useState(false);
  const [disable2FACode, setDisable2FACode] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [delete2FACode, setDelete2FACode] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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
          <h1 className="text-2xl font-black text-white mb-3">Non connecté</h1>
          <p className="text-slate-400 text-sm mb-6">
            Connectez-vous pour accéder aux paramètres de votre compte.
          </p>
          <Link
            to="/login"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-all"
          >
            <LogIn className="w-4 h-4" />
            <span>Se connecter</span>
          </Link>
        </div>
      </div>
    );
  }

  const sendEmailCodeIfNeeded = async () => {
    if (user.twoFactorEnabled && user.twoFactorMethod === 'EMAIL') {
      try {
        const res = await authService.sendAction2FACode();
        setMessage({ type: 'success', text: res.message });
      } catch (err) {
        setMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Impossible d\'envoyer le code par email',
        });
      }
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER') return;
    if (user.twoFactorEnabled && delete2FACode.length !== 6) return;
    setMessage(null);
    try {
      setIsDeleting(true);
      await deleteAccount(user.twoFactorEnabled ? delete2FACode : undefined);
      navigate('/', { replace: true });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la suppression du compte',
      });
      setIsDeleting(false);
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
              Paramètres du compte
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              Gérez la sécurité (2FA) et les options de votre compte.
            </p>
          </div>
        </div>

        <Link
          to="/profile"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Profil</span>
        </Link>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center gap-3 ${
            message.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
              : 'bg-red-950/40 border-red-800/60 text-red-300'
          }`}
        >
          {message.type === 'success' ? (
            <Check className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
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
              <h2 className="text-lg font-bold text-white">Double authentification (2FA)</h2>
              <p className="text-xs text-slate-400">
                Protégez votre compte avec votre email vérifié ou Google Authenticator.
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
                ? 'Activé (Email)'
                : 'Activé (Google Authenticator)'
              : 'Désactivé'}
          </span>
        </div>

        {user.twoFactorEnabled ? (
          !confirmDisable2FA ? (
            <button
              type="button"
              disabled={isUpdating2FA}
              onClick={async () => {
                setMessage(null);
                setConfirmDisable2FA(true);
                setDisable2FACode('');
                await sendEmailCodeIfNeeded();
              }}
              className="px-5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Désactiver le 2FA
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
              <p className="text-sm text-slate-300">
                {user.twoFactorMethod === 'EMAIL'
                  ? 'Entrez le code à 6 chiffres envoyé à votre email pour désactiver le 2FA :'
                  : 'Entrez le code à 6 chiffres de Google Authenticator pour désactiver le 2FA :'}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={disable2FACode}
                  onChange={(e) => setDisable2FACode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-36 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-center font-bold tracking-widest focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  disabled={isUpdating2FA || disable2FACode.length !== 6}
                  onClick={async () => {
                    setMessage(null);
                    try {
                      setIsUpdating2FA(true);
                      await authService.disable2FA(disable2FACode);
                      await refreshUser();
                      setTotpSetup(null);
                      setConfirmDisable2FA(false);
                      setDisable2FACode('');
                      setMessage({ type: 'success', text: 'Double authentification désactivée.' });
                    } catch (err) {
                      setMessage({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'Code 2FA invalide',
                      });
                    } finally {
                      setIsUpdating2FA(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {isUpdating2FA ? 'Désactivation...' : 'Confirmer'}
                </button>
                {user.twoFactorMethod === 'EMAIL' && (
                  <button
                    type="button"
                    disabled={isUpdating2FA}
                    onClick={sendEmailCodeIfNeeded}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-sm font-medium cursor-pointer"
                  >
                    Renvoyer le code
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
                  Annuler
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={isUpdating2FA || user.emailVerified === false}
                onClick={async () => {
                  setMessage(null);
                  try {
                    setIsUpdating2FA(true);
                    await authService.enableEmail2FA();
                    await refreshUser();
                    setTotpSetup(null);
                    setMessage({ type: 'success', text: '2FA par email activé !' });
                  } catch (err) {
                    setMessage({
                      type: 'error',
                      text: err instanceof Error ? err.message : 'Impossible d\'activer le 2FA par email',
                    });
                  } finally {
                    setIsUpdating2FA(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Mail className="w-4 h-4 text-cyan-400" />
                <span>Activer via Email</span>
              </button>

              <button
                type="button"
                disabled={isUpdating2FA}
                onClick={async () => {
                  setMessage(null);
                  try {
                    setIsUpdating2FA(true);
                    const setup = await authService.setupTotp2FA();
                    setTotpSetup(setup);
                    setTotpCode('');
                  } catch (err) {
                    setMessage({
                      type: 'error',
                      text: err instanceof Error ? err.message : 'Impossible de préparer Google Authenticator',
                    });
                  } finally {
                    setIsUpdating2FA(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Smartphone className="w-4 h-4" />
                <span>Activer via Google Authenticator</span>
              </button>
            </div>

            {totpSetup && (
              <div className="p-5 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row items-center gap-6">
                <img
                  src={totpSetup.qrCodeUrl}
                  alt="QR Code Google Authenticator"
                  className="w-40 h-40 rounded-xl bg-white p-2 shrink-0"
                />
                <div className="flex-1 w-full space-y-3">
                  <p className="text-sm text-slate-300">
                    Scanne ce QR code avec <strong>Google Authenticator</strong> (ou saisis la clé :{' '}
                    <code className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 text-xs">
                      {totpSetup.secret}
                    </code>
                    ), puis entre le code à 6 chiffres :
                  </p>
                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-36 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-center font-bold tracking-widest focus:outline-none focus:border-cyan-500"
                    />
                    <button
                      type="button"
                      disabled={isUpdating2FA || totpCode.length !== 6}
                      onClick={async () => {
                        setMessage(null);
                        try {
                          setIsUpdating2FA(true);
                          await authService.enableTotp2FA(totpCode);
                          await refreshUser();
                          setTotpSetup(null);
                          setTotpCode('');
                          setMessage({ type: 'success', text: '2FA via Google Authenticator activé !' });
                        } catch (err) {
                          setMessage({
                            type: 'error',
                            text: err instanceof Error ? err.message : 'Code Google Authenticator invalide',
                          });
                        } finally {
                          setIsUpdating2FA(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer disabled:opacity-50"
                    >
                      Confirmer
                    </button>
                  </div>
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
            <h2 className="text-lg font-bold text-white">Supprimer le compte</h2>
            <p className="text-xs text-slate-400">
              Cette action est irréversible. Toutes vos données, statistiques et amitiés seront supprimées.
            </p>
          </div>
        </div>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={async () => {
              setMessage(null);
              setConfirmDelete(true);
              setDeleteConfirmText('');
              setDelete2FACode('');
              await sendEmailCodeIfNeeded();
            }}
            className="px-5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-sm font-semibold transition-colors cursor-pointer"
          >
            Supprimer mon compte
          </button>
        ) : (
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-red-900/50 space-y-3">
            <p className="text-sm text-slate-300">
              Pour confirmer, tapez <strong className="text-red-400">SUPPRIMER</strong>
              {user.twoFactorEnabled
                ? user.twoFactorMethod === 'EMAIL'
                  ? ' et entrez le code 2FA envoyé à votre email :'
                  : ' et entrez votre code Google Authenticator :'
                : ' ci-dessous :'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="SUPPRIMER"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-red-500"
              />
              {user.twoFactorEnabled && (
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={delete2FACode}
                  onChange={(e) => setDelete2FACode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Code 2FA (6 chiffres)"
                  className="w-44 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-center font-bold tracking-widest text-sm focus:outline-none focus:border-red-500"
                />
              )}
              <button
                type="button"
                disabled={
                  isDeleting ||
                  deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER' ||
                  (user.twoFactorEnabled && delete2FACode.length !== 6)
                }
                onClick={handleDeleteAccount}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Suppression...' : 'Confirmer la suppression'}
              </button>
              {user.twoFactorEnabled && user.twoFactorMethod === 'EMAIL' && (
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={sendEmailCodeIfNeeded}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-sm font-medium cursor-pointer"
                >
                  Renvoyer le code
                </button>
              )}
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setDeleteConfirmText('');
                  setDelete2FACode('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
