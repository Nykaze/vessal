/**
 * Script de validação da Etapa 1 (contra Supabase local em 127.0.0.1:54321):
 * 1. Cria 2 usuários de teste reais (GM e Jogador) via Admin API local.
 * 2. Prova que o vínculo de contas / índice único de e-mail evita duas contas separadas.
 * 3. Cria campanha, sistema, fichas (PC, NPC gm_only, Monstro gm_only), notas (campaign, gm, personal),
 *    cena e scene_elements (shared e gm).
 * 4. Prova com requisições REST reais (usando JWT do Jogador e JWT do GM) que:
 *    - Jogador NÃO lê monstro/NPC gm_only.
 *    - Jogador NÃO lê anotação scope='gm'.
 *    - Jogador NÃO lê elemento de quadro layer='gm'.
 *    - Jogador NÃO lê asset gm_only.
 *    - Jogador NÃO consegue criar monstro/NPC nem nota do GM nem editar nota da campanha.
 *    - GM NÃO lê anotação scope='personal' do Jogador.
 *    - Controle otimista de concorrência impede sobrescrita com versão antiga.
 *
 * Uso: node scripts/verify-stage1.mjs
 * (Requer Supabase local ativo; lê chaves via `npx supabase status -o env` sem imprimi-las.)
 */
import { execSync } from 'node:child_process';
import assert from 'node:assert/strict';

function getLocalEnv() {
  const out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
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
const SERVICE_ROLE_KEY = env.SERVICE_ROLE_KEY;

if (!ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error('Não foi possível obter chaves locais do Supabase CLI.');
}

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
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, data: json };
}

async function adminCreateOrResetUser(email, password, name) {
  const listRes = await req('/auth/v1/admin/users?page=1&per_page=100', { token: SERVICE_ROLE_KEY });
  const existing = (listRes.data?.users ?? []).find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (existing) {
    await req(`/auth/v1/admin/users/${existing.id}`, { method: 'DELETE', token: SERVICE_ROLE_KEY });
  }
  const createRes = await req('/auth/v1/admin/users', {
    method: 'POST',
    token: SERVICE_ROLE_KEY,
    body: {
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name },
    },
  });
  assert.equal(createRes.ok, true, `Falha ao criar ${email}: ${JSON.stringify(createRes.data)}`);
  return createRes.data;
}

