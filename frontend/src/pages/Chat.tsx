import {useState} from 'react';
import type {FC, FormEvent} from 'react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import {MessageSquare, Send} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {useChat} from '../hooks/useChat';

const ChatRoom: FC<{ token: string; myId: string }> = ({token, myId}) => {
    const {t} = useTranslation();
    const chat = useChat(token);
    const [input, setInput] = useState('');

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!input.trim()) return;

        const sent = await chat.send(input);
        if (sent)
            setInput('');
    }

    return (
        <section className="flex flex-col h-[calc(100vh-16rem)] min-h-96 rounded-2xl border border-slate-800 bg-slate-900/60">
            <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
                <h2 className="font-bold text-white">{t('chat.globalChannel')}</h2>
                <span className="ml-auto text-xs text-slate-400">{t(`chat.status.${chat.status}`)}</span>
            </header>

            <div className="flex-1 overflow-y-auto p-4">
                {chat.messages.length === 0 && <p className="text-sm text-slate-500">{t('chat.emptyGlobal')}</p>}
                <ul className="flex flex-col gap-2">
                    {chat.messages.map((message) => (
                        <li key={message.id} className="text-sm">
                            <span className="font-semibold text-indigo-300">
                                {message.sender.id === myId ? t('chat.you') : message.sender.username}
                            </span>{' '}
                            <span className="text-slate-200 break-words">{message.text}</span>
                        </li>
                    ))}
                </ul>
            </div>

            <form onSubmit={handleSubmit} className="border-t border-slate-800 p-3">
                {chat.error && <p className="mb-2 text-xs text-red-400">{t(`chat.errors.${chat.error}`)}</p>}
                <div className="flex gap-2">
                    <input
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        placeholder={t('chat.placeholderGlobal')}
                        disabled={chat.status !== 'connected'}
                        className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none disabled:opacity-50"
                    />
                    <button
                        type="submit"
                        disabled={chat.status !== 'connected' || !input.trim()}
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                        <Send className="w-4 h-4" aria-hidden="true"/>
                        <span>{t('chat.send')}</span>
                    </button>
                </div>
            </form>
        </section>
    );
};

export const Chat: FC = () => {
    const {t} = useTranslation();
    const {user, token, isLoading} = useAuth();

    return (
        <div className="flex-1 py-10 max-w-4xl mx-auto w-full px-4 sm:px-6">
            <div className="flex items-center gap-4 mb-6">
                <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-400">
                    <MessageSquare className="w-7 h-7" aria-hidden="true"/>
                </div>
                <div>
                    <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wide">{t('chat.title')}</h1>
                    <p className="text-slate-400 text-sm">{t('chat.subtitle')}</p>
                </div>
            </div>

            {isLoading && <p className="text-slate-400">{t('common.loading')}</p>}

            {!isLoading && (!user || !token) && (
                <p className="text-slate-300">
                    {t('chat.loginRequired')}{' '}
                    <Link to="/login" className="underline">
                        {t('nav.login')}
                    </Link>
                </p>
            )}

            {!isLoading && user && token && <ChatRoom key={user.id} token={token} myId={user.id}/>}
        </div>
    );
};
