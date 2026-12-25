/**
 * Validação da Etapa 6 (Quadro visual):
 * - Cria cena populada ("Doca 4 — Emboscada") com 16+ tokens (shared + gm_only),
 *   névoa de guerra (fog_add + fog_cut), traços livres e textos.
 * - Prova via REST com 2 usuários que jogador NÃO recebe elementos da camada GM.
 * - Também deixa a cena pronta para medição de memória e captura no Galaxy M12 (Etapa 7)!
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

  // Cria cena "Doca 4 — Emboscada"
  const sceneRes = await req('/rest/v1/scenes', {
    method: 'POST',
    token: gm.access_token,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaignId,
      name: 'Doca 4 — Emboscada',
      width: 1400,
      height: 1000,
      grid_enabled: true,
      grid_snap: true,
      grid_size: 64,
      grid_unit_label: 'm',
      grid_unit_value: 1.5,
    },
  });
  assert.equal(sceneRes.ok, true, JSON.stringify(sceneRes.data));
  const scene = sceneRes.data[0];

  await req(`/rest/v1/campaigns?id=eq.${campaignId}`, {
    method: 'PATCH',
    token: gm.access_token,
    body: { active_scene_id: scene.id },
  });

  // 12 tokens compartilhados + 4 tokens exclusivos da camada GM + névoa + traços + textos
  const elements = [];
  const palette = ['#4FA997', '#C99A45', '#5C8ED6', '#D96B6B', '#8E7CC3'];
  for (let i = 0; i < 12; i += 1) {
    elements.push({
      scene_id: scene.id,
      campaign_id: campaignId,
      type: 'token',
      layer: 'shared',
      owner_id: gm.user.id,
      x: 160 + (i % 4) * 128,
      y: 192 + Math.floor(i / 4) * 128,
      width: 56,
      height: 56,
      z_index: 10 + i,
      data_json: {
        label: i === 0 ? 'Faísca' : i === 1 ? 'Vitor' : `Alvo ${i}`,
        color: palette[i % palette.length],
      },
    });
  }
  for (let i = 0; i < 4; i += 1) {
    elements.push({
      scene_id: scene.id,
      campaign_id: campaignId,
      type: 'token',
      layer: 'gm',
      owner_id: gm.user.id,
      x: 800 + i * 96,
      y: 320 + (i % 2) * 128,
      width: 56,
      height: 56,
      z_index: 30 + i,
      data_json: {
        label: `Emboscada ${i + 1}`,
        color: '#B83B3B',
      },
    });
  }

  // Névoa de guerra cobrindo lado leste com um recorte circular/retangular
  elements.push({
    scene_id: scene.id,
    campaign_id: campaignId,
    type: 'fog_add',
    layer: 'shared',
    owner_id: gm.user.id,
    x: 640,
    y: 0,
    width: 760,
    height: 1000,
    z_index: 50,
    data_json: {},
  });
  elements.push({
    scene_id: scene.id,
    campaign_id: campaignId,
    type: 'fog_cut',
    layer: 'shared',
    owner_id: gm.user.id,
    x: 680,
    y: 260,
    width: 240,
    height: 220,
    z_index: 51,
    data_json: {},
  });

  // Desenho livre simplificado (rota de fuga)
  elements.push({
    scene_id: scene.id,
    campaign_id: campaignId,
    type: 'stroke',
    layer: 'shared',
    owner_id: gm.user.id,
    x: 120,
    y: 120,
    width: 400,
    height: 300,
    z_index: 5,
    data_json: {
      color: '#C99A45',
      strokeWidth: 4,
      points: [
        { x: 128, y: 128 },
        { x: 256, y: 160 },
        { x: 384, y: 280 },
        { x: 540, y: 310 },
      ],
    },
  });

  // Rótulo de texto no mapa
  elements.push({
    scene_id: scene.id,
    campaign_id: campaignId,
    type: 'text',
    layer: 'shared',
    owner_id: gm.user.id,
    x: 160,
    y: 104,
    width: 200,
    height: 32,
    z_index: 8,
    data_json: {
      text: 'Armazém Norte',
      color: '#EDF1F5',
    },
  });

  const ins = await req('/rest/v1/scene_elements', {
    method: 'POST',
    token: gm.access_token,
    body: elements,
  });
  assert.equal(ins.ok, true, JSON.stringify(ins.data));
  console.log('OK: Cena populada com', elements.length, 'elementos (12 tokens shared + 4 gm + névoa + traço + texto).');

  // Prova RLS da camada do GM
  const gmEls = await req(`/rest/v1/scene_elements?scene_id=eq.${scene.id}&select=id,layer,type`, { token: gm.access_token });
  const playerEls = await req(`/rest/v1/scene_elements?scene_id=eq.${scene.id}&select=id,layer,type`, { token: player.access_token });
  assert.equal(gmEls.data.length, elements.length);
  assert.equal(playerEls.data.some((e) => e.layer === 'gm'), false, 'Jogador LEU elemento da camada GM!');
  assert.equal(playerEls.data.length, elements.length - 4);
  console.log('OK [RLS QUADRO]: GM vê', gmEls.data.length, 'elementos; Jogador vê', playerEls.data.length, '(0 da camada GM).');

  console.log('\n✅ ETAPA 6 API E RLS DO QUADRO VALIDADOS!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
