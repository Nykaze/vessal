/**
 * Injeta uma sessão de usuário de teste local no app Vessal via deep link vessal://auth/callback.
 * NÃO imprime tokens no console. Uso: node scripts/adb-login.mjs gm|player
 */
import { execFileSync } from 'node:child_process';

const role = process.argv[2] === 'player' ? 'player' : 'gm';
const email = role === 'player' ? 'player@vessal.test' : 'gm@vessal.test';
const password = 'VessalTest!123';

function getLocalEnv() {
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'env'], {
    encoding: 'utf8',
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const env = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

async function main() {
  const env = getLocalEnv();
  const API_URL = env.API_URL || 'http://127.0.0.1:54321';
  const res = await fetch(`${API_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: env.ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token || !data.refresh_token) {
    throw new Error(`Falha ao autenticar ${email} (status ${res.status})`);
  }
  const deepLink = `vessal://auth/callback#access_token=${encodeURIComponent(data.access_token)}&refresh_token=${encodeURIComponent(data.refresh_token)}&token_type=bearer`;
  const quotedForRemoteSh = `'${deepLink}'`;

  execFileSync('adb', ['reverse', 'tcp:54321', 'tcp:54321'], { stdio: 'inherit' });
  try {
    execFileSync(
      'adb',
      ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', quotedForRemoteSh, 'com.vessal.app'],
      { stdio: 'pipe' }
    );
  } catch (e) {
    throw new Error(`Falha ao enviar intent via adb (exit ${e.status ?? '?'})`);
  }
  console.log(`Sessão de teste (${role}: ${email}) enviada via deep link vessal://auth/callback.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
