import {useCallback, useEffect, useRef, useState} from 'react';
import type {Socket} from 'socket.io-client';
import {chatService} from '../services/chatService';
import type {ChatItem, ChatMessage, ChatNotice, ChatStatus} from '../types/chat';

export function useChat(token: string) {
    const [status, setStatus] = useState<ChatStatus>('connecting');
    const [items, setItems] = useState<ChatItem[]>([]);

    const socketRef = useRef<Socket | null>(null);
    const noticeCounterRef = useRef(0);

    const addNotice = useCallback((notice: ChatNotice) => {
        noticeCounterRef.current += 1;
        const item: ChatItem = {type: 'notice', id: `notice-${noticeCounterRef.current}`, notice};
        setItems((previous) => [...previous, item]);
    }, []);

    const loadHistory = useCallback(async () => {
        const socket = socketRef.current;
        if (!socket) return;

        const result = await chatService.getHistory(socket, null);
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

    useEffect(() => {
        const socket = chatService.connect(token);
        socketRef.current = socket;

        socket.on('connect', () => {
            setStatus('connected');
            void loadHistory();
        });

        socket.on('disconnect', () => {
            setStatus('disconnected');
        });

        socket.on('chat:message', (message: ChatMessage) => {
            if (message.recipient === null) {
                setItems((previous) => [...previous, {type: 'message', id: message.id, message}]);
            }
        });

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [token, loadHistory]);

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
        items,
        send,
    };
}
