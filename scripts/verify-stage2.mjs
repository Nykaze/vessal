/**
 * Validação da Etapa 2 contra Supabase local:
 * - Cria campanha como GM, regenera código, jogador entra pelo novo código.
 * - Verifica papéis (GM / player) e que player não pode promover a si mesmo nem regenerar código.
 * Uso: node scripts/verify-stage2.mjs
 */
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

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

const env = getLocalEnv();
const API_URL = env.API_URL || 'http://127.0.0.1:54321';
const ANON_KEY = env.ANON_KEY;

async function req(path, { method = 'GET', token = ANON_KEY, body, headers = {} } = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, ok: res.ok, data: json };
}

async function login(email) {
  const res = await req('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email, password: 'VessalTest!123' },
  });
  assert.equal(res.ok, true, `Login falhou para ${email}`);
  return res.data;
}

async function main() {
  const gm = await login('gm@vessal.test');
  const player = await login('player@vessal.test');

  const created = await req('/rest/v1/rpc/create_campaign', {
    method: 'POST',
    token: gm.access_token,
    body: { p_name: 'Vice & Ruas — Mesa 01', p_description: 'Teste da Etapa 2 no Galaxy M12' },
  });
  assert.equal(created.ok, true, JSON.stringify(created.data));
  const camp = created.data;
  console.log('OK: Campanha criada:', camp.name, 'código:', camp.invite_code);

  const regen = await req('/rest/v1/rpc/regenerate_invite_code', {
    method: 'POST',
    token: gm.access_token,
    body: { p_campaign_id: camp.id },
  });
  assert.equal(regen.ok, true, JSON.stringify(regen.data));
  const newCode = regen.data;
  assert.notEqual(newCode, camp.invite_code);
  console.log('OK: Código regenerado pelo GM:', newCode);

  const playerRegen = await req('/rest/v1/rpc/regenerate_invite_code', {
    method: 'POST',
    token: player.access_token,
    body: { p_campaign_id: camp.id },
  });
  assert.equal(playerRegen.ok, false, 'Jogador não deveria poder regenerar código!');
  console.log('OK: Jogador bloqueado ao tentar regenerar código.');

  const joined = await req('/rest/v1/rpc/join_campaign_by_code', {
    method: 'POST',
    token: player.access_token,
    body: { p_code: newCode },
  });
  assert.equal(joined.ok, true, JSON.stringify(joined.data));
  console.log('OK: Jogador entrou pelo novo código:', newCode);

  const selfPromote = await req(`/rest/v1/campaign_members?campaign_id=eq.${camp.id}&user_id=eq.${player.user.id}`, {
    method: 'PATCH',
    token: player.access_token,
    headers: { Prefer: 'return=representation' },
    body: { role: 'gm' },
  });
  assert.equal(selfPromote.data.length, 0, 'Jogador não deveria conseguir se promover a GM!');
  console.log('OK: Jogador bloqueado ao tentar se promover a GM.');

  console.log('\nCAMPAIGN_ID=' + camp.id);
  console.log('INVITE_CODE=' + newCode);
  console.log('✅ ETAPA 2 API VALIDADA!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
