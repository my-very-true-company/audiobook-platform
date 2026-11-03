'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { NarratorProfileStatus } from '@nava/domain';
import { get, post } from '@/lib/api';
import type { Me } from '@/types/api';

interface AuthContextValue {
  user: Me | null;
  isLoading: boolean;
  isNarrator: boolean;
  can: (permission: string) => boolean;
  logout: () => Promise<void>;
  refresh: () => Promise<unknown>;
  /** sends anonymous users to login and returns false */
  requireLogin: () => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: () => get<Me>('/auth/me').catch(() => null),
    staleTime: 5 * 60_000,
  });

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => undefined);
    qc.clear();
    router.push('/');
  }, [qc, router]);

  const requireLogin = useCallback(() => {
    if (data) return true;
    router.push(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    return false;
  }, [data, router]);

  return (
    <AuthContext.Provider
      value={{
        user: data ?? null,
        isLoading,
        isNarrator: data?.narratorStatus === NarratorProfileStatus.ACTIVE,
        can: (p) => !!data?.permissions.includes(p),
        logout,
        refresh: refetch,
        requireLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
