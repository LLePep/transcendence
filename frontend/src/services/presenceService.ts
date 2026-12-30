import { io, type Socket } from 'socket.io-client';
import type { UserStatus } from '../types/auth';
import type { FriendRequestItem } from '../types/friends';
import type { ChatUser } from '../types/chat';

export interface PresenceUpdateEvent {
  userId: string;
  status: UserStatus;
}

type PresenceListener = (event: PresenceUpdateEvent) => void;
type FriendRequestListener = (request: FriendRequestItem) => void;
type NotificationsRefreshListener = () => void;
type ChatInviteListener = (from: ChatUser) => void;

class PresenceService {
  private socket: Socket | null = null;
  private activeToken: string | null = null;
  private listeners = new Set<PresenceListener>();
  private friendRequestListeners = new Set<FriendRequestListener>();
  private refreshListeners = new Set<NotificationsRefreshListener>();
  private chatInviteListeners = new Set<ChatInviteListener>();
  private windowListenersBound = false;

  private handlePageClose = (): void => {
    // Explicitly disconnect the WebSocket when the page/tab or browser closes
    if (this.socket) {
      this.socket.disconnect();
    }
  };

  private handleNetworkOffline = (): void => {
    if (this.socket) {
      this.socket.disconnect();
    }
  };

  private handleNetworkOnline = (): void => {
    if (this.activeToken && (!this.socket || !this.socket.connected)) {
      this.openSocket(this.activeToken);
    }
  };

  private bindWindowListeners(): void {
    if (this.windowListenersBound || typeof window === 'undefined') return;
    window.addEventListener('pagehide', this.handlePageClose);
    window.addEventListener('beforeunload', this.handlePageClose);
    window.addEventListener('offline', this.handleNetworkOffline);
    window.addEventListener('online', this.handleNetworkOnline);
    this.windowListenersBound = true;
  }

  private unbindWindowListeners(): void {
    if (!this.windowListenersBound || typeof window === 'undefined') return;
    window.removeEventListener('pagehide', this.handlePageClose);
    window.removeEventListener('beforeunload', this.handlePageClose);
    window.removeEventListener('offline', this.handleNetworkOffline);
    window.removeEventListener('online', this.handleNetworkOnline);
    this.windowListenersBound = false;
  }

  private openSocket(token: string): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }

    const socket = io('/presence', {
      path: '/socket.io/',
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socket.on('presence:update', (payload: PresenceUpdateEvent) => {
      if (!payload || typeof payload.userId !== 'string') return;
      for (const listener of this.listeners) {
        listener(payload);
      }
    });

    socket.on('friend:request_received', (payload: FriendRequestItem) => {
      if (!payload || typeof payload.requestId !== 'string') return;
      for (const listener of this.friendRequestListeners) {
        listener(payload);
      }
    });

    socket.on('chat:invite', (payload: { from: ChatUser }) => {
      if (!payload?.from) return;
      for (const listener of this.chatInviteListeners) {
        listener(payload.from);
      }
    });

    socket.on('notifications:refresh', () => {
      for (const listener of this.refreshListeners) {
        listener();
      }
    });

    socket.io.on('reconnect', () => {
      for (const listener of this.refreshListeners) {
        listener();
      }
    });

    socket.on('connect_error', (err) => {
      if (
        err.message === 'AUTH_TOKEN_INVALID' ||
        err.message === 'AUTH_ACCOUNT_DELETED' ||
        err.message === 'AUTH_NO_TOKEN'
      ) {
        this.disconnect();
      }
    });

    this.socket = socket;
  }

  connect(token: string): void {
    if (!token) return;
    if (this.activeToken === token && this.socket?.connected) {
      return;
    }
    this.activeToken = token;
    this.bindWindowListeners();
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      this.openSocket(token);
    }
  }

  disconnect(): void {
    this.activeToken = null;
    this.unbindWindowListeners();
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
  }

  onPresenceUpdate(listener: PresenceListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onFriendRequestReceived(listener: FriendRequestListener): () => void {
    this.friendRequestListeners.add(listener);
    return () => {
      this.friendRequestListeners.delete(listener);
    };
  }

  onChatInvite(listener: ChatInviteListener): () => void {
    this.chatInviteListeners.add(listener);
    return () => {
      this.chatInviteListeners.delete(listener);
    };
  }

  onNotificationsRefresh(listener: NotificationsRefreshListener): () => void {
    this.refreshListeners.add(listener);
    return () => {
      this.refreshListeners.delete(listener);
    };
  }
}

export const presenceService = new PresenceService();
