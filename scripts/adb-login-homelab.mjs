/**
 * Injeta sessão de teste (gm ou player) do home lab no Galaxy M12 via deep link vessal://auth/callback.
 * Pede ao home lab (via SSH) um token de sessão assinado para o usuário de teste, SEM exibir segredos.
 * Uso: node scripts/adb-login-homelab.mjs gm|player
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';

const role = process.argv[2] === 'player' ? 'player' : 'gm';
const email = role === 'player' ? 'player@vessal.test' : 'gm@vessal.test';
const sshKey = join(homedir(), '.ssh', 'id_ed25519_taverna');

const remotePy = `
import base64, hashlib, hmac, json, os, time, urllib.request
env = {}
for line in open('/home/umbrel/vessal-supabase/.env'):
    line = line.strip()
    if '=' in line and not line.startswith('#'):
        k, v = line.split('=', 1)
        env[k] = v
API = env['API_EXTERNAL_URL']
SVC = env['SERVICE_ROLE_KEY']
ANON = env['ANON_KEY']
JWT_SEC = env['JWT_SECRET'].encode()
r = urllib.request.Request(f"{API}/auth/v1/admin/users?page=1&per_page=100", headers={"apikey": ANON, "Authorization": f"Bearer {SVC}"})
users = json.loads(urllib.request.urlopen(r, timeout=15).read().decode()).get('users', [])
uid = next(u['id'] for u in users if (u.get('email') or '').lower() == '${email}')
def b64u(b): return base64.urlsafe_b64encode(b).rstrip(b'=').decode()
now = int(time.time())
# Usa endpoint admin/generate_link (magiclink) + verify para obter refresh_token real do GoTrue!
req_link = urllib.request.Request(
    f"{API}/auth/v1/admin/generate_link",
    data=json.dumps({"type":"magiclink","email":"${email}"}).encode(),
    headers={"apikey": ANON, "Authorization": f"Bearer {SVC}", "Content-Type":"application/json"},
    method="POST"
)
link_data = json.loads(urllib.request.urlopen(req_link, timeout=15).read().decode())
hashed = link_data['hashed_token']
req_ver = urllib.request.Request(
    f"{API}/auth/v1/verify",
    data=json.dumps({"type":"magiclink","token_hash":hashed}).encode(),
    headers={"apikey": ANON, "Authorization": f"Bearer {ANON}", "Content-Type":"application/json"},
    method="POST"
)
sess = json.loads(urllib.request.urlopen(req_ver, timeout=15).read().decode())
print(json.dumps({"access_token": sess['access_token'], "refresh_token": sess['refresh_token']}))
`;

const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
const out = execFileSync(
  'ssh',
  ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
);
const { access_token, refresh_token } = JSON.parse(out.trim());
const deepLink = `vessal://auth/callback#access_token=${encodeURIComponent(access_token)}&refresh_token=${encodeURIComponent(refresh_token)}&token_type=bearer`;
const quoted = `'${deepLink}'`;

// ZERO adb reverse — tráfego sai 100% pela internet pública via Tailscale Funnel HTTPS!
execFileSync('adb', ['reverse', '--remove-all'], { stdio: 'ignore' });
execFileSync(
  'adb',
  ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', quoted, 'com.vessal.app'],
  { stdio: 'pipe' }
);
console.log(`Sessão real do home lab (${role}: ${email}) enviada ao M12 via HTTPS/deep link (tokens ocultos).`);
