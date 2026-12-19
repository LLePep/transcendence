import type { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { Swords, Bot, ArrowLeft, Construction } from 'lucide-react';
import { GameScene, ARENA_WIDTH, ARENA_HEIGHT} from '../game/GameScene';
import { useEffect, useRef} from 'react';
import * as Phaser from 'phaser';
import { socket } from '../game/network';

export const Play: FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'ai' ? 'ai' : 'online';
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: containerRef.current!,
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      pixelArt: true,
      backgroundColor: "#00000000",
      scene: [GameScene],
      callbacks: {
        preBoot: (bootedGame: Phaser.Game) => {
          bootedGame.registry.set('mode', mode);
        },
      },
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      game.destroy(true);
    };
  }, [mode]);

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-12 text-center gap-6">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setSearchParams({ mode: 'online' })}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
            mode === 'online'
              ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
          }`}
        >
          <Swords className="w-4 h-4" aria-hidden="true" />
          <span>{t('home.gameModes.online.title')}</span>
        </button>

        <button
          type="button"
          onClick={() => setSearchParams({ mode: 'ai' })}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
            mode === 'ai'
              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
          }`}
        >
          <Bot className="w-4 h-4" aria-hidden="true" />
          <span>{t('home.gameModes.ai.action')}</span>
        </button>
      </div>

      <div ref={containerRef} style={{width: ARENA_WIDTH, height: ARENA_HEIGHT}} className="border-2 border-cyan-500" />
      <div className="relative p-8 sm:p-12 max-w-lg w-full bg-slate-900/60 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-6 shadow-lg shadow-cyan-500/10">
          <Swords className="w-8 h-8" aria-hidden="true" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold mb-4">
          <Construction className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t('common.placeholderBadge')}</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wide mb-3">
          {t('placeholders.play.title')}
        </h1>

        <p className="text-slate-400 text-sm sm:text-base leading-relaxed mb-8">
          {t('placeholders.play.description')}
        </p>

        <Link
          to="/"
          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition-all shadow-md focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          <span>{t('common.backHome')}</span>
        </Link>
      </div>
    </div>
  );
};
