/**
 * Script único de release Android do Vessal.
 *
 * Uso:
 *   npm run release:android -- patch [--notes "Resumo da versão"] [--no-build]
 *   npm run release:android -- minor [--notes "Resumo"] [--no-build]
 *   npm run release:android -- major [--notes "Resumo"] [--no-build]
 *   npm run release:android -- 1.2.0 [--notes "Resumo"] [--no-build]
 *   npm run release:android -- 1.1.0 --keep-version [--notes "Recompilar build atual"]
 *
 * Garante:
 *  - Presença da keystore local fora do Git (~/.android/vessal-local.keystore).
 *  - Atualização sincronizada de package.json, app.json, android/app/build.gradle,
 *    android/app/src/main/res/values/strings.xml e src/config/appVersion.ts.
 *  - Typecheck (`npx tsc --noEmit`) antes de gerar o APK.
 *  - Build release assinado arm64-v8a salvo em releases/vessal-vX.Y.Z-buildN.apk.
 *  - Registro da versão na seção "## Histórico de Releases" do HANDOFF.md.
 */
import { createHash } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve('.');
const KEYSTORE_PATH = join(homedir(), '.android', 'vessal-local.keystore');
const JAVA_HOME = 'C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.21.9-hotspot';
const ANDROID_HOME = 'C:\\Users\\gabs\\AppData\\Local\\Android\\Sdk';

function parseArgs(argv) {
  const args = argv.slice(2);
  let target = null;
  let notes = '';
  let noBuild = false;
  let keepVersion = false;

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--no-build') {
      noBuild = true;
    } else if (a === '--keep-version') {
      keepVersion = true;
    } else if (a === '--notes' && args[i + 1]) {
      notes = args[++i];
    } else if (!a.startsWith('--') && !target) {
      target = a;
    }
  }
  return { target, notes, noBuild, keepVersion };
}

