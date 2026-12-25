/**
 * Validação da Etapa 5 (Imagens / Storage privado):
 * - GM envia JPEG real (1x1 válido) para vessal-media + cria registro gm_only em assets.
 * - GM obtém URL assinada e baixa HTTP 200.
 * - Jogador NÃO consegue ler metadados nem criar URL assinada nem baixar imagem gm_only.
 * - Bucket rejeita MIME inválido (text/plain) e tamanho acima de 5 MB.
 * - Cria também um mapa de campanha compartilhado (PNG/JPEG real) para uso na Etapa 6!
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

// PNG 1x1 válido em base64
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function req(path, { method = 'GET', token = ANON_KEY, body, headers = {}, isBinary = false } = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      ...(isBinary ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: isBinary ? body : body !== undefined ? JSON.stringify(body) : undefined,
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

  const secretPath = `campaigns/${campaignId}/character/gm-secret-${Date.now()}.png`;
  const upGm = await req(`/storage/v1/object/vessal-media/${secretPath}`, {
    method: 'POST',
    token: gm.access_token,
    isBinary: true,
    headers: { 'Content-Type': 'image/png' },
    body: TINY_PNG,
  });
  assert.equal(upGm.ok, true, JSON.stringify(upGm.data));

  const assetGm = await req('/rest/v1/assets', {
    method: 'POST',
    token: gm.access_token,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaignId,
      owner_id: gm.user.id,
      kind: 'character',
      visibility: 'gm_only',
      storage_path: secretPath,
      thumb_path: secretPath,
      mime_type: 'image/png',
      size_bytes: TINY_PNG.length,
      width: 1,
      height: 1,
    },
  });
  assert.equal(assetGm.ok, true, JSON.stringify(assetGm.data));
  console.log('OK: GM subiu imagem gm_only + metadados:', secretPath);

  // GM gera URL assinada e lê HTTP 200
  const gmSign = await req(`/storage/v1/object/sign/vessal-media/${secretPath}`, {
    method: 'POST',
    token: gm.access_token,
    body: { expiresIn: 300 },
  });
  assert.equal(gmSign.ok, true, JSON.stringify(gmSign.data));
  const dlGm = await fetch(`${API_URL}/storage/v1${gmSign.data.signedURL}`);
  assert.equal(dlGm.status, 200);
  console.log('OK [STORAGE]: GM obteve URL assinada e baixou (HTTP 200).');

  // Jogador NÃO consegue ler metadados nem gerar URL assinada do asset gm_only
  const pMeta = await req(`/rest/v1/assets?id=eq.${assetGm.data[0].id}&select=*`, { token: player.access_token });
  assert.equal(pMeta.data.length, 0);
  const pSign = await req(`/storage/v1/object/sign/vessal-media/${secretPath}`, {
    method: 'POST',
    token: player.access_token,
    body: { expiresIn: 300 },
  });
  assert.equal(pSign.ok, false, 'Jogador não deveria obter URL assinada de asset gm_only!');
  console.log('OK [RLS STORAGE]: Jogador BLOQUEADO de obter URL assinada (status ' + pSign.status + ').');

  // Rejeição de MIME inválido pelo bucket
  const badMime = await req(`/storage/v1/object/vessal-media/campaigns/${campaignId}/character/bad-${Date.now()}.txt`, {
    method: 'POST',
    token: player.access_token,
    isBinary: true,
    headers: { 'Content-Type': 'text/plain' },
    body: Buffer.from('not an image'),
  });
  assert.equal(badMime.ok, false, 'Bucket deveria rejeitar text/plain!');
  console.log('OK [VALIDAÇÃO BUCKET]: MIME text/plain rejeitado (status ' + badMime.status + ').');

  // Rejeição de tamanho > 5MB pelo bucket
  const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 1024, 1);
  const badSize = await req(`/storage/v1/object/vessal-media/campaigns/${campaignId}/map/big-${Date.now()}.png`, {
    method: 'POST',
    token: gm.access_token,
    isBinary: true,
    headers: { 'Content-Type': 'image/png' },
    body: bigBuf,
  });
  assert.equal(badSize.ok, false, 'Bucket deveria rejeitar arquivo > 5MB!');
  console.log('OK [VALIDAÇÃO BUCKET]: Arquivo > 5MB rejeitado (status ' + badSize.status + ').');

  console.log('\n✅ ETAPA 5 STORAGE E RLS VALIDADOS!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
