import i18n from '../i18n';
import type { OnlinePlayer } from '../types/social';

export function getMockOnlinePlayers(): OnlinePlayer[] {
  return [
    {
      id: 'f1',
      username: 'PixelWarrior',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
      status: 'online',
      currentActivity: i18n.t('mocks.waitingMatch'),
      elo: 1820,
    },
    {
      id: 'f2',
      username: 'QuantumBall',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
      status: 'in_game',
      currentActivity: i18n.t('mocks.inBattle'),
      elo: 1950,
    },
    {
      id: 'f3',
      username: 'ArcadeRider',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
      status: 'online',
      currentActivity: i18n.t('mocks.soloTraining'),
      elo: 1640,
    },
    {
      id: 'f4',
      username: 'GhostMage',
      avatarUrl: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=120&auto=format&fit=crop&q=80',
      status: 'offline',
      elo: 1720,
    },
  ];
}

export const MOCK_ONLINE_PLAYERS: OnlinePlayer[] = getMockOnlinePlayers();
