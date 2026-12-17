import {useEffect, useRef} from 'react';
import type {FC} from 'react';
import {useTranslation} from 'react-i18next';
import type {ChatItem, ChatUser} from '../../types/chat';
import {ChatNoticeLine} from './ChatNoticeLine';

interface ChatFeedProps {
    items: ChatItem[];
    myId: string;
    emptyText: string;
    onOpenConversation: (user: ChatUser) => void;
}

function formatTime(isoDate: string): string {
    return new Date(isoDate).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
}

export const ChatFeed: FC<ChatFeedProps> = ({items, myId, emptyText, onOpenConversation}) => {
    const {t} = useTranslation();
    const bottomRef = useRef<HTMLLIElement>(null);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({behavior: 'smooth'});
    }, [items]);

    if (items.length === 0) {
        return <p className="text-sm text-slate-500">{emptyText}</p>;
    }

    return (
        <ul className="flex flex-col gap-2">
            {items.map((item) => {
                if (item.type === 'notice') {
                    return (
                        <li key={item.id}>
                            <ChatNoticeLine notice={item.notice} onOpenConversation={onOpenConversation}/>
                        </li>
                    );
                }

                const message = item.message;
                const isMine = message.sender.id === myId;
                return (
                    <li key={item.id} className="flex items-start gap-2 text-sm">
                        <img src={message.sender.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover shrink-0"/>
                        <div className="min-w-0">
                            <div className="flex items-baseline gap-2">
                                {isMine ? (
                                    <span className="font-semibold text-cyan-400">{t('chat.you')}</span>
                                ) : (
                                    <button
                                        type="button"
                                        className="font-semibold text-indigo-300 hover:underline"
                                        title={t('chat.openPrivate', {username: message.sender.username})}
                                        onClick={() => onOpenConversation(message.sender)}
                                    >
                                        {message.sender.username}
                                    </button>
                                )}
                                <span className="text-xs text-slate-500">{formatTime(message.createdAt)}</span>
                            </div>
                            <p className="text-slate-200 break-words whitespace-pre-wrap">{message.text}</p>
                        </div>
                    </li>
                );
            })}
            <li ref={bottomRef} aria-hidden="true"/>
        </ul>
    );
};
