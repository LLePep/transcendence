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
        return <p className="text-sm text-red-400">{t(`chat.errors.${notice.code}`)}</p>;
    }

    if (notice.kind === 'info') {
        return <p className="text-sm text-emerald-400">{t(`chat.info.${notice.code}`, {target: notice.target})}</p>;
    }

    if (notice.kind === 'invite') {
        return (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
                <span className="text-amber-300">{t('chat.invite.received', {username: notice.from.username})}</span>
                <Link to="/play" className="font-semibold text-white underline">
                    {t('chat.invite.goToArena')}
                </Link>
                <button type="button" className="text-slate-300 underline" onClick={() => onOpenConversation(notice.from)}>
                    {t('chat.invite.reply')}
                </button>
            </div>
        );
    }

    const profile = notice.profile;
    return (
        <div className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm">
            <img src={profile.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover"/>
            <div>
                <p className="font-semibold text-white">{profile.username}</p>
                <p className="text-slate-400">
                    {t('chat.profile.level', {level: profile.level})} · {t('chat.profile.rating', {rating: profile.rating})}{' '}
                    · {t('chat.profile.record', {wins: profile.wins, losses: profile.losses})}
                </p>
                {profile.bio && <p className="text-slate-500 italic">{profile.bio}</p>}
            </div>
        </div>
    );
};
