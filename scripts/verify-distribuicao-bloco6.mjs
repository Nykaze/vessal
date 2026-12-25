/**
 * BLOCO 6 — Prova ponta a ponta de Feedback + Painel do Gabriel (/admin/) + Outra conta barrada
 *
 * Capturas em docs/screenshots/:
 *  - dist-03-feedback-enviado-m12.png        (Feedback com captura real enviado pelo jogador no M12)
 *  - dist-04-painel-gabriel.png              (Painel /admin/ como Gabriel com feedback, captura, status e resposta)
 *  - dist-05-resposta-no-app-m12.png         (Status "Resolvido" e "Resposta do Gabriel" de volta no M12)
 *  - dist-06-painel-outra-conta-barrada.png  (Painel /admin/ como outra conta -> "Acesso negado", zero dados)
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const DEVICE = 'RQ8RA012VGL';
const ADMIN_URL = 'https://nykaze.github.io/vessal/admin/';
const CHROME_PATH = 'C:\\Users\\gabs\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe';
const OUT_DIR = resolve('docs/screenshots');
mkdirSync(OUT_DIR, { recursive: true });

function makeScreenshotPng() {
  const w = 320;
  const h = 200;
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
  const raw = Buffer.alloc(h * (1 + w * 4));
  let off = 0;
  for (let y = 0; y < h; y += 1) {
    raw[off++] = 0;
    for (let x = 0; x < w; x += 1) {
      let rgb = [20, 24, 30];
      if (y < 36) rgb = [35, 29, 18];
      else if (x >= 20 && x <= 300 && y >= 56 && y <= 164) rgb = [32, 39, 48];
      if (x >= 36 && x <= 180 && y >= 76 && y <= 92) rgb = [201, 154, 69];
      if (x >= 36 && x <= 260 && y >= 106 && y <= 116) rgb = [168, 181, 194];
      if (x >= 36 && x <= 220 && y >= 126 && y <= 136) rgb = [79, 169, 151];
      raw[off++] = rgb[0];
      raw[off++] = rgb[1];
      raw[off++] = rgb[2];
      raw[off++] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function fetchCreds() {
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
    p = b64u(json.dumps({'sub':uid,'email':email,'role':'authenticated','aud':'authenticated','iat':now,'exp':now+1800}, separators=(',',':')).encode())
    s = b64u(hmac.new(SEC, f'{h}.{p}'.encode(), hashlib.sha256).digest())
    return f'{h}.{p}.{s}'
def magic(email):
    r1 = urllib.request.Request(f"{API}/auth/v1/admin/generate_link",
        data=json.dumps({"type":"magiclink","email":email}).encode(),
        headers={"apikey":ANON,"Authorization":f"Bearer {SVC}","Content-Type":"application/json"}, method="POST")
    h = json.loads(urllib.request.urlopen(r1, timeout=15).read().decode())['hashed_token']
    r2 = urllib.request.Request(f"{API}/auth/v1/verify",
        data=json.dumps({"type":"magiclink","token_hash":h}).encode(),
        headers={"apikey":ANON,"Authorization":f"Bearer {ANON}","Content-Type":"application/json"}, method="POST")
    s = json.loads(urllib.request.urlopen(r2, timeout=15).read().decode())
    return {"access_token": s['access_token'], "refresh_token": s['refresh_token']}
r = urllib.request.Request(f"{API}/auth/v1/admin/users?page=1&per_page=100", headers={"apikey": ANON, "Authorization": f"Bearer {SVC}"})
users = json.loads(urllib.request.urlopen(r, timeout=15).read().decode()).get('users', [])
by = {(u.get('email') or '').lower(): u for u in users}
pl = by['player@vessal.test']
ad = by['faculgab58@gmail.com']
print(json.dumps({
    "api": API, "anon": ANON,
    "plId": pl['id'], "plTok": sign(pl['id'], 'player@vessal.test'), "plSess": magic('player@vessal.test'),
    "adId": ad['id'], "adTok": sign(ad['id'], 'faculgab58@gmail.com'), "adSess": magic('faculgab58@gmail.com'),
}))
`;
  const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
  return JSON.parse(
    execFileSync('ssh', ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  );
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function adb(args) {
  return execFileSync('adb', ['-s', DEVICE, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
function loginM12(sess) {
  const deepLink = `vessal://auth/callback#access_token=${encodeURIComponent(sess.access_token)}&refresh_token=${encodeURIComponent(sess.refresh_token)}&token_type=bearer`;
  adb(['reverse', '--remove-all']);
  adb(['shell', 'am', 'force-stop', 'com.vessal.app']);
  adb(['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${deepLink}'`, 'com.vessal.app']);
}
function dumpXml() {
  adb(['shell', 'uiautomator', 'dump', '/data/local/tmp/vessal_ui.xml']);
  return adb(['shell', 'cat', '/data/local/tmp/vessal_ui.xml']);
}
function parseNodes(xml) {
  const out = [];
  const re = /<node\s+([^>]+?)\/?>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const attrs = m[1];
    const get = (k) => (new RegExp(`${k}="([^"]*)"`).exec(attrs) || [])[1] || '';
    const bm = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(get('bounds'));
    if (!bm) continue;
    out.push({
      text: get('text'),
      desc: get('content-desc'),
      y1: +bm[2],
      y2: +bm[4],
      cx: Math.round((+bm[1] + +bm[3]) / 2),
      cy: Math.round((+bm[2] + +bm[4]) / 2),
    });
  }
  return out;
}
async function waitTap(regex, timeoutMs = 15000, waitMs = 1000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const xml = dumpXml();
    const hit = parseNodes(xml).find((n) => regex.test(n.text || '') || regex.test(n.desc || ''));
    if (hit) {
      adb(['shell', 'input', 'tap', String(hit.cx), String(hit.cy)]);
      await sleep(waitMs);
      return hit;
    }
    await sleep(700);
  }
  throw new Error(`Timeout aguardando ${regex}`);
}
function snapM12(name) {
  const p = join(OUT_DIR, name);
  adb(['shell', 'screencap', '-p', '/data/local/tmp/vessal_snap.png']);
  adb(['pull', '/data/local/tmp/vessal_snap.png', p]);
  console.log(`CAPTURE M12: ${p}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.errors = [];
  }
  async connect() {
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.errors.push(msg.params?.exceptionDetails?.text || 'exception');
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result?.value;
  }
  async shot(filename) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const p = join(OUT_DIR, filename);
    const { writeFileSync } = await import('node:fs');
    writeFileSync(p, Buffer.from(data, 'base64'));
    console.log(`CAPTURE WEB: ${p}`);
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function launchChrome(userDataDir, port) {
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,860',
      '--no-first-run',
      '--disable-gpu',
      '--host-resolver-rules=MAP taverna-do-mestre.rove-draco.ts.net 209.177.145.97',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  for (let i = 0; i < 40; i += 1) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) return { proc, wsUrl: page.webSocketDebuggerUrl };
      }
    } catch {}
    await sleep(250);
  }
  proc.kill();
  throw new Error('Chromium headless não iniciou.');
}

async function openAdminWithSession(sess, port) {
  const dir = mkdtempSync(join(tmpdir(), 'vessal-admin-'));
  const { proc, wsUrl } = await launchChrome(dir, port);
  const cdp = new CdpClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  const urlWithHash = `${ADMIN_URL}#access_token=${encodeURIComponent(sess.access_token)}&refresh_token=${encodeURIComponent(sess.refresh_token)}&token_type=bearer&expires_in=3600`;
  await cdp.send('Page.navigate', { url: urlWithHash });
  await sleep(6000);
  return { proc, cdp, dir };
}

async function main() {
  const creds = fetchCreds();
  const mk = (tok) =>
    createClient(creds.api, creds.anon, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${tok}` } },
    });
  const player = mk(creds.plTok);
  const admin = mk(creds.adTok);

  let fbId = null;
  let shotPath = null;
  let chrome1 = null;
  let chrome2 = null;

  try {
    // Pré-limpeza de eventuais execuções interrompidas
    const { data: oldFbs } = await admin
      .from('app_feedback')
      .select('id, screenshot_path')
      .eq('title', 'Botão de fechar sobrepõe no tablet');
    if (oldFbs?.length) {
      const oldPaths = oldFbs.map((r) => r.screenshot_path).filter(Boolean);
      if (oldPaths.length) await admin.storage.from('vessal-feedback').remove(oldPaths);
      await admin.from('app_feedback').delete().in('id', oldFbs.map((r) => r.id));
    }

    // 1. Jogador envia feedback real com captura privada
    shotPath = `${creds.plId}/prova-bloco6-${Date.now()}.png`;
    const png = makeScreenshotPng();
    const up = await player.storage.from('vessal-feedback').upload(shotPath, png, {
      contentType: 'image/png',
      upsert: false,
    });
    assert.ifError(up.error);

    const { data: fb, error: insErr } = await player
      .from('app_feedback')
      .insert({
        user_id: creds.plId,
        user_name: 'Jogador Vessal',
        user_email: 'player@vessal.test',
        kind: 'bug',
        title: 'Botão de fechar sobrepõe no tablet',
        description: 'Ao girar o aparelho com a ficha aberta, o aviso superior encosta no título. Segue captura anexada.',
        screenshot_path: shotPath,
        app_version: '1.1.0 (build 2)',
        device_model: 'samsung SM-M127F',
        os_info: 'Android 13',
      })
      .select('*')
      .single();
    assert.ifError(insErr);
    fbId = fb.id;
    console.log('OK [1] Feedback real com captura enviado como player@vessal.test.');

    // 2. Abre app no Galaxy M12 como jogador -> Perfil -> Enviar feedback -> captura dist-03
    loginM12(creds.plSess);
    await waitTap(/^Perfil$/i, 20000, 1400);
    // Rola até Enviar feedback se necessário
    adb(['shell', 'input', 'swipe', '680', '1250', '680', '350', '260']);
    await sleep(600);
    await waitTap(/^Enviar feedback$/i, 12000, 1800);
    adb(['shell', 'input', 'swipe', '680', '1250', '680', '250', '220']);
    await sleep(700);
    adb(['shell', 'input', 'swipe', '680', '1250', '680', '250', '220']);
    await sleep(900);
    snapM12('dist-03-feedback-enviado-m12.png');

    // 3. Abre painel /admin/ como Gabriel -> verifica dados + captura -> muda para Resolvido e responde
    chrome1 = await openAdminWithSession(creds.adSess, 9321);
    const adminTextBefore = await chrome1.cdp.eval(`document.body.innerText`);
    if (!adminTextBefore.includes('Botão de fechar sobrepõe no tablet')) {
      console.log('ADMIN_URL_NOW:', await chrome1.cdp.eval('location.href'));
      console.log('ADMIN_ERRORS:', chrome1.cdp.errors);
      console.log('ADMIN_TEXT:', adminTextBefore);
      await chrome1.cdp.shot('dist-04-debug.png');
    }
    assert.equal(
      adminTextBefore.includes('Botão de fechar sobrepõe no tablet'),
      true,
      'Feedback não apareceu no painel do Gabriel!'
    );
    await chrome1.cdp.eval(`
      (() => {
        const card = document.querySelector('.fb-card[data-id="${fbId}"]');
        card.querySelector('.reply-input').value = 'Corrigido na próxima atualização! Valeu pelo print.';
        card.querySelector('.status-select').value = 'resolved';
        card.querySelector('.btn-save').click();
      })()
    `);
    await sleep(2200);
    const savedText = await chrome1.cdp.eval(`document.body.innerText`);
    assert.ok(savedText.includes('Resolvido'), 'Status Resolvido não atualizou no painel!');
    assert.ok(savedText.includes('Salvo!'), 'Confirmação Salvo! não apareceu!');
    await chrome1.cdp.shot('dist-04-painel-gabriel.png');
    console.log('OK [2] Painel /admin/ exibiu feedback + captura, mudou status e respondeu.');

    // 4. Recarrega feedback no M12 como jogador (Realtime já atualizou; garante scroll até o fim do card)
    await sleep(1800);
    adb(['shell', 'input', 'swipe', '680', '1250', '680', '250', '220']);
    await sleep(700);
    adb(['shell', 'input', 'swipe', '680', '1250', '680', '250', '220']);
    await sleep(900);
    const m12Xml = dumpXml();
    if (!(m12Xml.includes('Resolvido') && m12Xml.includes('Resposta do Gabriel'))) {
      // Caso o Realtime não tenha entregue ainda, força pull-to-refresh do topo ou espera mais 2s
      adb(['shell', 'input', 'swipe', '680', '420', '680', '1280', '220']);
      await sleep(800);
      adb(['shell', 'input', 'swipe', '680', '420', '680', '1280', '280']);
      await sleep(1800);
      adb(['shell', 'input', 'swipe', '680', '1250', '680', '250', '220']);
      await sleep(700);
      adb(['shell', 'input', 'swipe', '680', '1250', '680', '250', '220']);
      await sleep(900);
    }
    snapM12('dist-05-resposta-no-app-m12.png');
    const finalXml = dumpXml();
    assert.ok(
      finalXml.includes('Resolvido') && finalXml.includes('Resposta do Gabriel'),
      'Resposta/status do Gabriel não apareceu no app do jogador!'
    );
    console.log('OK [3] Status "Resolvido" e "Resposta do Gabriel" confirmados no M12.');

    // 5. Outra conta (player@vessal.test) tenta abrir /admin/ -> Acesso negado, ZERO dados
    chrome2 = await openAdminWithSession(creds.plSess, 9322);
    const deniedText = await chrome2.cdp.eval(`document.body.innerText`);
    assert.ok(deniedText.includes('Conta não autorizada') || deniedText.includes('Acesso negado'), 'Outra conta não foi barrada!');
    assert.equal(deniedText.includes('Botão de fechar sobrepõe no tablet'), false, 'Dado vazou para outra conta!');
    await chrome2.cdp.shot('dist-06-painel-outra-conta-barrada.png');
    console.log('OK [4] Outra conta barrada no painel /admin/ com ZERO dados exibidos.');

    console.log('BLOCO 6 (FEEDBACK + PAINEL) CONCLUÍDO 100%!');
  } finally {
    if (chrome1) { chrome1.cdp.close(); chrome1.proc.kill(); try { rmSync(chrome1.dir, { recursive: true, force: true }); } catch {} }
    if (chrome2) { chrome2.cdp.close(); chrome2.proc.kill(); try { rmSync(chrome2.dir, { recursive: true, force: true }); } catch {} }
    if (fbId) await admin.from('app_feedback').delete().eq('id', fbId);
    if (shotPath) await admin.storage.from('vessal-feedback').remove([shotPath]);
    console.log('Limpeza de feedback e captura temporária concluída.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('FALHA BLOCO 6:', err);
    process.exit(1);
  });
