import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from 'react';
import type { FC, ReactNode } from 'react';
import { authService } from '../services/authService';
import { userService } from '../services/userService';
import { presenceService } from '../services/presenceService';
import type {
  User,
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  VerifyEmailPayload,
  UpdateProfilePayload,
} from '../types/auth';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<AuthResponse>;
  verify2FA: (tempToken: string, code: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<AuthResponse>;
  verifyEmail: (payload: VerifyEmailPayload) => Promise<AuthResponse>;
  logout: () => void;
  updateProfile: (payload: UpdateProfilePayload) => Promise<User>;
  uploadAvatar: (file: File) => Promise<string>;
  deleteAccount: (payload?: { code?: string; currentPassword?: string }) => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(authService.getToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Initialize and verify user on mount or token change
  const refreshUser = useCallback(async (): Promise<User | null> => {
    const currentToken = authService.getToken();
    if (!currentToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return null;
    }

    try {
      const profile = await userService.getMe();
      if (authService.getToken() !== currentToken) {
        return null;
      }
      setUser(profile);
      setToken(currentToken);
      return profile;
    } catch (err) {
      console.warn('[AuthContext] Session expired or invalid:', err);
      if (authService.getToken() === currentToken) {
        authService.clearLocalSession();
        setUser(null);
        setToken(null);
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => refreshUser());
  }, [refreshUser]);

  // Keep real-time WebSocket presence synchronized with authenticated session
  useEffect(() => {
    if (user && token) {
      presenceService.connect(token);
    } else if (!isLoading) {
      presenceService.disconnect();
    }
  }, [user, token, isLoading]);

  const clearLocalSession = () => {
    presenceService.disconnect();
    authService.clearLocalSession();
    setUser(null);
    setToken(null);
  };

  const login = async (payload: LoginPayload): Promise<AuthResponse> => {
    const response = await authService.login(payload);
    if (response.requires2FA) {
      return response;
    }
    if (response.token) {
      setToken(response.token);
    }
    try {
      const fullProfile = await userService.getMe();
      setUser(fullProfile);
      return { ...response, user: fullProfile };
    } catch (err) {
      clearLocalSession();
      throw err;
    }
  };

  const verify2FA = async (tempToken: string, code: string): Promise<User> => {
    const response = await authService.verify2FA(tempToken, code);
    if (response.token) {
      setToken(response.token);
    }
    try {
      const fullProfile = await userService.getMe();
      setUser(fullProfile);
      return fullProfile;
    } catch (err) {
      clearLocalSession();
      throw err;
    }
  };

  const register = async (payload: RegisterPayload): Promise<AuthResponse> => {
    const response = await authService.register(payload);
    if (response.token && !response.requiresVerification) {
      setToken(response.token);
      try {
        const fullProfile = await userService.getMe();
        setUser(fullProfile);
      } catch (err) {
        clearLocalSession();
        throw err;
      }
    }
    return response;
  };

  const verifyEmail = async (payload: VerifyEmailPayload): Promise<AuthResponse> => {
    const response = await authService.verifyEmail(payload);
    if (response.requires2FA) {
      return response;
    }
    if (response.token) {
      setToken(response.token);
    }
    try {
      const fullProfile = await userService.getMe();
      setUser(fullProfile);
      return { ...response, user: fullProfile };
    } catch (err) {
      clearLocalSession();
      throw err;
    }
  };

  const logout = () => {
    presenceService.disconnect();
    authService.logout();
    setUser(null);
    setToken(null);
  };

  const updateProfile = async (
    payload: UpdateProfilePayload
  ): Promise<User> => {
    await userService.updateProfile(payload);
    const updated = await userService.getMe();
    setUser(updated);
    return updated;
  };

  const uploadAvatar = async (file: File): Promise<string> => {
    const res = await userService.uploadAvatar(file);
    if (user) {
      setUser({ ...user, avatarUrl: res.avatarUrl });
    }
    return res.avatarUrl;
  };

  const deleteAccount = async (payload?: {
    code?: string;
    currentPassword?: string;
  }): Promise<void> => {
    await userService.deleteAccount(payload);
    clearLocalSession();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user,
        isLoading,
        login,
        verify2FA,
        register,
        verifyEmail,
        logout,
        updateProfile,
        uploadAvatar,
        deleteAccount,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
