import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import * as Linking from 'expo-linking';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  completeAuthFromUrl,
  extractInviteCodeFromUrl,
  fetchProfile,
  signOut as authSignOut,
} from '../lib/auth';
import { Profile } from '../types/domain';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  refreshProfile: () => Promise<void>;
  setProfile: (profile: Profile) => void;
  signOut: () => Promise<void>;
  pendingInviteCode: string | null;
  consumePendingInviteCode: () => string | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(null);
  const lastHandledUrl = useRef<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    const p = await fetchProfile(userId);
    if (p) setProfile(p);
  }, []);

  const handleIncomingUrl = useCallback(async (url: string | null) => {
    if (!url || url === lastHandledUrl.current) return;
    lastHandledUrl.current = url;

    if (url.startsWith('vessal://auth/callback')) {
      const { session: nextSession, error } = await completeAuthFromUrl(url);
      if (error) {
        setAuthError(error);
      } else if (nextSession) {
        setAuthError(null);
        setSession(nextSession);
        await loadProfile(nextSession.user.id);
      }
      return;
    }

    const inviteCode = extractInviteCodeFromUrl(url);
    if (inviteCode) {
      setPendingInviteCode(inviteCode);
    }
  }, [loadProfile]);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl && initialUrl.startsWith('vessal://auth/callback')) {
          await handleIncomingUrl(initialUrl);
        } else if (initialUrl) {
          const inviteCode = extractInviteCodeFromUrl(initialUrl);
          if (inviteCode && mounted) setPendingInviteCode(inviteCode);
        }

        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        setSession(data.session);
        setLoading(false);
        if (data.session?.user) {
          // Carrega perfil em paralelo para não travar abertura offline no cache local.
          loadProfile(data.session.user.id).catch(() => {});
        }
      } catch (e) {
        if (mounted) {
          setAuthError(e instanceof Error ? e.message : 'Erro ao restaurar sessão.');
          setLoading(false);
        }
      }
    };

    init();

    const { data: subscription } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        await loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    const linkSub = Linking.addEventListener('url', ({ url }) => {
      handleIncomingUrl(url);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
      linkSub.remove();
    };
  }, [handleIncomingUrl, loadProfile]);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  }, [session?.user, loadProfile]);

  const signOut = useCallback(async () => {
    await authSignOut();
    setSession(null);
    setProfile(null);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const consumePendingInviteCode = useCallback(() => {
    const code = pendingInviteCode;
    setPendingInviteCode(null);
    return code;
  }, [pendingInviteCode]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        authError,
        clearAuthError,
        refreshProfile,
        setProfile,
        signOut,
        pendingInviteCode,
        consumePendingInviteCode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return ctx;
}
