import type { BarValue, SystemField, SystemSchema } from '../types/domain';

/**
 * Interpretador seguro de expressões matemáticas e condicionais para sistemas modulares.
 * NÃO usa eval() nem Function(). Apenas lexer + parser recursivo descendente com limite de profundidade.
 */

const MAX_EXPRESSION_LENGTH = 256;
const MAX_DEPTH = 32;

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'eof' };

function tokenize(input: string): Token[] {
  if (input.length > MAX_EXPRESSION_LENGTH) {
    throw new Error('Expressão longa demais (máx. 256 caracteres).');
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }

    const two = input.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '==' || two === '!=' || two === '&&' || two === '||') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    if ('+-*/%<>!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] ?? ''))) {
      let start = i;
      let hasDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (!hasDot && input[i] === '.'))) {
        if (input[i] === '.') hasDot = true;
        i += 1;
      }
      const value = Number(input.slice(start, i));
      if (!Number.isFinite(value)) throw new Error('Número inválido na expressão.');
      tokens.push({ type: 'number', value });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z0-9_.]/.test(input[i])) {
        i += 1;
      }
      tokens.push({ type: 'ident', value: input.slice(start, i) });
      continue;
    }

    throw new Error(`Caractere não permitido na fórmula: "${ch}"`);
  }

  tokens.push({ type: 'eof' });
  return tokens;
}

const ALLOWED_FUNCTIONS: Record<string, (args: number[]) => number> = {
  floor: (args) => {
    if (args.length !== 1) throw new Error('floor() exige 1 argumento.');
    return Math.floor(args[0]);
  },
  ceil: (args) => {
    if (args.length !== 1) throw new Error('ceil() exige 1 argumento.');
    return Math.ceil(args[0]);
  },
  round: (args) => {
    if (args.length !== 1) throw new Error('round() exige 1 argumento.');
    return Math.round(args[0]);
  },
  abs: (args) => {
    if (args.length !== 1) throw new Error('abs() exige 1 argumento.');
    return Math.abs(args[0]);
  },
  min: (args) => {
    if (args.length < 1) throw new Error('min() exige ao menos 1 argumento.');
    return Math.min(...args);
  },
  max: (args) => {
    if (args.length < 1) throw new Error('max() exige ao menos 1 argumento.');
    return Math.max(...args);
  },
  clamp: (args) => {
    if (args.length !== 3) throw new Error('clamp(val, min, max) exige 3 argumentos.');
    return Math.min(Math.max(args[0], args[1]), args[2]);
  },
};

export type FormulaScope = Record<string, number>;

