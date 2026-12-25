import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  evaluateFormula,
  evaluateSystemValues,
  buildDefaultValues,
} from '../src/engine/formula.ts';
import { rollDiceExpression } from '../src/engine/dice.ts';

const sampleSystems = JSON.parse(
  readFileSync(new URL('../src/data/sampleSystems.json', import.meta.url), 'utf8')
);

test('avalia aritmética, precedência e parênteses', () => {
  assert.equal(evaluateFormula('2 + 3 * 4', {}), 14);
  assert.equal(evaluateFormula('(2 + 3) * 4', {}), 20);
  assert.equal(evaluateFormula('floor((15 - 10) / 2)', {}), 2);
  assert.equal(evaluateFormula('clamp(15, 0, 10)', {}), 10);
  assert.equal(evaluateFormula('-forca + 5', { forca: 2 }), 3);
});

test('avalia comparações e condicional if()', () => {
  assert.equal(evaluateFormula('if(na_lista_boa, 2, 0)', { na_lista_boa: 1 }), 2);
  assert.equal(evaluateFormula('if(na_lista_boa, 2, 0)', { na_lista_boa: 0 }), 0);
  assert.equal(evaluateFormula('if(vida.current < 5 && colete.current == 0, 1, 0)', { 'vida.current': 3, 'colete.current': 0 }), 1);
  assert.equal(evaluateFormula('10 / 0', {}), 0);
});

test('rejeita execução arbitrária e funções desconhecidas', () => {
  assert.throws(() => evaluateFormula('process.exit(1)', {}));
  assert.throws(() => evaluateFormula('(() => 1)()', {}));
  assert.throws(() => evaluateFormula('constructor("return 1")()', {}));
  assert.throws(() => evaluateFormula('alert(1)', {}));
  assert.throws(() => evaluateFormula('a; b', {}));
});

test('detecta referência circular entre campos calculados', () => {
  const schema = {
    sections: [
      {
        id: 's',
        title: 'S',
        fields: [
          { id: 'a', label: 'A', type: 'computed', formula: 'b + 1' },
          { id: 'b', label: 'B', type: 'computed', formula: 'a + 1' },
        ],
      },
    ],
    rollPresets: [],
  };
  const res = evaluateSystemValues(schema, {});
  assert.match(res.errors.a, /circular/i);
  assert.match(res.errors.b, /circular/i);
});

test('rola dados com modificadores de ficha e keep highest/lowest', () => {
  // RNG determinístico que devolve 0.5 -> d6 = 4, d20 = 11
  const r1 = rollDiceExpression('2d6 + direcao', { direcao: 3 }, () => 0.5);
  assert.equal(r1.rolls[0].kept.length, 2);
  assert.equal(r1.total, 11);

  const seq = [0.0, 0.99, 0.5, 0.25];
  let idx = 0;
  const r2 = rollDiceExpression('4d6kh3', {}, () => seq[idx++]);
  assert.equal(r2.rolls[0].kept.length, 3);
  assert.equal(r2.rolls[0].dropped.length, 1);
  assert.equal(r2.rolls[0].dropped[0], 1);

  assert.throws(() => rollDiceExpression('99d6', {}));
  assert.throws(() => rollDiceExpression('1d5000', {}));
});

test('prova os dois sistemas distintos definidos 100% por dados (GTA e Natal)', () => {
  const gta = sampleSystems.find((s) => s.name === 'Vice & Ruas');
  const natal = sampleSystems.find((s) => s.name === 'Última Natal');
  assert.ok(gta && natal);

  const gtaVals = buildDefaultValues(gta.schema_json);
  gtaVals.direcao = 4;
  gtaVals.furtividade = 2;
  gtaVals.foragido = true;
  gtaVals.street_cred = 3;
  const gtaEval = evaluateSystemValues(gta.schema_json, gtaVals);
  assert.equal(gtaEval.computed.reflexo, 4); // floor((4+2)/2) + 1
  assert.equal(gtaEval.barMax.vida, 28); // 16 + 3*4
  assert.equal(gtaEval.computed.defesa_total, 30); // 20 + 10

  const natalVals = buildDefaultValues(natal.schema_json);
  natalVals.espirito = 4;
  natalVals.geada = 3;
  natalVals.na_lista_boa = true;
  natalVals.nivel = 2;
  natalVals.bravura = 2;
  const natalEval = evaluateSystemValues(natal.schema_json, natalVals);
  assert.equal(natalEval.computed.defesa_gelida, 15); // 10 + 3 + 2
  assert.equal(natalEval.computed.brilho, 6); // max(4,3) + 2
  assert.equal(natalEval.barMax.magia, 12); // 4 * 3
  assert.equal(natalEval.barMax.energia, 18); // 10 + 4 + 4
});
