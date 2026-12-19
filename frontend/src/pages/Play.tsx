import { useEffect, useRef } from 'react';
import type { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Bot } from 'lucide-react';
import * as Phaser from 'phaser';
import { GameScene, ARENA_WIDTH, ARENA_HEIGHT } from '../game/GameScene';
import { socket } from '../game/network';

type BotDifficulty = 'beginner' | 'intermediate' | 'expert';

function parseDifficulty(value: string | null): BotDifficulty | null {
  if (value === 'beginner' || value === 'intermediate' || value === 'expert') {
    return value;
  }
  return null;
}

const DIFFICULTIES: { id: BotDifficulty; accent: string }[] = [
  { id: 'beginner', accent: 'hover:border-emerald-500/60 text-emerald-400 bg-emerald-500/10 border-emerald-500/30' },
  { id: 'intermediate', accent: 'hover:border-amber-500/60 text-amber-400 bg-amber-500/10 border-amber-500/30' },
  { id: 'expert', accent: 'hover:border-rose-500/60 text-rose-400 bg-rose-500/10 border-rose-500/30' },
];

export const Play: FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'ai' ? 'ai' : 'online';
  const difficulty = mode === 'ai' ? parseDifficulty(searchParams.get('difficulty')) : null;
  const readyToPlay = mode === 'online' || difficulty !== null;
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!readyToPlay || !containerRef.current) return;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: containerRef.current,
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      pixelArt: true,
      backgroundColor: '#00000000',
      scene: [GameScene],
      callbacks: {
        preBoot: (bootedGame: Phaser.Game) => {
          bootedGame.registry.set('mode', mode);
          bootedGame.registry.set('difficulty', difficulty);
        },
      },
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      game.destroy(true);
    };
  }, [mode, difficulty, readyToPlay]);

  if (!readyToPlay) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 px-4">
        <div className="w-full max-w-2xl p-8 rounded-2xl bg-slate-900/60 border border-slate-800 shadow-2xl backdrop-blur-xl text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-5">
            <Bot className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight mb-2">
            {t('play.aiDifficulty.title')}
          </h1>
          <p className="text-slate-400 text-sm sm:text-base mb-8">
            {t('play.aiDifficulty.subtitle')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-start">
            {DIFFICULTIES.map((level) => (
              <button
                key={level.id}
                type="button"
                onClick={() => setSearchParams({ mode: 'ai', difficulty: level.id })}
                className={`group flex flex-col justify-between p-5 rounded-xl bg-slate-950/70 border border-slate-800 transition-all hover:-translate-y-0.5 hover:bg-slate-900/90 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 ${level.accent.split(' ')[0]}`}
              >
                <div>
                  <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold border mb-3 ${level.accent.split(' ').slice(1).join(' ')}`}>
                    {t(`play.aiDifficulty.${level.id}.label`)}
                  </span>
                  <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">
                    {t(`play.aiDifficulty.${level.id}.description`)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
      <div
        ref={containerRef}
        style={{ width: ARENA_WIDTH, height: ARENA_HEIGHT }}
        className="border-2 border-cyan-500"
      />
    </div>
  );
};
