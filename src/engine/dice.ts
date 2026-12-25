import { evaluateFormula, type FormulaScope } from './formula.ts';

/**
 * Motor seguro de rolagem de dados.
 * Suporta: 2d6+forca, 1d20 + floor((agilidade - 10)/2), 4d6kh3, 2d20kl1.
 * Limites: máx. 50 dados por termo, máx. 1000 faces por dado.
 */

export interface DiceTermResult {
  term: string;
  sides: number;
  kept: number[];
  dropped: number[];
  subtotal: number;
}

export interface DiceRollResult {
  expression: string;
  resolvedExpression: string;
  rolls: DiceTermResult[];
  total: number;
}

const MAX_DICE = 50;
const MAX_SIDES = 1000;
const DICE_PATTERN = /(\d*)d(\d+)(?:(kh|kl)(\d+))?/gi;

export function rollDiceExpression(
  expression: string,
  scope: FormulaScope = {},
  rng: () => number = Math.random
): DiceRollResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error('Informe uma expressão de dados (ex.: 2d6+forca).');
  }
  if (trimmed.length > 120) {
    throw new Error('Expressão longa demais (máx. 120 caracteres).');
  }

  const rolls: DiceTermResult[] = [];
  const resolved = trimmed.replace(
    DICE_PATTERN,
    (match, countStr: string, sidesStr: string, keepMode?: string, keepCountStr?: string) => {
      const count = countStr ? Number.parseInt(countStr, 10) : 1;
      const sides = Number.parseInt(sidesStr, 10);

      if (!Number.isFinite(count) || count < 1 || count > MAX_DICE) {
        throw new Error(`Quantidade de dados inválida em "${match}" (1 a ${MAX_DICE}).`);
      }
      if (!Number.isFinite(sides) || sides < 2 || sides > MAX_SIDES) {
        throw new Error(`Faces inválidas em "${match}" (2 a ${MAX_SIDES}).`);
      }

      const values: number[] = [];
      for (let i = 0; i < count; i += 1) {
        values.push(1 + Math.floor(rng() * sides));
      }

      let kept = [...values];
      let dropped: number[] = [];

      if (keepMode && keepCountStr) {
        const keepCount = Number.parseInt(keepCountStr, 10);
        if (keepCount < 1 || keepCount > count) {
          throw new Error(`Manter ${keepCount} inválido em "${match}".`);
        }
        const indexed = values.map((v, idx) => ({ v, idx }));
        indexed.sort((a, b) =>
          keepMode.toLowerCase() === 'kh' ? b.v - a.v : a.v - b.v
        );
        const keptSet = new Set(indexed.slice(0, keepCount).map((e) => e.idx));
        kept = [];
        dropped = [];
        values.forEach((v, idx) => {
          if (keptSet.has(idx)) kept.push(v);
          else dropped.push(v);
        });
      }

      const subtotal = kept.reduce((acc, n) => acc + n, 0);
      rolls.push({ term: match, sides, kept, dropped, subtotal });
      return `(${subtotal})`;
    }
  );

  // Avalia expressão final substituindo nomes de campos com o interpretador seguro
  const total = evaluateFormula(resolved, scope);

  return {
    expression: trimmed,
    resolvedExpression: resolved,
    rolls,
    total,
  };
}
