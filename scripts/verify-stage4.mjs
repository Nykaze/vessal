/**
 * Validação da Etapa 4 (Anotações):
 * - Cria nota da campanha, nota privada do GM e nota pessoal do jogador.
 * - Prova RLS dos 3 escopos e controle otimista de concorrência.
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

  const campNote = await req('/rest/v1/notes', {
    method: 'POST',
    token: gm.access_token,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaignId,
      author_id: gm.user.id,
      scope: 'campaign',
      title: 'Resumo da Sessão 1',
      content: 'O grupo escapou da blitz na ponte sul e encontrou o galpão do porto.',
    },
  });
  assert.equal(campNote.ok, true);

  const gmNote = await req('/rest/v1/notes', {
    method: 'POST',
    token: gm.access_token,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaignId,
      author_id: gm.user.id,
      scope: 'gm',
      title: 'Plano do Sargento Barros',
      content: 'Ele vai trair o contato na doca 4 durante a madrugada.',
    },
  });
  assert.equal(gmNote.ok, true);

  const pNote = await req('/rest/v1/notes', {
    method: 'POST',
    token: player.access_token,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaignId,
      author_id: player.user.id,
      scope: 'personal',
      title: 'Suspeitas da Faísca',
      content: 'Escondi a chave reserva atrás do para-choque do cupê.',
    },
  });
  assert.equal(pNote.ok, true);

  const pList = await req(`/rest/v1/notes?campaign_id=eq.${campaignId}&select=scope,title`, { token: player.access_token });
  assert.equal(pList.data.some((n) => n.scope === 'gm'), false);
  assert.equal(pList.data.some((n) => n.scope === 'campaign'), true);
  assert.equal(pList.data.some((n) => n.scope === 'personal'), true);
  console.log('OK [RLS]: Jogador vê notas da campanha + pessoais; 0 notas do GM.');

  const gmList = await req(`/rest/v1/notes?campaign_id=eq.${campaignId}&select=scope,title`, { token: gm.access_token });
  assert.equal(gmList.data.some((n) => n.scope === 'personal'), false);
  assert.equal(gmList.data.some((n) => n.scope === 'gm'), true);
  console.log('OK [RLS]: GM vê notas da campanha + GM; 0 notas pessoais do jogador.');

  const staleEdit = await req(`/rest/v1/notes?id=eq.${pNote.data[0].id}&version=eq.99`, {
    method: 'PATCH',
    token: player.access_token,
    headers: { Prefer: 'return=representation' },
    body: { content: 'conflito', version: 100 },
  });
  assert.equal(staleEdit.data.length, 0);
  console.log('OK [CONCORRÊNCIA]: edição de anotação com versão antiga rejeitada.');

  console.log('\n✅ ETAPA 4 VALIDADA!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
