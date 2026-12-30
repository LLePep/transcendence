import type {FC} from 'react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import type {ChatNotice, ChatUser} from '../../types/chat';

interface ChatNoticeLineProps {
    notice: ChatNotice;
    onOpenConversation: (user: ChatUser) => void;
}

export const ChatNoticeLine: FC<ChatNoticeLineProps> = ({notice, onOpenConversation}) => {
    const {t} = useTranslation();

    if (notice.kind === 'error') {
        return <span className="text-red-400">* {t(`chat.errors.${notice.code}`)}</span>;
    }

    if (notice.kind === 'info') {
        return <span className="text-slate-400">* {t(`chat.info.${notice.code}`, {target: notice.target})}</span>;
    }

    if (notice.kind === 'invite') {
        return (
            <span className="text-yellow-300">
                * {t('chat.invite.received', {username: notice.from.username})}{' '}
                <Link to="/play" className="underline">
                    {t('chat.invite.goToArena')}
                </Link>{' '}
                <button type="button" className="underline" onClick={() => onOpenConversation(notice.from)}>
                    {t('chat.invite.reply')}
                </button>
            </span>
        );
    }

    const profile = notice.profile;
    return (
        <span className="text-slate-400">
            * {profile.username} · {t('chat.profile.level', {level: profile.level})} ·{' '}
            {t('chat.profile.rating', {rating: profile.rating})} ·{' '}
            {t('chat.profile.record', {wins: profile.wins, losses: profile.losses})}
            {profile.bio && ` · ${profile.bio}`}
        </span>
    );
};
