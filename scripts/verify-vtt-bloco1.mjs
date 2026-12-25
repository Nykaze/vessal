/**
 * Prova completa de RLS e modelo de dados do Bloco 1 diretamente contra a API HTTPS
 * do Supabase no home lab (GM + Jogador + Anon/Telão).
 * NÃO exibe chaves nem tokens.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const sshKey = join(homedir(), '.ssh', 'id_ed25519_taverna');

const remotePy = `
import base64, hashlib, hmac, json, time, urllib.request
env = {}
for line in open('/home/umbrel/vessal-supabase/.env'):
    line = line.strip()
    if '=' in line and not line.startswith('#'):
        k, v = line.split('=', 1)
        env[k] = v
API = env['API_EXTERNAL_URL']
ANON = env['ANON_KEY']
SVC = env['SERVICE_ROLE_KEY']
SEC = env['JWT_SECRET'].encode()
def sign(uid, email):
    def b64u(b): return base64.urlsafe_b64encode(b).rstrip(b'=').decode()
    now = int(time.time())
    h = b64u(json.dumps({'alg':'HS256','typ':'JWT'}, separators=(',',':')).encode())
    p = b64u(json.dumps({'sub':uid,'email':email,'role':'authenticated','aud':'authenticated','iat':now,'exp':now+600}, separators=(',',':')).encode())
    s = b64u(hmac.new(SEC, f'{h}.{p}'.encode(), hashlib.sha256).digest())
    return f'{h}.{p}.{s}'
r = urllib.request.Request(f"{API}/auth/v1/admin/users?page=1&per_page=100", headers={"apikey": ANON, "Authorization": f"Bearer {SVC}"})
users = json.loads(urllib.request.urlopen(r, timeout=15).read().decode()).get('users', [])
gm = next(u for u in users if (u.get('email') or '').lower() == 'gm@vessal.test')
pl = next(u for u in users if (u.get('email') or '').lower() == 'player@vessal.test')
print(json.dumps({
    "api": API,
    "anon": ANON,
    "gmId": gm['id'],
    "plId": pl['id'],
    "gmTok": sign(gm['id'], 'gm@vessal.test'),
    "plTok": sign(pl['id'], 'player@vessal.test'),
}))
`;

const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
const creds = JSON.parse(
  execFileSync(
    'ssh',
    ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  ).trim()
);

const gm = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.gmTok}` } },
});
const player = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.plTok}` } },
});
const anon = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cleanup = {
  wallIds: [],
  elementIds: [],
  fogIds: [],
  displayIds: [],
  gmNoteIds: [],
  gmInitIds: [],
  gmRollIds: [],
  pubRollIds: [],
};

async function main() {
  // 1. Verificar campanha e cena existente com novos defaults
  const { data: camp, error: cErr } = await gm
    .from('campaigns')
    .select('id, name, display_code, active_scene_id')
    .eq('name', 'Vice & Ruas — Home Lab')
    .single();
  assert.ifError(cErr);
  assert.ok(camp.display_code && camp.display_code.length === 6, 'display_code deve ter 6 caracteres');
  assert.ok(camp.active_scene_id, 'Cena ativa não encontrada');

  const { data: scene, error: sErr } = await gm
    .from('scenes')
    .select('*')
    .eq('id', camp.active_scene_id)
    .single();
  assert.ifError(sErr);
  assert.equal(scene.grid_type, 'square');
  assert.equal(Number(scene.ambient_darkness), 0);
  assert.equal(scene.fog_enabled, true);
  assert.equal(scene.restrict_movement_through_walls, true);
  console.log(`OK [1] Cena existente preservada com defaults VTT (display_code gerado).`);

  // 2. GM cria parede, porta, janela, porta secreta e terreno + elementos
  const wallsToCreate = [
    { wall_type: 'wall', door_state: 'closed', x1: 100, y1: 100, x2: 300, y2: 100, blocks_vision: true, blocks_light: true, blocks_movement: true },
    { wall_type: 'door', door_state: 'closed', x1: 300, y1: 100, x2: 364, y2: 100, blocks_vision: true, blocks_light: true, blocks_movement: true },
    { wall_type: 'window', door_state: 'closed', x1: 364, y1: 100, x2: 460, y2: 100, blocks_vision: false, blocks_light: false, blocks_movement: true },
    { wall_type: 'secret_door', door_state: 'secret', x1: 100, y1: 100, x2: 100, y2: 200, blocks_vision: true, blocks_light: true, blocks_movement: true },
    { wall_type: 'terrain', door_state: 'closed', x1: 200, y1: 200, x2: 280, y2: 200, blocks_vision: false, blocks_light: false, blocks_movement: true },
  ];

  const { data: createdWalls, error: wErr } = await gm
    .from('scene_walls')
    .insert(wallsToCreate.map((w) => ({ ...w, scene_id: scene.id, campaign_id: camp.id })))
    .select('*');
  assert.ifError(wErr);
  assert.equal(createdWalls.length, 5);
  cleanup.wallIds.push(...createdWalls.map((w) => w.id));
  const secretWall = createdWalls.find((w) => w.wall_type === 'secret_door');
  const doorWall = createdWalls.find((w) => w.wall_type === 'door');

  const { data: elShared, error: e1Err } = await gm
    .from('scene_elements')
    .insert({
      scene_id: scene.id,
      campaign_id: camp.id,
      type: 'token',
      layer: 'shared',
      owner_id: creds.gmId,
      x: 160,
      y: 160,
      width: 64,
      height: 64,
      data_json: { label: 'VTT_SHARED_PC', vision: { enabled: true, rangeCells: 8, darkvisionCells: 4 } },
    })
    .select('id')
    .single();
  assert.ifError(e1Err);
  cleanup.elementIds.push(elShared.id);

  const { data: elGm, error: e2Err } = await gm
    .from('scene_elements')
    .insert({
      scene_id: scene.id,
      campaign_id: camp.id,
      type: 'token',
      layer: 'gm',
      owner_id: creds.gmId,
      x: 240,
      y: 160,
      width: 64,
      height: 64,
      data_json: { label: 'VTT_HIDDEN_MONSTER' },
    })
    .select('id')
    .single();
  assert.ifError(e2Err);
  cleanup.elementIds.push(elGm.id);

  const { data: elLight, error: e3Err } = await gm
    .from('scene_elements')
    .insert({
      scene_id: scene.id,
      campaign_id: camp.id,
      type: 'light',
      layer: 'shared',
      owner_id: creds.gmId,
      x: 180,
      y: 180,
      width: 24,
      height: 24,
      data_json: { label: 'VTT_TORCH', brightCells: 4, dimCells: 8, color: '#F5B54D', intensity: 0.9, flicker: false },
    })
    .select('id')
    .single();
  assert.ifError(e3Err);
  cleanup.elementIds.push(elLight.id);

  // Nota privada GM, iniciativa secreta, rolagem secreta e rolagem pública para testar Telão
  const { data: gmInit } = await gm
    .from('initiative_entries')
    .insert({ campaign_id: camp.id, label: 'GM_SECRET_INIT', initiative_value: 99, gm_only: true })
    .select('id')
    .single();
  if (gmInit) cleanup.gmInitIds.push(gmInit.id);

  const { data: gmRoll } = await gm
    .from('dice_rolls')
    .insert({
      campaign_id: camp.id,
      user_id: creds.gmId,
      expression: '1d20',
      resolved_expression: '1d20',
      rolls_json: [{ term: '1d20', sides: 20, kept: [20], dropped: [], subtotal: 20 }],
      total: 20,
      gm_only: true,
      character_name: 'GM_SECRET_ROLL',
    })
    .select('id')
    .single();
  if (gmRoll) cleanup.gmRollIds.push(gmRoll.id);

  const { data: pubRoll } = await gm
    .from('dice_rolls')
    .insert({
      campaign_id: camp.id,
      user_id: creds.gmId,
      expression: '2d6',
      resolved_expression: '2d6',
      rolls_json: [{ term: '2d6', sides: 6, kept: [4, 5], dropped: [], subtotal: 9 }],
      total: 9,
      gm_only: false,
      character_name: 'VTT_PUB_ROLL',
    })
    .select('id')
    .single();
  if (pubRoll) cleanup.pubRollIds.push(pubRoll.id);

  console.log('OK [2] GM criou paredes (incl. porta secreta), token, luz, monstro oculto e rolagens.');

  // 3. Jogador lê scene_walls -> 0 linhas
  const { data: pRawWalls, error: prwErr } = await player
    .from('scene_walls')
    .select('*')
    .eq('scene_id', scene.id);
  assert.ifError(prwErr);
  assert.equal(pRawWalls.length, 0, 'Jogador NÃO pode ler scene_walls!');
  console.log('OK [3] RLS: jogador leu 0 linhas em scene_walls.');

  // 4. Jogador lê scene_walls_player -> porta secreta mascarada como 'wall'
  const { data: pWalls, error: pwErr } = await player
    .from('scene_walls_player')
    .select('*')
    .eq('scene_id', scene.id)
    .in('id', cleanup.wallIds);
  assert.ifError(pwErr);
  assert.equal(pWalls.length, 5);
  const maskedSecret = pWalls.find((w) => w.id === secretWall.id);
  assert.equal(maskedSecret.wall_type, 'wall', 'Porta secreta deve aparecer como parede para jogador!');
  assert.equal(maskedSecret.door_state, 'closed');
  assert.equal(maskedSecret.blocks_vision, true);
  assert.equal(maskedSecret.blocks_light, true);
  assert.equal(maskedSecret.blocks_movement, true);
  console.log('OK [4] RLS + trigger: porta secreta mascarada como parede comum em scene_walls_player.');

  // 5. Jogador lê scene_elements -> vê token shared e luz, NUNCA monstro gm
  const { data: pEls, error: peErr } = await player
    .from('scene_elements')
    .select('id, type, layer')
    .eq('scene_id', scene.id)
    .in('id', cleanup.elementIds);
  assert.ifError(peErr);
  assert.equal(pEls.some((e) => e.id === elShared.id), true);
  assert.equal(pEls.some((e) => e.id === elLight.id), true);
  assert.equal(pEls.some((e) => e.id === elGm.id), false, 'Jogador NÃO pode ler monstro layer=gm!');
  console.log('OK [5] RLS: jogador recebeu token shared + luz e 0 monstros da camada GM.');

  // 6. Jogador tenta INSERT proibido
  const insWall = await player.from('scene_walls').insert({ scene_id: scene.id, campaign_id: camp.id, x1: 0, y1: 0, x2: 50, y2: 50 });
  assert.ok(insWall.error, 'Jogador NÃO deve inserir em scene_walls');
  const insMirror = await player.from('scene_walls_player').insert({ id: crypto.randomUUID(), scene_id: scene.id, campaign_id: camp.id, x1: 0, y1: 0, x2: 50, y2: 50, wall_type: 'wall', door_state: 'closed', blocks_vision: true, blocks_light: true, blocks_movement: true, version: 1 });
  assert.ok(insMirror.error, 'Jogador NÃO deve inserir em scene_walls_player');
  const insLight = await player.from('scene_elements').insert({ scene_id: scene.id, campaign_id: camp.id, type: 'light', layer: 'shared', owner_id: creds.plId, x: 10, y: 10 });
  assert.ok(insLight.error, 'Jogador NÃO deve inserir fonte de luz solta');
  console.log('OK [6] RLS: bloqueou INSERT do jogador em scene_walls, scene_walls_player e type=light.');

  // 7. GM abre porta e porta secreta -> espelho reflete imediatamente
  await gm.from('scene_walls').update({ door_state: 'open', blocks_vision: false, blocks_light: false, blocks_movement: false, version: 2 }).eq('id', secretWall.id);
  await gm.from('scene_walls').update({ door_state: 'open', blocks_vision: false, blocks_light: false, blocks_movement: false, version: 2 }).eq('id', doorWall.id);

  const { data: pSecretOpen } = await player
    .from('scene_walls_player')
    .select('wall_type, door_state, blocks_vision, blocks_light, blocks_movement')
    .eq('id', secretWall.id)
    .single();
  assert.equal(pSecretOpen.door_state, 'open');
  assert.equal(pSecretOpen.blocks_vision, false);
  assert.equal(pSecretOpen.blocks_light, false);
  assert.equal(pSecretOpen.blocks_movement, false);
  console.log('OK [7] Porta secreta aberta pelo GM refletiu imediatamente em scene_walls_player.');

  // 8. Telão (anon) antes da aprovação não recebe NENHUM dado
  const rawDeviceToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawDeviceToken).digest('hex');

  const { data: pairRes, error: pairErr } = await anon.rpc('request_display_pairing', {
    p_display_code: camp.display_code,
    p_device_token_hash: tokenHash,
    p_device_label: 'Telão Teste Bloco 1',
  });
  assert.ifError(pairErr);
  assert.equal(pairRes.status, 'pending');
  cleanup.displayIds.push(pairRes.display_id);

  const { data: snapPending, error: spErr } = await anon.rpc('get_display_snapshot', {
    p_display_id: pairRes.display_id,
    p_device_token_hash: tokenHash,
  });
  assert.ifError(spErr);
  assert.equal(snapPending.authorized, false);
  assert.equal(snapPending.status, 'pending');
  assert.equal(snapPending.scene, undefined);
  assert.equal(snapPending.elements, undefined);
  console.log('OK [8] Telão sem aprovação recebeu authorized=false e 0 dados da cena.');

  // 9. GM aprova -> telão recebe apenas dados compartilhados
  const { error: appErr } = await gm.rpc('approve_table_display', { p_display_id: pairRes.display_id });
  assert.ifError(appErr);

  const { data: snapOk, error: soErr } = await anon.rpc('get_display_snapshot', {
    p_display_id: pairRes.display_id,
    p_device_token_hash: tokenHash,
  });
  assert.ifError(soErr);
  assert.equal(snapOk.authorized, true);
  assert.equal(snapOk.status, 'approved');
  assert.ok(snapOk.scene?.id === scene.id);
  assert.equal(snapOk.elements.some((e) => e.id === elShared.id), true);
  assert.equal(snapOk.elements.some((e) => e.id === elGm.id), false, 'Telão NÃO pode receber monstro GM!');
  assert.equal(snapOk.initiative.some((i) => i.label === 'GM_SECRET_INIT'), false, 'Telão NÃO pode receber iniciativa secreta!');
  assert.equal(snapOk.recent_public_rolls.some((r) => r.character_name === 'GM_SECRET_ROLL'), false, 'Telão NÃO pode receber rolagem secreta!');
  assert.equal(snapOk.recent_public_rolls.some((r) => r.character_name === 'VTT_PUB_ROLL'), true);
  console.log('OK [9] Telão aprovado recebeu cena sanitizada (0 GM, 0 iniciativa secreta, 0 rolagem secreta).');

  // 10. GM revoga -> telão perde acesso na hora
  const { error: revErr } = await gm.rpc('revoke_table_display', { p_display_id: pairRes.display_id });
  assert.ifError(revErr);

  const { data: snapRev } = await anon.rpc('get_display_snapshot', {
    p_display_id: pairRes.display_id,
    p_device_token_hash: tokenHash,
  });
  assert.equal(snapRev.authorized, false);
  assert.equal(snapRev.status, 'revoked');
  assert.equal(snapRev.elements, undefined);
  console.log('OK [10] Telão revogado perdeu acesso imediatamente.');

  console.log('BLOCO 1 VALIDADO 100%!');
}

main()
  .catch((err) => {
    console.error('FALHA BLOCO 1:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (cleanup.wallIds.length) await gm.from('scene_walls').delete().in('id', cleanup.wallIds);
    if (cleanup.elementIds.length) await gm.from('scene_elements').delete().in('id', cleanup.elementIds);
    if (cleanup.displayIds.length) await gm.from('table_displays').delete().in('id', cleanup.displayIds);
    if (cleanup.gmInitIds.length) await gm.from('initiative_entries').delete().in('id', cleanup.gmInitIds);
    if (cleanup.gmRollIds.length) await gm.from('dice_rolls').delete().in('id', cleanup.gmRollIds);
    if (cleanup.pubRollIds.length) await gm.from('dice_rolls').delete().in('id', cleanup.pubRollIds);
    process.exit(process.exitCode || 0);
  });
