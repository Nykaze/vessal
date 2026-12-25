/**
 * Captura tela do Galaxy M12 como PNG binário limpo (evita corrupção UTF-16LE do PowerShell).
 * Uso: node scripts/snap.mjs <caminho-relativo-png>
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const outPath = process.argv[2];
if (!outPath) {
  console.error('Uso: node scripts/snap.mjs <caminho.png>');
  process.exit(1);
}
mkdirSync(dirname(outPath), { recursive: true });
execFileSync('adb', ['shell', 'screencap', '-p', '/data/local/tmp/vessal_snap.png'], { stdio: 'inherit' });
execFileSync('adb', ['pull', '/data/local/tmp/vessal_snap.png', outPath], { stdio: 'pipe' });
console.log(`Screenshot salva em ${outPath}`);
