import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
const distDir = join(root, 'dist');
const publicDir = join(root, 'public');

function readRootEnvFallback() {
  const envPath = resolve(root, '..', '.env');
  const out = {};
  if (!existsSync(envPath)) return out;
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eq = trimmed.indexOf('=');
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    out[key] = val;
  }
  return out;
}

const fallback = readRootEnvFallback();
const supabaseUrl =
  process.env.VITE_SUPABASE_URL ||
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  fallback.EXPO_PUBLIC_SUPABASE_URL ||
  '';
const supabaseAnonKey =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  fallback.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para gerar o telão.');
  process.exit(1);
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

await esbuild.build({
  entryPoints: [join(root, 'src', 'main.ts')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2020'],
  outfile: join(distDir, 'app.js'),
  define: {
    '__VESSAL_SUPABASE_URL__': JSON.stringify(supabaseUrl),
    '__VESSAL_SUPABASE_ANON_KEY__': JSON.stringify(supabaseAnonKey),
  },
  logLevel: 'warning',
});

mkdirSync(join(distDir, 'admin'), { recursive: true });
await esbuild.build({
  entryPoints: [join(root, 'src', 'admin.ts')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2020'],
  outfile: join(distDir, 'admin', 'admin.js'),
  define: {
    '__VESSAL_SUPABASE_URL__': JSON.stringify(supabaseUrl),
    '__VESSAL_SUPABASE_ANON_KEY__': JSON.stringify(supabaseAnonKey),
  },
  logLevel: 'warning',
});

cpSync(publicDir, distDir, { recursive: true });
const faviconSrc = resolve(root, '..', 'assets', 'favicon.png');
if (existsSync(faviconSrc)) {
  cpSync(faviconSrc, join(distDir, 'favicon.png'));
}
writeFileSync(join(distDir, '.nojekyll'), '');

let totalBytes = 0;
for (const name of readdirSync(distDir)) {
  const full = join(distDir, name);
  const st = statSync(full);
  if (st.isFile()) {
    totalBytes += st.size;
    console.log(`  dist/${name}: ${(st.size / 1024).toFixed(1)} KB`);
  }
}
console.log(`TOTAL web-display/dist: ${(totalBytes / 1024).toFixed(1)} KB`);
