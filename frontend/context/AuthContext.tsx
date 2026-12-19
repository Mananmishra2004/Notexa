import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { authApi } from '../services/api';
import type { User } from '../types';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User>;
  register: (payload: {
    username: string;
    email?: string;
    password: string;
    confirmPassword: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { setTheme } = useTheme();

  const refreshUser = useCallback(async () => {
    try {
      const current = await authApi.me();
      setUser(current);
      const savedLocal = localStorage.getItem('notespace_theme');
      if (savedLocal !== 'light' && savedLocal !== 'dark' && current.theme) {
        setTheme(current.theme);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [setTheme]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (username: string, password: string) => {
      const loggedIn = await authApi.login({ username, password });
      setUser(loggedIn);
      if (loggedIn.theme) setTheme(loggedIn.theme);
      return loggedIn;
    },
    [setTheme]
  );

  const register = useCallback(
    async (payload: {
      username: string;
      email?: string;
      password: string;
      confirmPassword: string;
    }) => {
      const created = await authApi.register(payload);
      setUser(created);
      if (created.theme) setTheme(created.theme);
      return created;
    },
    [setTheme]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
