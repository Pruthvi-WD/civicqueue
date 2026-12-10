import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../services/api';
import { AuthUser } from '../types/civicqueue';
import { useLanguage } from './LanguageContext';

interface AuthContextValue {
  user: AuthUser;
  loading: boolean;
  refreshUser: () => Promise<AuthUser>;
  setUser: React.Dispatch<React.SetStateAction<AuthUser>>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser>(null);
  const [loading, setLoading] = useState(true);
  const { setLanguage } = useLanguage();

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/me');
      setUser(res.user);
      if (res.user && res.user.actorType === 'citizen' && res.user.preferred_language) {
        setLanguage(res.user.preferred_language);
      }
      return res.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [setLanguage]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, setUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
