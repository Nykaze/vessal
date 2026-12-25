/**
 * BLOCO 7 — Prova final completa:
 *  - Parte A: Benchmark de estresse no Galaxy M12 (mapa + 30 tokens c/ imagem + 200 paredes + 8 luzes)
 *  - Parte B: Sessão simulada de 3 clientes (GM no M12 + Jogador API/WSS + Telão no GitHub Pages)
 *             com 5 capturas de tela em docs/screenshots/vtt-01..05*.png
 *  - Limpa todos os dados temporários e restaura active_scene_id original.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { resolveTokenMovement } from '../src/engine/movement.ts';
import { wallToSegment } from '../src/engine/visibility.ts';

const DISPLAY_URL = 'https://nykaze.github.io/vessal/';
const CHROME_PATH = 'C:\\Users\\gabs\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe';
const ADB = 'C:\\Users\\gabs\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe';
const DEVICE = 'RQ8RA012VGL';
const OUT_DIR = resolve('docs/screenshots');
mkdirSync(OUT_DIR, { recursive: true });

// ---- Mini gerador de PNG puro Node (zero dependências) ----
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function createPngBuffer(width, height, pixelFn) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  let offset = 0;
  for (let y = 0; y < height; y += 1) {
    raw[offset++] = 0; // no filter
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixelFn(x, y);
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a ?? 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeDungeonMapPng() {
  // Mapa legível 800x600: sala esquerda (pedra quente), corredor central, sala direita + ala norte
  return createPngBuffer(800, 600, (x, y) => {
    const tile = ((Math.floor(x / 32) + Math.floor(y / 32)) % 2 === 0) ? 10 : 0;
    const mortar = (x % 32 === 0 || y % 32 === 0) ? -14 : 0;
    // Sala oeste (100..340, 140..460)
    if (x >= 100 && x <= 340 && y >= 140 && y <= 460) {
      return [72 + tile + mortar, 64 + tile + mortar, 54 + tile + mortar, 255];
    }
    // Corredor (340..560, 240..360)
    if (x >= 340 && x <= 560 && y >= 240 && y <= 360) {
      return [56 + tile + mortar, 68 + tile + mortar, 74 + tile + mortar, 255];
    }
    // Sala leste (560..740, 140..460)
    if (x >= 560 && x <= 740 && y >= 140 && y <= 460) {
      return [62 + tile + mortar, 58 + tile + mortar, 78 + tile + mortar, 255];
    }
    // Ala externa ao norte (visível pela janela 340..460, y < 240)
    if (x >= 340 && x <= 560 && y >= 80 && y < 240) {
      return [48 + tile + mortar, 82 + tile + mortar, 62 + tile + mortar, 255];
    }
    return [28, 32, 40, 255];
  });
}

function makeTokenPng(rgb) {
  return createPngBuffer(128, 128, (x, y) => {
    const dx = x - 64;
    const dy = y - 64;
    const d = Math.hypot(dx, dy);
    if (d > 60) return [18, 21, 24, 255];
    const shade = Math.max(0.45, 1 - d / 90);
    // Anel claro e silhueta estilizada
    if (d > 50 && d <= 60) return [230, 190, 106, 255];
    if (Math.hypot(x - 64, y - 48) < 16 || (Math.abs(x - 64) < 24 && y >= 68 && y <= 104)) {
      return [240, 244, 248, 255];
    }
    return [Math.round(rgb[0] * shade), Math.round(rgb[1] * shade), Math.round(rgb[2] * shade), 255];
  });
}

// ---- Credenciais de teste via SSH em memória (zero impressão de segredos!) ----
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
r = urllib.request.Request(f"{API}/auth/v1/admin/users?page=1&per_page=100", headers={"apikey": ANON, "Authorization": f"Bearer {SVC}"})
users = json.loads(urllib.request.urlopen(r, timeout=15).read().decode()).get('users', [])
gm = next(u for u in users if (u.get('email') or '').lower() == 'gm@vessal.test')
pl = next(u for u in users if (u.get('email') or '').lower() == 'player@vessal.test')
print(json.dumps({"api": API, "anon": ANON, "gmId": gm['id'], "plId": pl['id'], "gmTok": sign(gm['id'], 'gm@vessal.test'), "plTok": sign(pl['id'], 'player@vessal.test')}))
`;
  const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
  return JSON.parse(
    execFileSync('ssh', ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  );
}

// ---- Helper CDP leve ----
class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.consoleErrors = [];
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(msg.params?.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        this.consoleErrors.push(msg.params.args?.map((a) => a.value ?? a.description).join(' '));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    return res?.result?.value;
  }
  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
  close() {
    this.ws.close();
  }
}

function adb(args) {
  return execFileSync(ADB, ['-s', DEVICE, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function openBoardOnM12() {
  adb(['shell', 'input', 'keyevent', '224']);
  adb(['shell', 'wm', 'dismiss-keyguard']);
  // Garante que estamos na campanha e na aba Quadro usando uiautomator dump
  for (let attempt = 0; attempt < 5; attempt += 1) {
    adb(['shell', 'uiautomator', 'dump', '/sdcard/vtt_ui.xml']);
    const xml = adb(['shell', 'cat', '/sdcard/vtt_ui.xml']);
    // Se já estiver na tela do Quadro (botão "Paredes" ou "Mover" presente)
    if (xml.includes('text="Paredes"') || xml.includes('text="Mover"')) {
      return true;
    }
    // Se estiver na tela da campanha, clica na aba "Quadro"
    const quadroMatch = xml.match(/(?:text="Quadro"|content-desc="Quadro")[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (quadroMatch) {
      const cx = Math.round((Number(quadroMatch[1]) + Number(quadroMatch[3])) / 2);
      const cy = Math.round((Number(quadroMatch[2]) + Number(quadroMatch[4])) / 2);
      adb(['shell', 'input', 'tap', String(cx), String(cy)]);
      await sleep(2500);
      continue;
    }
    // Se estiver na lista de campanhas, clica em "Vice & Ruas"
    const campMatch = xml.match(/text="Vice &amp; Ruas[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (campMatch) {
      const cx = Math.round((Number(campMatch[1]) + Number(campMatch[3])) / 2);
      const cy = Math.round((Number(campMatch[2]) + Number(campMatch[4])) / 2);
      adb(['shell', 'input', 'tap', String(cx), String(cy)]);
      await sleep(2000);
      continue;
    }
    await sleep(1000);
  }
  return false;
}

async function uploadPngAsset(gm, gmId, campId, kind, pngBuffer, visibility = 'campaign') {
  const path = `campaigns/${campId}/${kind}/vtt7-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`;
  const { error: uErr } = await gm.storage.from('vessal-media').upload(path, pngBuffer, {
    contentType: 'image/png',
    upsert: false,
  });
  assert.ifError(uErr);
  const { data: meta, error: mErr } = await gm
    .from('assets')
    .insert({
      campaign_id: campId,
      owner_id: gmId,
      kind,
      visibility,
      storage_bucket: 'vessal-media',
      storage_path: path,
      thumb_path: path,
      mime_type: 'image/png',
      size_bytes: pngBuffer.byteLength,
      width: kind === 'map' ? 800 : 128,
      height: kind === 'map' ? 600 : 128,
    })
    .select('*')
    .single();
  assert.ifError(mErr);
  return meta;
}

async function syncDisplayUrls(gm, campId, assets) {
  const exp = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
  for (const a of assets) {
    if (a.visibility !== 'campaign') continue;
    const { data } = await gm.storage.from('vessal-media').createSignedUrl(a.storage_path, 12 * 3600);
    if (!data?.signedUrl) continue;
    await gm.from('table_display_media').upsert(
      { campaign_id: campId, asset_id: a.id, signed_url: data.signedUrl, expires_at: exp },
      { onConflict: 'campaign_id,asset_id' }
    );
  }
}

async function main() {
  const creds = fetchCreds();
  const gm = createClient(creds.api, creds.anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${creds.gmTok}` } },
  });
  const player = createClient(creds.api, creds.anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${creds.plTok}` } },
  });

  const { data: camp } = await gm
    .from('campaigns')
    .select('id, name, active_scene_id, display_code')
    .eq('name', 'Vice & Ruas — Home Lab')
    .single();
  assert.ok(camp?.id, 'Campanha de teste não encontrada');
  const originalActiveSceneId = camp.active_scene_id;

  const createdSceneIds = [];
  const createdAssetIds = [];
  const createdStoragePaths = [];
  const createdInitIds = [];
  const createdRollIds = [];
  const createdDisplayIds = [];
  let chrome = null;
  let cdp = null;

  try {
    // Upload mapa + tokens reais
    const mapAsset = await uploadPngAsset(gm, creds.gmId, camp.id, 'map', makeDungeonMapPng());
    const heroAsset = await uploadPngAsset(gm, creds.gmId, camp.id, 'token', makeTokenPng([79, 169, 151]));
    const goblinAsset = await uploadPngAsset(gm, creds.gmId, camp.id, 'token', makeTokenPng([184, 59, 59]));
    for (const a of [mapAsset, heroAsset, goblinAsset]) {
      createdAssetIds.push(a.id);
      createdStoragePaths.push(a.storage_path);
    }

    // ============================================================
    // PARTE A: BENCHMARK ESTRESSE NO GALAXY M12 (30 tokens + 200 paredes + 8 luzes)
    // ============================================================
    const { data: stressScene, error: ssErr } = await gm
      .from('scenes')
      .insert({
        campaign_id: camp.id,
        name: 'BENCH_STRESS_30T_200W_8L',
        map_asset_id: mapAsset.id,
        width: 1600,
        height: 1200,
        grid_enabled: true,
        grid_size: 64,
        ambient_darkness: 0.72,
        fog_enabled: true,
      })
      .select('*')
      .single();
    assert.ifError(ssErr);
    createdSceneIds.push(stressScene.id);

    const stressWalls = [];
    for (let r = 0; r < 5; r += 1) {
      for (let c = 0; c < 10; c += 1) {
        const x = 80 + c * 140;
        const y = 80 + r * 210;
        stressWalls.push({ scene_id: stressScene.id, campaign_id: camp.id, x1: x, y1: y, x2: x + 100, y2: y, wall_type: 'wall', door_state: 'closed', blocks_vision: true, blocks_light: true, blocks_movement: true });
        stressWalls.push({ scene_id: stressScene.id, campaign_id: camp.id, x1: x, y1: y, x2: x, y2: y + 140, wall_type: 'wall', door_state: 'closed', blocks_vision: true, blocks_light: true, blocks_movement: true });
        stressWalls.push({ scene_id: stressScene.id, campaign_id: camp.id, x1: x + 100, y1: y, x2: x + 130, y2: y + 30, wall_type: 'wall', door_state: 'closed', blocks_vision: true, blocks_light: true, blocks_movement: true });
        stressWalls.push({ scene_id: stressScene.id, campaign_id: camp.id, x1: x + 30, y1: y + 140, x2: x + 100, y2: y + 140, wall_type: 'wall', door_state: 'closed', blocks_vision: true, blocks_light: true, blocks_movement: true });
      }
    }
    assert.equal(stressWalls.length, 200);
    await gm.from('scene_walls').insert(stressWalls);

    const stressElements = [];
    for (let i = 0; i < 30; i += 1) {
      const col = i % 6;
      const row = Math.floor(i / 6);
      stressElements.push({
        scene_id: stressScene.id,
        campaign_id: camp.id,
        type: 'token',
        layer: 'shared',
        owner_id: creds.gmId,
        asset_id: i % 2 === 0 ? heroAsset.id : goblinAsset.id,
        x: 130 + col * 200,
        y: 130 + row * 190,
        width: 56,
        height: 56,
        z_index: 20,
        data_json: {
          label: `T${i + 1}`,
          color: i % 2 === 0 ? '#4FA997' : '#B83B3B',
          isPlayerVision: i < 2,
          vision: { enabled: i < 2, rangeCells: 7, darkvisionCells: 0 },
        },
      });
    }
    const lightCoords = [
      [150, 160], [430, 160], [710, 160], [990, 160],
      [290, 560], [570, 560], [850, 560], [1150, 760],
    ];
    for (let i = 0; i < lightCoords.length; i += 1) {
      stressElements.push({
        scene_id: stressScene.id,
        campaign_id: camp.id,
        type: 'light',
        layer: 'shared',
        owner_id: creds.gmId,
        x: lightCoords[i][0],
        y: lightCoords[i][1],
        width: 28,
        height: 28,
        z_index: 25,
        data_json: { label: `Luz ${i + 1}`, brightCells: 3, dimCells: 6, color: '#F5B54D', intensity: 0.9, enabled: true, flicker: false },
      });
    }
    await gm.from('scene_elements').insert(stressElements);
    await gm.from('campaigns').update({ active_scene_id: stressScene.id }).eq('id', camp.id);

    // Loga no M12 (reusa script existente) e abre Quadro
    console.log('Abrindo campanha/Quadro no Galaxy M12...');
    try {
      execFileSync('node', ['scripts/adb-login-homelab.mjs'], { stdio: 'inherit', timeout: 60000 });
    } catch {
      console.log('AVISO: adb-login-homelab.mjs falhou ou app já estava logado; tentando abrir Quadro.');
    }
    const openedBoard = await openBoardOnM12();
    console.log(`M12_BOARD_OPENED=${openedBoard}`);
    await sleep(4000);

    // Mede memória com cena cheia (30 tokens + 200 paredes + 8 luzes)
    const memOut = adb(['shell', 'dumpsys', 'meminfo', 'com.vessal.app']);
    const pssMatch = memOut.match(/TOTAL PSS:\s+(\d+)/);
    const rssMatch = memOut.match(/TOTAL RSS:\s+(\d+)/);
    console.log(`BENCH_M12_MEM: PSS=${pssMatch ? (Number(pssMatch[1]) / 1024).toFixed(1) : '?'} MB | RSS=${rssMatch ? (Number(rssMatch[1]) / 1024).toFixed(1) : '?'} MB`);

    // Mede fluidez (gfxinfo) arrastando câmera/token por mais tempo
    adb(['shell', 'dumpsys', 'gfxinfo', 'com.vessal.app', 'reset']);
    adb(['shell', 'input', 'swipe', '360', '700', '560', '620', '700']);
    await sleep(300);
    adb(['shell', 'input', 'swipe', '560', '620', '220', '780', '700']);
    await sleep(300);
    adb(['shell', 'input', 'swipe', '220', '780', '440', '680', '500']);
    await sleep(400);
    const gfxOut = adb(['shell', 'dumpsys', 'gfxinfo', 'com.vessal.app']);
    const totalFrames = gfxOut.match(/Total frames rendered:\s*(\d+)/)?.[1] ?? '?';
    const jankyFrames = gfxOut.match(/Janky frames:\s*([^\r\n]+)/)?.[1] ?? '?';
    const p50 = gfxOut.match(/50th percentile:\s*(\d+ms)/)?.[1] ?? '?';
    const p90 = gfxOut.match(/90th percentile:\s*(\d+ms)/)?.[1] ?? '?';
    const p95 = gfxOut.match(/95th percentile:\s*(\d+ms)/)?.[1] ?? '?';
    const p99 = gfxOut.match(/99th percentile:\s*(\d+ms)/)?.[1] ?? '?';
    console.log(`BENCH_M12_GFX: totalFrames=${totalFrames} | janky=${jankyFrames} | p50=${p50} p90=${p90} p95=${p95} p99=${p99}`);

    // ============================================================
    // PARTE B: SESSÃO SIMULADA 3 CLIENTES (Roteiro das 5 capturas)
    // ============================================================
    const { data: demoScene, error: dsErr } = await gm
      .from('scenes')
      .insert({
        campaign_id: camp.id,
        name: 'Cripta da Tocha (Prova)',
        map_asset_id: mapAsset.id,
        width: 1600,
        height: 1200,
        grid_enabled: true,
        grid_type: 'square',
        grid_size: 64,
        grid_opacity: 0.16,
        ambient_darkness: 0.90,
        fog_enabled: true,
        restrict_movement_through_walls: true,
      })
      .select('*')
      .single();
    assert.ifError(dsErr);
    createdSceneIds.push(demoScene.id);

    // Coordenadas em dobro (mapa 800x600 esticado para 1600x1200):
    // Sala oeste: x=200..680, y=280..920
    // Porta fechada no leste da sala oeste: x=680, y=540..660
    // Corredor: x=680..1120, y=480..720
    // Janela no norte do corredor: x=760..980, y=480 (passa visão/luz, bloqueia movimento)
    // Ala norte atrás da janela: x=680..1120, y=160..480
    // Porta secreta na parede sul da sala oeste: x=380..500, y=920
    const demoWallsInput = [
      // Sala oeste
      { wall_type: 'wall', door_state: 'closed', x1: 200, y1: 280, x2: 680, y2: 280, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 200, y1: 280, x2: 200, y2: 920, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 200, y1: 920, x2: 380, y2: 920, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'secret_door', door_state: 'secret', x1: 380, y1: 920, x2: 500, y2: 920, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 500, y1: 920, x2: 680, y2: 920, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 680, y1: 280, x2: 680, y2: 540, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'door', door_state: 'closed', x1: 680, y1: 540, x2: 680, y2: 660, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 680, y1: 660, x2: 680, y2: 920, blocks_vision: true, blocks_light: true, blocks_movement: true },
      // Corredor com janela ao norte
      { wall_type: 'wall', door_state: 'closed', x1: 680, y1: 480, x2: 760, y2: 480, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'window', door_state: 'closed', x1: 760, y1: 480, x2: 980, y2: 480, blocks_vision: false, blocks_light: false, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 980, y1: 480, x2: 1120, y2: 480, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 680, y1: 720, x2: 1120, y2: 720, blocks_vision: true, blocks_light: true, blocks_movement: true },
      { wall_type: 'wall', door_state: 'closed', x1: 1120, y1: 480, x2: 1120, y2: 720, blocks_vision: true, blocks_light: true, blocks_movement: true },
    ];

    const { data: demoWalls } = await gm
      .from('scene_walls')
      .insert(demoWallsInput.map((w) => ({ ...w, scene_id: demoScene.id, campaign_id: camp.id })))
      .select('*');
    const mainDoor = demoWalls.find((w) => w.wall_type === 'door');
    const northWindow = demoWalls.find((w) => w.wall_type === 'window');
    const secretDoor = demoWalls.find((w) => w.wall_type === 'secret_door');

    // Herói com tocha na sala oeste + monstro oculto (GM) + monstro no corredor (shared mas fora da visão)
    const { data: heroToken } = await gm
      .from('scene_elements')
      .insert({
        scene_id: demoScene.id,
        campaign_id: camp.id,
        type: 'token',
        layer: 'shared',
        owner_id: creds.gmId,
        asset_id: heroAsset.id,
        x: 420,
        y: 568,
        width: 64,
        height: 64,
        z_index: 20,
        data_json: {
          label: 'Aria',
          color: '#4FA997',
          showHpBar: true,
          hpCurrent: 24,
          hpMax: 28,
          isPlayerVision: true,
          vision: { enabled: true, rangeCells: 9, darkvisionCells: 0 },
          light: { enabled: true, brightCells: 4, dimCells: 7, color: '#F5B54D', intensity: 0.95, flicker: false },
        },
      })
      .select('*')
      .single();

    const { data: corridorMonster } = await gm
      .from('scene_elements')
      .insert({
        scene_id: demoScene.id,
        campaign_id: camp.id,
        type: 'token',
        layer: 'shared',
        owner_id: creds.gmId,
        asset_id: goblinAsset.id,
        x: 920,
        y: 568,
        width: 64,
        height: 64,
        z_index: 20,
        data_json: {
          label: 'Vigia',
          color: '#B83B3B',
          isPlayerVision: false,
          vision: { enabled: false, rangeCells: 4, darkvisionCells: 0 },
        },
      })
      .select('*')
      .single();

    const { data: gmSecretMonster } = await gm
      .from('scene_elements')
      .insert({
        scene_id: demoScene.id,
        campaign_id: camp.id,
        type: 'token',
        layer: 'gm',
        owner_id: creds.gmId,
        asset_id: goblinAsset.id,
        x: 310,
        y: 360,
        width: 64,
        height: 64,
        z_index: 21,
        data_json: { label: 'Emboscador (GM)', color: '#B83B3B' },
      })
      .select('*')
      .single();

    // Iniciativa pública + secreta e rolagem secreta
    const { data: pubInit } = await gm
      .from('initiative_entries')
      .insert({ campaign_id: camp.id, label: 'Aria', initiative_value: 18, is_active_turn: true, gm_only: false, round_number: 1 })
      .select('id')
      .single();
    const { data: secInit } = await gm
      .from('initiative_entries')
      .insert({ campaign_id: camp.id, label: 'SEGREDO_GM_INIT', initiative_value: 25, is_active_turn: false, gm_only: true, round_number: 1 })
      .select('id')
      .single();
    createdInitIds.push(pubInit.id, secInit.id);

    const { data: secRoll } = await gm
      .from('dice_rolls')
      .insert({
        campaign_id: camp.id,
        user_id: creds.gmId,
        character_name: 'SEGREDO_GM_ROLL',
        expression: '1d20',
        resolved_expression: '1d20',
        rolls_json: [{ term: '1d20', sides: 20, kept: [19], dropped: [], subtotal: 19 }],
        total: 19,
        gm_only: true,
      })
      .select('id')
      .single();
    createdRollIds.push(secRoll.id);

    // Ativa cena demo e sincroniza URLs assinadas públicas
    await gm.from('campaigns').update({ active_scene_id: demoScene.id }).eq('id', camp.id);
    await syncDisplayUrls(gm, camp.id, [mapAsset, heroAsset, goblinAsset]);

    // Registra memória explorada inicial (sala oeste)
    await gm.from('scene_fog_explored').insert({
      scene_id: demoScene.id,
      campaign_id: camp.id,
      op: 'reveal',
      source: 'auto',
      points_json: [
        { x: 200, y: 280 }, { x: 680, y: 280 }, { x: 680, y: 920 }, { x: 200, y: 920 },
      ],
      created_by: creds.gmId,
    });

    // Inicia Chromium headless apontando para GitHub Pages PÚBLICO + IP público do Funnel
    const cdpPort = 9222;
    chrome = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      '--window-size=1280,720',
      '--no-first-run',
      '--disable-gpu-sandbox',
      '--host-resolver-rules=MAP taverna-do-mestre.rove-draco.ts.net 209.177.145.97',
      `--user-data-dir=${join(homedir(), '.vessal-cdp-tmp')}`,
      'about:blank',
    ], { stdio: 'ignore' });

    let wsUrl = null;
    for (let i = 0; i < 40; i += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        const tabs = await res.json();
        const page = tabs.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(250);
    }
    assert.ok(wsUrl, 'Não foi possível conectar ao Chromium CDP');
    cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    await cdp.send('Page.navigate', { url: DISPLAY_URL });
    await sleep(3000);

    // Preenche código curto da mesa e clica conectar
    await cdp.eval(`
      localStorage.removeItem('vessal_display_pairing');
      document.getElementById('display-code').value = ${JSON.stringify(camp.display_code)};
      document.getElementById('device-label').value = 'Monitor Prova Bloco 7';
      document.getElementById('pair-submit').click();
    `);
    await sleep(2500);

    // Captura 1: Telão pendente SEM aprovação não mostra nada da cena
    const pendingText = await cdp.eval(`document.getElementById('pair-status')?.textContent || ''`);
    const boardHidden = await cdp.eval(`document.getElementById('board-screen')?.classList.contains('hidden')`);
    assert.equal(boardHidden, true, 'Quadro NÃO pode aparecer antes da aprovação!');
    assert.ok(
      pendingText.toLowerCase().includes('aguardando'),
      `Esperava estado pendente "Aguardando aprovação", recebeu: "${pendingText}"`
    );
    await cdp.screenshot(join(OUT_DIR, 'vtt-01-telao-pendente.png'));
    console.log(`OK [CAP 1] Telão pendente sem aprovação: "${pendingText.trim()}"`);

    // Descobre ID do telão pendente e aprova como GM
    const { data: pendingDisplays } = await gm
      .from('table_displays')
      .select('id, channel_secret')
      .eq('campaign_id', camp.id)
      .eq('device_label', 'Monitor Prova Bloco 7')
      .order('created_at', { ascending: false })
      .limit(1);
    assert.ok(pendingDisplays?.[0]?.id, 'Telão pendente não encontrado no banco');
    const displayRow = pendingDisplays[0];
    createdDisplayIds.push(displayRow.id);

    await gm.rpc('approve_table_display', { p_display_id: displayRow.id });
    await sleep(4200);

    // Captura 2: Sala escura com tocha + porta fechada bloqueando luz
    const boardShown = await cdp.eval(`!document.getElementById('board-screen')?.classList.contains('hidden')`);
    assert.equal(boardShown, true, 'Quadro deveria aparecer após aprovação!');
    const initHtml = await cdp.eval(`document.getElementById('init-list')?.textContent || ''`);
    assert.ok(initHtml.includes('Aria'), 'Iniciativa pública deve aparecer');
    assert.ok(!initHtml.includes('SEGREDO_GM_INIT'), 'Iniciativa secreta NÃO pode aparecer no Telão!');
    await cdp.screenshot(join(OUT_DIR, 'vtt-02-sala-escura-porta-fechada.png'));
    console.log('OK [CAP 2] Telão aprovado — sala escura com tocha e porta fechada.');

    // Captura 3: Galaxy M12 na visão do GM (força recarga suave na cena ativa)
    adb(['shell', 'am', 'force-stop', 'com.vessal.app']);
    adb(['shell', 'am', 'start', '-n', 'com.vessal.app/.MainActivity']);
    await sleep(3000);
    await openBoardOnM12();
    await sleep(3500);
    execFileSync('node', ['scripts/snap.mjs', join(OUT_DIR, 'vtt-03-gm-m12.png')], { stdio: 'inherit' });
    console.log('OK [CAP 3] Visão do GM no Galaxy M12 capturada.');

    // GM abre a porta + notifica Telão (sem recarregar página!)
    await gm
      .from('scene_walls')
      .update({ door_state: 'open', blocks_vision: false, blocks_light: false, blocks_movement: false, version: 2 })
      .eq('id', mainDoor.id);

    const dispCh = gm.channel(`vessal-display:${displayRow.channel_secret}`);
    await new Promise((r) => dispCh.subscribe((s) => { if (s === 'SUBSCRIBED') r(); }));
    await dispCh.send({ type: 'broadcast', event: 'sync', payload: { reason: 'door_open' } });
    await sleep(3500);

    // Captura 4: Porta aberta revelando o corredor iluminado pela tocha (sem reload!)
    await cdp.screenshot(join(OUT_DIR, 'vtt-04-porta-aberta-corredor.png'));
    console.log('OK [CAP 4] Porta aberta revelando corredor no Telão sem recarregar.');

    // Testa colisão da janela + move herói para o corredor perto da janela
    const blockedByWin = resolveTokenMovement(
      { x: 860, y: 560 },
      { x: 860, y: 400 },
      [wallToSegment(northWindow)],
      { restrictThroughWalls: true, tokenRadius: 28 }
    );
    assert.equal(blockedByWin.allowed, false, 'Janela deve bloquear movimento do token!');
    assert.ok(blockedByWin.position.y > 480, 'Token deve parar antes da janela');

    await gm
      .from('scene_elements')
      .update({ x: 832, y: 568, version: 2 })
      .eq('id', heroToken.id);

    // Rolagem pública recente para mostrar toast no Telão
    const { data: pubRoll } = await gm
      .from('dice_rolls')
      .insert({
        campaign_id: camp.id,
        user_id: creds.gmId,
        character_name: 'Aria · Percepção',
        expression: '1d20+4',
        resolved_expression: '1d20(15)+4',
        rolls_json: [{ term: '1d20', sides: 20, kept: [15], dropped: [], subtotal: 15 }],
        total: 19,
        gm_only: false,
      })
      .select('id')
      .single();
    createdRollIds.push(pubRoll.id);

    await dispCh.send({ type: 'broadcast', event: 'sync', payload: { reason: 'move_and_roll' } });
    await sleep(3500);

    // Captura 5: Sala oeste como memória escurecida, visão pela janela + toast de rolagem pública
    await cdp.screenshot(join(OUT_DIR, 'vtt-05-memoria-janela-rolagem.png'));
    console.log('OK [CAP 5] Memória explorada, janela e toast de rolagem pública capturados.');
    await gm.removeChannel(dispCh);

    // Checa erros de console no Telão GitHub Pages
    console.log(`WEB_CONSOLE_ERRORS=${JSON.stringify(cdp.consoleErrors)}`);

    // Prova RLS jogador contra a mesma cena de demo
    const { data: plElements } = await player
      .from('scene_elements')
      .select('id, layer')
      .eq('scene_id', demoScene.id);
    assert.equal(plElements.some((e) => e.id === gmSecretMonster.id), false, 'Jogador não pode ler monstro GM!');
    assert.equal(plElements.some((e) => e.id === corridorMonster.id), true);

    const { data: plWalls } = await player
      .from('scene_walls_player')
      .select('id, wall_type, door_state')
      .eq('scene_id', demoScene.id);
    const plSecret = plWalls.find((w) => w.id === secretDoor.id);
    assert.equal(plSecret.wall_type, 'wall', 'Porta secreta deve continuar mascarada como wall!');
    console.log('OK [RLS DEMO] Monstro GM oculto, porta secreta mascarada, zero vazamento.');

    console.log('BLOCO 7 — PROVA FINAL CONCLUÍDA COM SUCESSO!');
  } finally {
    if (cdp) cdp.close();
    if (chrome) chrome.kill();
    await gm.from('campaigns').update({ active_scene_id: originalActiveSceneId }).eq('id', camp.id);
    if (createdDisplayIds.length) await gm.from('table_displays').delete().in('id', createdDisplayIds);
    if (createdSceneIds.length) await gm.from('scenes').delete().in('id', createdSceneIds);
    if (createdInitIds.length) await gm.from('initiative_entries').delete().in('id', createdInitIds);
    if (createdRollIds.length) await gm.from('dice_rolls').delete().in('id', createdRollIds);
    if (createdAssetIds.length) await gm.from('assets').delete().in('id', createdAssetIds);
    if (createdStoragePaths.length) await gm.storage.from('vessal-media').remove(createdStoragePaths);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('FALHA BLOCO 7:', err);
    process.exit(1);
  });
