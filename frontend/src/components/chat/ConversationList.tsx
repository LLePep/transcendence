import type {FC} from 'react';
import {useTranslation} from 'react-i18next';
import type {ChatUser} from '../../types/chat';

interface ConversationListProps {
    conversations: ChatUser[];
    activeUser: ChatUser | null;
    unreadIds: string[];
    onOpen: (user: ChatUser | null) => void;
}

export const ConversationList: FC<ConversationListProps> = ({conversations, activeUser, unreadIds, onOpen}) => {
    const {t} = useTranslation();

    function itemClass(isActive: boolean): string {
        return isActive ? 'text-white' : 'text-slate-500 hover:text-slate-300';
    }

    return (
        <ul>
            <li>
                <button type="button" className={itemClass(activeUser === null)} onClick={() => onOpen(null)}>
                    # {t('chat.globalChannel')}
                </button>
            </li>
            {conversations.map((user) => (
                <li key={user.id}>
                    <button type="button" className={itemClass(activeUser?.id === user.id)} onClick={() => onOpen(user)}>
                        @ {user.username}
                        {unreadIds.includes(user.id) && ' *'}
                    </button>
                </li>
            ))}
        </ul>
    );
};
