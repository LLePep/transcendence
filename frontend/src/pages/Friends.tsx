import { useState, useEffect, useCallback } from 'react';
import type { FC, FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Users,
  UserPlus,
  UserMinus,
  ArrowLeft,
  Check,
  X,
  Loader2,
  AlertCircle,
  LogIn,
  Trophy,
  Clock,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { friendsService } from '../services/friendsService';
import { translateApiError } from '../utils/authError';
import type { Friend, FriendRequestsResponse } from '../types/friends';

export const Friends: FC = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<FriendRequestsResponse>({
    incoming: [],
    outgoing: [],
  });
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [targetUsername, setTargetUsername] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadFriendsData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const [friendsList, requestsData] = await Promise.all([
        friendsService.getFriends(),
        friendsService.getFriendRequests(),
      ]);
      setFriends(friendsList);
      setRequests(requestsData);
    } catch (err) {
      setMessage({ type: 'error', text: translateApiError(err, t, 'friends.loadError') });
    } finally {
      setIsLoadingData(false);
    }
  }, [t]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadFriendsData();
    } else if (!isAuthLoading) {
      setIsLoadingData(false);
    }
  }, [isAuthenticated, isAuthLoading, loadFriendsData]);

  if (isAuthLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
          <span className="text-slate-400 text-sm">{t('common.loading')}</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
        <div className="p-8 sm:p-12 max-w-lg w-full bg-slate-900/60 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-6 shadow-lg shadow-cyan-500/10">
            <Users className="w-8 h-8" aria-hidden="true" />
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wide mb-3">
            {t('friends.notConnectedTitle')}
          </h1>

          <p className="text-slate-400 text-sm sm:text-base leading-relaxed mb-8">
            {t('friends.notConnectedText')}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/login"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-all shadow-md"
            >
              <LogIn className="w-4 h-4 rtl:-scale-x-100" />
              <span>{t('auth.login')}</span>
            </Link>
            <Link
              to="/register"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition-all shadow-md"
            >
              <UserPlus className="w-4 h-4" />
              <span>{t('auth.register')}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSendRequest = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = targetUsername.trim();
    if (!trimmed) {
      setMessage({ type: 'error', text: t('friends.usernameRequired') });
      return;
    }

    setMessage(null);
    setIsSending(true);
    try {
      const res = await friendsService.sendFriendRequest(trimmed);
      setTargetUsername('');
      setShowAddForm(false);
      setMessage({
        type: 'success',
        text:
          res.code === 'FRIEND_MUTUAL_ACCEPTED'
            ? t('friends.mutualAcceptedSuccess')
            : t('friends.requestSentSuccess', { username: trimmed }),
      });
      await loadFriendsData();
    } catch (err) {
      setMessage({ type: 'error', text: translateApiError(err, t, 'friends.sendFailed') });
    } finally {
      setIsSending(false);
    }
  };

  const handleAccept = async (requestId: string) => {
    setMessage(null);
    setBusyId(requestId);
    try {
      await friendsService.acceptFriendRequest(requestId);
      setMessage({ type: 'success', text: t('friends.requestAcceptedSuccess') });
      await loadFriendsData();
    } catch (err) {
      setMessage({ type: 'error', text: translateApiError(err, t, 'friends.actionFailed') });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeclineOrRemove = async (
    id: string,
    successKey: 'requestDeclinedSuccess' | 'requestCancelledSuccess' | 'friendRemovedSuccess'
  ) => {
    setMessage(null);
    setBusyId(id);
    try {
      await friendsService.declineOrRemoveFriend(id);
      setMessage({ type: 'success', text: t(`friends.${successKey}`) });
      await loadFriendsData();
    } catch (err) {
      setMessage({ type: 'error', text: translateApiError(err, t, 'friends.actionFailed') });
    } finally {
      setBusyId(null);
    }
  };

  const renderStatusDot = (status: Friend['status']) => {
    if (status === 'ONLINE') {
      return 'bg-emerald-400 shadow-[0_0_8px_#34d399]';
    }
    if (status === 'IN_GAME') {
      return 'bg-amber-400 shadow-[0_0_8px_#fbbf24]';
    }
    return 'bg-slate-500';
  };

  const renderStatusLabel = (status: Friend['status']) => {
    if (status === 'ONLINE') return t('common.online');
    if (status === 'IN_GAME') return t('common.inGame');
    return t('common.offline');
  };

  return (
    <div className="flex-1 flex flex-col gap-6 max-w-5xl mx-auto w-full py-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/profile"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t('friends.backProfile')}</span>
          </Link>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wide flex items-center gap-2.5">
              <Users className="w-7 h-7 text-cyan-400" />
              <span>{t('friends.title')}</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              {t('friends.subtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-all shadow-lg shadow-cyan-500/20 cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>{t('friends.addFriendButton')}</span>
        </button>
      </div>

      {/* Alert Notification */}
      {message && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            message.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
              : 'bg-red-950/40 border-red-800/60 text-red-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {message.type === 'success' ? (
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            )}
            <span>{message.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="p-1 hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Add Friend Panel */}
      {showAddForm && (
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-cyan-500/40 backdrop-blur-xl shadow-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-cyan-400" />
              <span>{t('friends.addFriendTitle')}</span>
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSendRequest} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={targetUsername}
              onChange={(e) => setTargetUsername(e.target.value)}
              placeholder={t('friends.addFriendPlaceholder')}
              autoFocus
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              disabled={isSending}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{isSending ? t('friends.sending') : t('friends.sendRequest')}</span>
            </button>
          </form>
        </div>
      )}

      {isLoadingData ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
        </div>
      ) : (
        <>
          {/* Friends List */}
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-cyan-400" />
                <span>{t('friends.friendsListTitle')}</span>
                <span className="ms-1 px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-400">
                  {friends.length}
                </span>
              </h2>
            </div>

            {friends.length === 0 ? (
              <div className="text-center py-10 px-4 rounded-xl bg-slate-950/50 border border-slate-800/80">
                <Users className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                <p className="text-slate-300 font-medium text-sm">
                  {t('friends.emptyFriends')}
                </p>
                <p className="text-slate-500 text-xs mt-1 mb-5">
                  {t('friends.emptyFriendsHint')}
                </p>
                {!showAddForm && (
                  <button
                    type="button"
                    onClick={() => setShowAddForm(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{t('friends.addFriendButton')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {friends.map((friend) => (
                  <div
                    key={friend.friendshipId}
                    className="flex items-center justify-between gap-3 p-4 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-slate-700 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-slate-900 border border-cyan-500/30 flex items-center justify-center overflow-hidden shrink-0">
                        {friend.avatarUrl ? (
                          <img
                            src={friend.avatarUrl}
                            alt={friend.username}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-lg font-black text-cyan-400">
                            {friend.username.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm truncate">
                            {friend.username}
                          </span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${renderStatusDot(friend.status)}`}
                            title={renderStatusLabel(friend.status)}
                          />
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span>{renderStatusLabel(friend.status)}</span>
                          {friend.stats && (
                            <>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1 text-amber-300/90">
                                <Trophy className="w-3 h-3" />
                                {friend.stats.rating} {t('friends.eloLabel')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyId === friend.friendshipId}
                      onClick={() =>
                        void handleDeclineOrRemove(friend.friendshipId, 'friendRemovedSuccess')
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-950/60 border border-slate-700 hover:border-red-800/60 text-slate-300 hover:text-red-300 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                      title={t('friends.removeFriend')}
                    >
                      {busyId === friend.friendshipId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UserMinus className="w-3.5 h-3.5" />
                      )}
                      <span>{t('friends.removeFriend')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Friend Requests */}
          {(requests.incoming.length > 0 || requests.outgoing.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Incoming */}
              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl shadow-xl">
                <h2 className="text-base font-bold text-white flex items-center gap-2 mb-4">
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  <span>{t('friends.incomingRequestsTitle')}</span>
                  <span className="ms-1 px-2 py-0.5 rounded-full bg-slate-800 text-xs text-emerald-400">
                    {requests.incoming.length}
                  </span>
                </h2>

                {requests.incoming.length === 0 ? (
                  <p className="text-xs text-slate-500">—</p>
                ) : (
                  <div className="space-y-2.5">
                    {requests.incoming.map((req) => (
                      <div
                        key={req.requestId}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                            {req.user.avatarUrl ? (
                              <img
                                src={req.user.avatarUrl}
                                alt={req.user.username}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-sm font-bold text-cyan-400">
                                {req.user.username.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <span className="text-sm font-semibold text-white truncate">
                            {req.user.username}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === req.requestId}
                            onClick={() => void handleAccept(req.requestId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                            title={t('friends.accept')}
                          >
                            {busyId === req.requestId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>{t('friends.accept')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.requestId}
                            onClick={() =>
                              void handleDeclineOrRemove(req.requestId, 'requestDeclinedSuccess')
                            }
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-950/60 text-slate-300 hover:text-red-300 cursor-pointer disabled:opacity-50"
                            title={t('friends.decline')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Outgoing */}
              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl shadow-xl">
                <h2 className="text-base font-bold text-white flex items-center gap-2 mb-4">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <span>{t('friends.outgoingRequestsTitle')}</span>
                  <span className="ms-1 px-2 py-0.5 rounded-full bg-slate-800 text-xs text-amber-400">
                    {requests.outgoing.length}
                  </span>
                </h2>

                {requests.outgoing.length === 0 ? (
                  <p className="text-xs text-slate-500">—</p>
                ) : (
                  <div className="space-y-2.5">
                    {requests.outgoing.map((req) => (
                      <div
                        key={req.requestId}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                            {req.user.avatarUrl ? (
                              <img
                                src={req.user.avatarUrl}
                                alt={req.user.username}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-sm font-bold text-cyan-400">
                                {req.user.username.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {req.user.username}
                            </p>
                            <p className="text-[11px] text-amber-400/80">
                              {t('friends.pendingStatus')}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyId === req.requestId}
                          onClick={() =>
                            void handleDeclineOrRemove(req.requestId, 'requestCancelledSuccess')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t('friends.cancelRequest')}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
