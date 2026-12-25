import { supabase } from '../lib/supabase';

const BUCKET = 'vessal-media';
const TTL_SECONDS = 3600;
const REFRESH_BUFFER_MS = 15 * 60 * 1000;

interface CacheEntry {
  url: string;
  expiresAt: number;
}

const urlCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<string | null>>();

export function invalidateSignedUrl(path: string) {
  urlCache.delete(path);
}

export async function getSignedAssetUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;

  const now = Date.now();
  const cached = urlCache.get(path);
  if (cached && cached.expiresAt - REFRESH_BUFFER_MS > now) {
    return cached.url;
  }

  const pending = inflight.get(path);
  if (pending) return pending;

  const promise = (async () => {
    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, TTL_SECONDS);
      if (error || !data?.signedUrl) return null;
      urlCache.set(path, {
        url: data.signedUrl,
        expiresAt: now + TTL_SECONDS * 1000,
      });
      return data.signedUrl;
    } finally {
      inflight.delete(path);
    }
  })();

  inflight.set(path, promise);
  return promise;
}
