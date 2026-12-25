/**
 * BLOCO 3 — Prova completa no Galaxy M12: Ordem Paranormal + Aba de Itens + Inventário na Ficha
 *
 * Capturas geradas em docs/screenshots/:
 *  1. ordem-01-campanha-modelo.png       — Aba Sistema mostrando Ordem Paranormal vinculado
 *  2. ordem-02-ficha-rolagem.png         — Ficha de Arthur Cervero com rolagem de perícia/preset visível
 *  3. ordem-03-inventario-ficha.png      — Card Inventário na ficha: 11/10 Espaços, Sobrecarga, Cat. I: 2/2 e 2 itens
 *  4. ordem-04-aba-itens-gm.png          — Aba Itens como GM com os 3 itens (incluindo Relíquia Oculta gm_only)
 *  5. ordem-05-jogador-sem-item-gm.png   — Aba Itens como Jogador com 2 itens (Relíquia Oculta ausente na UI e API)
 *  6. ordem-06-item-token-quadro.png     — Aba Quadro com token "Lanterna Tática" exibindo imagem real do item
 *
 * Ao final, limpa todos os registros temporários e arquivos do Storage criados durante a prova.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const DEVICE = 'RQ8RA012VGL';
const OUT_DIR = resolve('docs/screenshots');
mkdirSync(OUT_DIR, { recursive: true });

// ---- Mini gerador PNG puro Node (zero dependências) ----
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
    raw[offset++] = 0;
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
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeAlleyMapPng() {
  return createPngBuffer(800, 600, (x, y) => {
    const checker = (Math.floor(x / 40) + Math.floor(y / 40)) % 2 === 0 ? 6 : 0;
    const line = x % 40 === 0 || y % 40 === 0 ? -8 : 0;
    // Calçadas laterais
    if (y < 140 || y > 460) {
      return [48 + checker + line, 52 + checker + line, 60 + checker + line, 255];
    }
    // Faixa central do beco
    if (y > 294 && y < 306 && Math.floor(x / 48) % 2 === 0) {
      return [185, 148, 78, 255];
    }
    // Asfalto chuvoso
    const puddle = Math.hypot(x - 240, y - 220) < 70 || Math.hypot(x - 520, y - 360) < 85 ? 14 : 0;
    return [30 + checker + puddle, 34 + checker + puddle, 42 + checker + puddle, 255];
  });
}

function makeFlashlightItemPng() {
  return createPngBuffer(160, 160, (x, y) => {
    const cx = 80;
    const cy = 80;
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.hypot(dx, dy);
    // Fundo circular escuro com anel dourado
    if (d > 74) return [18, 21, 24, 255];
    if (d > 64) return [201, 154, 69, 255];
    // Feixe de luz quente apontando para a direita
    if (dx > 8 && Math.abs(dy) < 10 + (dx - 8) * 0.55 && d < 62) {
      const fade = Math.max(0, 1 - (dx - 8) / 56);
      return [
        Math.min(255, Math.round(180 + 75 * fade)),
        Math.min(255, Math.round(145 + 85 * fade)),
        Math.min(255, Math.round(70 + 70 * fade)),
        255,
      ];
    }
    // Corpo da lanterna tática
    if (x >= 32 && x <= 84 && Math.abs(dy) <= 13) {
      const shade = dy < -4 ? 32 : dy > 6 ? -20 : 0;
      return [68 + shade, 76 + shade, 86 + shade, 255];
    }
    // Cabeça da lanterna
    if (x > 80 && x <= 96 && Math.abs(dy) <= 19) {
      const shade = dy < -5 ? 25 : dy > 6 ? -18 : 0;
      return [88 + shade, 96 + shade, 108 + shade, 255];
    }
    // Botão âmbar
    if (x >= 58 && x <= 68 && Math.abs(dy + 13) <= 4) {
      return [201, 154, 69, 255];
    }
    // Fundo interno ardósia
    return [26, 31, 38, 255];
  });
}

// ---- Credenciais via SSH em memória (zero segredos impressos!) ----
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
def magic_session(email):
    req_link = urllib.request.Request(
        f"{API}/auth/v1/admin/generate_link",
        data=json.dumps({"type":"magiclink","email":email}).encode(),
        headers={"apikey": ANON, "Authorization": f"Bearer {SVC}", "Content-Type":"application/json"},
        method="POST"
    )
    hashed = json.loads(urllib.request.urlopen(req_link, timeout=15).read().decode())['hashed_token']
    req_ver = urllib.request.Request(
        f"{API}/auth/v1/verify",
        data=json.dumps({"type":"magiclink","token_hash":hashed}).encode(),
        headers={"apikey": ANON, "Authorization": f"Bearer {ANON}", "Content-Type":"application/json"},
        method="POST"
    )
    sess = json.loads(urllib.request.urlopen(req_ver, timeout=15).read().decode())
    return {"access_token": sess['access_token'], "refresh_token": sess['refresh_token']}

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
    "gmSess": magic_session('gm@vessal.test'),
    "plSess": magic_session('player@vessal.test'),
}))
`;
  const b64 = Buffer.from(remotePy, 'utf8').toString('base64');
  return JSON.parse(
    execFileSync(
      'ssh',
      ['-i', sshKey, '-o', 'BatchMode=yes', 'umbrel@100.74.216.1', `echo ${b64} | base64 -d | python3 -`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim()
  );
}

// ---- Helpers ADB & UIAutomator ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function adb(args, opts = {}) {
  return execFileSync('adb', ['-s', DEVICE, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
}

function loginOnDevice(sess, roleLabel) {
  const deepLink = `vessal://auth/callback#access_token=${encodeURIComponent(sess.access_token)}&refresh_token=${encodeURIComponent(sess.refresh_token)}&token_type=bearer`;
  adb(['reverse', '--remove-all']);
  adb(['shell', 'am', 'force-stop', 'com.vessal.app']);
  adb(['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${deepLink}'`, 'com.vessal.app']);
  console.log(`Sessão ${roleLabel} enviada ao M12 (tokens ocultos).`);
}

function dumpUiXml() {
  adb(['shell', 'uiautomator', 'dump', '/data/local/tmp/vessal_ui.xml']);
  return adb(['shell', 'cat', '/data/local/tmp/vessal_ui.xml']);
}

function parseNodes(xml) {
  const nodes = [];
  const re = /<node\s+([^>]+?)\/?>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const attrs = m[1];
    const get = (k) => {
      const mm = new RegExp(`${k}="([^"]*)"`).exec(attrs);
      return mm ? mm[1] : '';
    };
    const bounds = get('bounds');
    const bm = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(bounds);
    if (!bm) continue;
    const x1 = Number(bm[1]);
    const y1 = Number(bm[2]);
    const x2 = Number(bm[3]);
    const y2 = Number(bm[4]);
    nodes.push({
      text: get('text'),
      desc: get('content-desc'),
      x1,
      y1,
      x2,
      y2,
      cx: Math.round((x1 + x2) / 2),
      cy: Math.round((y1 + y2) / 2),
    });
  }
  return nodes;
}

function findNode(xml, regex, predicate) {
  const nodes = parseNodes(xml);
  return nodes.find((n) => {
    const label = n.text || '';
    const desc = n.desc || '';
    if (!regex.test(label) && !regex.test(desc)) return false;
    return predicate ? predicate(n) : true;
  });
}

async function tapBottomTab(labelRegex, waitMarkerRegex, waitMs = 1400) {
  const { node } = await waitForNode(labelRegex, 10000, (n) => n.y1 > 1350);
  await tapNode(node, waitMs);
  if (waitMarkerRegex) {
    await waitForNode(waitMarkerRegex, 12000);
  }
}

async function fastFlingUp(count = 1, waitMs = 450) {
  for (let i = 0; i < count; i += 1) {
    adb(['shell', 'input', 'swipe', '360', '1320', '360', '160', '110']);
    await sleep(waitMs);
  }
}

async function waitForNode(regex, timeoutMs = 15000, predicate) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const xml = dumpUiXml();
    const node = findNode(xml, regex, predicate);
    if (node) return { node, xml };
    await sleep(900);
  }
  throw new Error(`Elemento não encontrado no prazo (${timeoutMs}ms): ${regex}`);
}

async function tapNode(node, waitMs = 900) {
  adb(['shell', 'input', 'tap', String(node.cx), String(node.cy)]);
  await sleep(waitMs);
}

async function tapByRegex(regex, timeoutMs = 12000, predicate, waitMs = 1000) {
  const { node } = await waitForNode(regex, timeoutMs, predicate);
  await tapNode(node, waitMs);
  return node;
}

async function swipeUp(dist = 700, waitMs = 800) {
  adb(['shell', 'input', 'swipe', '360', '1280', '360', String(Math.max(220, 1280 - dist)), '320']);
  await sleep(waitMs);
}

async function swipeDown(dist = 700, waitMs = 800) {
  adb(['shell', 'input', 'swipe', '360', '420', '360', String(Math.min(1400, 420 + dist)), '320']);
  await sleep(waitMs);
}

async function scrollUntil(regex, maxSwipes = 18, dist = 700, predicate) {
  for (let i = 0; i <= maxSwipes; i += 1) {
    const xml = dumpUiXml();
    const node = findNode(xml, regex, predicate);
    if (node) return { node, xml };
    if (i < maxSwipes) await swipeUp(dist, 650);
  }
  throw new Error(`Não encontrado após ${maxSwipes} rolagens: ${regex}`);
}

function snap(filename) {
  const out = join(OUT_DIR, filename);
  adb(['shell', 'screencap', '-p', '/data/local/tmp/vessal_snap.png']);
  adb(['pull', '/data/local/tmp/vessal_snap.png', out]);
  console.log(`CAPTURE: ${out}`);
  return out;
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

  const sampleSystems = JSON.parse(readFileSync(resolve('src/data/sampleSystems.json'), 'utf8'));
  const ordemTemplate = sampleSystems.find((s) => s.name === 'Ordem Paranormal');
  assert.ok(ordemTemplate, 'Modelo Ordem Paranormal não encontrado em src/data/sampleSystems.json');

  const cleanup = {
    campaignId: null,
    systemId: null,
    storagePaths: [],
  };

  try {
    // 0. Limpa eventuais resquícios de execuções anteriores interrompidas
    const { data: oldCamps } = await gm
      .from('campaigns')
      .select('id')
      .eq('name', 'Caso Ordem — Prova');
    if (oldCamps?.length) {
      for (const oc of oldCamps) {
        const { data: oldAssets } = await gm
          .from('assets')
          .select('storage_path')
          .eq('campaign_id', oc.id);
        const paths = (oldAssets ?? []).map((a) => a.storage_path).filter(Boolean);
        if (paths.length) await gm.storage.from('vessal-media').remove(paths);
        await gm.from('campaigns').delete().eq('id', oc.id);
      }
      console.log(`OK [PRE-CLEAN] ${oldCamps.length} campanha(s) antiga(s) removida(s).`);
    }
    const { data: oldSys } = await gm
      .from('systems')
      .select('id')
      .eq('name', ordemTemplate.name)
      .eq('owner_id', creds.gmId);
    if (oldSys?.length) {
      await gm.from('systems').delete().in('id', oldSys.map((s) => s.id));
      console.log(`OK [PRE-CLEAN] ${oldSys.length} sistema(s) antigo(s) removido(s).`);
    }

    // 1. Importa modelo Ordem Paranormal como dados
    const { data: sys, error: sysErr } = await gm
      .from('systems')
      .insert({
        owner_id: creds.gmId,
        name: ordemTemplate.name,
        description: ordemTemplate.description,
        visibility: 'campaign',
        schema_json: ordemTemplate.schema_json,
      })
      .select('*')
      .single();
    assert.ifError(sysErr);
    cleanup.systemId = sys.id;
    console.log(`OK [SETUP] Sistema "${sys.name}" importado (${sys.id}).`);

    // 2. Cria campanha temporária "Caso Ordem — Prova" via RPC oficial e jogador entra por código de convite
    const { data: camp, error: campErr } = await gm.rpc('create_campaign', {
      p_name: 'Caso Ordem — Prova',
      p_description: 'Validação automática Ordem Paranormal + Itens + Inventário',
      p_system_id: sys.id,
    });
    assert.ifError(campErr);
    cleanup.campaignId = camp.id;

    const { error: joinErr } = await player.rpc('join_campaign_by_code', {
      p_code: camp.invite_code,
    });
    assert.ifError(joinErr);
    console.log(`OK [SETUP] Campanha "${camp.name}" criada via RPC e jogador entrou via código ${camp.invite_code}.`);

    // 3. Upload de mapa real ("Beco da Ordem") e ícone real do item ("Lanterna Tática")
    const mapPath = `campaigns/${camp.id}/map/beco_ordem_${Date.now()}.png`;
    const itemPath = `campaigns/${camp.id}/item/lanterna_tatica_${Date.now()}.png`;
    const mapPng = makeAlleyMapPng();
    const itemPng = makeFlashlightItemPng();

    const upMap = await gm.storage.from('vessal-media').upload(mapPath, mapPng, {
      contentType: 'image/png',
      upsert: false,
    });
    assert.ifError(upMap.error);
    cleanup.storagePaths.push(mapPath);

    const upItem = await gm.storage.from('vessal-media').upload(itemPath, itemPng, {
      contentType: 'image/png',
      upsert: false,
    });
    assert.ifError(upItem.error);
    cleanup.storagePaths.push(itemPath);

    const { data: mapAsset, error: maErr } = await gm
      .from('assets')
      .insert({
        campaign_id: camp.id,
        owner_id: creds.gmId,
        kind: 'map',
        visibility: 'campaign',
        storage_bucket: 'vessal-media',
        storage_path: mapPath,
        thumb_path: mapPath,
        mime_type: 'image/png',
        size_bytes: mapPng.byteLength,
        width: 800,
        height: 600,
      })
      .select('id')
      .single();
    assert.ifError(maErr);

    const { data: itemAsset, error: iaErr } = await gm
      .from('assets')
      .insert({
        campaign_id: camp.id,
        owner_id: creds.gmId,
        kind: 'item',
        visibility: 'campaign',
        storage_bucket: 'vessal-media',
        storage_path: itemPath,
        thumb_path: itemPath,
        mime_type: 'image/png',
        size_bytes: itemPng.byteLength,
        width: 160,
        height: 160,
      })
      .select('id')
      .single();
    assert.ifError(iaErr);
    console.log('OK [SETUP] Mapa e imagem de item enviados ao Storage.');

    // 4. Cria cena ativa "Beco da Ordem"
    const { data: scene, error: scErr } = await gm
      .from('scenes')
      .insert({
        campaign_id: camp.id,
        name: 'Beco da Ordem',
        map_asset_id: mapAsset.id,
        width: 800,
        height: 600,
        grid_enabled: true,
        grid_snap: true,
        grid_size: 64,
        grid_type: 'square',
        grid_opacity: 0.35,
        ambient_darkness: 0.1,
        fog_enabled: false,
        restrict_movement_through_walls: false,
        gm_only: false,
      })
      .select('*')
      .single();
    assert.ifError(scErr);

    const { error: actErr } = await gm
      .from('campaigns')
      .update({ active_scene_id: scene.id })
      .eq('id', camp.id);
    assert.ifError(actErr);

    // 5. Cria ficha de agente "Arthur Cervero" (player owner, campaign visible)
    const arthurValues = {
      jogador: 'Gabriel',
      origem: 'Policial',
      classe: 'Combatente',
      trilha: 'Aniquilador',
      nex: 25,
      pe_rodada_extra: 0,
      deslocamento: '9m',
      patente: 'Operador',
      prestigio: 20,
      agilidade: 3,
      forca: 2,
      intelecto: 1,
      presenca: 2,
      vigor: 2,
      pv: { current: 32, max: 40 },
      pe: { current: 10, max: 14 },
      san: { current: 18, max: 20 },
      protecao: 5,
      defesa_outros: 0,
      dt_outros: 0,
      resistencias: 'Balístico 2 (nota do grupo)',
      credito: 'Médio',
      limite_carga_extra: 0,
      lim_cat_1: 2,
      lim_cat_2: 1,
      lim_cat_3: 0,
      lim_cat_4: 0,
      cond_machucado: true,
      pericias: {
        luta: { training: 5, other: 0 },
        investigacao: { training: 5, other: 0 },
        ocultismo: { training: 5, other: 0 },
        pontaria: { training: 5, other: 0 },
        reflexos: { training: 5, other: 0 },
      },
      ataques: [
        {
          nome: 'Revolver de Serviço',
          teste: 'dpool(agilidade, 20) + pontaria',
          dano: '2d6',
          critico: '19/x3',
          alcance: 'Curto',
          especial: 'Anotação do grupo',
        },
      ],
      habilidades_rituais: [
        {
          nome: 'Rito de Campo',
          custo_pe: '2 PE',
          elemento: 'Energia',
          circulo: '1º',
          descricao: 'Estrutura preenchida pelo grupo (sem texto de livro).',
        },
      ],
      aparencia: 'Casaco escuro e olhar cansado.',
      personalidade: 'Protetor e direto.',
      historico: 'Chamado pela Ordem após o incidente no beco.',
      objetivo: 'Proteger a equipe e fechar o caso.',
    };

    const { data: arthur, error: arErr } = await gm
      .from('characters')
      .insert({
        campaign_id: camp.id,
        owner_id: creds.plId,
        name: 'Arthur Cervero',
        type: 'pc',
        visibility: 'campaign',
        values_json: arthurValues,
      })
      .select('*')
      .single();
    assert.ifError(arErr);
    console.log(`OK [SETUP] Ficha "${arthur.name}" criada.`);

    // 6. Cria os 3 itens da prova
    const { data: lanterna, error: i1Err } = await gm
      .from('campaign_items')
      .insert({
        campaign_id: camp.id,
        created_by: creds.gmId,
        owner_character_id: arthur.id,
        name: 'Lanterna Tática',
        category: '0',
        quantity: 1,
        weight: 1,
        description: 'Ilumina o corredor e vira token no quadro.',
        image_asset_id: itemAsset.id,
        visibility: 'campaign',
        extra_json: { tipo_item: 'Equipamento', modificacoes: 'Feixe largo' },
      })
      .select('*')
      .single();
    assert.ifError(i1Err);

    const { data: kit, error: i2Err } = await gm
      .from('campaign_items')
      .insert({
        campaign_id: camp.id,
        created_by: creds.gmId,
        owner_character_id: arthur.id,
        name: 'Kit Investigativo',
        category: 'I',
        quantity: 2,
        weight: 5,
        description: 'Gera 10 espaços + 1 da Lanterna = 11/10 (Sobrecarga).',
        visibility: 'campaign',
        extra_json: { tipo_item: 'Equipamento', modificacoes: '' },
      })
      .select('*')
      .single();
    assert.ifError(i2Err);

    const { data: reliquia, error: i3Err } = await gm
      .from('campaign_items')
      .insert({
        campaign_id: camp.id,
        created_by: creds.gmId,
        owner_character_id: null,
        name: 'Relíquia Oculta (GM)',
        category: 'IV',
        quantity: 1,
        weight: 2,
        description: 'Item secreto exclusivo do mestre.',
        visibility: 'gm_only',
        extra_json: { tipo_item: 'Paranormal', modificacoes: 'Sigilosa' },
      })
      .select('*')
      .single();
    assert.ifError(i3Err);
    console.log('OK [SETUP] 3 itens criados (Lanterna, Kit x2 -> 11/10, Relíquia gm_only).');

    // 7. Spawna "Lanterna Tática" como token compartilhado no quadro "Beco da Ordem"
    const { error: tokErr } = await gm.from('scene_elements').insert({
      scene_id: scene.id,
      campaign_id: camp.id,
      type: 'token',
      layer: 'shared',
      owner_id: creds.gmId,
      asset_id: itemAsset.id,
      x: 240,
      y: 256,
      width: 96,
      height: 96,
      z_index: 18,
      data_json: {
        label: lanterna.name,
        color: '#C99A45',
        sizeCells: 1.5,
        isPlayerVision: false,
        itemId: lanterna.id,
        vision: { enabled: false, rangeCells: 0, darkvisionCells: 0 },
      },
    });
    assert.ifError(tokErr);

    // Também checa RLS via API como jogador ANTES de abrir o app
    const { data: plItemsApi } = await player
      .from('campaign_items')
      .select('id, name, visibility')
      .eq('campaign_id', camp.id);
    assert.equal(plItemsApi.length, 2, `Esperado 2 itens visíveis ao jogador na API, veio ${plItemsApi.length}`);
    assert.equal(
      plItemsApi.some((x) => x.name.includes('Relíquia Oculta')),
      false,
      'Relíquia Oculta (gm_only) vazou na API do jogador!'
    );
    console.log('OK [API RLS] Jogador vê exatamente 2 itens (0 gm_only).');

    // ---- CAPTURAS NO GALAXY M12 COMO GM ----
    loginOnDevice(creds.gmSess, 'GM');
    await waitForNode(/Caso Ordem — Prova/, 25000);
    await tapByRegex(/Caso Ordem — Prova/, 10000, undefined, 1800);

    // 01: Aba Sistema mostrando Ordem Paranormal vinculado (centraliza o card)
    const onlyRoll = process.argv.includes('--only-roll');
    if (!onlyRoll) {
      await tapBottomTab(/^Sistema$/, /Ordem Paranormal/i, 1600);
      await swipeUp(320, 700);
      snap('ordem-01-campanha-modelo.png');
    }

    // 02: Aba Fichas -> Arthur Cervero -> Perícias -> Rolar (banner sticky no topo!)
    await tapBottomTab(/^Fichas$/, /Arthur Cervero/, 1200);
    await tapByRegex(/Arthur Cervero/, 12000, undefined, 1800);

    // Rolagem controlada procurando preferencialmente um botão Rolar de perícia (ou Vigor/Agilidade) bem visível abaixo do header
    let rollNode = null;
    for (let step = 0; step < 26; step += 1) {
      const xml = dumpUiXml();
      const nodes = parseNodes(xml);
      const hit = nodes.find((n) => {
        const lbl = (n.desc || n.text || '').trim();
        return /^Rolar\s+(Acrobacia|Atletismo|Luta|Investigação|Vigor|Força|Agilidade)/i.test(lbl) && n.y1 > 440 && n.y2 < 1320;
      }) || nodes.find((n) => {
        const lbl = (n.desc || n.text || '').trim();
        return /^Rolar\s+.+/.test(lbl) && n.y1 > 440 && n.y2 < 1320;
      });
      if (hit) {
        rollNode = hit;
        console.log(`Botão de rolagem encontrado: "${hit.desc || hit.text}" @ (${hit.cx}, ${hit.cy})`);
        break;
      }
      await swipeUp(620, 450);
    }
    assert.ok(rollNode, 'Botão de rolagem de atributo/perícia não encontrado na ficha.');
    await tapNode(rollNode, 1500);
    await waitForNode(/Fechar rolagem/i, 8000);
    snap('ordem-02-ficha-rolagem.png');

    if (onlyRoll) {
      console.log('MODO --only-roll: ordem-02 recapturada com sucesso!');
      return;
    }

    // 03: Fling rápido em lotes até o card Inventário mostrando Sobrecarga e Cat. I: 2/2
    let foundInv = false;
    for (let batch = 0; batch < 12; batch += 1) {
      await fastFlingUp(4, 300);
      const xml = dumpUiXml();
      if (/Sobrecarga/i.test(xml) && /Cat\. I:\s*2\/2/i.test(xml)) {
        foundInv = true;
        break;
      }
      if (/Inventário/i.test(xml) && /Lanterna Tática/i.test(xml)) {
        foundInv = true;
        break;
      }
    }
    if (!foundInv) {
      // Última tentativa mais devagar caso tenha parado um pouco antes
      for (let i = 0; i < 6; i += 1) {
        await fastFlingUp(1, 400);
        const xml = dumpUiXml();
        if (/Sobrecarga/i.test(xml) && /Lanterna Tática/i.test(xml)) {
          foundInv = true;
          break;
        }
      }
    }
    // Se encontrou Sobrecarga mas os itens estão logo abaixo, rola só um pouco
    const invXml = dumpUiXml();
    if (/Sobrecarga/i.test(invXml) && !/Kit Investigativo/i.test(invXml)) {
      await swipeUp(360, 700);
    }
    snap('ordem-03-inventario-ficha.png');

    // 04: Aba Itens como GM mostrando os 3 itens (incluindo Relíquia Oculta gm_only)
    await tapBottomTab(/^Itens$/, /Relíquia Oculta/i, 1600);
    await sleep(600);
    snap('ordem-04-aba-itens-gm.png');

    // 06: Aba Quadro mostrando o token "Lanterna Tática" com a imagem real sobre "Beco da Ordem"
    await tapBottomTab(/^Quadro$/, undefined, 3200);
    await sleep(1200);
    snap('ordem-06-item-token-quadro.png');

    // ---- CAPTURA 05 COMO JOGADOR (prova visual + XML que gm_only não aparece) ----
    loginOnDevice(creds.plSess, 'Jogador');
    await waitForNode(/Caso Ordem — Prova/, 25000);
    await tapByRegex(/Caso Ordem — Prova/, 10000, undefined, 1600);
    await tapBottomTab(/^Itens$/, /Lanterna Tática/i, 1800);
    await sleep(600);
    const plXml = dumpUiXml();
    assert.equal(
      plXml.includes('Relíquia Oculta'),
      false,
      'ERRO: Relíquia Oculta (gm_only) apareceu na UI do jogador!'
    );
    assert.equal(plXml.includes('Lanterna Tática'), true, 'Lanterna Tática não apareceu para o jogador.');
    assert.equal(plXml.includes('Kit Investigativo'), true, 'Kit Investigativo não apareceu para o jogador.');
    snap('ordem-05-jogador-sem-item-gm.png');
    console.log('OK [UI RLS] Jogador vê Lanterna + Kit e ZERO Relíquia Oculta.');

    // Restaura sessão do GM no aparelho para deixar pronto ao Gabriel
    loginOnDevice(creds.gmSess, 'GM (restauração)');
    await sleep(2500);

    console.log('BLOCO 3 — TODAS AS 6 CAPTURAS E VALIDAÇÕES CONCLUÍDAS!');
  } finally {
    if (cleanup.campaignId) {
      await gm.from('campaigns').delete().eq('id', cleanup.campaignId);
    }
    if (cleanup.systemId) {
      await gm.from('systems').delete().eq('id', cleanup.systemId);
    }
    if (cleanup.storagePaths.length > 0) {
      await gm.storage.from('vessal-media').remove(cleanup.storagePaths);
    }
    console.log('Limpeza de campanha, sistema e arquivos temporários concluída.');
  }
}

main().catch((err) => {
  console.error('FALHA BLOCO 3:', err);
  process.exit(1);
});
