import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAR_MAX,
  ITEM_QTY_MAX,
  ITEM_WEIGHT_MAX,
  clampNumberWithNotice,
  evaluateBarBounds,
  getFieldBounds,
} from '../src/engine/bounds.ts';
import { rollDiceExpression } from '../src/engine/dice.ts';
import { findNextTokenSpawnPosition } from '../src/engine/tokenSpawn.ts';
import { resolveUniqueInitiativeLabel } from '../src/engine/initiative.ts';

test('getFieldBounds respeita min/max explicitos e unidade %', () => {
  assert.deepEqual(getFieldBounds({ min: 0, max: 20 }), { min: 0, max: 20 });
  assert.deepEqual(getFieldBounds({ unit: '%' }), { min: 0, max: 100 });
  assert.deepEqual(getFieldBounds({}), { min: -9999, max: 9999 });
});

test('clampNumberWithNotice corrige e gera aviso visivel fora da faixa', () => {
  const high = clampNumberWithNotice(999, 0, 100, 'NEX (%)', '%');
  assert.equal(high.value, 100);
  assert.equal(high.clamped, true);
  assert.ok(high.warning && high.warning.includes('máximo'));

  const low = clampNumberWithNotice(-5, 0, ITEM_QTY_MAX, 'Quantidade');
  assert.equal(low.value, 0);
  assert.equal(low.clamped, true);
  assert.ok(low.warning && low.warning.includes('mínimo'));

  const wt = clampNumberWithNotice(5000, 0, ITEM_WEIGHT_MAX, 'Espaços');
  assert.equal(wt.value, ITEM_WEIGHT_MAX);
  assert.equal(wt.clamped, true);

  const ok = clampNumberWithNotice(50, 0, 100, 'NEX (%)', '%');
  assert.equal(ok.value, 50);
  assert.equal(ok.clamped, false);
  assert.equal(ok.warning, null);
});

test('evaluateBarBounds avisa valor temporario acima do maximo e barra absurdo', () => {
  const temp = evaluateBarBounds(25, 20, 'Pontos de Vida');
  assert.equal(temp.current, 25);
  assert.equal(temp.max, 20);
  assert.ok(temp.warning && temp.warning.includes('temporário'));

  const absurd = evaluateBarBounds(999999, 20, 'Pontos de Vida');
  assert.equal(absurd.current, BAR_MAX);
  assert.equal(absurd.clamped, true);
  assert.ok(absurd.warning);
});

test('rollDiceExpression barra modificador absurdo e traz exemplo amigavel', () => {
  assert.throws(
    () => rollDiceExpression('1d20 + 99999', {}),
    (err) => err instanceof Error && err.message.includes('Ex.: 1d20 + 5')
  );
  assert.throws(
    () => rollDiceExpression('', {}),
    (err) => err instanceof Error && err.message.includes('Ex.: 1d20 + 5')
  );
  assert.throws(
    () => rollDiceExpression('100d20', {}),
    (err) => err instanceof Error && err.message.includes('1 a 50')
  );
  assert.throws(
    () => rollDiceExpression('abc@@@', {}),
    (err) => err instanceof Error && err.message.includes('1d20 + 5')
  );
});

test('findNextTokenSpawnPosition espalha tokens em grade a partir do centro sem empilhar', () => {
  const existing = [];
  for (let i = 0; i < 6; i += 1) {
    const pos = findNextTokenSpawnPosition({
      sceneWidth: 1600,
      sceneHeight: 1200,
      cellSize: 64,
      existingTokens: existing,
    });
    for (const prev of existing) {
      assert.ok(Math.hypot(pos.x - prev.x, pos.y - prev.y) >= 32, 'tokens empilhados');
    }
    existing.push(pos);
  }
  assert.equal(existing.length, 6);
});

test('resolveUniqueInitiativeLabel numera duplicados automaticamente', () => {
  assert.equal(resolveUniqueInitiativeLabel('Arthur', []), 'Arthur');
  assert.equal(resolveUniqueInitiativeLabel('Arthur', ['Arthur']), 'Arthur (2)');
  assert.equal(resolveUniqueInitiativeLabel('Arthur', ['arthur', 'Arthur (2)']), 'Arthur (3)');
});
