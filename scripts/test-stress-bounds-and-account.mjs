/**
 * Prova no servidor HTTPS do home lab:
 * - Limites numéricos barrados pelo Postgres (item qty/weight, iniciativa, ficha NEX/PV)
 * - join_campaign_by_code diferenciando INVALID_FORMAT, INVALID_CODE e ALREADY_MEMBER
 * - update_campaign_details, leave_campaign, delete_campaign e delete_my_account (usuário descartável)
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
# Remove sobras anteriores se existirem e cria usuários descartáveis via Admin API
r_list = urllib.request.Request(f"{API}/auth/v1/admin/users?page=1&per_page=100", headers={"apikey": ANON, "Authorization": f"Bearer {SVC}"})
for u in json.loads(urllib.request.urlopen(r_list, timeout=15).read().decode()).get('users', []):
    if (u.get('email') or '').lower() in ('stress-temp@vessal.test', 'stress-guest@vessal.test'):
        rd = urllib.request.Request(f"{API}/auth/v1/admin/users/{u['id']}", method="DELETE", headers={"apikey": ANON, "Authorization": f"Bearer {SVC}"})
        urllib.request.urlopen(rd, timeout=15).read()
req = urllib.request.Request(
    f"{API}/auth/v1/admin/users",
    method="POST",
    data=json.dumps({"email": "stress-temp@vessal.test", "email_confirm": True, "user_metadata": {"full_name": "Temp Stress"}}).encode(),
    headers={"apikey": ANON, "Authorization": f"Bearer {SVC}", "Content-Type": "application/json"},
)
tmp = json.loads(urllib.request.urlopen(req, timeout=15).read().decode())
req2 = urllib.request.Request(
    f"{API}/auth/v1/admin/users",
    method="POST",
    data=json.dumps({"email": "stress-guest@vessal.test", "email_confirm": True, "user_metadata": {"full_name": "Guest Stress"}}).encode(),
    headers={"apikey": ANON, "Authorization": f"Bearer {SVC}", "Content-Type": "application/json"},
)
guest = json.loads(urllib.request.urlopen(req2, timeout=15).read().decode())
print(json.dumps({
    "api": API,
    "anon": ANON,
    "tmpId": tmp["id"],
    "tmpTok": sign(tmp["id"], "stress-temp@vessal.test"),
    "guestId": guest["id"],
    "guestTok": sign(guest["id"], "stress-guest@vessal.test"),
}))
`;

const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
const creds = JSON.parse(
  execFileSync('ssh', ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
);

const owner = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.tmpTok}` } },
});
const guest = createClient(creds.api, creds.anon, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${creds.guestTok}` } },
});

async function main() {
  // 1. Cria sistema com campo NEX (0..100) e mesa descartável
  const { data: sys, error: sysErr } = await owner
    .from('systems')
    .insert({
      owner_id: creds.tmpId,
      name: 'STRESS_TMP_SYS',
      description: 'Sistema temporário',
      visibility: 'campaign',
      schema_json: {
        sections: [
          {
            id: 'identidade',
            title: 'Identidade',
            fields: [
              { id: 'nex', label: 'NEX (%)', type: 'number', unit: '%', min: 0, max: 100, defaultValue: 5 },
              { id: 'pv', label: 'Vida', type: 'bar', defaultValue: { current: 20, max: 20 } },
            ],
          },
        ],
        rollPresets: [],
      },
    })
    .select('*')
    .single();
  assert.ifError(sysErr);

  const { data: camp, error: campErr } = await owner.rpc('create_campaign', {
    p_name: 'STRESS_TMP_MESA',
    p_description: 'desc',
    p_system_id: sys.id,
  });
  assert.ifError(campErr);
  console.log('OK [1] Mesa descartável criada:', camp.invite_code);

  // 2. Valores absurdos barrados pelo servidor
  const { error: nexErr } = await owner.from('characters').insert({
    campaign_id: camp.id,
    owner_id: creds.tmpId,
    name: 'ABSURDO_NEX',
    type: 'pc',
    visibility: 'owner',
    values_json: { nex: 999 },
  });
  assert.ok(nexErr && nexErr.message.includes('NEX'), `Esperava erro de NEX, veio: ${nexErr?.message}`);

  const { error: pvErr } = await owner.from('characters').insert({
    campaign_id: camp.id,
    owner_id: creds.tmpId,
    name: 'ABSURDO_PV',
    type: 'pc',
    visibility: 'owner',
    values_json: { pv: { current: -50, max: 20 } },
  });
  assert.ok(pvErr && pvErr.message.includes('Vida'), `Esperava erro de Vida, veio: ${pvErr?.message}`);

  const { error: initErr } = await owner.from('initiative_entries').insert({
    campaign_id: camp.id,
    label: 'ABSURDO_INIT',
    initiative_value: 9999,
  });
  assert.ok(initErr, 'Esperava erro de iniciativa > 200');

  const { error: qtyErr } = await owner.from('campaign_items').insert({
    campaign_id: camp.id,
    created_by: creds.tmpId,
    name: 'ABSURDO_QTY',
    quantity: 999999,
    weight: 1,
  });
  assert.ok(qtyErr, 'Esperava erro de quantidade > 9999');

  const { error: wtErr } = await owner.from('campaign_items').insert({
    campaign_id: camp.id,
    created_by: creds.tmpId,
    name: 'ABSURDO_WT',
    quantity: 1,
    weight: -10,
  });
  assert.ok(wtErr, 'Esperava erro de peso < 0');
  console.log('OK [2] Todos os 5 valores absurdos barrados pelo Postgres!');

  // 3. Ficha válida aceita
  const { data: okChar, error: okCharErr } = await owner
    .from('characters')
    .insert({
      campaign_id: camp.id,
      owner_id: creds.tmpId,
      name: 'VALIDO_PC',
      type: 'pc',
      visibility: 'owner',
      values_json: { nex: 50, pv: { current: 25, max: 20 } }, // PV temporário permitido até 9999
    })
    .select('id')
    .single();
  assert.ifError(okCharErr);
  assert.ok(okChar.id);
  console.log('OK [3] Ficha válida (NEX 50, PV temp 25/20) aceita!');

  // 4. join_campaign_by_code: INVALID_FORMAT, INVALID_CODE e ALREADY_MEMBER
  const { error: fmtErr } = await guest.rpc('join_campaign_by_code', { p_code: 'abc!' });
  assert.ok(fmtErr?.message.includes('INVALID_FORMAT'), `Esperava INVALID_FORMAT, veio: ${fmtErr?.message}`);

  const { error: badCodeErr } = await guest.rpc('join_campaign_by_code', { p_code: 'ZZZZ9999' });
  assert.ok(badCodeErr?.message.includes('INVALID_CODE'), `Esperava INVALID_CODE, veio: ${badCodeErr?.message}`);

  const { error: joinOkErr } = await guest.rpc('join_campaign_by_code', { p_code: camp.invite_code });
  assert.ifError(joinOkErr);

  const { error: dupErr } = await guest.rpc('join_campaign_by_code', { p_code: camp.invite_code });
  assert.ok(dupErr?.message.includes('ALREADY_MEMBER'), `Esperava ALREADY_MEMBER, veio: ${dupErr?.message}`);
  console.log('OK [4] join_campaign_by_code diferenciou INVALID_FORMAT, INVALID_CODE e ALREADY_MEMBER!');

  // 5. update_campaign_details, leave_campaign (bloqueia owner único GM), delete_campaign
  const { data: renamed, error: renErr } = await owner.rpc('update_campaign_details', {
    p_campaign_id: camp.id,
    p_name: 'STRESS_TMP_RENOMEADA',
    p_description: 'nova desc',
  });
  assert.ifError(renErr);
  assert.equal(renamed.name, 'STRESS_TMP_RENOMEADA');

  const { error: ownerLeaveErr } = await owner.rpc('leave_campaign', { p_campaign_id: camp.id });
  assert.ok(ownerLeaveErr?.message.includes('OWNER_MUST_DELETE_OR_PROMOTE'));

  const { error: guestLeaveErr } = await guest.rpc('leave_campaign', { p_campaign_id: camp.id });
  assert.ifError(guestLeaveErr);

  const { error: delCampErr } = await owner.rpc('delete_campaign', { p_campaign_id: camp.id });
  assert.ifError(delCampErr);
  console.log('OK [5] update_campaign_details, leave_campaign e delete_campaign validados!');

  // 6. delete_my_account em ambos os usuários descartáveis
  const { error: delOwnerErr } = await owner.rpc('delete_my_account');
  assert.ifError(delOwnerErr);
  const { error: delGuestErr } = await guest.rpc('delete_my_account');
  assert.ifError(delGuestErr);
  console.log('OK [6] delete_my_account validado e usuários descartáveis removidos!');
}

main().catch((err) => {
  console.error('FALHA:', err);
  process.exit(1);
});
