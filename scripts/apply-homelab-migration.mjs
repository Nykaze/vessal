/**
 * Aplica uma migration SQL no Postgres do home lab via túnel SSH + psql em container local.
 * Lê POSTGRES_PASSWORD apenas em memória e nunca imprime segredos.
 */
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import net from 'node:net';

const sqlPath = process.argv[2];
if (!sqlPath) {
  console.error('Uso: node scripts/apply-homelab-migration.mjs <arquivo.sql>');
  process.exit(1);
}

const fullSqlPath = resolve(sqlPath);
const sqlContent = readFileSync(fullSqlPath, 'utf8');
const sshKey = join(homedir(), '.ssh', 'id_ed25519_taverna');
const host = 'umbrel@100.74.216.1';
const localPort = 15433;

function fetchPgPassword() {
  const py = [
    "for line in open('/home/umbrel/vessal-supabase/.env'):",
    "    s = line.strip()",
    "    if s.startswith('POSTGRES_PASSWORD='):",
    "        print(s.split('=', 1)[1].strip())",
    "        break",
  ].join('\n');
  const b64 = Buffer.from(py, 'utf8').toString('base64');
  const out = execFileSync(
    'ssh',
    ['-i', sshKey, '-o', 'BatchMode=yes', host, `echo ${b64} | base64 -d | python3 -`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  ).trim();
  if (!out) throw new Error('POSTGRES_PASSWORD vazio ou não encontrado no home lab.');
  return out;
}

function waitForPort(port, timeoutMs = 10000) {
  const start = Date.now();
  return new Promise((resolvePromise, reject) => {
    const attempt = () => {
      const sock = net.createConnection({ host: '127.0.0.1', port });
      sock.once('connect', () => {
        sock.destroy();
        resolvePromise();
      });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timeout aguardando túnel na porta ${port}`));
        } else {
          setTimeout(attempt, 200);
        }
      });
    };
    attempt();
  });
}

async function main() {
  const pgPassword = fetchPgPassword();
  const tunnel = spawn(
    'ssh',
    [
      '-i', sshKey,
      '-o', 'BatchMode=yes',
      '-o', 'ExitOnForwardFailure=yes',
      '-N',
      '-L', `${localPort}:127.0.0.1:15432`,
      host,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  let tunnelErr = '';
  tunnel.stderr.on('data', (chunk) => {
    tunnelErr += chunk.toString('utf8');
  });

  try {
    await waitForPort(localPort, 10000);
    execFileSync(
      'docker',
      [
        'run', '--rm', '-i',
        '--add-host=host.docker.internal:host-gateway',
        '-e', 'PGPASSWORD',
        'postgres:17-alpine',
        'psql',
        '-h', 'host.docker.internal',
        '-p', String(localPort),
        '-U', 'supabase_admin',
        '-d', 'postgres',
        '-v', 'ON_ERROR_STOP=1',
      ],
      {
        input: sqlContent,
        env: { ...process.env, PGPASSWORD: pgPassword },
        stdio: ['pipe', 'inherit', 'inherit'],
      }
    );
    console.log(`OK: migration aplicada com sucesso (${fullSqlPath}).`);
  } catch (err) {
    if (tunnelErr) console.error('SSH stderr:', tunnelErr);
    throw new Error(`Falha ao executar psql (exit=${err?.status ?? 'desconhecido'}).`);
  } finally {
    tunnel.kill();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
