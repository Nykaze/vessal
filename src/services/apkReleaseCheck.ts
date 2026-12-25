import * as SecureStore from 'expo-secure-store';
import { APP_VERSION } from '../config/appVersion';

const RELEASES_LATEST_URL = 'https://api.github.com/repos/Nykaze/vessal/releases/latest';
const SNOOZE_STORAGE_KEY = 'vessal_snoozed_apk_version';
const FETCH_TIMEOUT_MS = 5000;

export interface ApkReleaseInfo {
  version: string;
  notes: string;
  mandatory: boolean;
  downloadUrl: string;
  releaseUrl: string;
}

function parseSemverParts(input: string): [number, number, number] | null {
  const clean = String(input ?? '').trim().replace(/^v/i, '');
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(clean);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Compara duas versões semver (`a` vs `b`).
 * Retorna > 0 se `a > b`, < 0 se `a < b`, 0 se iguais ou inválidas.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/**
 * Detecta marcações de atualização obrigatória nas notas da release e remove a tag do texto exibido.
 */
export function parseReleaseMandatory(body: string): {
  mandatory: boolean;
  cleanNotes: string;
} {
  const raw = String(body ?? '').trim();
  const re = /^\s*(?:\[(?:OBRIGAT[ÓO]RIA|MANDATORY)\]|OBRIGAT[ÓO]RIA\s*:\s*true)\s*/gim;
  const mandatory = re.test(raw);
  const cleanNotes = raw
    .replace(/\[(?:OBRIGAT[ÓO]RIA|MANDATORY)\]/gi, '')
    .replace(/OBRIGAT[ÓO]RIA\s*:\s*true/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    mandatory,
    cleanNotes: cleanNotes || 'Nova versão disponível para download.',
  };
}

let sessionSnoozedVersion: string | null = null;

export async function snoozeApkVersion(version: string): Promise<void> {
  sessionSnoozedVersion = version;
  try {
    await SecureStore.setItemAsync(SNOOZE_STORAGE_KEY, version);
  } catch {
    // Sem problema se falhar persistência do snooze.
  }
}

export async function isApkVersionSnoozed(version: string): Promise<boolean> {
  if (sessionSnoozedVersion === version) return true;
  try {
    const saved = await SecureStore.getItemAsync(SNOOZE_STORAGE_KEY);
    return saved === version;
  } catch {
    return false;
  }
}

export async function clearApkSnooze(): Promise<void> {
  sessionSnoozedVersion = null;
  try {
    await SecureStore.deleteItemAsync(SNOOZE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Consulta a release mais recente no GitHub.
 * Sem internet, com timeout, 404 ou rate-limit, retorna null silenciosamente sem travar o app.
 */
export async function checkLatestApkRelease(
  currentVersion: string = APP_VERSION
): Promise<ApkReleaseInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(RELEASES_LATEST_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      draft?: boolean;
      prerelease?: boolean;
      assets?: { name?: string; browser_download_url?: string }[];
    };

    if (data.draft || data.prerelease || !data.tag_name) return null;

    const latestVersion = data.tag_name.replace(/^v/i, '').trim();
    if (compareSemver(latestVersion, currentVersion) <= 0) {
      await clearApkSnooze();
      return null;
    }

    const { mandatory, cleanNotes } = parseReleaseMandatory(data.body ?? '');

    if (!mandatory) {
      const snoozed = await isApkVersionSnoozed(latestVersion);
      if (snoozed) return null;
    }

    const apkAsset = (data.assets ?? []).find(
      (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk') && a.browser_download_url
    );
    const releaseUrl = data.html_url ?? 'https://github.com/Nykaze/vessal/releases/latest';
    const downloadUrl = apkAsset?.browser_download_url ?? releaseUrl;

    return {
      version: latestVersion,
      notes: cleanNotes,
      mandatory,
      downloadUrl,
      releaseUrl,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
