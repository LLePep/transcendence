import {useEffect, useRef} from 'react';
import type {FC} from 'react';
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
    const boxRef = useRef<HTMLDivElement>(null);

    // scroll only the message box, not the whole page
    useEffect(() => {
        if (boxRef.current)
            boxRef.current.scrollTop = boxRef.current.scrollHeight;
    }, [items]);

    return (
        <div ref={boxRef} className="flex-1 overflow-y-auto p-2">
            {items.length === 0 && <p className="text-slate-600">{emptyText}</p>}
            <ul>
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
                        <li key={item.id} className="break-words whitespace-pre-wrap">
                            <span className="text-slate-600">[{formatTime(message.createdAt)}]</span>{' '}
                            {isMine ? (
                                <span className="text-slate-400">&lt;{message.sender.username}&gt;</span>
                            ) : (
                                <button
                                    type="button"
                                    className="text-slate-400 hover:underline"
                                    onClick={() => onOpenConversation(message.sender)}
                                >
                                    &lt;{message.sender.username}&gt;
                                </button>
                            )}{' '}
                            {message.text}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};
