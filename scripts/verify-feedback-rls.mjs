/**
 * Prova de RLS da tabela app_feedback e do bucket privado vessal-feedback
 * diretamente contra a API HTTPS real do home lab.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

function makeTinyPng() {
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c ^= buf[i];
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(4, 0);
  ihdr.writeUInt32BE(4, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(4 * (1 + 4 * 4), 200);
  for (let y = 0; y < 4; y += 1) raw[y * 17] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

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
by_email = {(u.get('email') or '').lower(): u for u in users}
pl = by_email['player@vessal.test']
gm = by_email['gm@vessal.test']
admin = by_email['faculgab58@gmail.com']
print(json.dumps({
    "api": API,
    "anon": ANON,
    "plId": pl['id'], "plTok": sign(pl['id'], 'player@vessal.test'),
    "gmId": gm['id'], "gmTok": sign(gm['id'], 'gm@vessal.test'),
    "adId": admin['id'], "adTok": sign(admin['id'], 'faculgab58@gmail.com'),
}))
`;
const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
const creds = JSON.parse(
  execFileSync('ssh', ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
);

const mk = (tok) =>
  createClient(creds.api, creds.anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${tok}` } },
  });

const userA = mk(creds.plTok); // player@vessal.test
const userB = mk(creds.gmTok); // gm@vessal.test (não-admin!)
const admin = mk(creds.adTok); // faculgab58@gmail.com (admin Gabriel!)

async function main() {
  let fbId = null;
  let shotPath = null;
  try {
    // 1. Confirma is_app_admin()
    const { data: admA } = await userA.rpc('is_app_admin');
    const { data: admB } = await userB.rpc('is_app_admin');
    const { data: admG } = await admin.rpc('is_app_admin');
    assert.equal(admA, false, 'player@vessal.test não pode ser admin!');
    assert.equal(admB, false, 'gm@vessal.test não pode ser admin!');
    assert.equal(admG, true, 'faculgab58@gmail.com DEVE ser admin!');
    console.log('OK [1] is_app_admin() liberado só para a conta do Gabriel.');

    // 2. Usuário A envia captura privada + feedback
    shotPath = `${creds.plId}/rls-test-${Date.now()}.png`;
    const up = await userA.storage.from('vessal-feedback').upload(shotPath, makeTinyPng(), {
      contentType: 'image/png',
      upsert: false,
    });
    assert.ifError(up.error);

    const { data: fb, error: insErr } = await userA
      .from('app_feedback')
      .insert({
        user_id: creds.plId,
        user_name: 'Jogador Vessal',
        user_email: 'player@vessal.test',
        kind: 'bug',
        title: 'RLS_FEEDBACK_TEST',
        description: 'Teste automático de isolamento de feedback e captura privada.',
        screenshot_path: shotPath,
        app_version: '1.1.0 (build 2)',
        device_model: 'Samsung SM-M127F',
        os_info: 'Android 13',
      })
      .select('*')
      .single();
    assert.ifError(insErr);
    fbId = fb.id;
    console.log('OK [2] Usuário A criou feedback e subiu captura privada.');

    // 3. Usuário B (não-admin) NÃO lê o feedback de A nem gera signed URL da captura de A
    const { data: bRows } = await userB.from('app_feedback').select('*').eq('id', fbId);
    assert.equal((bRows ?? []).length, 0, 'Usuário B NÃO pode ler feedback de A!');
    const bSigned = await userB.storage.from('vessal-feedback').createSignedUrl(shotPath, 60);
    assert.ok(bSigned.error || !bSigned.data?.signedUrl, 'Usuário B NÃO pode ler captura privada de A!');
    console.log('OK [3] Usuário B bloqueado no feedback e na captura privada de A.');

    // 4. Usuário A NÃO consegue forjar status ou resposta do admin
    const { data: hackRows } = await userA
      .from('app_feedback')
      .update({ status: 'resolved', admin_reply: 'Falso' })
      .eq('id', fbId)
      .select('*');
    assert.equal((hackRows ?? []).length, 0, 'Usuário A NÃO pode alterar status/resposta!');
    console.log('OK [4] Usuário A bloqueado ao tentar alterar status ou resposta.');

    // 5. Admin (Gabriel) lê o feedback, gera signed URL da captura (HTTP 200), muda status e responde
    const { data: gRow, error: gErr } = await admin.from('app_feedback').select('*').eq('id', fbId).single();
    assert.ifError(gErr);
    assert.equal(gRow.title, 'RLS_FEEDBACK_TEST');

    const gSigned = await admin.storage.from('vessal-feedback').createSignedUrl(shotPath, 120);
    assert.ifError(gSigned.error);
    const imgRes = await fetch(gSigned.data.signedUrl);
    assert.equal(imgRes.status, 200, 'Admin deve conseguir baixar captura privada!');

    const { data: upd, error: uErr } = await admin
      .from('app_feedback')
      .update({
        status: 'resolved',
        admin_reply: 'Obrigado! Corrigido no teste.',
        replied_at: new Date().toISOString(),
        replied_by: creds.adId,
      })
      .eq('id', fbId)
      .select('*')
      .single();
    assert.ifError(uErr);
    assert.equal(upd.status, 'resolved');
    console.log('OK [5] Admin leu feedback, abriu captura privada (HTTP 200), mudou status e respondeu.');

    // 6. Usuário A vê a resposta e o novo status
    const { data: aRead, error: arErr } = await userA.from('app_feedback').select('*').eq('id', fbId).single();
    assert.ifError(arErr);
    assert.equal(aRead.status, 'resolved');
    assert.equal(aRead.admin_reply, 'Obrigado! Corrigido no teste.');
    console.log('OK [6] Usuário A leu status "resolved" e resposta do Gabriel.');

    console.log('BLOCO 4 — RLS DE FEEDBACK E STORAGE PRIVADO 100% VALIDADOS!');
  } finally {
    if (fbId) await admin.from('app_feedback').delete().eq('id', fbId);
    if (shotPath) await admin.storage.from('vessal-feedback').remove([shotPath]);
  }
}

main().catch((err) => {
  console.error('FALHA BLOCO 4:', err);
  process.exit(1);
});
