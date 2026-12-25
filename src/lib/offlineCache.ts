import { secureStorage } from './secureStorage';

/**
 * Cache local enxuto de leitura (somente o último snapshot carregado de cada recurso).
 * Reutiliza secureStorage em blocos — zero dependência nova.
 */
const PREFIX = 'vessal_cache_v1_';

export async function saveOfflineCache<T>(key: string, data: T): Promise<void> {
  try {
    const payload = JSON.stringify({ savedAt: Date.now(), data });
    // Evita gravar snapshots enormes no Keystore
    if (payload.length > 64_000) return;
    await secureStorage.setItem(`${PREFIX}${key}`, payload);
  } catch {
    // Cache é melhor esforço; nunca quebra a sessão online.
  }
}

export async function loadOfflineCache<T>(
  key: string
): Promise<{ data: T; savedAt: number } | null> {
  try {
    const raw = await secureStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: T };
    if (parsed?.data === undefined) return null;
    return { data: parsed.data, savedAt: parsed.savedAt ?? Date.now() };
  } catch {
    return null;
  }
}