export function evaluateFormula(expression: string, scope: FormulaScope): number {
  const trimmed = expression.trim();
  if (!trimmed) return 0;

  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = () => tokens[pos] ?? { type: 'eof' as const };
  const consume = () => tokens[pos++] ?? { type: 'eof' as const };

  function parseOr(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Fórmula complexa demais.');
    let left = parseAnd(depth + 1);
    while (peek().type === 'op' && (peek() as { value: string }).value === '||') {
      consume();
      const right = parseAnd(depth + 1);
      left = left !== 0 || right !== 0 ? 1 : 0;
    }
    return left;
  }

  function parseAnd(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Fórmula complexa demais.');
    let left = parseComparison(depth + 1);
    while (peek().type === 'op' && (peek() as { value: string }).value === '&&') {
      consume();
      const right = parseComparison(depth + 1);
      left = left !== 0 && right !== 0 ? 1 : 0;
    }
    return left;
  }

  function parseComparison(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Fórmula complexa demais.');
    let left = parseAddSub(depth + 1);
    while (peek().type === 'op') {
      const op = (peek() as { value: string }).value;
      if (!['>', '<', '>=', '<=', '==', '!='].includes(op)) break;
      consume();
      const right = parseAddSub(depth + 1);
      if (op === '>') left = left > right ? 1 : 0;
      else if (op === '<') left = left < right ? 1 : 0;
      else if (op === '>=') left = left >= right ? 1 : 0;
      else if (op === '<=') left = left <= right ? 1 : 0;
      else if (op === '==') left = left === right ? 1 : 0;
      else if (op === '!=') left = left !== right ? 1 : 0;
    }
    return left;
  }

  function parseAddSub(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Fórmula complexa demais.');
    let left = parseMulDiv(depth + 1);
    while (peek().type === 'op') {
      const op = (peek() as { value: string }).value;
      if (op !== '+' && op !== '-') break;
      consume();
      const right = parseMulDiv(depth + 1);
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Fórmula complexa demais.');
    let left = parseUnary(depth + 1);
    while (peek().type === 'op') {
      const op = (peek() as { value: string }).value;
      if (op !== '*' && op !== '/' && op !== '%') break;
      consume();
      const right = parseUnary(depth + 1);
      if (op === '*') {
        left *= right;
      } else if (op === '/') {
        left = right === 0 ? 0 : left / right;
      } else {
        left = right === 0 ? 0 : left % right;
      }
    }
    return left;
  }

  function parseUnary(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Fórmula complexa demais.');
    const tok = peek();
    if (tok.type === 'op' && tok.value === '-') {
      consume();
      return -parseUnary(depth + 1);
    }
    if (tok.type === 'op' && tok.value === '+') {
      consume();
      return parseUnary(depth + 1);
    }
    if (tok.type === 'op' && tok.value === '!') {
      consume();
      return parseUnary(depth + 1) === 0 ? 1 : 0;
    }
    return parsePrimary(depth + 1);
  }

  function parsePrimary(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Fórmula complexa demais.');
    const tok = peek();

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseOr(depth + 1);
      if (peek().type !== 'rparen') throw new Error('Parêntese ")" esperado.');
      consume();
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.value;

      if (peek().type === 'lparen') {
        consume();
        const fnName = name.toLowerCase();
        if (fnName === 'if') {
          const cond = parseOr(depth + 1);
          if (peek().type !== 'comma') throw new Error('if(condição, então, senão) exige 3 argumentos.');
          consume();
          const thenVal = parseOr(depth + 1);
          if (peek().type !== 'comma') throw new Error('if(condição, então, senão) exige 3 argumentos.');
          consume();
          const elseVal = parseOr(depth + 1);
          if (peek().type !== 'rparen') throw new Error('Parêntese ")" esperado em if().');
          consume();
          return cond !== 0 ? thenVal : elseVal;
        }

        const fn = ALLOWED_FUNCTIONS[fnName];
        if (!fn) {
          throw new Error(`Função não permitida: "${name}".`);
        }
        const args: number[] = [];
        if (peek().type !== 'rparen') {
          args.push(parseOr(depth + 1));
          while (peek().type === 'comma') {
            consume();
            args.push(parseOr(depth + 1));
          }
        }
        if (peek().type !== 'rparen') throw new Error(`Parêntese ")" esperado em ${name}().`);
        consume();
        return fn(args);
      }

      if (name === 'true') return 1;
      if (name === 'false') return 0;

      if (Object.prototype.hasOwnProperty.call(scope, name)) {
        const val = scope[name];
        return Number.isFinite(val) ? val : 0;
      }
      return 0;
    }

    throw new Error('Expressão incompleta ou inválida.');
  }

  const result = parseOr(0);
  if (peek().type !== 'eof') {
    throw new Error('Token inesperado ao final da fórmula.');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Resultado numérico inválido.');
  }
  return result;
}

export function isBarValue(value: unknown): value is BarValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    'current' in value &&
    'max' in value
  );
}

export function isSectionApplicable(
  section: SystemSchema['sections'][number],
  characterType?: string
): boolean {
  if (!characterType || !section.appliesTo || section.appliesTo.length === 0) return true;
  return section.appliesTo.includes(characterType as 'pc' | 'npc' | 'monster');
}

export function buildNumericScope(
  schema: SystemSchema,
  values: Record<string, unknown>,
  characterType?: string
): FormulaScope {
  const scope: FormulaScope = {};

  for (const section of schema.sections) {
    if (!isSectionApplicable(section, characterType)) continue;
    for (const field of section.fields) {
      const raw = values[field.id] ?? field.defaultValue;
      if (field.type === 'number') {
        const num = Number(raw ?? 0);
        scope[field.id] = Number.isFinite(num) ? num : 0;
      } else if (field.type === 'checkbox') {
        scope[field.id] = raw ? 1 : 0;
      } else if (field.type === 'bar') {
        const bar = isBarValue(raw)
          ? { current: Number(raw.current) || 0, max: Number(raw.max) || 0 }
          : { current: 0, max: 0 };
        scope[field.id] = bar.current;
        scope[`${field.id}.current`] = bar.current;
        scope[`${field.id}.max`] = bar.max;
      } else if (field.type === 'skill_table' && field.skills) {
        const map =
          typeof raw === 'object' && raw !== null
            ? (raw as Record<string, { training?: number; other?: number }>)
            : {};
        for (const sk of field.skills) {
          const entry = map[sk.id];
          const total = (Number(entry?.training) || 0) + (Number(entry?.other) || 0);
          scope[sk.id] = total;
        }
      }
    }
  }

  return scope;
}

