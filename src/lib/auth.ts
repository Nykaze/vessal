import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { Profile } from '../types/domain';

WebBrowser.maybeCompleteAuthSession();

export type SocialProvider = 'google' | 'apple' | 'azure';

export const AUTH_REDIRECT_URL = 'vessal://auth/callback';

export interface ProviderMeta {
  id: SocialProvider;
  label: string;
  shortLabel: string;
  subtitle: string;
}

export const SOCIAL_PROVIDERS: ProviderMeta[] = [
  {
    id: 'google',
    label: 'Continuar com Google',
    shortLabel: 'Google',
    subtitle: 'Recomendado',
  },
  {
    id: 'apple',
    label: 'Continuar com Apple',
    shortLabel: 'Apple',
    subtitle: 'ID Apple',
  },
  {
    id: 'azure',
    label: 'Continuar com Microsoft',
    shortLabel: 'Microsoft',
    subtitle: 'Outlook ou conta Microsoft',
  },
];

function extractParamsFromUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const [, queryAndHash = ''] = url.split('?');
  const [query = '', hashFromQuery = ''] = queryAndHash.split('#');
  const hashFromRoot = url.includes('#') && !queryAndHash.includes('#') ? url.split('#')[1] : '';

  const parseSegment = (segment: string) => {
    if (!segment) return;
    for (const pair of segment.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const key = decodeURIComponent(pair.slice(0, eqIdx));
      const value = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '));
      params[key] = value;
    }
  };

  parseSegment(query);
  parseSegment(hashFromQuery);
  parseSegment(hashFromRoot);
  return params;
}

/**
 * Processa o retorno OAuth vindo por deep link (`vessal://auth/callback`).
 * Suporta tanto fluxo PKCE (`?code=...`) quanto tokens no fragmento (`#access_token=...&refresh_token=...`).
 */
export async function completeAuthFromUrl(url: string): Promise<{ session: Session | null; error: string | null }> {
  if (!url.startsWith('vessal://auth/callback')) {
    return { session: null, error: null };
  }

  const params = extractParamsFromUrl(url);

  if (params.error_description || params.error) {
    return {
      session: null,
      error: params.error_description ?? params.error ?? 'Falha ao concluir autenticação.',
    };
  }

  if (params.code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(params.code);
    if (error) {
      return { session: null, error: error.message };
    }
    return { session: data.session, error: null };
  }

  if (params.access_token && params.refresh_token) {
    const { data, error } = await supabase.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    });
    if (error) {
      return { session: null, error: error.message };
    }
    return { session: data.session, error: null };
  }

  return { session: null, error: 'Retorno de login sem código ou sessão válida.' };
}

export async function signInWithProvider(provider: SocialProvider): Promise<{ error: string | null }> {
  const scopes = provider === 'azure' ? 'email profile openid' : undefined;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: AUTH_REDIRECT_URL,
      skipBrowserRedirect: true,
      scopes,
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
    },
  });

  if (error || !data?.url) {
    return { error: error?.message ?? 'Não foi possível iniciar o login com este provedor.' };
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT_URL);

  if (result.type === 'cancel' || result.type === 'dismiss') {
    return { error: null };
  }

  if (result.type !== 'success' || !result.url) {
    return { error: 'O login foi interrompido antes da confirmação.' };
  }

  const completed = await completeAuthFromUrl(result.url);
  return { error: completed.error };
}

export async function linkProvider(provider: SocialProvider): Promise<{ error: string | null }> {
  const scopes = provider === 'azure' ? 'email profile openid' : undefined;

  const { data, error } = await supabase.auth.linkIdentity({
    provider,
    options: {
      redirectTo: AUTH_REDIRECT_URL,
      skipBrowserRedirect: true,
      scopes,
    },
  });

  if (error || !data?.url) {
    return { error: error?.message ?? 'Não foi possível vincular este provedor.' };
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT_URL);
  if (result.type !== 'success' || !result.url) {
    return { error: null };
  }

  const completed = await completeAuthFromUrl(result.url);
  return { error: completed.error };
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

export async function unlinkProvider(provider: SocialProvider): Promise<{ error: string | null }> {
  const { data: identitiesData, error: listErr } = await supabase.auth.getUserIdentities();
  if (listErr || !identitiesData) {
    return { error: listErr?.message ?? 'Não foi possível verificar as contas vinculadas.' };
  }
  const identities = identitiesData.identities ?? [];
  if (identities.length <= 1) {
    return { error: 'Vincule outro provedor antes de desvincular o único método de acesso.' };
  }
  const target = identities.find((id) => id.provider === provider);
  if (!target) {
    return { error: 'Este provedor não está vinculado à sua conta.' };
  }
  const { error } = await supabase.auth.unlinkIdentity(target);
  if (error) {
    return { error: error.message };
  }
  await supabase.auth.refreshSession();
  return { error: null };
}

export async function deleteMyAccount(): Promise<{ error: string | null }> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (uid) {
    // Limpa arquivos do usuário via Storage API (o Postgres bloqueia DELETE direto em storage.objects).
    const { data: ownedAssets } = await supabase
      .from('assets')
      .select('storage_bucket, storage_path, thumb_path')
      .eq('owner_id', uid);
    if (ownedAssets && ownedAssets.length > 0) {
      const byBucket = new Map<string, string[]>();
      for (const a of ownedAssets) {
        const b = a.storage_bucket || 'vessal-media';
        const list = byBucket.get(b) ?? [];
        if (a.storage_path) list.push(a.storage_path);
        if (a.thumb_path) list.push(a.thumb_path);
        byBucket.set(b, list);
      }
      for (const [bucket, paths] of byBucket.entries()) {
        if (paths.length > 0) {
          await supabase.storage.from(bucket).remove(paths).catch(() => {});
        }
      }
    }
  }

  const { error } = await supabase.rpc('delete_my_account');
  if (error) {
    return { error: error.message };
  }
  await supabase.auth.signOut();
  return { error: null };
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return data as Profile;
}

export async function updateProfileName(userId: string, displayName: string): Promise<{ data: Profile | null; error: string | null }> {
  const trimmed = displayName.trim();
  if (!trimmed) {
    return { data: null, error: 'Informe um nome de exibição.' };
  }
  if (trimmed.length > 40) {
    return { data: null, error: 'O nome de exibição deve ter no máximo 40 caracteres.' };
  }
  const { data, error } = await supabase
    .from('profiles')
    .update({ display_name: trimmed })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Profile, error: null };
}

export async function updateProfileAvatar(userId: string, avatarAssetId: string): Promise<{ data: Profile | null; error: string | null }> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ avatar_asset_id: avatarAssetId })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Profile, error: null };
}

export function extractInviteCodeFromUrl(url: string): string | null {
  if (!url.startsWith('vessal://join')) return null;
  const parsed = Linking.parse(url);
  if (parsed.hostname === 'join' && parsed.path) {
    const clean = parsed.path.replace(/^\/+/, '').split('/')[0];
    if (clean) return clean.toUpperCase();
  }
  const codeParam = parsed.queryParams?.code;
  if (typeof codeParam === 'string' && codeParam.trim()) {
    return codeParam.trim().toUpperCase();
  }
  return null;
}

export function getLinkedProviders(user: User | null): string[] {
  if (!user?.identities) return [];
  return Array.from(new Set(user.identities.map((id) => id.provider)));
}
