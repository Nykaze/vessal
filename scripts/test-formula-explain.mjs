/**
 * Testes automatizados do motor genérico de explicação humana e pluralização pt-BR.
 * Cobre Ordem Paranormal, Vice & Ruas e Última Natal.
 * Garante que ZERO sintaxe técnica (dpool, kh, kl, ceil, floor, max, min, if, IDs crus) vaze ao jogador.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evaluateSystemValues } from '../src/engine/formula.ts';
import { rollDiceExpression } from '../src/engine/dice.ts';
import {
  buildFieldLabelMap,
  explainFormulaHuman,
  explainRollExpressionHuman,
  formatRollHuman,
} from '../src/engine/formulaExplain.ts';
import { formatCountPt, formatUnitLabelPt } from '../src/utils/pluralize.ts';

const FORBIDDEN = [
  /\bdpool\b/i,
  /\bkh\d*/i,
  /\bkl\d*/i,
  /\bceil\s*\(/i,
  /\bfloor\s*\(/i,
  /\bmax\s*\(/i,
  /\bmin\s*\(/i,
  /\bif\s*\(/i,
  /\bclamp\s*\(/i,
  /\bpe_rodada\b/i,
  /\bdefesa_outros\b/i,
  /\bdt_outros\b/i,
  /\blimite_carga\b/i,
  /\bstreet_cred\b/i,
  /\bna_lista_boa\b/i,
  /\bdefesa_gelida\b/i,
];

function assertCleanHuman(label, text) {
  assert.ok(text && text.trim().length > 0, `${label}: texto vazio`);
  for (const re of FORBIDDEN) {
    assert.equal(re.test(text), false, `${label}: vazou padrão proibido ${re} em "${text}"`);
  }
}

const systems = JSON.parse(readFileSync(resolve('src/data/sampleSystems.json'), 'utf8'));
const ordem = systems.find((s) => s.name === 'Ordem Paranormal').schema_json;
const vice = systems.find((s) => s.name === 'Vice & Ruas').schema_json;
const natal = systems.find((s) => s.name === 'Última Natal').schema_json;

// 1. Ordem Paranormal — PC
const opValues = {
  nex: 25,
  pe_rodada_extra: 0,
  agilidade: 1,
  forca: 2,
  intelecto: 1,
  presenca: 2,
  vigor: 2,
  protecao: 0,
  defesa_outros: 0,
  dt_outros: 0,
  limite_carga_extra: 0,
  pericias: {
    luta: { training: 5, other: 0 },
  },
};
const opEval = evaluateSystemValues(ordem, opValues, 'pc');
const opLabels = buildFieldLabelMap(ordem, 'pc');

const defExp = explainFormulaHuman('10 + agilidade + protecao + defesa_outros', opEval.scope, opLabels);
console.log('OP Defesa:', defExp.total, '=>', defExp.summary);
assert.equal(defExp.total, 11);
assert.ok(defExp.summary.includes('10 de base'));
assert.ok(defExp.summary.includes('+1 de Agilidade'));
assert.ok(defExp.summary.includes('+0 de Proteção'));
assert.ok(defExp.summary.includes('+0 de Defesa (outros)'));
assertCleanHuman('OP Defesa', defExp.summary);

const peExp = explainFormulaHuman('max(1, ceil(nex / 5)) + pe_rodada_extra', opEval.scope, opLabels);
console.log('OP PE/rodada:', peExp.total, '=>', peExp.summary);
assert.equal(peExp.total, 5);
assertCleanHuman('OP PE/rodada', peExp.summary);

const dtExp = explainFormulaHuman('10 + pe_rodada + presenca + dt_outros', opEval.scope, opLabels);
console.log('OP DT Rituais:', dtExp.total, '=>', dtExp.summary);
assert.equal(dtExp.total, 17);
assert.ok(dtExp.summary.includes('PE por rodada'));
assertCleanHuman('OP DT Rituais', dtExp.summary);

const cargaExp = explainFormulaHuman('max(2, forca * 5) + limite_carga_extra', opEval.scope, opLabels);
console.log('OP Limite Carga:', cargaExp.total, '=>', cargaExp.summary);
assert.equal(cargaExp.total, 10);
assertCleanHuman('OP Limite Carga', cargaExp.summary);

const cargaMin = explainFormulaHuman(
  'max(2, forca * 5) + limite_carga_extra',
  { ...opEval.scope, forca: 0 },
  opLabels
);
console.log('OP Limite Carga (Força 0):', cargaMin.total, '=>', cargaMin.summary);
assert.equal(cargaMin.total, 2);
assertCleanHuman('OP Limite Carga Força 0', cargaMin.summary);

const rollAttrExplain = explainRollExpressionHuman('dpool(agilidade, 20)', opEval.scope, opLabels);
console.log('OP Rolar Agilidade:', rollAttrExplain);
assertCleanHuman('OP Rolar Agilidade', rollAttrExplain);

const rollSkillExplain2 = explainRollExpressionHuman(
  'dpool(forca, 20) + 5',
  opEval.scope,
  opLabels,
  ['+5 de treinamento']
);
console.log('OP Rolar Luta (Força 2):', rollSkillExplain2);
assert.ok(rollSkillExplain2.includes('2 dados de 20'));
assert.ok(rollSkillExplain2.includes('fica com o maior'));
assertCleanHuman('OP Rolar Luta (Força 2)', rollSkillExplain2);

const rollSkillExplain0 = explainRollExpressionHuman(
  'dpool(forca, 20) + 5',
  { ...opEval.scope, forca: 0 },
  opLabels,
  ['+5 de treinamento']
);
console.log('OP Rolar Luta (Força 0):', rollSkillExplain0);
assert.ok(rollSkillExplain0.includes('2 dados de 20'));
assert.ok(rollSkillExplain0.includes('fica com o menor'));
assertCleanHuman('OP Rolar Luta (Força 0)', rollSkillExplain0);

// Banner de rolagem com RNG determinístico
const seq = [0.2, 0.85, 0.5]; // 5, 18, 11
let idx = 0;
const detRng = () => seq[idx++ % seq.length];
const opRoll = rollDiceExpression('dpool(agilidade, 20)', { ...opEval.scope, agilidade: 3 }, detRng);
const opRollText = formatRollHuman(opRoll, { ...opEval.scope, agilidade: 3 }, opLabels);
console.log('OP Banner Rolagem:', opRoll.total, '=>', opRollText);
assert.equal(opRoll.total, 18);
assert.ok(opRollText.includes('3 dados de 20'));
assert.ok(opRollText.includes('maior 18'));
assertCleanHuman('OP Banner Rolagem', opRollText);

// 2. Vice & Ruas
const viceValues = { direcao: 3, tiro: 2, labia: 1, furtividade: 2, street_cred: 2, foragido: true, vida: { current: 18, max: 24 }, colete: { current: 10, max: 10 } };
const viceEval = evaluateSystemValues(vice, viceValues);
const viceLabels = buildFieldLabelMap(vice);
const viceVidaMax = explainFormulaHuman('16 + street_cred * 4', viceEval.scope, viceLabels);
console.log('Vice Vida Máx:', viceVidaMax.total, '=>', viceVidaMax.summary);
assertCleanHuman('Vice Vida Máx', viceVidaMax.summary);
const viceRef = explainFormulaHuman('floor((direcao + furtividade) / 2) + if(foragido, 1, 0)', viceEval.scope, viceLabels);
console.log('Vice Reflexo:', viceRef.total, '=>', viceRef.summary);
assertCleanHuman('Vice Reflexo', viceRef.summary);
const viceRoll = rollDiceExpression('2d6 + direcao', viceEval.scope, () => 0.5);
const viceRollText = formatRollHuman(viceRoll, viceEval.scope, viceLabels);
console.log('Vice Rolagem Direção:', viceRoll.total, '=>', viceRollText);
assertCleanHuman('Vice Rolagem Direção', viceRollText);

// 3. Última Natal
const natalOn = evaluateSystemValues(natal, { espirito: 3, geada: 2, astucia: 2, bravura: 1, nivel: 2, na_lista_boa: true });
const natalOff = evaluateSystemValues(natal, { espirito: 3, geada: 2, astucia: 2, bravura: 1, nivel: 2, na_lista_boa: false });
const natalLabels = buildFieldLabelMap(natal);
const dgOn = explainFormulaHuman('10 + geada + if(na_lista_boa, 2, 0)', natalOn.scope, natalLabels);
const dgOff = explainFormulaHuman('10 + geada + if(na_lista_boa, 2, 0)', natalOff.scope, natalLabels);
console.log('Natal Defesa Gélida (Lista Boa ON):', dgOn.total, '=>', dgOn.summary);
console.log('Natal Defesa Gélida (Lista Boa OFF):', dgOff.total, '=>', dgOff.summary);
assert.equal(dgOn.total, 14);
assert.equal(dgOff.total, 12);
assertCleanHuman('Natal Defesa Gélida ON', dgOn.summary);
assertCleanHuman('Natal Defesa Gélida OFF', dgOff.summary);

// 4. Pluralização pt-BR
assert.equal(formatUnitLabelPt(1, 'Espaços'), 'Espaço');
assert.equal(formatUnitLabelPt(1, 'espaços'), 'espaço');
assert.equal(formatUnitLabelPt(2, 'espaços'), 'espaços');
assert.equal(formatUnitLabelPt(0, 'espaços'), 'espaços');
assert.equal(formatUnitLabelPt(1, 'Peso / Espaços'), 'Espaço');
assert.equal(formatUnitLabelPt(3, 'Peso / Espaços'), 'Espaços');
assert.equal(formatCountPt(1, 'item', 'itens'), '1 item');
assert.equal(formatCountPt(2, 'item', 'itens'), '2 itens');
assert.equal(formatCountPt(0, 'item', 'itens'), '0 itens');
assert.equal(formatCountPt(1, 'parede', 'paredes'), '1 parede');
assert.equal(formatCountPt(2, 'parede', 'paredes'), '2 paredes');
console.log('OK Pluralização pt-BR validada!');

console.log('TODOS OS TESTES DE EXPLICAÇÃO HUMANA E PLURALIZAÇÃO PASSARAM!');