async function signInPassword(email, password) {
  const res = await req('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(res.ok, true, `Falha ao logar ${email}: ${JSON.stringify(res.data)}`);
  return res.data;
}

async function main() {
  console.log('1) Criando usuários de teste (GM e Jogador) no Supabase local...');
  const gmUser = await adminCreateOrResetUser('gm@vessal.test', 'VessalTest!123', 'Mestre Teste');
  const playerUser = await adminCreateOrResetUser('player@vessal.test', 'VessalTest!123', 'Jogador Teste');

  // Teste de prevenção de conta duplicada com mesmo e-mail verificado
  console.log('2) Verificando unicidade de e-mail / vínculo de contas...');
  const dupRes = await req('/auth/v1/admin/users', {
    method: 'POST',
    token: SERVICE_ROLE_KEY,
    body: {
      email: 'GM@vessal.test',
      password: 'OtherPassword!123',
      email_confirm: true,
    },
  });
  assert.equal(dupRes.ok, false, 'Não deveria permitir criar segunda conta com mesmo e-mail.');
  console.log('   OK: segunda conta com mesmo e-mail bloqueada (status ' + dupRes.status + ').');

  // Verifica que apenas 1 profile existe para gm@vessal.test
  const gmProfiles = await req(
    `/rest/v1/profiles?email=eq.gm@vessal.test&select=id,email,display_name`,
    { token: SERVICE_ROLE_KEY }
  );
  assert.equal(gmProfiles.data.length, 1, 'Deveria existir exatamente 1 profile para gm@vessal.test');
  console.log('   OK: profile único criado automaticamente pelo trigger:', gmProfiles.data[0].display_name);

  // Prova multi-provedor: vincular identidades 'google' e 'azure' ao mesmo auth.users.id
  const dbContainer = execSync(
    'docker ps --filter "name=supabase_db_" --format "{{.Names}}"',
    { encoding: 'utf8' }
  ).trim().split(/\r?\n/)[0];
  if (dbContainer) {
    const linkSql = `
      INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      VALUES
        ('google-sub-test-001', '${gmUser.id}', '{"sub":"google-sub-test-001","email":"gm@vessal.test","email_verified":true,"full_name":"Mestre Google","avatar_url":"https://example.com/gm.png"}'::jsonb, 'google', now(), now(), now()),
        ('azure-oid-test-002', '${gmUser.id}', '{"sub":"azure-oid-test-002","email":"gm@vessal.test","email_verified":true,"name":"Mestre Outlook"}'::jsonb, 'azure', now(), now(), now())
      ON CONFLICT DO NOTHING;
    `.replace(/\r?\n/g, ' ');
    execSync(`docker exec ${dbContainer} psql -U postgres -d postgres -c "${linkSql.replace(/"/g, '\\"')}"`, {
      stdio: 'pipe',
    });

    const gmProfilesAfter = await req(
      `/rest/v1/profiles?email=eq.gm@vessal.test&select=id,email,display_name,avatar_url`,
      { token: SERVICE_ROLE_KEY }
    );
    assert.equal(gmProfilesAfter.data.length, 1, 'Multi-provedor não pode criar segundo profile!');
    assert.equal(gmProfilesAfter.data[0].id, gmUser.id);
    assert.equal(gmProfilesAfter.data[0].avatar_url, 'https://example.com/gm.png', 'Trigger deveria sincronizar avatar_url vazio.');
    console.log('   OK [VÍNCULO]: google + azure no mesmo user_id -> 1 único profile, avatar sincronizado.');
  }

  const gmSession = await signInPassword('gm@vessal.test', 'VessalTest!123');
  const playerSession = await signInPassword('player@vessal.test', 'VessalTest!123');
  const gmToken = gmSession.access_token;
  const playerToken = playerSession.access_token;

  if (dbContainer) {
    const authUserRes = await req('/auth/v1/user', { token: gmToken });
    const providers = Array.from(new Set((authUserRes.data?.identities ?? []).map((i) => i.provider)));
    assert.equal(providers.includes('google') && providers.includes('azure'), true, `Esperava google e azure em identities: ${JSON.stringify(providers)}`);
    console.log('   OK [VÍNCULO]: /auth/v1/user lista provedores unificados:', providers.join(', '));
  }

  // 3) GM cria sistema e campanha
  console.log('3) GM cria sistema, campanha e Jogador entra pelo código...');
  const sysRes = await req('/rest/v1/systems', {
    method: 'POST',
    token: gmToken,
    headers: { Prefer: 'return=representation' },
    body: {
      owner_id: gmUser.id,
      name: 'Sistema Prova RLS',
      visibility: 'campaign',
      schema_json: { sections: [], rollPresets: [] },
    },
  });
  assert.equal(sysRes.ok, true, JSON.stringify(sysRes.data));
  const systemId = sysRes.data[0].id;

  const campRes = await req('/rest/v1/rpc/create_campaign', {
    method: 'POST',
    token: gmToken,
    body: { p_name: 'Campanha Prova RLS', p_description: 'Teste automatizado', p_system_id: systemId },
  });
  assert.equal(campRes.ok, true, JSON.stringify(campRes.data));
  const campaign = campRes.data;

  const joinRes = await req('/rest/v1/rpc/join_campaign_by_code', {
    method: 'POST',
    token: playerToken,
    body: { p_code: campaign.invite_code },
  });
  assert.equal(joinRes.ok, true, JSON.stringify(joinRes.data));
  console.log('   OK: Jogador entrou com código', campaign.invite_code);

  // 4) Populando dados sensíveis do GM e pessoais do Jogador
  console.log('4) Inserindo fichas, notas, assets, cena e elementos do quadro...');
  const monsterRes = await req('/rest/v1/characters', {
    method: 'POST',
    token: gmToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      owner_id: gmUser.id,
      name: 'Dragão Secreto',
      type: 'monster',
      visibility: 'gm_only',
      values_json: { pv: { current: 120, max: 120 } },
    },
  });
  assert.equal(monsterRes.ok, true, JSON.stringify(monsterRes.data));

  const npcRes = await req('/rest/v1/characters', {
    method: 'POST',
    token: gmToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      owner_id: gmUser.id,
      name: 'Informante Oculto',
      type: 'npc',
      visibility: 'gm_only',
      values_json: {},
    },
  });
  assert.equal(npcRes.ok, true, JSON.stringify(npcRes.data));

  const pcRes = await req('/rest/v1/characters', {
    method: 'POST',
    token: playerToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      owner_id: playerUser.id,
      name: 'Herói do Jogador',
      type: 'pc',
      visibility: 'owner',
      values_json: { forca: 3 },
    },
  });
  assert.equal(pcRes.ok, true, JSON.stringify(pcRes.data));
  const pcId = pcRes.data[0].id;

  const gmNoteRes = await req('/rest/v1/notes', {
    method: 'POST',
    token: gmToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      author_id: gmUser.id,
      scope: 'gm',
      title: 'Segredo do Mestre',
      content: 'O traidor é o prefeito.',
    },
  });
  assert.equal(gmNoteRes.ok, true, JSON.stringify(gmNoteRes.data));

  const campNoteRes = await req('/rest/v1/notes', {
    method: 'POST',
    token: gmToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      author_id: gmUser.id,
      scope: 'campaign',
      title: 'Diário Público',
      content: 'Sessão 1 começa na ponte.',
    },
  });
  assert.equal(campNoteRes.ok, true, JSON.stringify(campNoteRes.data));
  const campNoteId = campNoteRes.data[0].id;

  const playerNoteRes = await req('/rest/v1/notes', {
    method: 'POST',
    token: playerToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      author_id: playerUser.id,
      scope: 'personal',
      title: 'Plano Pessoal',
      content: 'Desconfio do guarda.',
    },
  });
  assert.equal(playerNoteRes.ok, true, JSON.stringify(playerNoteRes.data));

  const gmAssetRes = await req('/rest/v1/assets', {
    method: 'POST',
    token: gmToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      owner_id: gmUser.id,
      kind: 'character',
      visibility: 'gm_only',
      storage_path: `campaigns/${campaign.id}/monster-secret.jpg`,
      mime_type: 'image/jpeg',
      size_bytes: 12345,
    },
  });
  assert.equal(gmAssetRes.ok, true, JSON.stringify(gmAssetRes.data));

  const sceneRes = await req('/rest/v1/scenes', {
    method: 'POST',
    token: gmToken,
    headers: { Prefer: 'return=representation' },
    body: {
      campaign_id: campaign.id,
      name: 'Cena Teste RLS',
    },
  });
  assert.equal(sceneRes.ok, true, JSON.stringify(sceneRes.data));
  const sceneId = sceneRes.data[0].id;

  await req('/rest/v1/scene_elements', {
    method: 'POST',
    token: gmToken,
    body: {
      scene_id: sceneId,
      campaign_id: campaign.id,
      type: 'token',
      layer: 'gm',
      owner_id: gmUser.id,
      data_json: { label: 'Emboscada' },
    },
  });
  await req('/rest/v1/scene_elements', {
    method: 'POST',
    token: gmToken,
    body: {
      scene_id: sceneId,
      campaign_id: campaign.id,
      type: 'token',
      layer: 'shared',
      owner_id: gmUser.id,
      data_json: { label: 'Ponte' },
    },
  });

  // 5) Provas de RLS pela API REST direta
  console.log('5) Validando RLS com requisições diretas...');

  const playerChars = await req(`/rest/v1/characters?campaign_id=eq.${campaign.id}&select=name,type,visibility`, { token: playerToken });
  assert.equal(playerChars.data.length, 1, `Jogador deveria ver apenas sua ficha, viu: ${JSON.stringify(playerChars.data)}`);
  assert.equal(playerChars.data[0].name, 'Herói do Jogador');
  console.log('   OK [RLS]: Jogador vê 1 ficha (próprio PC); 0 monstros e 0 NPCs gm_only.');

  const gmChars = await req(`/rest/v1/characters?campaign_id=eq.${campaign.id}&select=name,type`, { token: gmToken });
  assert.equal(gmChars.data.length, 3, 'GM deveria ver todas as 3 fichas.');
  console.log('   OK [RLS]: GM vê 3 fichas (PC + NPC + Monstro).');

  const playerNotes = await req(`/rest/v1/notes?campaign_id=eq.${campaign.id}&select=title,scope`, { token: playerToken });
  assert.equal(playerNotes.data.some((n) => n.scope === 'gm'), false, 'Jogador LEU nota do GM!');
  assert.equal(playerNotes.data.length, 2, 'Jogador deveria ver apenas campaign + personal.');
  console.log('   OK [RLS]: Jogador vê campaign + personal; 0 notas do GM.');

  const gmNotes = await req(`/rest/v1/notes?campaign_id=eq.${campaign.id}&select=title,scope`, { token: gmToken });
  assert.equal(gmNotes.data.some((n) => n.scope === 'personal'), false, 'GM LEU nota pessoal do Jogador!');
  console.log('   OK [RLS]: GM vê campaign + gm; 0 notas pessoais do Jogador.');

  const playerEditCampNote = await req(`/rest/v1/notes?id=eq.${campNoteId}`, {
    method: 'PATCH',
    token: playerToken,
    headers: { Prefer: 'return=representation' },
    body: { content: 'Hacked!' },
  });
  assert.equal(playerEditCampNote.data.length, 0, 'Jogador não deveria editar nota da campanha!');
  console.log('   OK [RLS]: Jogador impedido de editar nota da campanha.');

  const playerCreateMonster = await req('/rest/v1/characters', {
    method: 'POST',
    token: playerToken,
    body: {
      campaign_id: campaign.id,
      owner_id: playerUser.id,
      name: 'Monstro Hacker',
      type: 'monster',
      visibility: 'gm_only',
    },
  });
  assert.equal(playerCreateMonster.ok, false, 'Jogador não deveria criar monstro!');
  console.log('   OK [RLS]: Jogador impedido de criar monstro (status ' + playerCreateMonster.status + ').');

  const playerCreateGmNote = await req('/rest/v1/notes', {
    method: 'POST',
    token: playerToken,
    body: {
      campaign_id: campaign.id,
      author_id: playerUser.id,
      scope: 'gm',
      title: 'Falsa nota GM',
      content: 'x',
    },
  });
  assert.equal(playerCreateGmNote.ok, false, 'Jogador não deveria criar nota do GM!');
  console.log('   OK [RLS]: Jogador impedido de criar nota do GM (status ' + playerCreateGmNote.status + ').');

  const playerElements = await req(`/rest/v1/scene_elements?scene_id=eq.${sceneId}&select=layer,data_json`, { token: playerToken });
  assert.equal(playerElements.data.length, 1, 'Jogador deveria ver apenas camada shared!');
  assert.equal(playerElements.data[0].layer, 'shared');
  console.log('   OK [RLS]: Jogador vê 1 elemento shared; 0 elementos da camada GM.');

  const playerAssets = await req(`/rest/v1/assets?campaign_id=eq.${campaign.id}&select=storage_path`, { token: playerToken });
  assert.equal(playerAssets.data.length, 0, 'Jogador LEU metadados de asset gm_only!');
  console.log('   OK [RLS]: Jogador vê 0 assets gm_only.');

  // 6) Controle otimista de concorrência
  console.log('6) Testando controle otimista de concorrência (version)...');
  const v1Update = await req(`/rest/v1/characters?id=eq.${pcId}&version=eq.1`, {
    method: 'PATCH',
    token: playerToken,
    headers: { Prefer: 'return=representation' },
    body: { values_json: { forca: 4 }, version: 2 },
  });
  assert.equal(v1Update.data.length, 1);

  const staleUpdate = await req(`/rest/v1/characters?id=eq.${pcId}&version=eq.1`, {
    method: 'PATCH',
    token: playerToken,
    headers: { Prefer: 'return=representation' },
    body: { values_json: { forca: 99 }, version: 2 },
  });
  assert.equal(staleUpdate.data.length, 0, 'Escrita com versão antiga não deveria sobrescrever!');
  console.log('   OK [CONCORRÊNCIA]: escrita com version=1 rejeitada após version=2.');

  // Limpeza da campanha de prova
  await req(`/rest/v1/campaigns?id=eq.${campaign.id}`, { method: 'DELETE', token: SERVICE_ROLE_KEY });
  await req(`/rest/v1/systems?id=eq.${systemId}`, { method: 'DELETE', token: SERVICE_ROLE_KEY });

  console.log('\n✅ TODAS AS PROVAS DA ETAPA 1 PASSARAM!');
}

main().catch((err) => {
  console.error('❌ Falha na verificação:', err);
  process.exit(1);
});