function parseSemver(v) {
  const clean = String(v).trim().replace(/^v/i, '');
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(clean);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmpSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function computeNextVersion(current, spec, keepVersion) {
  if (keepVersion) return current;
  const cur = parseSemver(current);
  if (!cur) throw new Error(`Versão atual inválida em package.json: "${current}"`);
  if (!spec) throw new Error('Informe patch, minor, major ou uma versão X.Y.Z (ex.: npm run release:android -- patch).');
  if (spec === 'patch') return `${cur[0]}.${cur[1]}.${cur[2] + 1}`;
  if (spec === 'minor') return `${cur[0]}.${cur[1] + 1}.0`;
  if (spec === 'major') return `${cur[0] + 1}.0.0`;
  const explicit = parseSemver(spec);
  if (!explicit) throw new Error(`Versão alvo inválida: "${spec}". Use patch, minor, major ou X.Y.Z.`);
  const nextStr = explicit.join('.');
  if (cmpSemver(nextStr, current) <= 0) {
    throw new Error(`A nova versão (${nextStr}) deve ser maior que a atual (${current}). Use --keep-version se quiser só recompilar.`);
  }
  return nextStr;
}

function updateHandoff(version, versionCode, sizeMb, shaShort, notes) {
  const handoffPath = join(ROOT, 'HANDOFF.md');
  if (!existsSync(handoffPath)) return;
  let content = readFileSync(handoffPath, 'utf8');
  const today = new Date().toISOString().slice(0, 10);
  const sizeCell = sizeMb ? `${sizeMb} MB` : 'sem build';
  const shaCell = shaShort ? `\`${shaShort}\`` : '—';
  const noteCell = notes || 'Release Android';
  const row = `| \`v${version}\` | \`${versionCode}\` | ${today} | ${sizeCell} | ${shaCell} | ${noteCell} |`;

  const heading = '## Histórico de Releases';
  if (!content.includes(heading)) {
    content =
      content.trimEnd() +
      `\n\n${heading}\n\n| Versão | Build | Data | APK (arm64) | SHA-256 | Notas |\n| --- | --- | --- | --- | --- | --- |\n${row}\n`;
  } else {
    content = content.trimEnd() + `\n${row}\n`;
  }
  writeFileSync(handoffPath, content, 'utf8');
}

function main() {
  const { target, notes, noBuild, keepVersion } = parseArgs(process.argv);

  if (!existsSync(KEYSTORE_PATH)) {
    console.error(`ERRO: Keystore de release não encontrada em ${KEYSTORE_PATH}`);
    console.error('Sem essa keystore o APK não consegue atualizar por cima do app dos testadores. Abortando.');
    process.exit(1);
  }

  const pkgPath = join(ROOT, 'package.json');
  const appJsonPath = join(ROOT, 'app.json');
  const gradlePath = join(ROOT, 'android', 'app', 'build.gradle');
  const stringsPath = join(ROOT, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  const appVersionPath = join(ROOT, 'src', 'config', 'appVersion.ts');

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8'));
  let gradle = readFileSync(gradlePath, 'utf8');
  let stringsXml = readFileSync(stringsPath, 'utf8');

  const currentVersion = pkg.version;
  const codeMatch = /versionCode\s+(\d+)/.exec(gradle);
  if (!codeMatch) throw new Error('Não encontrei versionCode em android/app/build.gradle');
  const currentCode = Number(codeMatch[1]);

  const nextVersion = computeNextVersion(currentVersion, target, keepVersion);
  const nextCode = keepVersion ? currentCode : currentCode + 1;

  console.log(`Versão: ${currentVersion} (build ${currentCode}) -> ${nextVersion} (build ${nextCode})`);

  // 1. package.json
  pkg.version = nextVersion;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

  // 2. app.json
  appJson.expo.version = nextVersion;
  appJson.expo.runtimeVersion = nextVersion;
  appJson.expo.android = appJson.expo.android || {};
  appJson.expo.android.versionCode = nextCode;
  writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2) + '\n', 'utf8');

  // 3. android/app/build.gradle
  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${nextCode}`)
    .replace(/versionName\s+"[^"]+"/, `versionName "${nextVersion}"`);
  writeFileSync(gradlePath, gradle, 'utf8');

  // 4. android/app/src/main/res/values/strings.xml
  if (stringsXml.includes('name="expo_runtime_version"')) {
    stringsXml = stringsXml.replace(
      /<string name="expo_runtime_version">[^<]*<\/string>/,
      `<string name="expo_runtime_version">${nextVersion}</string>`
    );
  } else {
    stringsXml = stringsXml.replace(
      /<\/resources>/,
      `  <string name="expo_runtime_version">${nextVersion}</string>\n</resources>`
    );
  }
  writeFileSync(stringsPath, stringsXml, 'utf8');

  // 5. src/config/appVersion.ts
  writeFileSync(
    appVersionPath,
    `/**\n * Fonte única da versão exibida e comparada em tempo de execução.\n * Atualizada automaticamente por \`npm run release:android\`.\n */\nexport const APP_VERSION = '${nextVersion}';\nexport const APP_VERSION_CODE = ${nextCode};\nexport const APP_RUNTIME_VERSION = '${nextVersion}';\n`,
    'utf8'
  );

  console.log('Arquivos de versão sincronizados.');

  // 6. Typecheck
  console.log('Rodando npx tsc --noEmit...');
  execSync('npx tsc --noEmit', { cwd: ROOT, stdio: 'inherit' });

  let sizeMb = null;
  let shaShort = null;

  if (!noBuild) {
    console.log(`Compilando APK release assinado arm64-v8a (v${nextVersion}, build ${nextCode})...`);
    const env = {
      ...process.env,
      JAVA_HOME: existsSync(JAVA_HOME) ? JAVA_HOME : process.env.JAVA_HOME,
      ANDROID_HOME: existsSync(ANDROID_HOME) ? ANDROID_HOME : process.env.ANDROID_HOME,
      PATH: `${JAVA_HOME}\\bin;${process.env.PATH}`,
    };
    const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
    execFileSync(gradlew, ['assembleRelease', '-PreactNativeArchitectures=arm64-v8a'], {
      cwd: join(ROOT, 'android'),
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    const apkSrc = join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
    if (!existsSync(apkSrc)) throw new Error(`APK não encontrado em ${apkSrc}`);

    const releasesDir = join(ROOT, 'releases');
    mkdirSync(releasesDir, { recursive: true });
    const apkDest = join(releasesDir, `vessal-v${nextVersion}-build${nextCode}.apk`);
    copyFileSync(apkSrc, apkDest);

    const buf = readFileSync(apkDest);
    sizeMb = (buf.byteLength / (1024 * 1024)).toFixed(2);
    const shaFull = createHash('sha256').update(buf).digest('hex');
    shaShort = shaFull.slice(0, 12);

    console.log(`\nAPK gerado: ${apkDest}`);
    console.log(`Tamanho: ${sizeMb} MB (${buf.byteLength} bytes)`);
    console.log(`SHA-256: ${shaFull}`);
  }

  updateHandoff(nextVersion, nextCode, sizeMb, shaShort, notes);
  console.log('HANDOFF.md atualizado.');
}

main();
