import {useCallback, useEffect, useRef, useState} from 'react';
import type {Socket} from 'socket.io-client';
import {chatService} from '../services/chatService';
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

export function useChat(token: string) {
    const [status, setStatus] = useState<ChatStatus>('connecting');
    const [activeUser, setActiveUser] = useState<ChatUser | null>(null);
    const [items, setItems] = useState<ChatItem[]>([]);
    const [conversations, setConversations] = useState<ChatUser[]>([]);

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

        socket.on('chat:message', (message: ChatMessage) => {
            const current = activeUserRef.current;

            if (belongsToConversation(message, current)) {
                setItems((previous) => [...previous, {type: 'message', id: message.id, message}]);
                return;
            }

            if (message.recipient !== null) {
                void loadConversations();
            }
        });

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [token, loadHistory, loadConversations]);

    async function send(text: string): Promise<boolean> {
        const socket = socketRef.current;
        if (!socket) return false;

        const result = await chatService.send(socket, text);

        if (!result.ok) {
            addNotice({kind: 'error', code: result.error});
            return false;
        }
        if ('info' in result) {
            addNotice({kind: 'info', code: result.info, target: result.target});
        }
        return true;
    }

    return {
        status,
        activeUser,
        items,
        conversations,
        openConversation,
        send,
    };
}
