/**
 * Publica uma atualização silenciosa (OTA) do Vessal usando o protocolo Expo Updates v1:
 *  1. Exporta o bundle Android + assets via `npx expo export --platform android`.
 *  2. Copia os arquivos para `web-display/public/ota/<runtimeVersion>/<updateId>/`
 *     (limpando versões antigas da mesma runtime para não inchar o repositório).
 *  3. Faz commit e push para `origin/master` (GitHub Pages serve os arquivos estáticos)
 *     e aguarda o `launchAsset.url` responder HTTP 200 (pule com `--no-push`).
 *  4. Registra o manifesto em `public.app_ota_updates` no Postgres do home lab via SSH
 *     (usando `supabase_admin`, sem expor nem commitar nenhum segredo).
 *
 * Uso:
 *   npm run ota:publish -- "Descrição curta do que mudou" [--no-push]
 */
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';

const ROOT = resolve('.');
const EXPORT_DIR = join(ROOT, '.ota-export');
const PAGES_BASE_URL = 'https://nykaze.github.io/vessal';
const SSH_KEY = join(homedir(), '.ssh', 'id_ed25519_taverna');

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.hbc': 'application/javascript',
  '.js': 'application/javascript',
};

function base64UrlSha256(filePath) {
  const buf = readFileSync(filePath);
  return createHash('sha256')
    .update(buf)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function md5Hex(filePath) {
  const buf = readFileSync(filePath);
  return createHash('md5').update(buf).digest('hex');
}

async function waitForHttp200(url, timeoutMs = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (res.status === 200) return true;
    } catch {
      // Ainda propagando no GitHub Pages
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  return false;
}

function registerOnHomeLab(runtimeVersion, releaseNotes, manifest) {
  const payload = JSON.stringify({
    runtime_version: runtimeVersion,
    platform: 'android',
    release_notes: releaseNotes,
    manifest_json: manifest,
  });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64');

  const remotePy = `
import base64, json, subprocess, sys
data = json.loads(base64.b64decode(sys.stdin.read().strip()).decode('utf-8'))
env = {}
for line in open('/home/umbrel/vessal-supabase/.env'):
    line = line.strip()
    if '=' in line and not line.startswith('#'):
        k, v = line.split('=', 1)
        env[k] = v
def esc(s): return s.replace("'", "''")
sql = (
    "UPDATE public.app_ota_updates SET is_active = false "
    "WHERE platform = 'android' AND runtime_version = '" + esc(data['runtime_version']) + "'; "
    "INSERT INTO public.app_ota_updates (id, runtime_version, platform, release_notes, manifest_json, is_active) VALUES ("
    "'" + esc(data['manifest_json']['id']) + "', "
    "'" + esc(data['runtime_version']) + "', "
    "'android', "
    "'" + esc(data['release_notes']) + "', "
    "'" + esc(json.dumps(data['manifest_json'], separators=(',', ':'))) + "'::jsonb, "
    "true);"
)
p = subprocess.run(
    ['docker', 'exec', '-i', '-e', 'PGPASSWORD=' + env['POSTGRES_PASSWORD'], 'vessal-db',
     'psql', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    input=sql, text=True, capture_output=True
)
if p.returncode != 0:
    print('ERR_DB', p.returncode, file=sys.stderr)
    sys.exit(p.returncode)
print('OTA_DB_OK', data['manifest_json']['id'])
`;
  const pyB64 = Buffer.from(remotePy, 'utf8').toString('base64');
  const out = execFileSync(
    'ssh',
    [
      '-i',
      SSH_KEY,
      '-o',
      'BatchMode=yes',
      'umbrel@100.74.216.1',
      `python3 -c "import base64; exec(base64.b64decode('${pyB64}').decode())"`,
    ],
    {
      input: payloadB64,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }
  );
  console.log(out.trim());
}

async function main() {
  const args = process.argv.slice(2);
  const noPush = args.includes('--no-push');
  const releaseNotes = args.find((a) => !a.startsWith('--'))?.trim() || 'Melhorias e correções.';

  const appJson = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8'));
  const runtimeVersion = String(appJson.expo.runtimeVersion || appJson.expo.version);
  const appVersion = String(appJson.expo.version);
  const updateId = randomUUID();
  const createdAt = new Date().toISOString();

  console.log(`Publicando OTA para runtime=${runtimeVersion} (updateId=${updateId})`);
  console.log(`Notas: ${releaseNotes}`);

  rmSync(EXPORT_DIR, { recursive: true, force: true });
  try {
    execSync(`npx expo export --platform android --output-dir .ota-export`, {
      cwd: ROOT,
      stdio: 'inherit',
    });

    const metaPath = join(EXPORT_DIR, 'metadata.json');
    if (!existsSync(metaPath)) {
      throw new Error('metadata.json não foi gerado em .ota-export/.');
    }
    const metadata = JSON.parse(readFileSync(metaPath, 'utf8'));
    const androidMeta = metadata.fileMetadata?.android;
    if (!androidMeta?.bundle) {
      throw new Error('Bundle Android não encontrado em metadata.json.');
    }

    const runtimeDir = join(ROOT, 'web-display', 'public', 'ota', runtimeVersion);
    rmSync(runtimeDir, { recursive: true, force: true });
    const targetDir = join(runtimeDir, updateId);
    const assetsTargetDir = join(targetDir, 'assets');
    mkdirSync(assetsTargetDir, { recursive: true });

    // Bundle (launchAsset)
    const bundleSrc = join(EXPORT_DIR, androidMeta.bundle);
    const bundleExt = extname(androidMeta.bundle) || '.hbc';
    const bundleName = `bundle${bundleExt}`;
    const bundleDest = join(targetDir, bundleName);
    copyFileSync(bundleSrc, bundleDest);

    const launchAsset = {
      hash: base64UrlSha256(bundleDest),
      key: md5Hex(bundleDest),
      contentType: 'application/javascript',
      url: `${PAGES_BASE_URL}/ota/${runtimeVersion}/${updateId}/${bundleName}`,
    };

    // Assets
    const manifestAssets = [];
    for (const a of androidMeta.assets ?? []) {
      const src = join(EXPORT_DIR, a.path);
      if (!existsSync(src)) continue;
      const ext = a.ext ? (a.ext.startsWith('.') ? a.ext : `.${a.ext}`) : extname(a.path);
      const rawKey = md5Hex(src);
      const fileName = `${basename(a.path)}${extname(a.path) ? '' : ext}`;
      const dest = join(assetsTargetDir, fileName);
      copyFileSync(src, dest);
      const mime = MIME_BY_EXT[ext.toLowerCase()] || 'application/octet-stream';
      manifestAssets.push({
        hash: base64UrlSha256(dest),
        key: rawKey,
        contentType: mime,
        fileExtension: ext || undefined,
        url: `${PAGES_BASE_URL}/ota/${runtimeVersion}/${updateId}/assets/${fileName}`,
      });
    }

    const manifest = {
      id: updateId,
      createdAt,
      runtimeVersion,
      launchAsset,
      assets: manifestAssets,
      metadata: {},
      extra: {
        releaseNotes,
        expoClient: {
          name: appJson.expo.name,
          slug: appJson.expo.slug,
          version: appVersion,
          runtimeVersion,
        },
      },
    };

    writeFileSync(join(targetDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(`Bundle + ${manifestAssets.length} assets prontos em web-display/public/ota/${runtimeVersion}/${updateId}/`);

    if (!noPush) {
      execFileSync('git', ['add', `web-display/public/ota/${runtimeVersion}`], { cwd: ROOT, stdio: 'inherit' });
      execFileSync(
        'git',
        ['commit', '-m', `chore(ota): publica atualizacao silenciosa ${runtimeVersion} (${updateId.slice(0, 8)})`],
        { cwd: ROOT, stdio: 'inherit' }
      );
      execFileSync('git', ['push', 'origin', 'master'], { cwd: ROOT, stdio: 'inherit' });

      console.log(`Aguardando GitHub Pages servir ${launchAsset.url}...`);
      const ok = await waitForHttp200(launchAsset.url, 180000);
      if (!ok) {
        throw new Error(`Timeout aguardando HTTP 200 em ${launchAsset.url}. Manifesto NÃO ativado no banco.`);
      }
      console.log('Bundle confirmado com HTTP 200 no GitHub Pages!');
      registerOnHomeLab(runtimeVersion, releaseNotes, manifest);
      console.log('OTA ATIVA! Testadores baixarão silenciosamente na próxima abertura e aplicarão na seguinte.');
    } else {
      console.log('Modo --no-push: arquivos exportados localmente, push e registro no banco pulados.');
    }
  } finally {
    rmSync(EXPORT_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FALHA OTA:', err.message || err);
  process.exit(1);
});
