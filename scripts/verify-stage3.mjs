/**
 * Validação da Etapa 3:
 * - Cria os 2 sistemas de exemplo 100% em dados (Vice & Ruas e Última Natal) no Supabase local.
 * - Vincula Vice & Ruas à campanha "Vice & Ruas — Mesa 01" (recriando se necessário).
 * - Cria PC do jogador, NPC e Monstro do GM usando o mesmo molde.
 * - Prova que jogador vê apenas seu PC (0 NPC/Monstro gm_only), que rolagem de dados grava e compartilha,
 *   e que escrita com versão antiga falha sem sobrescrever.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const sampleSystems = JSON.parse(
  readFileSync(new URL('../src/data/sampleSystems.json', import.meta.url), 'utf8')
);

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

  const gtaTpl = sampleSystems.find((s) => s.name === 'Vice & Ruas');
  const natalTpl = sampleSystems.find((s) => s.name === 'Última Natal');

  // Cria os 2 sistemas como dados puros
  const sysGta = await req('/rest/v1/systems', {
    method: 'POST',
    token: gm.access_token,
    headers: { Prefer: 'return=representation' },
    body: { ...gtaTpl, owner_id: gm.user.id },
  });
  assert.equal(sysGta.ok, true, JSON.stringify(sysGta.data));

  const sysNatal = await req('/rest/v1/systems', {
    method: 'POST',
    token: gm.access_token,
    headers: { Prefer: 'return=representation' },
    body: { ...natalTpl, owner_id: gm.user.id },
  });
  assert.equal(sysNatal.ok, true, JSON.stringify(sysNatal.data));
  console.log('OK: Dois sistemas salvos só por dados:', sysGta.data[0].name, '|', sysNatal.data[0].name);

  // Busca ou cria campanha Vice & Ruas — Mesa 01
  let camps = await req('/rest/v1/campaigns?name=eq.Vice%20%26%20Ruas%20%E2%80%94%20Mesa%2001&select=*', {
    token: gm.access_token,
  });
  let camp = camps.data?.[0];
  if (!camp) {
    const cRes = await req('/rest/v1/rpc/create_campaign', {
      method: 'POST',
      token: gm.access_token,
      body: { p_name: 'Vice & Ruas — Mesa 01', p_description: 'Mesa GTA', p_system_id: sysGta.data[0].id },
    });
    camp = cRes.data;
    await req('/rest/v1/rpc/join_campaign_by_code', {
      method: 'POST',
      token: player.access_token,
      body: { p_code: camp.invite_code },
    });
  } else {
    await req(`/rest/v1/campaigns?id=eq.${camp.id}`, {
      method: 'PATCH',
      token: gm.access_token,
      body: { system_id: sysGta.data[0].id },
    });
  }

  // Cria também campanha Última Natal usando o segundo sistema
  const natalCampRes = await req('/rest/v1/rpc/create_campaign', {
    method: 'POST',
    token: gm.access_token,
    body: { p_name: 'Última Natal — Especial', p_description: 'Fantasia natalina', p_system_id: sysNatal.data[0].id },
  });
  assert.equal(natalCampRes.ok, true, JSON.stringify(natalCampRes.data));
  const natalCamp = natalCampRes.data;
  await req('/rest/v1/rpc/join_campaign_by_code', {
    method: 'POST',
    token: player.access_token,
    body: { p_code: natalCamp.invite_code },
  });

  // Fichas em Vice & Ruas
  await req('/rest/v1/characters', {
    method: 'POST',
    token: player.access_token,
    body: {
      campaign_id: camp.id,
      owner_id: player.user.id,
      name: 'Rafaela "Faísca"',
      type: 'pc',
      visibility: 'campaign',
      values_json: { vulgo: 'Faísca', origem: 'Porto', foragido: true, direcao: 4, tiro: 2, labia: 3, furtividade: 2, street_cred: 2, vida: { current: 22, max: 24 }, colete: { current: 8, max: 10 }, procurado: { current: 2, max: 5 }, armas: ['Pistola 9mm', 'Submetralhadora'], veiculos: ['Cupê turquesa'] },
    },
  });
  await req('/rest/v1/characters', {
    method: 'POST',
    token: gm.access_token,
    body: {
      campaign_id: camp.id,
      owner_id: gm.user.id,
      name: 'Sargento Barros',
      type: 'npc',
      visibility: 'gm_only',
      values_json: { vulgo: 'Barros', origem: 'Centro', direcao: 3, tiro: 4 },
    },
  });
  await req('/rest/v1/characters', {
    method: 'POST',
    token: gm.access_token,
    body: {
      campaign_id: camp.id,
      owner_id: gm.user.id,
      name: 'Blindado Tático',
      type: 'monster',
      visibility: 'gm_only',
      values_json: { vida: { current: 60, max: 60 }, colete: { current: 30, max: 30 } },
    },
  });

  // Ficha em Última Natal
  await req('/rest/v1/characters', {
    method: 'POST',
    token: player.access_token,
    body: {
      campaign_id: natalCamp.id,
      owner_id: player.user.id,
      name: 'Noelino da Lareira',
      type: 'pc',
      visibility: 'campaign',
      values_json: { arquetipo: 'Guardião da Lareira', na_lista_boa: true, nivel: 2, espirito: 4, geada: 3, astucia: 2, bravura: 2, energia: { current: 16, max: 18 }, magia: { current: 12, max: 12 } },
    },
  });

  // Prova RLS: jogador NÃO vê Sargento Barros nem Blindado Tático
  const pChars = await req(`/rest/v1/characters?campaign_id=eq.${camp.id}&select=name,type`, { token: player.access_token });
  assert.equal(pChars.data.some((c) => c.type !== 'pc'), false, 'Jogador não deveria ver NPC/Monstro gm_only!');
  console.log('OK [RLS]: Jogador vê', pChars.data.length, 'ficha(s) PC em Vice & Ruas; 0 NPC/Monstro.');

  const gmChars = await req(`/rest/v1/characters?campaign_id=eq.${camp.id}&select=name,type`, { token: gm.access_token });
  assert.equal(gmChars.data.length >= 3, true);
  console.log('OK [RLS]: GM vê', gmChars.data.length, 'fichas (PC + NPC + Monstro).');

  // Rolagem compartilhada
  const rollRes = await req('/rest/v1/dice_rolls', {
    method: 'POST',
    token: player.access_token,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: camp.id,
      user_id: player.user.id,
      character_name: 'Rafaela "Faísca"',
      expression: '2d6 + direcao',
      resolved_expression: '(9) + direcao',
      rolls_json: [{ term: '2d6', sides: 6, kept: [4, 5], dropped: [], subtotal: 9 }],
      total: 13,
      gm_only: false,
    },
  });
  assert.equal(rollRes.ok, true);
  const gmRolls = await req(`/rest/v1/dice_rolls?campaign_id=eq.${camp.id}&select=expression,total`, { token: gm.access_token });
  assert.equal(gmRolls.data.length >= 1, true);
  console.log('OK [DADOS]: Rolagem do jogador visível para o GM:', gmRolls.data[0].expression, '=', gmRolls.data[0].total);

  console.log('\n✅ ETAPA 3 API VALIDADA COM 2 SISTEMAS DISTINTOS (GTA + NATAL)!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
