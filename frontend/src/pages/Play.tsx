import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bot, Construction, LogIn, RotateCcw, SlidersHorizontal, Users } from 'lucide-react';
import * as Phaser from 'phaser';
import { GameScene, ARENA_WIDTH, ARENA_HEIGHT, type PlaySceneError } from '../game/GameScene';
import { socket } from '../game/network';
import { buildVictoryView, type VictoryView } from '../game/matchOutcome';
import type { MatchResult } from '../game/protocol';
import { VictoryScreen } from '../components/game/VictoryScreen';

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

let leaveSessionToken = 0;
let pendingDisconnectTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingDisconnect() {
  leaveSessionToken += 1;
  if (pendingDisconnectTimer !== null) {
    clearTimeout(pendingDisconnectTimer);
    pendingDisconnectTimer = null;
  }
}

export const Play: FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawMode = searchParams.get('mode');
  const mode: 'online' | 'ai' | 'custom' =
    rawMode === 'ai' ? 'ai' : rawMode === 'custom' ? 'custom' : 'online';
  const difficulty = mode === 'ai' ? parseDifficulty(searchParams.get('difficulty')) : null;
  const readyToPlay = mode === 'online' || (mode === 'ai' && difficulty !== null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [retryCount, setRetryCount] = useState(0);
  const gameKey = `${mode}:${difficulty ?? ''}:${retryCount}`;
  const [sceneErrorState, setSceneErrorState] = useState<{
    key: string;
    error: PlaySceneError;
  } | null>(null);
  const sceneError = sceneErrorState?.key === gameKey ? sceneErrorState.error : null;
  const [syncedModeState, setSyncedModeState] = useState<{
    key: string;
    mode: 'online' | 'ai';
  } | null>(null);
  const [victoryState, setVictoryState] = useState<{
    key: string;
    view: VictoryView | null;
  } | null>(null);
  const victory = victoryState?.key === gameKey ? victoryState.view : null;
  const activeMode = syncedModeState?.key === gameKey ? syncedModeState.mode : mode;

  useEffect(() => {
    if (!readyToPlay || !containerRef.current) return;

    cancelPendingDisconnect();

    let disposed = false;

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
          bootedGame.registry.set('isDisposed', () => disposed);
          bootedGame.registry.set('onModeSync', (syncedMode: 'online' | 'ai') => {
            if (disposed) return;
            setSyncedModeState({ key: gameKey, mode: syncedMode });
          });
          bootedGame.registry.set('onMatchEnd', (result: MatchResult, myId: string) => {
            if (disposed) return;
            setVictoryState({ key: gameKey, view: buildVictoryView(result, myId) });
          });
          bootedGame.registry.set('onSceneError', (err: PlaySceneError) => {
            if (disposed) return;
            setSceneErrorState((prev) =>
              err ? { key: gameKey, error: err } : prev?.key === gameKey ? null : prev
            );
          });
        },
      },
    });

    return () => {
      disposed = true;
      const teardownScene = game.registry.get('teardownScene') as (() => void) | undefined;
      teardownScene?.();
      game.destroy(true);
      if (socket.connected) {
        const token = ++leaveSessionToken;
        const finalizeDisconnect = () => {
          if (leaveSessionToken !== token) return;
          if (pendingDisconnectTimer !== null) {
            clearTimeout(pendingDisconnectTimer);
            pendingDisconnectTimer = null;
          }
          socket.disconnect();
        };
        pendingDisconnectTimer = setTimeout(finalizeDisconnect, 150);
        socket.emit('match:leave', finalizeDisconnect);
      } else {
        socket.disconnect();
      }
    };
  }, [mode, difficulty, readyToPlay, gameKey]);

  if (mode === 'custom') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center">
        <div className="p-8 sm:p-12 max-w-lg w-full bg-slate-900/60 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-xl">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 mb-6 shadow-lg shadow-purple-500/10">
            <Users className="w-8 h-8" aria-hidden="true" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold mb-4">
            <Construction className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('common.placeholderBadge')}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-wide mb-3">
            {t('home.gameModes.join.title')}
          </h1>

          <p className="text-slate-400 text-sm sm:text-base leading-relaxed mb-8">
            {t('play.custom.description')}
          </p>

          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition-all shadow-md focus:outline-none focus:ring-2 focus:ring-purple-500/50"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
            <span>{t('common.backHome')}</span>
          </Link>
        </div>
      </div>
    );
  }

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
    <div className="flex-1 flex flex-col items-center justify-center py-8 gap-4 text-center">
      <div className="relative">
        <div
          ref={containerRef}
          style={{ width: ARENA_WIDTH, height: ARENA_HEIGHT }}
          className="border-2 border-cyan-500"
        />
        {victory && (
          <VictoryScreen
            view={victory}
            onReplay={() => setRetryCount((c) => c + 1)}
            onChangeLevel={activeMode === 'ai' ? () => setSearchParams({ mode: 'ai' }) : undefined}
          />
        )}
      </div>

      <div className={`flex flex-wrap items-center justify-center gap-3 ${victory ? 'invisible' : ''}`}>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-sm font-medium transition-colors"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          <span>{t('play.controls.quit')}</span>
        </Link>

        {activeMode === 'ai' && (
          <button
            type="button"
            onClick={() => setSearchParams({ mode: 'ai' })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-sm font-medium transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>{t('play.controls.changeLevel')}</span>
          </button>
        )}

        {sceneError === 'auth' && (
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-300 text-sm font-semibold transition-colors"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>{t('play.controls.login')}</span>
          </Link>
        )}

        {(sceneError === 'connection' || sceneError === 'cancelled') && (
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 text-sm font-semibold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>{t('play.controls.retry')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
