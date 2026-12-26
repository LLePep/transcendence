import { useEffect, useRef } from 'react';
import type { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { VictoryPlayer, VictoryView } from '../../game/matchOutcome';

interface VictoryScreenProps {
  view: VictoryView;
  onReplay: () => void;
  /** Only against the AI: go back to the choice of the level. */
  onChangeLevel?: () => void;
}

const TITLE = {
  WIN: { key: 'play.victory.win', color: 'text-emerald-400' },
  LOSS: { key: 'play.victory.loss', color: 'text-rose-400' },
  DRAW: { key: 'play.victory.draw', color: 'text-amber-300' },
} as const;

const SECONDARY_BUTTON =
  'px-5 py-3 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/** The stickman of the arena, same colors as in game: standing with his sword, or down on the ground. */
const FighterFigure: FC<{ player: VictoryPlayer; isDown: boolean }> = ({ player, isDown }) => (
  <div className="relative w-[126px] h-[126px]" aria-hidden="true">
    <div
      className={`victory-stickman absolute inset-0 ${player.isMe ? 'bg-green-400' : 'bg-red-400'} ${
        isDown ? 'victory-stickman-down opacity-60' : ''
      }`}
    />
    {player.isWinner && (
      <img
        src="/assets/weapon/sword.png"
        alt=""
        className="absolute left-[78px] top-[42px] w-[60px] -rotate-45 [image-rendering:pixelated]"
      />
    )}
  </div>
);

/** Covers the arena once the match is over. */
export const VictoryScreen: FC<VictoryScreenProps> = ({ view, onReplay, onChangeLevel }) => {
  const { t } = useTranslation();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const title = TITLE[view.outcome];

  // The title takes the focus, not the button: a player still hitting Space would restart at once.
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <section
      aria-labelledby="victory-title"
      className="victory-screen absolute inset-0 z-10 flex flex-col items-center justify-between py-12 px-6 bg-slate-950/85"
    >
      <div>
        <h1
          id="victory-title"
          ref={titleRef}
          tabIndex={-1}
          className={`text-7xl font-black tracking-tight outline-none ${title.color}`}
        >
          {t(title.key)}
        </h1>
        <p className="mt-3 text-slate-300">
          {t('play.victory.duration')} <span dir="ltr" className="tabular-nums">{view.duration}</span>
        </p>
      </div>

      <ul className="flex flex-wrap justify-center gap-x-20 gap-y-6">
        {view.players.map((player) => (
          <li key={player.id} className="w-52 flex flex-col items-center">
            <FighterFigure player={player} isDown={view.outcome !== 'DRAW' && !player.isWinner} />
            <p
              className={`w-full pt-3 border-t-2 border-slate-600 text-lg font-bold truncate ${
                player.isMe ? 'text-green-400' : 'text-white'
              }`}
              title={player.name}
            >
              <bdi>{player.name}</bdi>
            </p>
            <dl className="mt-2 w-full text-sm">
              <div className="flex justify-between py-0.5">
                <dt className="text-slate-300">{t('play.victory.score')}</dt>
                <dd className="text-white font-semibold tabular-nums">{player.score}</dd>
              </div>
              <div className="flex justify-between py-0.5">
                <dt className="text-slate-300">{t('play.victory.kills')}</dt>
                <dd className="text-white font-semibold tabular-nums">{player.kills}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onReplay}
          className="px-8 py-3 rounded-lg bg-white hover:bg-slate-200 text-slate-950 font-bold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {t('play.victory.replay')}
        </button>
        {onChangeLevel && (
          <button type="button" onClick={onChangeLevel} className={SECONDARY_BUTTON}>
            {t('play.controls.changeLevel')}
          </button>
        )}
        <Link to="/" className={SECONDARY_BUTTON}>
          {t('play.controls.quit')}
        </Link>
      </div>
    </section>
  );
};
