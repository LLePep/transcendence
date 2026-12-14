import type {FC} from 'react';
import {useTranslation} from 'react-i18next';
import type {ChatNotice} from '../../types/chat';

interface ChatNoticeLineProps {
    notice: ChatNotice;
}

export const ChatNoticeLine: FC<ChatNoticeLineProps> = ({notice}) => {
    const {t} = useTranslation();

    if (notice.kind === 'error') {
        return <p className="text-sm text-red-400">{t(`chat.errors.${notice.code}`)}</p>;
    }

    return <p className="text-sm text-emerald-400">{t(`chat.info.${notice.code}`, {target: notice.target})}</p>;
};