/**
 * Avalia todos os campos `computed` e `maxFormula` das barras, com detecção de ciclos.
 */
export function evaluateSystemValues(
  schema: SystemSchema,
  values: Record<string, unknown>,
  characterType?: string
): {
  scope: FormulaScope;
  computed: Record<string, number>;
  barMax: Record<string, number>;
  errors: Record<string, string>;
} {
  const scope = buildNumericScope(schema, values, characterType);
  const computed: Record<string, number> = {};
  const barMax: Record<string, number> = {};
  const errors: Record<string, string> = {};

  const computedFields: SystemField[] = [];
  const barMaxFields: SystemField[] = [];

  for (const section of schema.sections) {
    if (!isSectionApplicable(section, characterType)) continue;
    for (const field of section.fields) {
      if (field.type === 'computed' && field.formula) {
        computedFields.push(field);
      } else if (field.type === 'bar' && field.maxFormula) {
        barMaxFields.push(field);
      }
    }
  }

  // Passagens iterativas resolvem dependências em ordem arbitrária e detectam ciclos
  const remaining = [...computedFields];
  let progressed = true;
  let guard = 0;

  while (remaining.length > 0 && progressed && guard < remaining.length + 10) {
    guard += 1;
    progressed = false;
    for (let i = remaining.length - 1; i >= 0; i -= 1) {
      const f = remaining[i];
      const formula = f.formula ?? '';
      // Se ainda depende de outro campo computed pendente, adia
      const blockedBy = remaining.some(
        (other) => other.id !== f.id && new RegExp(`\\b${other.id}\\b`).test(formula)
      );
      if (blockedBy) continue;

      try {
        const val = evaluateFormula(formula, scope);
        computed[f.id] = val;
        scope[f.id] = val;
        delete errors[f.id];
      } catch (e) {
        computed[f.id] = 0;
        scope[f.id] = 0;
        errors[f.id] = e instanceof Error ? e.message : 'Erro na fórmula.';
      }
      remaining.splice(i, 1);
      progressed = true;
    }
  }

  for (const cyclic of remaining) {
    computed[cyclic.id] = 0;
    errors[cyclic.id] = 'Referência circular detectada na fórmula.';
  }

  for (const f of barMaxFields) {
    try {
      const maxVal = Math.max(0, Math.round(evaluateFormula(f.maxFormula ?? '0', scope)));
      barMax[f.id] = maxVal;
      scope[`${f.id}.max`] = maxVal;
    } catch (e) {
      errors[`${f.id}.max`] = e instanceof Error ? e.message : 'Erro no máximo.';
    }
  }

  return { scope, computed, barMax, errors };
}

export function buildDefaultValues(
  schema: SystemSchema,
  characterType?: string
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const section of schema.sections) {
    if (!isSectionApplicable(section, characterType)) continue;
    for (const field of section.fields) {
      if (field.type === 'computed') continue;
      if (field.defaultValue !== undefined) {
        out[field.id] = field.defaultValue;
      } else if (field.type === 'number') {
        out[field.id] = 0;
      } else if (field.type === 'text') {
        out[field.id] = '';
      } else if (field.type === 'checkbox') {
        out[field.id] = false;
      } else if (field.type === 'list' || field.type === 'record_list') {
        out[field.id] = [];
      } else if (field.type === 'select') {
        out[field.id] = field.options?.[0] ?? '';
      } else if (field.type === 'bar') {
        out[field.id] = { current: 10, max: 10 };
      } else if (field.type === 'skill_table') {
        const table: Record<string, { training: number; other: number }> = {};
        for (const sk of field.skills ?? []) {
          table[sk.id] = { training: 0, other: 0 };
        }
        out[field.id] = table;
      }
    }
  }
  return out;
}
