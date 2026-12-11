import { useEffect, useRef } from 'react';
import type { FC } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Ban,
  Check,
  Clock,
  Eye,
  Loader2,
  LogIn,
  ShieldOff,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  RelationshipInfo,
  RelationshipStatus,
} from '../../hooks/usePlayerRelationships';

export interface ContextMenuTarget {
  id: string;
  username: string;
}

export const PLAYER_MENU_WIDTH = 230;
const PLAYER_MENU_HEIGHT = 250;

export interface ContextMenuPosition {
  x: number;
  y: number;
}

interface PlayerContextMenuProps {
  target: ContextMenuTarget | null;
  position: ContextMenuPosition | null;
  relationship: RelationshipInfo;
  isAuthenticated: boolean;
  isBusy?: boolean;
  onClose: () => void;
  onAddFriend: (target: ContextMenuTarget) => void;
  onAcceptRequest: (requestId: string, target: ContextMenuTarget) => void;
  onRemoveFriend?: (friendshipId: string, target: ContextMenuTarget) => void;
  onBlock: (target: ContextMenuTarget) => void;
  onUnblock: (target: ContextMenuTarget) => void;
}

export const PlayerContextMenu: FC<PlayerContextMenuProps> = ({
  target,
  position,
  relationship,
  isAuthenticated,
  isBusy = false,
  onClose,
  onAddFriend,
  onAcceptRequest,
  onRemoveFriend,
  onBlock,
  onUnblock,
}) => {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!target || !position) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const handleScroll = () => {
      onClose();
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [target, position, onClose]);

  if (!target || !position || typeof document === 'undefined') return null;

  // Clamp coordinates so the menu remains visible inside the viewport
  const clampedX =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(position.x, window.innerWidth - PLAYER_MENU_WIDTH - 8))
      : position.x;
  const clampedY =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(position.y, window.innerHeight - PLAYER_MENU_HEIGHT - 8))
      : position.y;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={{ top: clampedY, left: clampedX }}
      className="fixed z-50 w-[230px] rounded-xl bg-slate-900/95 border border-slate-700/80 shadow-2xl shadow-black/60 backdrop-blur-xl py-1.5 text-sm animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="px-3.5 py-2 border-b border-slate-800 text-xs font-bold text-slate-400 truncate">
        {target.username}
      </div>

      <Link
        to={relationship.status === 'self' ? '/profile' : `/profile/${target.id}`}
        onClick={onClose}
        role="menuitem"
        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-slate-200 hover:bg-slate-800/80 hover:text-cyan-300 transition-colors"
      >
        <Eye className="w-4 h-4 text-cyan-400 shrink-0" />
        <span>{t('playerMenu.viewProfile')}</span>
      </Link>

      {!isAuthenticated ? (
        <Link
          to="/login"
          onClick={onClose}
          role="menuitem"
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-amber-300 hover:bg-slate-800/80 transition-colors text-xs"
        >
          <LogIn className="w-4 h-4 shrink-0 rtl:-scale-x-100" />
          <span>{t('playerMenu.loginRequired')}</span>
        </Link>
      ) : (
        relationship.status !== 'self' && (
          <>
            {relationship.status === 'none' && (
              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => onAddFriend(target)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-slate-200 hover:bg-slate-800/80 hover:text-emerald-300 transition-colors cursor-pointer disabled:opacity-50 text-start"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <UserPlus className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span>{t('playerMenu.addFriend')}</span>
              </button>
            )}

            {relationship.status === 'incoming' && relationship.requestId && (
              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => onAcceptRequest(relationship.requestId!, target)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-emerald-300 hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-50 text-start"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{t('playerMenu.acceptRequest')}</span>
              </button>
            )}

            {relationship.status === 'outgoing' && (
              <div className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-amber-400/80 text-xs">
                <Clock className="w-4 h-4 shrink-0" />
                <span>{t('playerMenu.requestPending')}</span>
              </div>
            )}

            {relationship.status === 'friend' && (
              <>
                <div className="w-full flex items-center gap-2.5 px-3.5 py-2 text-cyan-400/90 text-xs font-semibold">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>{t('playerMenu.alreadyFriend')}</span>
                </div>
                {relationship.friendshipId && onRemoveFriend && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isBusy}
                    onClick={() => onRemoveFriend(relationship.friendshipId!, target)}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-slate-300 hover:bg-slate-800/80 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50 text-start"
                  >
                    <UserMinus className="w-4 h-4 shrink-0" />
                    <span>{t('playerMenu.removeFriend')}</span>
                  </button>
                )}
              </>
            )}

            <div className="my-1 border-t border-slate-800" />

            {relationship.status === 'blocked' ? (
              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => onUnblock(target)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-amber-300 hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-50 text-start"
              >
                <ShieldOff className="w-4 h-4 shrink-0" />
                <span>{t('playerMenu.unblockPlayer')}</span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => onBlock(target)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-red-400 hover:bg-red-950/40 transition-colors cursor-pointer disabled:opacity-50 text-start"
              >
                <Ban className="w-4 h-4 shrink-0" />
                <span>{t('playerMenu.blockPlayer')}</span>
              </button>
            )}
          </>
        )
      )}
    </div>,
    document.body
  );
};

interface RelationshipBadgeProps {
  status: RelationshipStatus;
}

export const RelationshipBadge: FC<RelationshipBadgeProps> = ({ status }) => {
  const { t } = useTranslation();

  if (status === 'friend') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold shrink-0">
        <UserCheck className="w-3 h-3" aria-hidden="true" />
        <span>{t('publicProfile.friendBadge')}</span>
      </span>
    );
  }

  if (status === 'outgoing') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold shrink-0">
        <Clock className="w-3 h-3" aria-hidden="true" />
        <span>{t('publicProfile.requestSent')}</span>
      </span>
    );
  }

  if (status === 'incoming') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold shrink-0">
        <UserPlus className="w-3 h-3" aria-hidden="true" />
        <span>{t('publicProfile.incomingBadge')}</span>
      </span>
    );
  }

  if (status === 'blocked') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 text-[11px] font-bold shrink-0">
        <Ban className="w-3 h-3" aria-hidden="true" />
        <span>{t('publicProfile.blockedBadge')}</span>
      </span>
    );
  }

  return null;
};

interface ActionFeedbackToastProps {
  feedback: { type: 'success' | 'error'; text: string } | null;
  onClose: () => void;
}

export const ActionFeedbackToast: FC<ActionFeedbackToastProps> = ({
  feedback,
  onClose,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onClose, 5500);
    return () => clearTimeout(timer);
  }, [feedback, onClose]);

  if (!feedback || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="status"
      className={`fixed bottom-4 end-4 start-4 sm:start-auto z-50 sm:w-96 max-w-full p-4 rounded-2xl border shadow-2xl shadow-black/60 backdrop-blur-xl flex items-start justify-between gap-3 text-sm ${
        feedback.type === 'success'
          ? 'bg-emerald-950/95 border-emerald-700/70 text-emerald-200'
          : 'bg-red-950/95 border-red-700/70 text-red-200'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {feedback.type === 'success' ? (
          <Check className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
        ) : (
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
        )}
        <span className="leading-snug break-words">{feedback.text}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('common.close')}
        className="p-1 hover:opacity-80 cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>,
    document.body
  );
};
