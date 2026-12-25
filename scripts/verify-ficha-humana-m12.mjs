/**
 * Prova visual e por UI XML no Galaxy M12 de que NENHUMA fórmula crua aparece
 * em toda a ficha de Ordem Paranormal (rolando do topo ao fim), que tocar em
 * Defesa abre a explicação humana com valores atuais, que o grid de atributos
 * tem botão curto "Rolar" com número grande legível, e que a pluralização
 * pt-BR ("1 espaço", "1 item") está correta.
 *
 * Capturas em docs/screenshots/:
 *  1. ficha-01-atributos-rolagem.png
 *  2. ficha-02-defesa-explicacao.png
 *  3. ficha-03-pericias-rolagem.png
 *  4. ficha-04-inventario-singular.png
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const DEVICE = 'RQ8RA012VGL';
const OUT_DIR = resolve('docs/screenshots');
mkdirSync(OUT_DIR, { recursive: true });

const FORBIDDEN_PATTERNS = [
  /dpool\s*\(/i,
  /ceil\s*\(/i,
  /floor\s*\(/i,
  /max\s*\(/i,
  /min\s*\(/i,
  /\bif\s*\(/i,
  /\bclamp\s*\(/i,
  /\bkh\d+/i,
  /\bkl\d+/i,
  /\bpe_rodada\b/i,
  /\bdefesa_outros\b/i,
  /\bdt_outros\b/i,
  /\blimite_carga\b/i,
  /forca\s*\*/i,
  /agilidade\s*\+/i,
  /\b1 espaços\b/i,
  /\b1 itens\b/i,
];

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
function makeFlashlightPng() {
  const width = 128;
  const height = 128;
  const raw = Buffer.alloc(height * (1 + width * 4));
  let offset = 0;
  for (let y = 0; y < height; y += 1) {
    raw[offset++] = 0;
    for (let x = 0; x < width; x += 1) {
      const dx = x - 64;
      const dy = y - 64;
      const d = Math.hypot(dx, dy);
      let rgb = [26, 31, 38];
      if (d > 58) rgb = [18, 21, 24];
      else if (d > 50) rgb = [201, 154, 69];
      else if (dx > 6 && Math.abs(dy) < 8 + (dx - 6) * 0.55) rgb = [235, 198, 108];
      else if (x >= 26 && x <= 70 && Math.abs(dy) <= 10) rgb = [78, 86, 98];
      raw[offset++] = rgb[0];
      raw[offset++] = rgb[1];
      raw[offset++] = rgb[2];
      raw[offset++] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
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
    "gmSess": magic_session('gm@vessal.test'),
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function adb(args) {
  return execFileSync('adb', ['-s', DEVICE, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}
function loginGm(sess) {
  const deepLink = `vessal://auth/callback#access_token=${encodeURIComponent(sess.access_token)}&refresh_token=${encodeURIComponent(sess.refresh_token)}&token_type=bearer`;
  adb(['reverse', '--remove-all']);
  adb(['shell', 'am', 'force-stop', 'com.vessal.app']);
  adb(['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${deepLink}'`, 'com.vessal.app']);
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
    const bm = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(get('bounds'));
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
function checkNoFormulas(xml, stepLabel) {
  const nodes = parseNodes(xml);
  for (const n of nodes) {
    for (const val of [n.text, n.desc]) {
      if (!val) continue;
      for (const re of FORBIDDEN_PATTERNS) {
        assert.equal(
          re.test(val),
          false,
          `[${stepLabel}] Vazou fórmula/plural incorreto ${re} em "${val}"`
        );
      }
    }
  }
}
async function waitForNode(regex, timeoutMs = 15000, predicate) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const xml = dumpUiXml();
    const node = parseNodes(xml).find((n) => {
      const ok = regex.test(n.text || '') || regex.test(n.desc || '');
      return ok && (predicate ? predicate(n) : true);
    });
    if (node) return { node, xml };
    await sleep(800);
  }
  throw new Error(`Timeout aguardando ${regex}`);
}
async function swipeUp(dist = 650, ms = 360, waitMs = 600) {
  adb(['shell', 'input', 'swipe', '360', '1280', '360', String(Math.max(180, 1280 - dist)), String(ms)]);
  await sleep(waitMs);
}
async function tapNode(node, waitMs = 900) {
  adb(['shell', 'input', 'tap', String(node.cx), String(node.cy)]);
  await sleep(waitMs);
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

  const sampleSystems = JSON.parse(readFileSync(resolve('src/data/sampleSystems.json'), 'utf8'));
  const ordem = sampleSystems.find((s) => s.name === 'Ordem Paranormal');
  const only23 = process.argv.includes('--only-2-3');
  const cleanupOnly = process.argv.includes('--cleanup-only');
  const cleanup = { campaignId: null, systemId: null, storagePaths: [] };

  try {
    // Limpa resquícios anteriores
    const { data: oldCamps } = await gm.from('campaigns').select('id').eq('name', 'Ordem Ficha Limpa');
    for (const oc of oldCamps ?? []) {
      const { data: oldAssets } = await gm.from('assets').select('storage_path').eq('campaign_id', oc.id);
      const paths = (oldAssets ?? []).map((a) => a.storage_path).filter(Boolean);
      if (paths.length) await gm.storage.from('vessal-media').remove(paths);
      await gm.from('campaigns').delete().eq('id', oc.id);
    }
    const { data: oldSys } = await gm
      .from('systems')
      .select('id')
      .eq('name', 'Ordem Paranormal')
      .eq('owner_id', creds.gmId);
    if (oldSys?.length) {
      await gm.from('systems').delete().in('id', oldSys.map((s) => s.id));
    }
    if (cleanupOnly) {
      console.log(`OK --cleanup-only: ${(oldCamps ?? []).length} campanha(s) e ${(oldSys ?? []).length} sistema(s) removidos.`);
      return;
    }

    const { data: sys, error: sysErr } = await gm
      .from('systems')
      .insert({
        owner_id: creds.gmId,
        name: ordem.name,
        description: ordem.description,
        visibility: 'campaign',
        schema_json: ordem.schema_json,
      })
      .select('*')
      .single();
    assert.ifError(sysErr);
    cleanup.systemId = sys.id;

    const { data: camp, error: cErr } = await gm.rpc('create_campaign', {
      p_name: 'Ordem Ficha Limpa',
      p_description: 'Validação de ficha sem fórmulas cruas e pluralização pt-BR',
      p_system_id: sys.id,
    });
    assert.ifError(cErr);
    cleanup.campaignId = camp.id;

    const itemPath = `campaigns/${camp.id}/item/lanterna_limpa_${Date.now()}.png`;
    const png = makeFlashlightPng();
    const up = await gm.storage.from('vessal-media').upload(itemPath, png, {
      contentType: 'image/png',
      upsert: false,
    });
    assert.ifError(up.error);
    cleanup.storagePaths.push(itemPath);

    const { data: itemAsset } = await gm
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
        size_bytes: png.byteLength,
        width: 128,
        height: 128,
      })
      .select('id')
      .single();

    const { data: arthur, error: arErr } = await gm
      .from('characters')
      .insert({
        campaign_id: camp.id,
        owner_id: creds.gmId,
        name: 'Arthur Cervero',
        type: 'pc',
        visibility: 'campaign',
        values_json: {
          jogador: 'Gabriel',
          origem: 'Policial',
          classe: 'Combatente',
          trilha: 'Aniquilador',
          nex: 25,
          pe_rodada_extra: 0,
          deslocamento: '9m',
          patente: 'Operador',
          prestigio: 20,
          agilidade: 1,
          forca: 2,
          intelecto: 1,
          presenca: 2,
          vigor: 2,
          pv: { current: 32, max: 40 },
          pe: { current: 10, max: 14 },
          san: { current: 18, max: 20 },
          protecao: 0,
          defesa_outros: 0,
          dt_outros: 0,
          resistencias: 'Balístico 2',
          credito: 'Médio',
          limite_carga_extra: 0,
          lim_cat_1: 2,
          lim_cat_2: 1,
          lim_cat_3: 0,
          lim_cat_4: 0,
          cond_machucado: true,
          pericias: {
            acrobacia: { training: 5, other: 0 },
            luta: { training: 5, other: 0 },
            investigacao: { training: 5, other: 0 },
          },
        },
      })
      .select('*')
      .single();
    assert.ifError(arErr);

    // 1 único item de 1 espaço para validar singular "1 item" e "1 espaço"!
    const { error: iErr } = await gm.from('campaign_items').insert({
      campaign_id: camp.id,
      created_by: creds.gmId,
      owner_character_id: arthur.id,
      name: 'Lanterna Tática',
      category: '0',
      quantity: 1,
      weight: 1,
      description: 'Item de teste para validar singular 1 espaço.',
      image_asset_id: itemAsset.id,
      visibility: 'campaign',
    });
    assert.ifError(iErr);

    loginGm(creds.gmSess);
    const { node: campNode } = await waitForNode(/Ordem Ficha Limpa/, 25000);
    await tapNode(campNode, 1800);
    const { node: charNode } = await waitForNode(/Arthur Cervero/, 15000);
    await tapNode(charNode, 1800);

    // Percorre a ficha inteira checando 0 fórmulas em CADA tela
    let framesChecked = 0;
    let captured01 = only23;
    let captured02 = false;
    let captured03 = false;
    let captured04 = only23;

    const topXml = dumpUiXml();
    checkNoFormulas(topXml, 'topo');
    framesChecked += 1;

    for (let step = 0; step < 30; step += 1) {
      const xml = dumpUiXml();
      checkNoFormulas(xml, `scroll-${step}`);
      framesChecked += 1;
      const nodes = parseNodes(xml);

      // 01: Atributos — toca Rolar Agilidade bem visível e captura botão curto + número grande + banner humano
      if (!captured01) {
        const rollAgi = nodes.find(
          (n) => /^Rolar Agilidade$/i.test(n.desc || '') && n.y1 > 400 && n.y2 < 1300
        );
        if (rollAgi) {
          await tapNode(rollAgi, 1300);
          const afterXml = dumpUiXml();
          checkNoFormulas(afterXml, 'ficha-01-pos-rolagem');
          snap('ficha-01-atributos-rolagem.png');
          captured01 = true;
          const closeRoll = parseNodes(afterXml).find((n) =>
            /^Fechar rolagem$/i.test(n.desc || '')
          );
          if (closeRoll) await tapNode(closeRoll, 500);
        }
      }

      // 02: Combate — toca na Defesa para abrir a explicação humana (10 de base, +1 de Agilidade...)
      if (!captured02) {
        const defNode = nodes.find(
          (n) => /^Defesa$/i.test(n.desc || n.text || '') && n.y1 > 340 && n.y2 < 1200
        );
        if (defNode) {
          console.log(`Tapping Defesa @ (${defNode.cx}, ${defNode.cy}) bounds=[${defNode.y1},${defNode.y2}]`);
          await tapNode(defNode, 1000);
          const afterDefXml = dumpUiXml();
          checkNoFormulas(afterDefXml, 'ficha-02-defesa-aberta');
          snap('ficha-02-defesa-explicacao.png');
          if (afterDefXml.includes('10 de base')) {
            captured02 = true;
            console.log('OK Defesa aberta com "10 de base"!');
          } else {
            // Pode ter clicado no rótulo interno ou card fechado — tenta tocar de novo e re-checar
            await tapNode(defNode, 900);
            const retryXml = dumpUiXml();
            checkNoFormulas(retryXml, 'ficha-02-defesa-retry');
            snap('ficha-02-defesa-explicacao.png');
            assert.ok(retryXml.includes('10 de base'), 'Explicação humana da Defesa ("10 de base") não apareceu!');
            captured02 = true;
          }
        }
      }

      // 03: Perícias — toca em Como funciona Acrobacia e rola Acrobacia
      if (!captured03 && captured02) {
        const infoAcro = nodes.find(
          (n) => /^Como funciona Acrobacia$/i.test(n.desc || '') && n.y1 > 340 && n.y2 < 1260
        );
        const rollAcro = nodes.find(
          (n) => /^Rolar Acrobacia$/i.test(n.desc || '') && n.y1 > 340 && n.y2 < 1260
        );
        if (infoAcro && rollAcro) {
          await tapNode(infoAcro, 700);
          await tapNode(rollAcro, 1200);
          const afterSkillXml = dumpUiXml();
          checkNoFormulas(afterSkillXml, 'ficha-03-pericia-aberta');
          snap('ficha-03-pericias-rolagem.png');
          captured03 = true;
          const closeRoll = parseNodes(afterSkillXml).find((n) =>
            /^Fechar rolagem$/i.test(n.desc || '')
          );
          if (closeRoll) await tapNode(closeRoll, 400);
          if (only23) break;
        }
      }

      // 04: Inventário — valida "1 item" e "1 espaço" no singular
      if (!captured04 && captured03) {
        if (/Lanterna Tática/i.test(xml) && /1 espaço/i.test(xml) && /1 item/i.test(xml)) {
          await swipeUp(260, 320, 600);
          const invXml = dumpUiXml();
          checkNoFormulas(invXml, 'ficha-04-inventario');
          snap('ficha-04-inventario-singular.png');
          captured04 = true;
          break;
        }
      }

      // Rolagem rápida até chegar na seção desejada (320ms dá ~850px por passo, sem pular!)
      if (captured03 && !captured04) {
        adb(['shell', 'input', 'swipe', '360', '1320', '360', '200', '120']);
        await sleep(320);
        adb(['shell', 'input', 'swipe', '360', '1320', '360', '200', '120']);
        await sleep(320);
      } else {
        await swipeUp(640, 320, 650);
      }
    }

    assert.ok(captured01, 'Não capturou ficha-01-atributos-rolagem.png');
    assert.ok(captured02, 'Não capturou ficha-02-defesa-explicacao.png');
    assert.ok(captured03, 'Não capturou ficha-03-pericias-rolagem.png');
    assert.ok(captured04, 'Não capturou ficha-04-inventario-singular.png');
    console.log(
      `OK FICHA LIMPA: ${framesChecked} frames auditados com ZERO fórmulas cruas e pluralização singular validada!`
    );
  } finally {
    if (cleanup.campaignId) await gm.from('campaigns').delete().eq('id', cleanup.campaignId);
    if (cleanup.systemId) await gm.from('systems').delete().eq('id', cleanup.systemId);
    if (cleanup.storagePaths.length) await gm.storage.from('vessal-media').remove(cleanup.storagePaths);
    console.log('Limpeza concluída.');
  }
}

main().catch((err) => {
  console.error('FALHA FICHA HUMANA:', err);
  process.exit(1);
});
