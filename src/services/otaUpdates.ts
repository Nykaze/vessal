import * as Updates from 'expo-updates';
import * as SecureStore from 'expo-secure-store';

const LAST_SEEN_OTA_KEY = 'vessal_last_seen_ota_id';

export interface AppliedOtaNotice {
  updateId: string;
  releaseNotes: string;
}

/**
 * Verifica se o app acabou de abrir rodando uma atualização OTA ainda não avisada ao usuário.
 */
export async function getUnseenOtaNotice(): Promise<AppliedOtaNotice | null> {
  if (__DEV__ || !Updates.isEnabled) return null;
  if (Updates.isEmbeddedLaunch || !Updates.updateId) return null;

  try {
    const lastSeen = await SecureStore.getItemAsync(LAST_SEEN_OTA_KEY);
    if (lastSeen === Updates.updateId) return null;

    const manifest = Updates.manifest as Record<string, unknown> | null;
    const extra = (manifest?.extra as Record<string, unknown> | undefined) ?? undefined;
    const notes =
      typeof extra?.releaseNotes === 'string' && extra.releaseNotes.trim()
        ? extra.releaseNotes.trim()
        : 'Melhorias e correções aplicadas automaticamente.';

    return {
      updateId: Updates.updateId,
      releaseNotes: notes,
    };
  } catch {
    return null;
  }
}

export async function markOtaNoticeSeen(updateId: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(LAST_SEEN_OTA_KEY, updateId);
  } catch {
    // Falha ao salvar preferência não deve interromper o uso do app.
  }
}

/**
 * Baixa silenciosamente uma atualização OTA compatível em segundo plano.
 * Não força recarregamento: a nova versão entra na próxima abertura do app.
 */
export async function fetchSilentOtaUpdate(): Promise<boolean> {
  if (__DEV__ || !Updates.isEnabled) return false;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const fetched = await Updates.fetchUpdateAsync();
    return Boolean(fetched.isNew);
  } catch {
    // Sem rede ou servidor fora do ar: app continua silencioso e normal.
    return false;
  }
}
