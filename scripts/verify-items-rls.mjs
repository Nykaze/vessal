/**
 * Prova de RLS da aba de Itens (Bloco 2) diretamente contra a API HTTPS do home lab.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const sshKey = join(homedir(), '.ssh', 'id_ed25519_taverna');
const remotePy = `
import base64, hashlib, hmac, json, time, urllib.request
env = {}
for line in open('/home/umbrel/vessal-supabase/.env'):
    line = line.strip()
    if '=' in line and not line.startswith('#'):
        k, v = line.split('=', 1); env[k] = v
API, ANON, SVC, SEC = env['API_EXTERNAL_URL'], env['ANON_KEY'], env['SERVICE_ROLE_KEY'], env['JWT_SECRET'].encode()
def sign(uid, email):
    b64u = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=').decode()
    now = int(time.time())
    h = b64u(json.dumps({'alg':'HS256','typ':'JWT'}, separators=(',',':')).encode())
    p = b64u(json.dumps({'sub':uid,'email':email,'role':'authenticated','aud':'authenticated','iat':now,'exp':now+600}, separators=(',',':')).encode())
    s = b64u(hmac.new(SEC, f'{h}.{p}'.encode(), hashlib.sha256).digest())
    return f'{h}.{p}.{s}'
r = urllib.request.Request(f"{API}/auth/v1/admin/users?page=1&per_page=100", headers={"apikey": ANON, "Authorization": f"Bearer {SVC}"})
users = json.loads(urllib.request.urlopen(r, timeout=15).read().decode()).get('users', [])
gm = next(u for u in users if (u.get('email') or '').lower() == 'gm@vessal.test')
pl = next(u for u in users if (u.get('email') or '').lower() == 'player@vessal.test')
print(json.dumps({"api": API, "anon": ANON, "gmId": gm['id'], "plId": pl['id'], "gmTok": sign(gm['id'], 'gm@vessal.test'), "plTok": sign(pl['id'], 'player@vessal.test')}))
`;

const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
const creds = JSON.parse(
  execFileSync('ssh', ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
);

const gm = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.gmTok}` } },
});
const player = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.plTok}` } },
});

const cleanup = { itemIds: [], elIds: [], charIds: [] };

async function main() {
  const { data: camp } = await gm
    .from('campaigns')
    .select('id, active_scene_id')
    .eq('name', 'Vice & Ruas — Home Lab')
    .single();

  // Ficha do jogador para testar transferência
  const { data: plChar } = await player
    .from('characters')
    .insert({ campaign_id: camp.id, owner_id: creds.plId, name: 'ITEM_RLS_CHAR', type: 'pc', visibility: 'campaign' })
    .select('id')
    .single();
  cleanup.charIds.push(plChar.id);

  // 1. GM cria item público, item só mestre e item owner
  const { data: pubItem, error: e1 } = await gm
    .from('campaign_items')
    .insert({ campaign_id: camp.id, created_by: creds.gmId, name: 'RLS_PUB_ITEM', category: '0', quantity: 1, weight: 1, visibility: 'campaign' })
    .select('*').single();
  assert.ifError(e1);
  cleanup.itemIds.push(pubItem.id);

  const { data: gmItem, error: e2 } = await gm
    .from('campaign_items')
    .insert({ campaign_id: camp.id, created_by: creds.gmId, name: 'RLS_GM_SECRET_ITEM', category: 'IV', quantity: 1, weight: 2, visibility: 'gm_only' })
    .select('*').single();
  assert.ifError(e2);
  cleanup.itemIds.push(gmItem.id);
  console.log('OK [1] GM criou item público e item exclusivo do mestre.');

  // 2. Jogador lê campaign_items -> vê público, 0 gm_only
  const { data: plSeen } = await player.from('campaign_items').select('id, visibility').in('id', [pubItem.id, gmItem.id]);
  assert.equal(plSeen.some((i) => i.id === pubItem.id), true);
  assert.equal(plSeen.some((i) => i.id === gmItem.id), false, 'Jogador NÃO pode ler item gm_only!');
  console.log('OK [2] RLS SELECT: jogador leu item público e 0 itens gm_only.');

  // 3. Jogador tenta criar item gm_only -> bloqueado
  const badIns = await player.from('campaign_items').insert({
    campaign_id: camp.id, created_by: creds.plId, name: 'BAD_GM_ITEM', visibility: 'gm_only',
  });
  assert.ok(badIns.error, 'Jogador NÃO deve criar item gm_only!');
  console.log('OK [3] RLS INSERT: bloqueou criação de item gm_only pelo jogador.');

  // 4. Jogador cria e edita seu próprio item owner; não edita/apaga item do GM
  const { data: plItem, error: e3 } = await player
    .from('campaign_items')
    .insert({ campaign_id: camp.id, created_by: creds.plId, owner_character_id: plChar.id, name: 'RLS_PL_ITEM', visibility: 'owner', quantity: 1, weight: 1 })
    .select('*').single();
  assert.ifError(e3);
  cleanup.itemIds.push(plItem.id);

  const { error: updOwnErr } = await player.from('campaign_items').update({ quantity: 3 }).eq('id', plItem.id);
  assert.ifError(updOwnErr);

  const { data: hackUpd } = await player.from('campaign_items').update({ name: 'HACKED' }).eq('id', pubItem.id).select('id');
  assert.equal((hackUpd ?? []).length, 0, 'Jogador NÃO pode editar item do GM!');
  const { data: hackDel } = await player.from('campaign_items').delete().eq('id', pubItem.id).select('id');
  assert.equal((hackDel ?? []).length, 0, 'Jogador NÃO pode apagar item do GM!');
  console.log('OK [4] RLS UPDATE/DELETE: jogador editou próprio item e foi bloqueado no item do GM.');

  // 5. Transferência via RPC grava auditoria
  const { data: transferred, error: trErr } = await gm.rpc('transfer_campaign_item', {
    p_item_id: pubItem.id,
    p_to_character_id: plChar.id,
  });
  assert.ifError(trErr);
  assert.equal(transferred.owner_character_id, plChar.id);
  assert.equal(transferred.last_transferred_by, creds.gmId);
  assert.ok(transferred.last_transferred_by_name);
  assert.equal(transferred.transfer_log_json.length, 1);
  console.log(`OK [5] Transferência auditada (por "${transferred.last_transferred_by_name}").`);

  // 6. Token de item gm_only fica na layer='gm' e é invisível para jogador
  const { data: gmTok } = await gm.from('scene_elements').insert({
    scene_id: camp.active_scene_id, campaign_id: camp.id, type: 'token', layer: 'gm', owner_id: creds.gmId, x: 100, y: 100, data_json: { label: gmItem.name, itemId: gmItem.id },
  }).select('id').single();
  const { data: pubTok } = await gm.from('scene_elements').insert({
    scene_id: camp.active_scene_id, campaign_id: camp.id, type: 'token', layer: 'shared', owner_id: creds.gmId, x: 160, y: 100, data_json: { label: pubItem.name, itemId: pubItem.id },
  }).select('id').single();
  cleanup.elIds.push(gmTok.id, pubTok.id);

  const { data: plToks } = await player.from('scene_elements').select('id').in('id', [gmTok.id, pubTok.id]);
  assert.equal(plToks.some((t) => t.id === pubTok.id), true);
  assert.equal(plToks.some((t) => t.id === gmTok.id), false, 'Token de item gm_only NÃO pode ser lido pelo jogador!');
  console.log('OK [6] Token de item respeita visibilidade (gm_only oculto ao jogador).');

  console.log('BLOCO 2 — RLS DE ITENS VALIDADO 100%!');
}

main()
  .catch((err) => {
    console.error('FALHA BLOCO 2:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (cleanup.elIds.length) await gm.from('scene_elements').delete().in('id', cleanup.elIds);
    if (cleanup.itemIds.length) await gm.from('campaign_items').delete().in('id', cleanup.itemIds);
    if (cleanup.charIds.length) await gm.from('characters').delete().in('id', cleanup.charIds);
  });
