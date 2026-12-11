export type UserStatus = 'OFFLINE' | 'ONLINE' | 'IN_LOBBY' | 'IN_GAME';

export interface UserStats {
  id?: string;
  userId?: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  kills: number;
  deaths: number;
  highestScore: number;
  xp: number;
  level: number;
  rating: number;
}

export type TwoFactorMethod = 'NONE' | 'EMAIL' | 'TOTP';

export interface User {
  id: string;
  username: string;
  email: string;
  avatarUrl: string | null;
  bio: string | null;
  status: UserStatus;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
  twoFactorMethod?: TwoFactorMethod;
  hasPassword?: boolean;
  createdAt: string;
  updatedAt?: string;
  stats?: UserStats;
}

export interface AuthResponse {
  message: string;
  user?: User;
  token?: string;
  requiresVerification?: boolean;
  email?: string;
  requires2FA?: boolean;
  twoFactorMethod?: 'EMAIL' | 'TOTP';
  tempToken?: string;
}

export interface VerifyEmailPayload {
  email: string;
  code: string;
}

export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface UpdateProfilePayload {
  username?: string;
  bio?: string;
}

export interface PublicUser {
  id: string;
  username: string;
  avatarUrl: string | null;
  bio: string | null;
  status: UserStatus;
  createdAt: string;
  stats?: UserStats;
}

export interface MatchHistoryOpponent {
  userId: string | null;
  username: string;
  avatarUrl: string;
  placement: number;
  result: 'WIN' | 'LOSS' | 'DRAW';
  kills: number;
  score: number;
}

export interface MatchHistoryEntry {
  matchId: string;
  gameMode: string;
  playedAt: string;
  durationSeconds: number;
  isDraw: boolean;
  result: 'WIN' | 'LOSS' | 'DRAW';
  placement: number;
  kills: number;
  score: number;
  opponents: MatchHistoryOpponent[];
}

export interface AchievementStatus {
  code: string;
  title: string;
  description: string;
  unlocked: boolean;
  unlockedAt: string | null;
}
