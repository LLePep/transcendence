import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { friendsService } from '../services/friendsService';
import { presenceService } from '../services/presenceService';
import type { BlockedUser, Friend, FriendRequestsResponse } from '../types/friends';

export type RelationshipStatus =
  | 'self'
  | 'friend'
  | 'incoming'
  | 'outgoing'
  | 'blocked'
  | 'none';

export interface RelationshipInfo {
  status: RelationshipStatus;
  requestId?: string;
  friendshipId?: string;
}

/**
 * Shared hook that keeps the authenticated player's friends, pending requests,
 * and blocked users in sync so any page (Leaderboard, SocialPreview, PublicProfile)
 * can offer add-friend and block/unblock actions consistently.
 */
export function usePlayerRelationships() {
  const { user, isAuthenticated } = useAuth();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<FriendRequestsResponse>({
    incoming: [],
    outgoing: [],
  });
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setFriends([]);
      setRequests({ incoming: [], outgoing: [] });
      setBlocked([]);
      return;
    }

    try {
      const [friendsList, requestsData, blockedList] = await Promise.all([
        friendsService.getFriends(),
        friendsService.getFriendRequests(),
        friendsService.getBlockedUsers(),
      ]);
      setFriends(friendsList);
      setRequests(requestsData);
      setBlocked(blockedList);
    } catch {
      // Errors on background relationship sync are non-fatal for public views
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;

    let isMounted = true;
    Promise.all([
      friendsService.getFriends(),
      friendsService.getFriendRequests(),
      friendsService.getBlockedUsers(),
    ])
      .then(([friendsList, requestsData, blockedList]) => {
        if (!isMounted) return;
        setFriends(friendsList);
        setRequests(requestsData);
        setBlocked(blockedList);
      })
      .catch(() => {
        // Non-fatal on public views
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const unsubRefresh = presenceService.onNotificationsRefresh(() => {
      void refresh();
    });
    const unsubRequest = presenceService.onFriendRequestReceived(() => {
      void refresh();
    });
    return () => {
      unsubRefresh();
      unsubRequest();
    };
  }, [isAuthenticated, refresh]);

  const getRelationship = useCallback(
    (playerId: string): RelationshipInfo => {
      if (user && user.id === playerId) {
        return { status: 'self' };
      }
      if (!isAuthenticated) {
        return { status: 'none' };
      }

      const activeBlocked = blocked.find((b) => b.id === playerId);
      if (activeBlocked) {
        return { status: 'blocked' };
      }

      const activeFriend = friends.find((f) => f.id === playerId);
      if (activeFriend) {
        return { status: 'friend', friendshipId: activeFriend.friendshipId };
      }

      const incomingReq = requests.incoming.find((r) => r.user.id === playerId);
      if (incomingReq) {
        return { status: 'incoming', requestId: incomingReq.requestId };
      }

      const outgoingReq = requests.outgoing.find((r) => r.user.id === playerId);
      if (outgoingReq) {
        return { status: 'outgoing', requestId: outgoingReq.requestId };
      }

      return { status: 'none' };
    },
    [user, isAuthenticated, blocked, friends, requests]
  );

  return {
    friends,
    requests,
    blocked,
    refresh,
    getRelationship,
  };
}
