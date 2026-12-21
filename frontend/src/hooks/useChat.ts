import {useCallback, useEffect, useRef, useState} from 'react';
import type {Socket} from 'socket.io-client';
import {chatService} from '../services/chatService';
import {presenceService} from '../services/presenceService';
import type {ChatItem, ChatMessage, ChatNotice, ChatStatus, ChatUser} from '../types/chat';

// activeUser : null means the global channel
function belongsToConversation(message: ChatMessage, activeUser: ChatUser | null): boolean {
    if (activeUser === null) {
        return message.recipient === null;
    }
    if (message.recipient === null) {
        return false;
    }
    return message.sender.id === activeUser.id || message.recipient.id === activeUser.id;
}

export function useChat(token: string, myId: string) {
    const [status, setStatus] = useState<ChatStatus>('connecting');
    const [activeUser, setActiveUser] = useState<ChatUser | null>(null);
    const [items, setItems] = useState<ChatItem[]>([]);
    const [conversations, setConversations] = useState<ChatUser[]>([]);
    const [unreadIds, setUnreadIds] = useState<string[]>([]);

    const socketRef = useRef<Socket | null>(null);
    const activeUserRef = useRef<ChatUser | null>(null);
    const noticeCounterRef = useRef(0);

    const addNotice = useCallback((notice: ChatNotice) => {
        noticeCounterRef.current += 1;
        const item: ChatItem = {type: 'notice', id: `notice-${noticeCounterRef.current}`, notice};
        setItems((previous) => [...previous, item]);
    }, []);

    const loadHistory = useCallback(async (otherUser: ChatUser | null) => {
        const socket = socketRef.current;
        if (!socket) return;

        const result = await chatService.getHistory(socket, otherUser ? otherUser.id : null);

        if (activeUserRef.current?.id !== otherUser?.id) return;

        if (!result.ok) {
            setItems([{type: 'notice', id: 'history-error', notice: {kind: 'error', code: result.error}}]);
            return;
        }
        const historyItems: ChatItem[] = result.messages.map((message) => ({
            type: 'message',
            id: message.id,
            message,
        }));
        setItems(historyItems);
    }, []);

    const loadConversations = useCallback(async () => {
        const socket = socketRef.current;
        if (!socket) return;

        const result = await chatService.getConversations(socket);
        if (result.ok) {
            setConversations(result.users);
        }
    }, []);

    const openConversation = useCallback(
        (user: ChatUser | null) => {
            activeUserRef.current = user;
            setActiveUser(user);
            setItems([]);
            if (user) {
                setUnreadIds((previous) => previous.filter((id) => id !== user.id));
            }
            void loadHistory(user);
        },
        [loadHistory]
    );

    useEffect(() => {
        const socket = chatService.connect(token);
        socketRef.current = socket;

        socket.on('connect', () => {
            setStatus('connected');
            void loadHistory(activeUserRef.current);
            void loadConversations();
        });

        socket.on('disconnect', () => {
            setStatus('disconnected');
        });

        socket.on('connect_error', () => {
            setStatus('error');
        });

        socket.on('chat:message', (message: ChatMessage) => {
            const current = activeUserRef.current;

            if (belongsToConversation(message, current)) {
                setItems((previous) => [...previous, {type: 'message', id: message.id, message}]);
                return;
            }

            if (message.recipient !== null) {
                if (message.sender.id === myId) {
                    openConversation(message.recipient);
                } else {
                    const senderId = message.sender.id;
                    setUnreadIds((previous) => (previous.includes(senderId) ? previous : [...previous, senderId]));
                }
                void loadConversations();
            }
        });

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [token, myId, loadHistory, loadConversations, openConversation]);

    // invites come from the presence socket, which is open on every page
    useEffect(() => presenceService.onChatInvite((from) => addNotice({kind: 'invite', from})), [addNotice]);

    async function send(text: string): Promise<boolean> {
        const socket = socketRef.current;
        if (!socket) return false;

        let toSend = text;
        if (activeUser && !text.trim().startsWith('/')) {
            toSend = `/pm ${activeUser.username} ${text}`;
        }

        const result = await chatService.send(socket, toSend);

        if (!result.ok) {
            addNotice({kind: 'error', code: result.error});
            return false;
        }
        if ('info' in result) {
            addNotice({kind: 'info', code: result.info, target: result.target});
            if (result.info === 'blocked' || result.info === 'unblocked') {
                void loadConversations();
                void loadHistory(activeUserRef.current);
            }
        }
        if ('profile' in result) {
            addNotice({kind: 'profile', profile: result.profile});
        }
        return true;
    }

    function retry() {
        setStatus('connecting');
        socketRef.current?.connect();
    }

    return {
        status,
        activeUser,
        items,
        conversations,
        unreadIds,
        openConversation,
        send,
        retry,
    };
}
