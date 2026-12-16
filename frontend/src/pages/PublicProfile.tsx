import { useState, useEffect } from 'react';
import type { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Ban,
  Calendar,
  Check,
  Clock,
  Flame,
  History,
  Loader2,
  Lock,
  Shield,
  ShieldOff,
  Swords,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { userService } from '../services/userService';
import { friendsService } from '../services/friendsService';
import { presenceService } from '../services/presenceService';
import { usePlayerRelationships } from '../hooks/usePlayerRelationships';
import { translateApiError } from '../utils/authError';
import type {
  AchievementStatus,
  MatchHistoryEntry,
  PublicUser,
  UserStatus,
} from '../types/auth';

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs.toString().padStart(2, '0')}s` : `${secs}s`;
}

export const PublicProfile: FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { user: currentUser, isAuthenticated } = useAuth();
  const { getRelationship, refresh: refreshRelationships } = usePlayerRelationships();

  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [achievements, setAchievements] = useState<AchievementStatus[]>([]);
  const [history, setHistory] = useState<MatchHistoryEntry[]>([]);
  const [avatarErrorId, setAvatarErrorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isActionBusy, setIsActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isLoading = Boolean(id) && loadedId !== id;
  const avatarError = Boolean(id) && avatarErrorId === id;

  useEffect(() => {
    if (!id) {
      return;
    }

    let isMounted = true;

    Promise.all([
      userService.getUserById(id),
      userService.getUserAchievementsById(id).catch(() => []),
      userService.getUserHistoryById(id, 10).catch(() => []),
    ])
      .then(([userData, achievementsData, historyData]) => {
        if (!isMounted) return;
        setProfile(userData);
        setAchievements(achievementsData);
        setHistory(historyData);
        setError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        setProfile(null);
        setError(translateApiError(err, t, 'publicProfile.loadError'));
      })
      .finally(() => {
        if (isMounted) {
          setLoadedId(id);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [id, isAuthenticated, t]);

  useEffect(() => {
    if (!id || !isAuthenticated) return;
    return presenceService.onPresenceUpdate(({ userId, status }) => {
      if (userId === id) {
        setProfile((prev) => (prev ? { ...prev, status } : prev));
      }
    });
  }, [id, isAuthenticated]);

  if (currentUser && id === currentUser.id) {
    return <Navigate to="/profile" replace />;
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
          <span className="text-slate-400 text-sm">{t('common.loading')}</span>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
        <div className="p-8 sm:p-12 max-w-lg w-full bg-slate-900/60 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mb-6">
            <UserX className="w-8 h-8" aria-hidden="true" />
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wide mb-3">
            {t('publicProfile.notFoundTitle')}
          </h1>

          <p className="text-slate-400 text-sm sm:text-base leading-relaxed mb-8">
            {error || t('publicProfile.notFoundDescription')}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/friends"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-all"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              <span>{t('publicProfile.backToFriends')}</span>
            </Link>
            <Link
              to="/profile"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition-all"
            >
              <span>{t('publicProfile.backToProfile')}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const stats = profile.stats || {
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    kills: 0,
    deaths: 0,
    highestScore: 0,
    xp: 0,
    level: 1,
    rating: 1000,
  };

  const winRate =
    stats.gamesPlayed > 0 ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0;

  const kdRatio =
    stats.deaths > 0
      ? (stats.kills / stats.deaths).toFixed(2)
      : stats.kills.toFixed(2);

  const renderStatusDot = (status: UserStatus) => {
    if (status === 'ONLINE') return 'bg-emerald-400 shadow-[0_0_8px_#34d399]';
    if (status === 'IN_LOBBY') return 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]';
    if (status === 'IN_GAME') return 'bg-amber-400 shadow-[0_0_8px_#fbbf24]';
    return 'bg-slate-500';
  };

  const renderStatusLabel = (status: UserStatus) => {
    if (status === 'ONLINE') return t('common.online');
    if (status === 'IN_LOBBY') return t('common.inLobby');
    if (status === 'IN_GAME') return t('common.inGame');
    return t('common.offline');
  };

  const relationship = getRelationship(profile.id);
  const isFriend = relationship.status === 'friend';
  const isBlocked = relationship.status === 'blocked';

  const handleAddFriend = async () => {
    setIsActionBusy(true);
    setActionMessage(null);
    try {
      const res = await friendsService.sendFriendRequest(profile.username);
      setActionMessage({
        type: 'success',
        text: res.mutualAccepted
          ? t('friends.mutualAcceptedSuccess', { username: profile.username })
          : t('friends.requestSentSuccess', { username: profile.username }),
      });
      await refreshRelationships();
    } catch (err) {
      setActionMessage({ type: 'error', text: translateApiError(err, t, 'friends.actionError') });
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!relationship.requestId) return;
    setIsActionBusy(true);
    setActionMessage(null);
    try {
      await friendsService.acceptFriendRequest(relationship.requestId);
      setActionMessage({ type: 'success', text: t('friends.requestAcceptedSuccess') });
      await refreshRelationships();
    } catch (err) {
      setActionMessage({ type: 'error', text: translateApiError(err, t, 'friends.actionError') });
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleRemoveFriend = async () => {
    if (!relationship.friendshipId) return;
    setIsActionBusy(true);
    setActionMessage(null);
    try {
      await friendsService.declineOrRemoveFriend(relationship.friendshipId);
      setActionMessage({ type: 'success', text: t('friends.friendRemovedSuccess') });
      await refreshRelationships();
    } catch (err) {
      setActionMessage({ type: 'error', text: translateApiError(err, t, 'friends.actionError') });
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleBlock = async () => {
    setIsActionBusy(true);
    setActionMessage(null);
    try {
      await friendsService.blockUser({ targetUserId: profile.id });
      setActionMessage({
        type: 'success',
        text: t('friends.userBlockedSuccess', { username: profile.username }),
      });
      await refreshRelationships();
    } catch (err) {
      setActionMessage({ type: 'error', text: translateApiError(err, t, 'friends.actionError') });
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleUnblock = async () => {
    setIsActionBusy(true);
    setActionMessage(null);
    try {
      await friendsService.unblockUser(profile.id);
      setActionMessage({
        type: 'success',
        text: t('friends.userUnblockedSuccess', { username: profile.username }),
      });
      await refreshRelationships();
    } catch (err) {
      setActionMessage({ type: 'error', text: translateApiError(err, t, 'friends.actionError') });
    } finally {
      setIsActionBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-8 max-w-5xl mx-auto w-full py-4">
      {/* Top Back Navigation */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/friends"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t('publicProfile.backToFriends')}</span>
        </Link>
      </div>

      {actionMessage && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            actionMessage.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
              : 'bg-red-950/40 border-red-800/60 text-red-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionMessage.type === 'success' ? (
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            )}
            <span>{actionMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            aria-label={t('common.close')}
            className="p-1 hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Public Profile Card Header */}
      <div className="p-6 sm:p-8 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl shadow-xl">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
          {/* Avatar */}
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-slate-950 border-2 border-cyan-500/40 flex items-center justify-center overflow-hidden shadow-2xl shadow-cyan-500/10 shrink-0">
            {profile.avatarUrl && !avatarError ? (
              <img
                src={profile.avatarUrl}
                alt={profile.username}
                onError={() => setAvatarErrorId(id ?? null)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-4xl sm:text-5xl font-black text-cyan-400">
                {profile.username.charAt(0).toUpperCase()}
              </span>
            )}
          </div>

          {/* Player Details */}
          <div className="flex-1 text-center sm:text-start space-y-3 w-full">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wide">
                    {profile.username}
                  </h1>
                  {isFriend && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-xs font-bold">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{t('publicProfile.friendBadge')}</span>
                    </span>
                  )}
                  {isBlocked && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-bold">
                      <Ban className="w-3.5 h-3.5" />
                      <span>{t('publicProfile.blockedBadge')}</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-1.5 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {t('profile.memberSince', {
                        date: new Date(profile.createdAt).toLocaleDateString(i18n.language),
                      })}
                    </span>
                  </span>
                </div>
              </div>

              {/* Status Badge & Relationship Actions */}
              <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 self-center sm:self-start">
                {isAuthenticated && relationship.status !== 'self' && (
                  <>
                    {relationship.status === 'none' && (
                      <button
                        type="button"
                        disabled={isActionBusy}
                        onClick={() => void handleAddFriend()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{t('publicProfile.addFriend')}</span>
                      </button>
                    )}

                    {relationship.status === 'incoming' && (
                      <button
                        type="button"
                        disabled={isActionBusy}
                        onClick={() => void handleAcceptRequest()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('playerMenu.acceptRequest')}</span>
                      </button>
                    )}

                    {relationship.status === 'outgoing' && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{t('publicProfile.requestSent')}</span>
                      </span>
                    )}

                    {relationship.status === 'friend' && relationship.friendshipId && (
                      <button
                        type="button"
                        disabled={isActionBusy}
                        onClick={() => void handleRemoveFriend()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-red-950/60 border border-slate-700 hover:border-red-800/60 text-slate-300 hover:text-red-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>{t('publicProfile.removeFriend')}</span>
                      </button>
                    )}

                    {isBlocked ? (
                      <button
                        type="button"
                        disabled={isActionBusy}
                        onClick={() => void handleUnblock()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        <span>{t('publicProfile.unblockPlayer')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isActionBusy}
                        onClick={() => void handleBlock()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{t('publicProfile.blockPlayer')}</span>
                      </button>
                    )}
                  </>
                )}

                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800/80 border border-slate-700 text-xs font-semibold">
                  <span className={`w-2 h-2 rounded-full ${renderStatusDot(profile.status)}`} />
                  <span className="text-slate-200">{renderStatusLabel(profile.status)}</span>
                </div>
              </div>
            </div>

            {/* Bio */}
            <div className="pt-2">
              <p dir="auto" className="text-xs sm:text-sm text-slate-300 italic">
                {profile.bio ? `« ${profile.bio} »` : t('profile.noBio')}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Career Stats Section */}
      <div>
        <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-400" />
          <span>{t('profile.careerStats')}</span>
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {/* ELO Rating */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 to-amber-950/20 border border-amber-500/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
                {t('profile.rating')}
              </span>
              <Award className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-white">
              {stats.rating}
            </div>
          </div>

          {/* Level & XP */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-500/10 to-purple-950/20 border border-purple-500/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-purple-400 uppercase tracking-wider">
                {t('profile.level')}
              </span>
              <Flame className="w-4 h-4 text-purple-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-white">
              {t('profile.levelShort', { level: stats.level })}
            </div>
            <div className="text-[11px] text-purple-300/80 mt-1">
              {stats.xp} {t('profile.xp')}
            </div>
          </div>

          {/* Win Rate */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-cyan-500/10 to-cyan-950/20 border border-cyan-500/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-cyan-400 uppercase tracking-wider">
                {t('profile.winRate')}
              </span>
              <Shield className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-white">
              {winRate}%
            </div>
            <div className="text-[11px] text-cyan-300/80 mt-1">
              {t('profile.recordSummary', {
                wins: stats.wins,
                losses: stats.losses,
                draws: stats.draws,
              })}
            </div>
          </div>

          {/* Games Played */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-sky-500/10 to-sky-950/20 border border-sky-500/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-sky-400 uppercase tracking-wider">
                {t('profile.gamesPlayed')}
              </span>
              <Swords className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-white">
              {stats.gamesPlayed}
            </div>
          </div>

          {/* K / D Ratio */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">
              {t('profile.kdRatio')}
            </span>
            <div className="text-xl sm:text-2xl font-bold text-white">
              {kdRatio}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {stats.kills} {t('profile.kills')} / {stats.deaths} {t('profile.deaths')}
            </div>
          </div>

          {/* Highest Score */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">
              {t('profile.highestScore')}
            </span>
            <div className="text-xl sm:text-2xl font-bold text-white">
              {stats.highestScore} {t('profile.pointsShort')}
            </div>
          </div>
        </div>
      </div>

      {/* Achievements Section */}
      {achievements.length > 0 && (
        <div>
          <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
            <Award className="w-5 h-5 text-cyan-400" />
            <span>{t('publicProfile.achievementsTitle')}</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {achievements.map((ach) => (
              <div
                key={ach.code}
                className={`p-4 rounded-xl border flex items-start gap-3 ${
                  ach.unlocked
                    ? 'bg-cyan-950/25 border-cyan-500/40 text-slate-100'
                    : 'bg-slate-900/50 border-slate-800 text-slate-500 opacity-75'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    ach.unlocked
                      ? 'bg-cyan-500/15 border border-cyan-500/40 text-cyan-300'
                      : 'bg-slate-800 border border-slate-700 text-slate-500'
                  }`}
                >
                  {ach.unlocked ? <Award className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold truncate">
                      {t(`publicProfile.achievements.${ach.code}.title`, {
                        defaultValue: ach.title,
                      })}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {t(`publicProfile.achievements.${ach.code}.description`, {
                      defaultValue: ach.description,
                    })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Match History Section */}
      <div>
        <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
          <History className="w-5 h-5 text-purple-400" />
          <span>{t('publicProfile.matchHistoryTitle')}</span>
        </h2>

        <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 shadow-xl">
          {history.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">
              {t('publicProfile.emptyHistory')}
            </p>
          ) : (
            <div className="space-y-3">
              {history.map((match) => {
                const badgeStyle =
                  match.result === 'WIN'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : match.result === 'LOSS'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300';

                const resultLabel =
                  match.result === 'WIN'
                    ? t('publicProfile.resultWin')
                    : match.result === 'LOSS'
                    ? t('publicProfile.resultLoss')
                    : t('publicProfile.resultDraw');

                const opponentNames = match.opponents
                  .map((o) =>
                    o.userId === null &&
                    (o.username === 'Deleted player' || o.username === 'Joueur supprimé')
                      ? t('publicProfile.deletedPlayer')
                      : o.username
                  )
                  .join(', ');

                return (
                  <div
                    key={match.matchId}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-950/60 border border-slate-800"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 ${badgeStyle}`}
                      >
                        {resultLabel}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {opponentNames
                            ? t('publicProfile.against', { opponents: opponentNames })
                            : t('publicProfile.soloOrBots')}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span>{new Date(match.playedAt).toLocaleDateString(i18n.language)}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDuration(match.durationSeconds)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-300 shrink-0">
                      <span className="font-bold text-cyan-400">
                        {t('publicProfile.placement', { rank: match.placement })}
                      </span>
                      <span>{t('publicProfile.killsCount', { count: match.kills })}</span>
                      <span className="font-semibold text-amber-300">
                        {t('publicProfile.scoreCount', { count: match.score })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
