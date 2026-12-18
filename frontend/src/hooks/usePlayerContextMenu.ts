import { useState, useCallback } from 'react';
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { friendsService } from '../services/friendsService';
import { translateApiError } from '../utils/authError';
import {
  PLAYER_MENU_WIDTH,
  type ContextMenuPosition,
  type ContextMenuTarget,
} from '../components/common/PlayerContextMenu';

interface UsePlayerContextMenuOptions {
  refreshRelationships: () => Promise<void>;
  onRelationshipMutated?: () => Promise<void> | void;
}

/**
 * Shared state and action handlers for PlayerContextMenu and ActionFeedbackToast.
 */
export function usePlayerContextMenu({
  refreshRelationships,
  onRelationshipMutated,
}: UsePlayerContextMenuOptions) {
  const { t } = useTranslation();
  const [menuTarget, setMenuTarget] = useState<ContextMenuTarget | null>(null);
  const [menuPos, setMenuPos] = useState<ContextMenuPosition | null>(null);
  const [isActionBusy, setIsActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const closeMenu = useCallback(() => {
    setMenuTarget(null);
    setMenuPos(null);
  }, []);

  const clearFeedback = useCallback(() => {
    setFeedback(null);
  }, []);

  const openContextMenu = useCallback((e: MouseEvent, target: ContextMenuTarget) => {
    e.preventDefault();
    setMenuTarget(target);
    setMenuPos({ x: e.clientX, y: e.clientY });
  }, []);

  const openButtonMenu = useCallback(
    (e: MouseEvent<HTMLButtonElement>, target: ContextMenuTarget) => {
      e.stopPropagation();
      if (menuTarget?.id === target.id) {
        closeMenu();
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      setMenuTarget(target);
      setMenuPos({
        x: isRtl ? rect.left : rect.right - PLAYER_MENU_WIDTH,
        y: rect.bottom + 4,
      });
    },
    [menuTarget?.id, closeMenu]
  );

  const runAction = useCallback(
    async (action: () => Promise<string>, notifyMutation = false) => {
      setIsActionBusy(true);
      setFeedback(null);
      try {
        const successText = await action();
        setFeedback({ type: 'success', text: successText });
        await refreshRelationships();
        if (notifyMutation && onRelationshipMutated) {
          await onRelationshipMutated();
        }
      } catch (err) {
        setFeedback({ type: 'error', text: translateApiError(err, t, 'friends.actionError') });
      } finally {
        setIsActionBusy(false);
        closeMenu();
      }
    },
    [refreshRelationships, onRelationshipMutated, t, closeMenu]
  );

  const handleAddFriend = useCallback(
    (target: ContextMenuTarget) =>
      runAction(async () => {
        const res = await friendsService.sendFriendRequest(target.username);
        return res.mutualAccepted
          ? t('friends.mutualAcceptedSuccess', { username: target.username })
          : t('friends.requestSentSuccess', { username: target.username });
      }),
    [runAction, t]
  );

  const handleAcceptRequest = useCallback(
    (requestId: string) =>
      runAction(async () => {
        await friendsService.acceptFriendRequest(requestId);
        return t('friends.requestAcceptedSuccess');
      }, true),
    [runAction, t]
  );

  const handleRemoveFriend = useCallback(
    (friendshipId: string) =>
      runAction(async () => {
        await friendsService.declineOrRemoveFriend(friendshipId);
        return t('friends.friendRemovedSuccess');
      }, true),
    [runAction, t]
  );

  const handleBlock = useCallback(
    (target: ContextMenuTarget) =>
      runAction(async () => {
        await friendsService.blockUser({ targetUserId: target.id });
        return t('friends.userBlockedSuccess', { username: target.username });
      }, true),
    [runAction, t]
  );

  const handleUnblock = useCallback(
    (target: ContextMenuTarget) =>
      runAction(async () => {
        await friendsService.unblockUser(target.id);
        return t('friends.userUnblockedSuccess', { username: target.username });
      }),
    [runAction, t]
  );

  return {
    menuTarget,
    menuPos,
    isActionBusy,
    feedback,
    closeMenu,
    clearFeedback,
    openContextMenu,
    openButtonMenu,
    handleAddFriend,
    handleAcceptRequest,
    handleRemoveFriend,
    handleBlock,
    handleUnblock,
  };
}
