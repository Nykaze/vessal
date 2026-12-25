/**
 * Prova Realtime de portas, conflito otimista de movimento simultâneo e colisão (Bloco 5)
 * diretamente contra o Supabase do home lab via HTTPS/WSS.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { resolveTokenMovement } from '../src/engine/movement.ts';
import { wallToSegment } from '../src/engine/visibility.ts';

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
print(json.dumps({"api": API, "anon": ANON, "gmId": gm['id'], "plId": pl['id'], "gmTok": sign(gm['id'], 'gm@vessal.test'), "plTok": sign(pl['id'], 'player@vessal.test')}))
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

const cleanup = { wallIds: [], elIds: [] };

async function optimisticMove(client, elId, expectedVersion, x, y) {
  const { data, error } = await client
    .from('scene_elements')
    .update({ x, y, version: expectedVersion + 1 })
    .eq('id', elId)
    .eq('version', expectedVersion)
    .select('*');
  if (error) throw error;
  if (!data || data.length === 0) {
    const { data: fresh } = await client.from('scene_elements').select('*').eq('id', elId).single();
    return { conflict: true, row: fresh };
  }
  return { conflict: false, row: data[0] };
}

async function main() {
  player.realtime.setAuth(creds.plTok);

  const { data: camp } = await gm
    .from('campaigns')
    .select('id, active_scene_id')
    .eq('name', 'Vice & Ruas — Home Lab')
    .single();
  const sceneId = camp.active_scene_id;

  // Cria porta fechada
  const { data: door } = await gm
    .from('scene_walls')
    .insert({
      scene_id: sceneId,
      campaign_id: camp.id,
      x1: 500, y1: 150, x2: 500, y2: 230,
      wall_type: 'door',
      door_state: 'closed',
      blocks_vision: true, blocks_light: true, blocks_movement: true,
    })
    .select('*')
    .single();
  cleanup.wallIds.push(door.id);

  // 1. Valida colisão com porta fechada
  const closedMove = resolveTokenMovement(
    { x: 460, y: 190 },
    { x: 540, y: 190 },
    [wallToSegment(door)],
    { restrictThroughWalls: true, tokenRadius: 24 }
  );
  assert.equal(closedMove.allowed, false, 'Token não deve atravessar porta fechada');
  assert.ok(closedMove.position.x < 500);

  // 2. Assina scene_walls_player via WSS antes do GM abrir a porta
  let receivedWall = null;
  let receivedGmWall = null;
  const wallCh = player
    .channel(`proof-walls-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'scene_walls_player', filter: `scene_id=eq.${sceneId}` },
      (payload) => {
        console.log('[DIAG pl_mirror]', payload.eventType, payload.new?.id, payload.new?.door_state);
        if (payload.eventType === 'UPDATE' && payload.new?.id === door.id) receivedWall = payload.new;
      }
    );
  const wallChNoFilter = player
    .channel(`proof-walls-nf-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'scene_walls_player' },
      (payload) => {
        console.log('[DIAG pl_mirror_nf]', payload.eventType, payload.new?.id, payload.new?.door_state);
      }
    );
  gm.realtime.setAuth(creds.gmTok);
  const gmWallCh = gm
    .channel(`proof-gm-walls-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'scene_walls' },
      (payload) => {
        console.log('[DIAG gm_walls]', payload.eventType, payload.new?.id, payload.new?.door_state);
        if (payload.eventType === 'UPDATE' && payload.new?.id === door.id) receivedGmWall = payload.new;
      }
    );

  await Promise.all(
    [wallCh, wallChNoFilter, gmWallCh].map(
      (ch) =>
        new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error(`Timeout assinando ${ch.topic}`)), 15000);
          ch.subscribe((status, err) => {
            console.log(`[SUB] ${ch.topic} -> ${status}`, err ?? '');
            if (status === 'SUBSCRIBED') {
              clearTimeout(t);
              resolve();
            }
          });
        })
    )
  );

  // Espera 500ms para garantir registro da assinatura no Realtime
  await new Promise((r) => setTimeout(r, 500));

  const { error: upErr } = await gm
    .from('scene_walls')
    .update({
      door_state: 'open',
      blocks_vision: false, blocks_light: false, blocks_movement: false,
      version: door.version + 1,
    })
    .eq('id', door.id);
  assert.ifError(upErr);

  const deadline = Date.now() + 6000;
  while ((!receivedWall || !receivedGmWall) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
  }
  await player.removeChannel(wallCh);
  await player.removeChannel(wallChNoFilter);
  await gm.removeChannel(gmWallCh);

  assert.ok(receivedWall, 'Jogador NÃO recebeu UPDATE de abertura da porta via Realtime WSS!');
  assert.equal(receivedWall.door_state, 'open');
  assert.equal(receivedWall.blocks_vision, false);
  assert.equal(receivedWall.blocks_light, false);
  assert.equal(receivedWall.blocks_movement, false);

  // Agora token atravessa a porta aberta!
  const openMove = resolveTokenMovement(
    { x: 460, y: 190 },
    { x: 540, y: 190 },
    [wallToSegment(receivedWall)],
    { restrictThroughWalls: true, tokenRadius: 24 }
  );
  assert.equal(openMove.allowed, true, 'Token deve atravessar porta aberta');
  console.log('OK [1] Porta aberta pelo GM chegou via Realtime WSS e liberou visão/movimento do jogador.');

  // 3. Conflito simultâneo: GM e Jogador movem o mesmo token com expectedVersion = 1
  const { data: tok } = await player
    .from('scene_elements')
    .insert({
      scene_id: sceneId,
      campaign_id: camp.id,
      type: 'token',
      layer: 'shared',
      owner_id: creds.plId,
      x: 100, y: 100, width: 64, height: 64,
      data_json: { label: 'CONFLICT_TEST_TOK' },
    })
    .select('*')
    .single();
  cleanup.elIds.push(tok.id);

  const [rGm, rPl] = await Promise.all([
    optimisticMove(gm, tok.id, tok.version, 250, 260),
    optimisticMove(player, tok.id, tok.version, 400, 120),
  ]);

  const winners = [rGm, rPl].filter((r) => !r.conflict);
  const losers = [rGm, rPl].filter((r) => r.conflict);
  assert.equal(winners.length, 1, `Esperava exatamente 1 vencedor, recebeu ${winners.length}`);
  assert.equal(losers.length, 1, `Esperava exatamente 1 conflito reconciliado, recebeu ${losers.length}`);
  assert.equal(Number(losers[0].row.x), Number(winners[0].row.x));
  assert.equal(Number(losers[0].row.y), Number(winners[0].row.y));
  assert.equal(losers[0].row.version, tok.version + 1);

  const { count } = await gm
    .from('scene_elements')
    .select('id', { count: 'exact', head: true })
    .eq('id', tok.id);
  assert.equal(count, 1, 'Não pode haver duplicação de token');
  console.log(`OK [2] Conflito simultâneo resolvido: 1 vencedor, 1 reconciliado para (${winners[0].row.x}, ${winners[0].row.y}), v=${winners[0].row.version}, 0 duplicatas.`);

  console.log('BLOCO 5 VALIDADO 100%!');
}

main()
  .catch((err) => {
    console.error('FALHA BLOCO 5:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (cleanup.wallIds.length) await gm.from('scene_walls').delete().in('id', cleanup.wallIds);
    if (cleanup.elIds.length) await gm.from('scene_elements').delete().in('id', cleanup.elIds);
    process.exit(process.exitCode || 0);
  });
