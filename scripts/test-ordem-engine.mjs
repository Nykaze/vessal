/**
 * Testes automatizados do Bloco 1:
 *  - Rolagem genérica dpool(N, faces) (maior quando N>=1, menor quando N<=0)
 *  - Modelo de dados Ordem Paranormal (28 perícias, 16 condições, fórmulas, PC vs Criatura/NPC)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDefaultValues, evaluateSystemValues } from '../src/engine/formula.ts';
import { rollDiceExpression } from '../src/engine/dice.ts';

// 1. dpool(3, 20) + 5 rola 3d20 e pega o maior
let seq = [0.1, 0.85, 0.4]; // -> 3, 18, 9 -> maior = 18
let idx = 0;
const rHigh = rollDiceExpression('dpool(agilidade, 20) + 5', { agilidade: 3 }, () => seq[idx++]);
assert.equal(rHigh.rolls[0].kept.length, 1);
assert.equal(rHigh.rolls[0].dropped.length, 2);
assert.equal(rHigh.rolls[0].kept[0], 18);
assert.equal(rHigh.total, 23);
console.log('OK [1] dpool(3, 20) + 5 pegou maior (18) -> 23.');

// 2. dpool(0, 20) + 5 rola 2d20 e pega o menor
seq = [0.75, 0.2]; // -> 16, 5 -> menor = 5
idx = 0;
const rLow = rollDiceExpression('dpool(forca, 20) + 5', { forca: 0 }, () => seq[idx++]);
assert.equal(rLow.rolls[0].term, '2d20kl1');
assert.equal(rLow.rolls[0].kept[0], 5);
assert.equal(rLow.total, 10);
console.log('OK [2] dpool(0, 20) + 5 pegou menor (5) -> 10.');

// 3. Validar modelo Ordem Paranormal em sampleSystems.json
const samples = JSON.parse(readFileSync('src/data/sampleSystems.json', 'utf8'));
const ordem = samples.find((s) => s.name === 'Ordem Paranormal');
assert.ok(ordem, 'Modelo Ordem Paranormal não encontrado em sampleSystems.json');

const schema = ordem.schema_json;
const periciasField = schema.sections.flatMap((s) => s.fields).find((f) => f.id === 'pericias');
assert.ok(periciasField?.skills, 'Campo de perícias ausente');
assert.equal(periciasField.skills.length, 28, `Esperava 28 perícias, achou ${periciasField.skills.length}`);
assert.equal(periciasField.skills.some((s) => s.id === 'ocultismo' && s.trainedOnly), true);
assert.equal(periciasField.skills.some((s) => s.id === 'acrobacia' && s.loadPenalty), true);
assert.equal(periciasField.skills.some((s) => s.id === 'crime' && s.trainedOnly && s.loadPenalty), true);
assert.equal(periciasField.skills.some((s) => s.id === 'furtividade' && s.loadPenalty), true);

const condSec = schema.sections.find((s) => s.id === 'condicoes_sec');
assert.ok(condSec, 'Seção de condições ausente');
assert.equal(condSec.fields.length, 16, `Esperava 16 condições, achou ${condSec.fields.length}`);

// 4. Avaliar fórmulas de PC (defesa, pe_rodada, dt_rituais, limite_carga)
const pcDefaults = buildDefaultValues(schema, 'pc');
pcDefaults.agilidade = 3;
pcDefaults.forca = 2;
pcDefaults.presenca = 2;
pcDefaults.protecao = 5;
pcDefaults.defesa_outros = 2;
pcDefaults.nex = 25;
pcDefaults.pericias.luta = { training: 5, other: 2 };

const pcEval = evaluateSystemValues(schema, pcDefaults, 'pc');
assert.equal(pcEval.computed.defesa, 20, 'Defesa = 10 + 3 + 5 + 2 = 20');
assert.equal(pcEval.computed.pe_rodada, 5, 'PE/rodada em 25% NEX = 5');
assert.equal(pcEval.computed.dt_rituais, 17, 'DT = 10 + 5 + 2 = 17');
assert.equal(pcEval.computed.limite_carga, 10, 'Carga = 2 * 5 = 10');
assert.equal(pcEval.scope.luta, 7, 'Bônus de Luta deve entrar no scope (5 + 2 = 7)');
assert.equal(Object.keys(pcEval.errors).length, 0, `Erros de fórmula: ${JSON.stringify(pcEval.errors)}`);

// 5. Ficha simplificada de criatura/NPC no mesmo modelo
const npcSections = schema.sections.filter((s) => !s.appliesTo || s.appliesTo.includes('monster'));
assert.ok(npcSections.some((s) => s.id === 'entidade_base'));
assert.ok(!npcSections.some((s) => s.id === 'pericias_sec'), 'Criatura usa ficha simplificada');
assert.ok(schema.inventoryConfig?.categories?.includes('IV'));

console.log('OK [3] Ordem Paranormal: 28 perícias, 16 condições, fórmulas PC e ficha simplificada Criatura/NPC validadas!');
