/**
 * Validação da Etapa 7 (Módulos opcionais + RLS):
 * - Insere rolagem pública e rolagem secreta (GM) -> jogador vê apenas pública.
 * - Insere iniciativa de PC (shared) e de Monstro (gm_only) -> jogador vê apenas PC.
 * - Testa ligar/desligar módulos em campaigns.modules.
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
  assert.equal(res.ok, true);
  return res.data;
}

async function main() {
  const gm = await login('gm@vessal.test');
  const player = await login('player@vessal.test');

  const camps = await req('/rest/v1/campaigns?name=eq.Vice%20%26%20Ruas%20%E2%80%94%20Mesa%2001&select=id', {
    token: gm.access_token,
  });
  const campaignId = camps.data[0].id;

  // Rolagem secreta do GM
  const gmRoll = await req('/rest/v1/dice_rolls', {
    method: 'POST',
    token: gm.access_token,
    body: {
      campaign_id: campaignId,
      user_id: gm.user.id,
      expression: '1d20 + 5',
      resolved_expression: '(14) + 5',
      rolls_json: [{ term: '1d20', sides: 20, kept: [14], dropped: [], subtotal: 14 }],
      total: 19,
      gm_only: true,
    },
  });
  assert.equal(gmRoll.ok, true);

  const pRolls = await req(`/rest/v1/dice_rolls?campaign_id=eq.${campaignId}&select=gm_only,total`, {
    token: player.access_token,
  });
  assert.equal(pRolls.data.some((r) => r.gm_only), false, 'Jogador LEU rolagem secreta do GM!');
  console.log('OK [RLS DADOS]: Jogador vê', pRolls.data.length, 'rolagens públicas; 0 rolagens secretas do GM.');

  // Iniciativa pública + gm_only
  await req('/rest/v1/initiative_entries', {
    method: 'POST',
    token: gm.access_token,
    body: [
      { campaign_id: campaignId, label: 'Rafaela "Faísca"', initiative_value: 17, is_active_turn: true, gm_only: false, round_number: 1 },
      { campaign_id: campaignId, label: 'Blindado Tático (Emboscada)', initiative_value: 12, is_active_turn: false, gm_only: true, round_number: 1 },
    ],
  });

  const pInit = await req(`/rest/v1/initiative_entries?campaign_id=eq.${campaignId}&select=label,gm_only`, {
    token: player.access_token,
  });
  assert.equal(pInit.data.some((e) => e.gm_only), false, 'Jogador LEU entrada de iniciativa gm_only!');
  console.log('OK [RLS INICIATIVA]: Jogador vê', pInit.data.length, 'combatente(s) públicos; 0 ocultos do GM.');

  // Alterna módulo e restaura
  const offRes = await req(`/rest/v1/campaigns?id=eq.${campaignId}`, {
    method: 'PATCH',
    token: gm.access_token,
    headers: { Prefer: 'return=representation' },
    body: { modules: { dice_roller: true, initiative: false } },
  });
  assert.equal(offRes.data[0].modules.initiative, false);
  await req(`/rest/v1/campaigns?id=eq.${campaignId}`, {
    method: 'PATCH',
    token: gm.access_token,
    body: { modules: { dice_roller: true, initiative: true } },
  });
  console.log('OK [MÓDULOS]: Liga/desliga de módulos persistido no Postgres.');

  console.log('\n✅ ETAPA 7 API E RLS VALIDADOS!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
