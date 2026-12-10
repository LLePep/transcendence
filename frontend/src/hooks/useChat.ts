import {useCallback, useEffect, useRef, useState} from 'react';
import type {Socket} from 'socket.io-client';
import {chatService} from '../services/chatService';
import type {ChatErrorCode, ChatMessage, ChatStatus} from '../types/chat';

export function useChat(token: string) {
    const [status, setStatus] = useState<ChatStatus>('connecting');
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [error, setError] = useState<ChatErrorCode | null>(null);

    const socketRef = useRef<Socket | null>(null);

    const loadHistory = useCallback(async () => {
        const socket = socketRef.current;
        if (!socket) return;

        const result = await chatService.getHistory(socket, null);
        if (!result.ok) {
            setError(result.error);
            return;
        }
        setMessages(result.messages);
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
                setMessages((previous) => [...previous, message]);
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
            setError(result.error);
            return false;
        }
        setError(null);
        return true;
    }

    return {
        status,
        messages,
        error,
        send,
    };
}
