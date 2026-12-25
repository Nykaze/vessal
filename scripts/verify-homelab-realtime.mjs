/**
 * Prova Realtime WebSocket entre 2 usuários (GM e Jogador) contra o Supabase do home lab
 * usando o endereço público HTTPS/WSS (https://taverna-do-mestre.rove-draco.ts.net:8443).
 * NÃO exibe chaves nem tokens.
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
print(json.dumps({"api": API, "anon": ANON, "gmId": gm['id'], "gmTok": sign(gm['id'], 'gm@vessal.test'), "plTok": sign(pl['id'], 'player@vessal.test')}))
`;

const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
const creds = JSON.parse(
  execFileSync('ssh', ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
);

const gmClient = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.gmTok}` } },
});
const plClient = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.plTok}` } },
});

async function main() {
  plClient.realtime.setAuth(creds.plTok);

  const { data: camp } = await gmClient
    .from('campaigns')
    .select('id, active_scene_id')
    .eq('name', 'Vice & Ruas — Home Lab')
    .single();
  assert.ok(camp?.active_scene_id, 'Cena ativa não encontrada');

  const received = [];
  const channel = plClient
    .channel(`proof-rt-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'scene_elements', filter: `scene_id=eq.${camp.active_scene_id}` },
      (payload) => received.push(payload.new)
    );

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Timeout assinando Realtime WSS')), 15000);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(t);
        resolve();
      }
    });
  });
  console.log('OK [REALTIME WSS]: Jogador inscrito em scene_elements via WSS público.');

  const { data: sharedEl } = await gmClient
    .from('scene_elements')
    .insert({
      scene_id: camp.active_scene_id,
      campaign_id: camp.id,
      type: 'token',
      layer: 'shared',
      owner_id: creds.gmId,
      x: 320,
      y: 320,
      data_json: { label: 'RT_SHARED_PROOF', color: '#4FA997' },
    })
    .select('id')
    .single();

  const { data: gmEl } = await gmClient
    .from('scene_elements')
    .insert({
      scene_id: camp.active_scene_id,
      campaign_id: camp.id,
      type: 'token',
      layer: 'gm',
      owner_id: creds.gmId,
      x: 420,
      y: 320,
      data_json: { label: 'RT_GM_SECRET', color: '#B83B3B' },
    })
    .select('id')
    .single();

  await new Promise((r) => setTimeout(r, 3500));

  await gmClient.from('scene_elements').delete().in('id', [sharedEl.id, gmEl.id]);
  await plClient.removeChannel(channel);

  const sawShared = received.some((e) => e.id === sharedEl.id);
  const sawGm = received.some((e) => e.id === gmEl.id);
  assert.equal(sawShared, true, `Jogador deveria receber token shared via Realtime! Recebeu: ${JSON.stringify(received)}`);
  assert.equal(sawGm, false, 'Jogador RECEBEU token da camada GM via Realtime!');

  console.log('OK [REALTIME SYNC]: Jogador recebeu token shared em tempo real.');
  console.log('OK [REALTIME RLS]: Jogador recebeu 0 tokens da camada GM.');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
