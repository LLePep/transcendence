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
