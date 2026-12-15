import type {FC} from 'react';
import {useTranslation} from 'react-i18next';
import {Hash} from 'lucide-react';
import type {ChatUser} from '../../types/chat';

interface ConversationListProps {
    conversations: ChatUser[];
    activeUser: ChatUser | null;
    unreadIds: string[];
    onOpen: (user: ChatUser | null) => void;
}

export const ConversationList: FC<ConversationListProps> = ({conversations, activeUser, unreadIds, onOpen}) => {
    const {t} = useTranslation();

    function buttonClass(isActive: boolean): string {
        const base = 'w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-colors';
        return isActive
            ? `${base} bg-indigo-500/20 text-white`
            : `${base} text-slate-300 hover:bg-slate-800 hover:text-white`;
    }

    return (
        <nav className="flex flex-col gap-1">
            <button type="button" className={buttonClass(activeUser === null)} onClick={() => onOpen(null)}>
                <Hash className="w-4 h-4 shrink-0" aria-hidden="true"/>
                <span className="truncate">{t('chat.globalChannel')}</span>
            </button>

            <h2 className="mt-4 mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t('chat.privateMessages')}
            </h2>

            {conversations.length === 0 && <p className="px-3 text-xs text-slate-500">{t('chat.noConversations')}</p>}

            {conversations.map((user) => (
                <button
                    key={user.id}
                    type="button"
                    className={buttonClass(activeUser?.id === user.id)}
                    onClick={() => onOpen(user)}
                >
                    <img src={user.avatarUrl} alt="" className="w-6 h-6 rounded-full object-cover shrink-0"/>
                    <span className="truncate">{user.username}</span>
                    {unreadIds.includes(user.id) && (
                        <span className="ml-auto w-2 h-2 rounded-full bg-cyan-400 shrink-0" aria-hidden="true"/>
                    )}
                </button>
            ))}
        </nav>
    );
};
