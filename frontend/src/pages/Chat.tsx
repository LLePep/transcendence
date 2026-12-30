import {useState} from 'react';
import type {FC, FormEvent} from 'react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {useChat} from '../hooks/useChat';
import {ConversationList} from '../components/chat/ConversationList';
import {ChatFeed} from '../components/chat/ChatFeed';

const MESSAGE_MAX_LENGTH = 500;

const ChatRoom: FC<{ token: string; myId: string }> = ({token, myId}) => {
    const {t} = useTranslation();
    const chat = useChat(token, myId);
    const [input, setInput] = useState('');

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!input.trim()) return;

        const text = input;
        setInput('');
        const sent = await chat.send(text);
        if (!sent)
            setInput(text);
    }

    const username = chat.activeUser?.username;
    const title = username ? `@ ${username}` : `# ${t('chat.globalChannel')}`;
    const emptyText = username ? t('chat.emptyPrivate', {username}) : t('chat.emptyGlobal');
    const placeholder = username ? t('chat.placeholderPrivate', {username}) : t('chat.placeholderGlobal');

    return (
        <div className="flex h-[calc(100vh-16rem)] min-h-80 border border-slate-800">
            <aside className="w-40 shrink-0 overflow-y-auto border-r border-slate-800 p-2">
                <ConversationList
                    conversations={chat.conversations}
                    activeUser={chat.activeUser}
                    unreadIds={chat.unreadIds}
                    onOpen={chat.openConversation}
                />
            </aside>

            <section className="flex-1 min-w-0 flex flex-col">
                <header className="flex gap-2 border-b border-slate-800 px-2 py-1">
                    <span className="text-white">{title}</span>
                    <span className="ml-auto text-slate-600">{t(`chat.status.${chat.status}`)}</span>
                    {chat.status === 'error' && (
                        <button type="button" onClick={chat.retry} className="underline">
                            {t('common.retry')}
                        </button>
                    )}
                </header>

                <ChatFeed
                    items={chat.items}
                    myId={myId}
                    emptyText={emptyText}
                    onOpenConversation={chat.openConversation}
                />

                <form onSubmit={handleSubmit} className="flex gap-2 border-t border-slate-800 px-2 py-1">
                    <span className="text-slate-600">&gt;</span>
                    <input
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        placeholder={placeholder}
                        maxLength={MESSAGE_MAX_LENGTH + 100}
                        disabled={chat.status !== 'connected'}
                        className="flex-1 min-w-0 bg-transparent text-white placeholder-slate-700 outline-none"
                    />
                </form>
            </section>
        </div>
    );
};

export const Chat: FC = () => {
    const {t} = useTranslation();
    const {user, token, isLoading} = useAuth();

    return (
        <div className="w-full max-w-4xl mx-auto font-mono text-sm text-slate-300">
            <p className="mb-2 text-slate-600">{t('chat.help')}</p>

            {isLoading && <p>{t('common.loading')}</p>}

            {!isLoading && (!user || !token) && (
                <p>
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
