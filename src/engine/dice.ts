import { evaluateFormula, type FormulaScope } from './formula.ts';

/**
 * Motor seguro de rolagem de dados (100% genérico, sem regras de sistema fixas).
 * Suporta:
 *  - 2d6+forca, 1d20 + floor((agilidade - 10)/2), 4d6kh3, 2d20kl1
 *  - dpool(countExpr, sides): rola N dados e mantém o maior (se N<=0, rola 2-N e mantém o menor)
 *  - {expr}dY(kh|kl)K: contagem dinâmica avaliada por fórmula
 * Limites: máx. 50 dados por termo, máx. 1000 faces por dado.
 */

export interface DiceTermResult {
  term: string;
  sides: number;
  all?: number[];
  keepMode?: 'kh' | 'kl';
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
const DYNAMIC_DICE_PATTERN = /\{([^}]+)\}d(\d+)(?:(kh|kl)(\d+))?/gi;

function rollSinglePool(
  label: string,
  count: number,
  sides: number,
  keepMode: string | undefined,
  keepCount: number | undefined,
  rng: () => number
): DiceTermResult {
  if (!Number.isFinite(count) || count < 1 || count > MAX_DICE) {
    throw new Error(`Quantidade de dados inválida em "${label}" (1 a ${MAX_DICE}).`);
  }
  if (!Number.isFinite(sides) || sides < 2 || sides > MAX_SIDES) {
    throw new Error(`Faces inválidas em "${label}" (2 a ${MAX_SIDES}).`);
  }

  const values: number[] = [];
  for (let i = 0; i < count; i += 1) {
    values.push(1 + Math.floor(rng() * sides));
  }

  let kept = [...values];
  let dropped: number[] = [];

  if (keepMode && keepCount !== undefined) {
    if (keepCount < 1 || keepCount > count) {
      throw new Error(`Manter ${keepCount} inválido em "${label}".`);
    }
    const indexed = values.map((v, idx) => ({ v, idx }));
    indexed.sort((a, b) => (keepMode.toLowerCase() === 'kh' ? b.v - a.v : a.v - b.v));
    const keptSet = new Set(indexed.slice(0, keepCount).map((e) => e.idx));
    kept = [];
    dropped = [];
    values.forEach((v, idx) => {
      if (keptSet.has(idx)) kept.push(v);
      else dropped.push(v);
    });
  }

  const subtotal = kept.reduce((acc, n) => acc + n, 0);
  const normalizedKeep = keepMode ? (keepMode.toLowerCase() as 'kh' | 'kl') : undefined;
  return {
    term: label,
    sides,
    all: [...values],
    keepMode: normalizedKeep,
    kept,
    dropped,
    subtotal,
  };
}

function expandDpoolCalls(
  input: string,
  scope: FormulaScope,
  rng: () => number,
  rolls: DiceTermResult[]
): string {
  // Suporta parênteses aninhados dentro de dpool(expr, sides)
  let out = '';
  let i = 0;
  const lower = input.toLowerCase();

  while (i < input.length) {
    const isDpool =
      lower.startsWith('dpool(', i) &&
      (i === 0 || !/[a-z0-9_]/i.test(input[i - 1]));

    if (!isDpool) {
      out += input[i];
      i += 1;
      continue;
    }

    const startArgs = i + 6;
    let depth = 1;
    let commaIdx = -1;
    let endIdx = -1;
    for (let j = startArgs; j < input.length; j += 1) {
      const ch = input[j];
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) {
          endIdx = j;
          break;
        }
      } else if (ch === ',' && depth === 1 && commaIdx === -1) {
        commaIdx = j;
      }
    }

    if (commaIdx === -1 || endIdx === -1) {
      throw new Error('Uso inválido de dpool(quantidade, faces).');
    }

    const countExpr = input.slice(startArgs, commaIdx).trim();
    const sidesExpr = input.slice(commaIdx + 1, endIdx).trim();
    const rawCount = Math.round(evaluateFormula(countExpr, scope));
    const sides = Math.round(evaluateFormula(sidesExpr, scope));

    const keepMode = rawCount >= 1 ? 'kh' : 'kl';
    const actualDice = rawCount >= 1 ? Math.min(rawCount, MAX_DICE) : Math.min(2 - rawCount, MAX_DICE);
    const label = `${actualDice}d${sides}${keepMode}1`;
    const result = rollSinglePool(label, actualDice, sides, keepMode, 1, rng);
    rolls.push(result);
    out += `(${result.subtotal})`;
    i = endIdx + 1;
  }

  return out;
}

export function rollDiceExpression(
  expression: string,
  scope: FormulaScope = {},
  rng: () => number = Math.random
): DiceRollResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error('Informe uma expressão de dados (ex.: 2d6+forca).');
  }
  if (trimmed.length > 160) {
    throw new Error('Expressão longa demais (máx. 160 caracteres).');
  }

  const rolls: DiceTermResult[] = [];

  // 1. Expande dpool(expr, faces)
  let working = expandDpoolCalls(trimmed, scope, rng, rolls);

  // 2. Expande contagem dinâmica {expr}dY(kh|kl)K
  working = working.replace(
    DYNAMIC_DICE_PATTERN,
    (match, countExpr: string, sidesStr: string, keepMode?: string, keepCountStr?: string) => {
      const count = Math.round(evaluateFormula(countExpr, scope));
      const sides = Number.parseInt(sidesStr, 10);
      const keepCount = keepCountStr ? Number.parseInt(keepCountStr, 10) : undefined;
      const result = rollSinglePool(match, count, sides, keepMode, keepCount, rng);
      rolls.push(result);
      return `(${result.subtotal})`;
    }
  );

  // 3. Expande notação clássica NdY(kh|kl)K
  const resolved = working.replace(
    DICE_PATTERN,
    (match, countStr: string, sidesStr: string, keepMode?: string, keepCountStr?: string) => {
      const count = countStr ? Number.parseInt(countStr, 10) : 1;
      const sides = Number.parseInt(sidesStr, 10);
      const keepCount = keepCountStr ? Number.parseInt(keepCountStr, 10) : undefined;
      const result = rollSinglePool(match, count, sides, keepMode, keepCount, rng);
      rolls.push(result);
      return `(${result.subtotal})`;
    }
  );

  // 4. Avalia expressão final substituindo nomes de campos com o interpretador seguro
  const total = evaluateFormula(resolved, scope);

  return {
    expression: trimmed,
    resolvedExpression: resolved,
    rolls,
    total,
  };
}
