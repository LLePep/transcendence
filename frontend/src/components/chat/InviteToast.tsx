import {useEffect, useState} from 'react';
import type {FC} from 'react';
import {useTranslation} from 'react-i18next';
import {Link, useLocation} from 'react-router-dom';
import {X} from 'lucide-react';
import {presenceService} from '../../services/presenceService';
import type {ChatUser} from '../../types/chat';

const TOAST_DURATION_MS = 10_000;

// Show /invite on every page except the chat page where its already in the feed
export const InviteToast: FC = () => {
    const {t} = useTranslation();
    const {pathname} = useLocation();
    const [from, setFrom] = useState<ChatUser | null>(null);

    useEffect(() => presenceService.onChatInvite(setFrom), []);

    useEffect(() => {
        if (!from) return;
        const timer = setTimeout(() => setFrom(null), TOAST_DURATION_MS);
        return () => clearTimeout(timer);
    }, [from]);

    if (!from || pathname === '/chat') return null;

    return (
        <div
            role="status"
            className="fixed top-20 end-4 z-50 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100"
        >
            <span className="min-w-0 break-words">{t('chat.invite.received', {username: from.username})}</span>
            <Link to="/play" onClick={() => setFrom(null)} className="shrink-0 underline">
                {t('chat.invite.goToArena')}
            </Link>
            <button type="button" onClick={() => setFrom(null)} aria-label={t('common.close')} className="shrink-0">
                <X className="w-4 h-4" aria-hidden="true"/>
            </button>
        </div>
    );
};
