/**
 * Testes puros de comparação semver e detecção de release obrigatória.
 */
import assert from 'node:assert/strict';

function parseSemverParts(input) {
  const clean = String(input ?? '').trim().replace(/^v/i, '');
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(clean);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
function compareSemver(a, b) {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
function parseReleaseMandatory(body) {
  const raw = String(body ?? '').trim();
  const re = /^\s*(?:\[(?:OBRIGAT[ÓO]RIA|MANDATORY)\]|OBRIGAT[ÓO]RIA\s*:\s*true)\s*/gim;
  const mandatory = re.test(raw);
  const cleanNotes = raw
    .replace(/\[(?:OBRIGAT[ÓO]RIA|MANDATORY)\]/gi, '')
    .replace(/OBRIGAT[ÓO]RIA\s*:\s*true/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return {
    mandatory,
    cleanNotes: cleanNotes || 'Nova versão disponível para download.',
  };
}

assert.ok(compareSemver('1.2.0', '1.1.0') > 0);
assert.ok(compareSemver('v2.0.0', '1.9.9') > 0);
assert.ok(compareSemver('1.1.1', '1.1.0') > 0);
assert.equal(compareSemver('1.1.0', '1.1.0'), 0);
assert.ok(compareSemver('1.0.0', '1.1.0') < 0);

const opt = parseReleaseMandatory('Ajuste visual nas fichas\nCorreção no quadro');
assert.equal(opt.mandatory, false);
assert.equal(opt.cleanNotes, 'Ajuste visual nas fichas\nCorreção no quadro');

const req1 = parseReleaseMandatory('[OBRIGATORIA]\nAtualização crítica de segurança');
assert.equal(req1.mandatory, true);
assert.equal(req1.cleanNotes, 'Atualização crítica de segurança');

const req2 = parseReleaseMandatory('[OBRIGATÓRIA] Novo banco');
assert.equal(req2.mandatory, true);
assert.equal(req2.cleanNotes, 'Novo banco');

const req3 = parseReleaseMandatory('OBRIGATORIA: true\nMuda SDK');
assert.equal(req3.mandatory, true);
assert.equal(req3.cleanNotes, 'Muda SDK');

console.log('OK Bloco 3: compareSemver e parseReleaseMandatory validados!');
