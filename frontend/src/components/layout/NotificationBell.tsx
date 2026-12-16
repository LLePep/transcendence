import { useState, useEffect, useRef, useCallback } from 'react';
import type { FC } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, Check, Eye, Inbox, Loader2, UserPlus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { friendsService } from '../../services/friendsService';
import { presenceService } from '../../services/presenceService';
import { translateApiError } from '../../utils/authError';
import type { FriendRequestItem } from '../../types/friends';

interface DropdownLayout {
  top: number;
  left: number;
  width: number;
  maxBodyHeight: number;
}

export const NotificationBell: FC = () => {
  const { t, i18n } = useTranslation();
  const { isAuthenticated } = useAuth();

  const [isOpen, setIsOpen] = useState(false);
  const [dropdownLayout, setDropdownLayout] = useState<DropdownLayout | null>(null);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastRequest, setToastRequest] = useState<FriendRequestItem | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const computeDropdownLayout = useCallback((): DropdownLayout | null => {
    if (!buttonRef.current || typeof window === 'undefined') return null;
    const rect = buttonRef.current.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(384, Math.max(240, window.innerWidth - margin * 2));
    const top = Math.min(rect.bottom + 8, Math.max(margin, window.innerHeight - 240));
    const isRtl = document.documentElement.dir === 'rtl';
    const preferredLeft = isRtl ? rect.left : rect.right - width;
    const left = Math.max(
      margin,
      Math.min(preferredLeft, window.innerWidth - width - margin)
    );
    const maxBodyHeight = Math.max(160, Math.min(340, window.innerHeight - top - 72));
    return { top, left, width, maxBodyHeight };
  }, []);

  const fetchIncoming = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await friendsService.getFriendRequests();
      setIncoming(data.incoming);
    } catch {
      // Non-fatal background refresh
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;

    let isMounted = true;
    friendsService
      .getFriendRequests()
      .then((data) => {
        if (isMounted) {
          setIncoming(data.incoming);
        }
      })
      .catch(() => {
        // Ignore background failure
      });

    const unsubRequest = presenceService.onFriendRequestReceived((req) => {
      if (!isMounted) return;
      setIncoming((prev) =>
        prev.some((item) => item.requestId === req.requestId) ? prev : [req, ...prev]
      );
      setToastRequest(req);
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = setTimeout(() => {
        setToastRequest(null);
      }, 6000);
    });

    const unsubRefresh = presenceService.onNotificationsRefresh(() => {
      if (isMounted) {
        void fetchIncoming();
      }
    });

    return () => {
      isMounted = false;
      unsubRequest();
      unsubRefresh();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, [isAuthenticated, fetchIncoming]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    const handleViewportChange = () => {
      const next = computeDropdownLayout();
      if (next) {
        setDropdownLayout(next);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [isOpen, computeDropdownLayout]);

  if (!isAuthenticated) {
    return null;
  }

  const handleToggleOpen = () => {
    setErrorMsg(null);
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    setDropdownLayout(computeDropdownLayout());
    setIsOpen(true);
  };

  const handleAccept = async (requestId: string) => {
    setBusyId(requestId);
    setErrorMsg(null);
    try {
      await friendsService.acceptFriendRequest(requestId);
      setIncoming((prev) => prev.filter((item) => item.requestId !== requestId));
      if (toastRequest?.requestId === requestId) {
        setToastRequest(null);
      }
    } catch (err) {
      setErrorMsg(translateApiError(err, t, 'notifications.actionError'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (requestId: string) => {
    setBusyId(requestId);
    setErrorMsg(null);
    try {
      await friendsService.declineOrRemoveFriend(requestId);
      setIncoming((prev) => prev.filter((item) => item.requestId !== requestId));
      if (toastRequest?.requestId === requestId) {
        setToastRequest(null);
      }
    } catch (err) {
      setErrorMsg(translateApiError(err, t, 'notifications.actionError'));
    } finally {
      setBusyId(null);
    }
  };

  const unreadCount = incoming.length;

  const portalTarget = typeof document !== 'undefined' ? document.body : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggleOpen}
        aria-label={t('notifications.buttonLabel')}
        aria-expanded={isOpen}
        className="relative inline-flex items-center justify-center min-h-[34px] sm:min-h-[38px] min-w-[38px] px-3 py-2 text-sm font-medium rounded-lg bg-slate-900/80 border border-slate-800 hover:border-slate-700 hover:bg-slate-800/80 text-slate-300 hover:text-cyan-300 transition-all focus:outline-none focus:ring-2 focus:ring-cyan-500/50 cursor-pointer"
      >
        <Bell className="w-4 h-4 sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-cyan-500 text-slate-950 text-[10px] font-black flex items-center justify-center shadow-lg shadow-cyan-500/40">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Inbox Dropdown rendered in document.body so header backdrop-blur never clips or traps it */}
      {portalTarget &&
        isOpen &&
        dropdownLayout &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              top: dropdownLayout.top,
              left: dropdownLayout.left,
              width: dropdownLayout.width,
            }}
            className="fixed z-50 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl shadow-black/60 backdrop-blur-xl overflow-hidden"
          >
            {/* Inbox Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Inbox className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                <span className="text-sm font-bold text-white">
                  {t('notifications.title')}
                </span>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold">
                    {unreadCount}
                  </span>
                )}
              </div>

              <Link
                to="/friends"
                onClick={() => setIsOpen(false)}
                className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors"
              >
                {t('notifications.viewAll')}
              </Link>
            </div>

            {errorMsg && (
              <div className="px-4 py-2 bg-red-950/50 border-b border-red-900/50 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            {/* Inbox Body */}
            <div
              style={{ maxHeight: dropdownLayout.maxBodyHeight }}
              className="overflow-y-auto divide-y divide-slate-800/70"
            >
              {incoming.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs text-slate-400">
                  <Inbox className="w-8 h-8 text-slate-600 mx-auto mb-2" aria-hidden="true" />
                  <p>{t('notifications.empty')}</p>
                </div>
              ) : (
                incoming.map((req) => (
                  <div key={req.requestId} className="p-3.5 hover:bg-slate-800/30 transition-colors">
                    <div className="flex items-start gap-3">
                      <Link
                        to={`/profile/${req.user.id}`}
                        onClick={() => setIsOpen(false)}
                        className="w-9 h-9 rounded-lg bg-slate-950 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0"
                      >
                        {req.user.avatarUrl && !failedAvatars[req.user.avatarUrl] ? (
                          <img
                            src={req.user.avatarUrl}
                            alt={req.user.username}
                            onError={() =>
                              setFailedAvatars((prev) =>
                                req.user.avatarUrl ? { ...prev, [req.user.avatarUrl]: true } : prev
                              )
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-sm font-bold text-cyan-400">
                            {req.user.username.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </Link>

                      <div className="flex-1 min-w-0">
                        <Link
                          to={`/profile/${req.user.id}`}
                          onClick={() => setIsOpen(false)}
                          className="block text-xs text-slate-200 hover:text-cyan-300 transition-colors leading-snug"
                        >
                          {t('notifications.friendRequestMessage', {
                            username: req.user.username,
                          })}
                        </Link>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {new Date(req.createdAt).toLocaleString(i18n.language)}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          <Link
                            to={`/profile/${req.user.id}`}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-xs font-semibold transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{t('friends.viewProfile')}</span>
                          </Link>
                          <button
                            type="button"
                            disabled={busyId === req.requestId}
                            onClick={() => void handleAccept(req.requestId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {busyId === req.requestId ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Check className="w-3 h-3" />
                            )}
                            <span>{t('notifications.accept')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.requestId}
                            onClick={() => void handleDecline(req.requestId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-red-950/60 text-slate-300 hover:text-red-300 text-xs font-medium cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3 h-3" />
                            <span>{t('notifications.decline')}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>,
          portalTarget
        )}

      {/* Live Toast rendered in document.body so it stays properly anchored in the viewport */}
      {portalTarget &&
        toastRequest &&
        createPortal(
          <div className="fixed bottom-4 end-4 start-4 sm:start-auto z-50 sm:w-96 max-w-full p-4 rounded-2xl bg-slate-900/95 border border-cyan-500/40 shadow-2xl shadow-black/60 backdrop-blur-xl flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shrink-0">
                  <UserPlus className="w-4 h-4" />
                </div>
                <p className="text-xs sm:text-sm font-medium text-slate-100 leading-snug break-words">
                  {t('notifications.friendRequestMessage', {
                    username: toastRequest.user.username,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setToastRequest(null)}
                aria-label={t('common.close')}
                className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Link
                to={`/profile/${toastRequest.user.id}`}
                onClick={() => setToastRequest(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-semibold transition-colors"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{t('friends.viewProfile')}</span>
              </Link>
              <Link
                to="/friends"
                onClick={() => setToastRequest(null)}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-colors"
              >
                {t('notifications.toastAction')}
              </Link>
            </div>
          </div>,
          portalTarget
        )}
    </>
  );
};
