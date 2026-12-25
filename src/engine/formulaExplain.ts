import type { SystemSchema } from '../types/domain';
import { evaluateFormula, isSectionApplicable, type FormulaScope } from './formula.ts';
import type { DiceRollResult } from './dice.ts';
import { formatNumPt, formatCountPt } from '../utils/pluralize.ts';

/**
 * Tradutor genérico de fórmulas e rolagens para português humano.
 * Módulo puro (zero deps React Native). Funciona para qualquer sistema definido por dados:
 * nunca expõe nomes de variável crus, funções (max, min, ceil, floor, if, dpool) nem sintaxe.
 */

type Tok =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'eof' };

type AstNode =
  | { kind: 'num'; value: number }
  | { kind: 'ident'; name: string }
  | { kind: 'unary'; op: string; arg: AstNode }
  | { kind: 'bin'; op: string; left: AstNode; right: AstNode }
  | { kind: 'call'; name: string; args: AstNode[] };

function tokenize(input: string): Tok[] {
  const tokens: Tok[] = [];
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
      const start = i;
      let hasDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (!hasDot && input[i] === '.'))) {
        if (input[i] === '.') hasDot = true;
        i += 1;
      }
      tokens.push({ type: 'number', value: Number(input.slice(start, i)) });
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
    throw new Error(`Caractere não suportado: "${ch}"`);
  }

  tokens.push({ type: 'eof' });
  return tokens;
}

function parseAst(input: string): AstNode {
  const tokens = tokenize(input);
  let pos = 0;
  const peek = () => tokens[pos] ?? { type: 'eof' as const };
  const consume = () => tokens[pos++] ?? { type: 'eof' as const };

  function parseOr(): AstNode {
    let left = parseAnd();
    while (peek().type === 'op' && (peek() as { value: string }).value === '||') {
      consume();
      left = { kind: 'bin', op: '||', left, right: parseAnd() };
    }
    return left;
  }

  function parseAnd(): AstNode {
    let left = parseCmp();
    while (peek().type === 'op' && (peek() as { value: string }).value === '&&') {
      consume();
      left = { kind: 'bin', op: '&&', left, right: parseCmp() };
    }
    return left;
  }

  function parseCmp(): AstNode {
    let left = parseAddSub();
    while (peek().type === 'op') {
      const op = (peek() as { value: string }).value;
      if (!['>', '<', '>=', '<=', '==', '!='].includes(op)) break;
      consume();
      left = { kind: 'bin', op, left, right: parseAddSub() };
    }
    return left;
  }

  function parseAddSub(): AstNode {
    let left = parseMulDiv();
    while (peek().type === 'op') {
      const op = (peek() as { value: string }).value;
      if (op !== '+' && op !== '-') break;
      consume();
      left = { kind: 'bin', op, left, right: parseMulDiv() };
    }
    return left;
  }

  function parseMulDiv(): AstNode {
    let left = parseUnary();
    while (peek().type === 'op') {
      const op = (peek() as { value: string }).value;
      if (op !== '*' && op !== '/' && op !== '%') break;
      consume();
      left = { kind: 'bin', op, left, right: parseUnary() };
    }
    return left;
  }

  function parseUnary(): AstNode {
    const tok = peek();
    if (tok.type === 'op' && (tok.value === '-' || tok.value === '+' || tok.value === '!')) {
      consume();
      return { kind: 'unary', op: tok.value, arg: parseUnary() };
    }
    return parsePrimary();
  }

  function parsePrimary(): AstNode {
    const tok = peek();
    if (tok.type === 'number') {
      consume();
      return { kind: 'num', value: tok.value };
    }
    if (tok.type === 'lparen') {
      consume();
      const inner = parseOr();
      if (peek().type === 'rparen') consume();
      return inner;
    }
    if (tok.type === 'ident') {
      consume();
      if (peek().type === 'lparen') {
        consume();
        const args: AstNode[] = [];
        if (peek().type !== 'rparen') {
          args.push(parseOr());
          while (peek().type === 'comma') {
            consume();
            args.push(parseOr());
          }
        }
        if (peek().type === 'rparen') consume();
        return { kind: 'call', name: tok.value.toLowerCase(), args };
      }
      return { kind: 'ident', name: tok.value };
    }
    return { kind: 'num', value: 0 };
  }

  return parseOr();
}

function evalNode(node: AstNode, scope: FormulaScope): number {
  switch (node.kind) {
    case 'num':
      return node.value;
    case 'ident':
      if (node.name === 'true') return 1;
      if (node.name === 'false') return 0;
      return Number.isFinite(scope[node.name]) ? scope[node.name] : 0;
    case 'unary': {
      const v = evalNode(node.arg, scope);
      if (node.op === '-') return -v;
      if (node.op === '!') return v === 0 ? 1 : 0;
      return v;
    }
    case 'bin': {
      const l = evalNode(node.left, scope);
      const r = evalNode(node.right, scope);
      switch (node.op) {
        case '+':
          return l + r;
        case '-':
          return l - r;
        case '*':
          return l * r;
        case '/':
          return r === 0 ? 0 : l / r;
        case '%':
          return r === 0 ? 0 : l % r;
        case '>':
          return l > r ? 1 : 0;
        case '<':
          return l < r ? 1 : 0;
        case '>=':
          return l >= r ? 1 : 0;
        case '<=':
          return l <= r ? 1 : 0;
        case '==':
          return l === r ? 1 : 0;
        case '!=':
          return l !== r ? 1 : 0;
        case '&&':
          return l !== 0 && r !== 0 ? 1 : 0;
        case '||':
          return l !== 0 || r !== 0 ? 1 : 0;
        default:
          return 0;
      }
    }
    case 'call': {
      if (node.name === 'if' && node.args.length === 3) {
        return evalNode(node.args[0], scope) !== 0
          ? evalNode(node.args[1], scope)
          : evalNode(node.args[2], scope);
      }
      const vals = node.args.map((a) => evalNode(a, scope));
      if (node.name === 'floor') return Math.floor(vals[0] ?? 0);
      if (node.name === 'ceil') return Math.ceil(vals[0] ?? 0);
      if (node.name === 'round') return Math.round(vals[0] ?? 0);
      if (node.name === 'abs') return Math.abs(vals[0] ?? 0);
      if (node.name === 'max') return vals.length ? Math.max(...vals) : 0;
      if (node.name === 'min') return vals.length ? Math.min(...vals) : 0;
      if (node.name === 'clamp') {
        const v = vals[0] ?? 0;
        const lo = vals[1] ?? v;
        const hi = vals[2] ?? v;
        return Math.min(Math.max(v, lo), hi);
      }
      return 0;
    }
  }
}

function cleanLabel(label: string): string {
  return label
    .replace(/\s*\(%\)\s*$/i, '')
    .replace(/\s*\(Espaços\)\s*$/i, '')
    .trim();
}

export function buildFieldLabelMap(
  schema: SystemSchema,
  characterType?: string
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const section of schema.sections) {
    if (!isSectionApplicable(section, characterType)) continue;
    for (const field of section.fields) {
      const cleaned = cleanLabel(field.label);
      labels[field.id] = cleaned;
      if (field.type === 'bar') {
        labels[`${field.id}.current`] = `${cleaned} atual`;
        labels[`${field.id}.max`] = `${cleaned} máximo`;
      } else if (field.type === 'skill_table' && field.skills) {
        for (const sk of field.skills) {
          labels[sk.id] = sk.label;
        }
      }
    }
  }
  return labels;
}

export function humanizeIdentifier(id: string, labels: Record<string, string>): string {
  if (Object.prototype.hasOwnProperty.call(labels, id) && labels[id]) {
    return labels[id];
  }
  if (id.includes('.')) {
    const [base, suffix] = id.split('.');
    const baseLabel = humanizeIdentifier(base, labels);
    if (suffix === 'current') return `${baseLabel} atual`;
    if (suffix === 'max') return `${baseLabel} máximo`;
  }
  const words = id.replace(/[_.]+/g, ' ').trim();
  if (!words) return 'valor';
  return words[0].toUpperCase() + words.slice(1);
}

function signedValue(val: number): string {
  if (val < 0) return `−${formatNumPt(Math.abs(val))}`;
  return `+${formatNumPt(val)}`;
}

function describeInline(
  node: AstNode,
  scope: FormulaScope,
  labels: Record<string, string>
): string {
  if (node.kind === 'num') {
    return formatNumPt(node.value);
  }
  if (node.kind === 'ident') {
    return `${humanizeIdentifier(node.name, labels)} ${formatNumPt(evalNode(node, scope))}`;
  }
  if (node.kind === 'unary' && node.op === '-') {
    if (node.arg.kind === 'num') return `−${formatNumPt(node.arg.value)}`;
    return `−(${describeInline(node.arg, scope, labels)})`;
  }
  if (node.kind === 'bin') {
    const needsParens = (child: AstNode) =>
      (node.op === '*' || node.op === '/') &&
      child.kind === 'bin' &&
      (child.op === '+' || child.op === '-');
    const lRaw = describeInline(node.left, scope, labels);
    const rRaw = describeInline(node.right, scope, labels);
    const lText = needsParens(node.left) ? `(${lRaw})` : lRaw;
    const rText = needsParens(node.right) ? `(${rRaw})` : rRaw;
    if (node.op === '*') return `${lText} × ${rText}`;
    if (node.op === '/') return `${lText} ÷ ${rText}`;
    if (node.op === '+') return `${lText} + ${rText}`;
    if (node.op === '-') return `${lText} − ${rText}`;
    if (node.op === '%') return `resto de ${lText} por ${rText}`;
  }
  if (node.kind === 'call') {
    const val = evalNode(node, scope);
    if (node.name === 'ceil' && node.args[0]) {
      const innerVal = evalNode(node.args[0], scope);
      const innerDesc = describeInline(node.args[0], scope, labels);
      if (Number.isInteger(innerVal)) return innerDesc;
      return `${innerDesc} arredondado para cima`;
    }
    if (node.name === 'floor' && node.args[0]) {
      const innerVal = evalNode(node.args[0], scope);
      const innerDesc = describeInline(node.args[0], scope, labels);
      if (Number.isInteger(innerVal)) return innerDesc;
      return `${innerDesc} arredondado para baixo`;
    }
    if (node.name === 'round' && node.args[0]) {
      const innerVal = evalNode(node.args[0], scope);
      const innerDesc = describeInline(node.args[0], scope, labels);
      if (Number.isInteger(innerVal)) return innerDesc;
      return `${innerDesc} arredondado`;
    }
    if (node.name === 'abs' && node.args[0]) {
      return `valor positivo de ${describeInline(node.args[0], scope, labels)}`;
    }
    if (node.name === 'max' && node.args.length === 2) {
      const a = evalNode(node.args[0], scope);
      const b = evalNode(node.args[1], scope);
      if (node.args[0].kind === 'num' && node.args[1].kind !== 'num') {
        const inner = describeInline(node.args[1], scope, labels);
        return b >= a
          ? `${formatNumPt(val)} (${inner}, mínimo ${formatNumPt(a)})`
          : `${formatNumPt(a)} (mínimo garantido; ${inner} deu ${formatNumPt(b)})`;
      }
      if (node.args[1].kind === 'num' && node.args[0].kind !== 'num') {
        const inner = describeInline(node.args[0], scope, labels);
        return a >= b
          ? `${formatNumPt(val)} (${inner}, mínimo ${formatNumPt(b)})`
          : `${formatNumPt(b)} (mínimo garantido; ${inner} deu ${formatNumPt(a)})`;
      }
      return `${formatNumPt(val)} (maior entre ${describeInline(node.args[0], scope, labels)} e ${describeInline(node.args[1], scope, labels)})`;
    }
    if (node.name === 'min' && node.args.length === 2) {
      const a = evalNode(node.args[0], scope);
      const b = evalNode(node.args[1], scope);
      if (node.args[0].kind === 'num' && node.args[1].kind !== 'num') {
        const inner = describeInline(node.args[1], scope, labels);
        return b <= a
          ? `${formatNumPt(val)} (${inner}, máximo ${formatNumPt(a)})`
          : `${formatNumPt(a)} (limite máximo; ${inner} deu ${formatNumPt(b)})`;
      }
      if (node.args[1].kind === 'num' && node.args[0].kind !== 'num') {
        const inner = describeInline(node.args[0], scope, labels);
        return a <= b
          ? `${formatNumPt(val)} (${inner}, máximo ${formatNumPt(b)})`
          : `${formatNumPt(b)} (limite máximo; ${inner} deu ${formatNumPt(a)})`;
      }
      return `${formatNumPt(val)} (menor entre ${describeInline(node.args[0], scope, labels)} e ${describeInline(node.args[1], scope, labels)})`;
    }
    if (node.name === 'clamp' && node.args.length === 3) {
      const inner = describeInline(node.args[0], scope, labels);
      return `${formatNumPt(val)} (${inner}, entre ${formatNumPt(evalNode(node.args[1], scope))} e ${formatNumPt(evalNode(node.args[2], scope))})`;
    }
    if (node.name === 'if' && node.args.length === 3) {
      const condVal = evalNode(node.args[0], scope) !== 0;
      const chosen = condVal ? node.args[1] : node.args[2];
      const chosenVal = evalNode(chosen, scope);
      if (node.args[0].kind === 'ident') {
        const cLabel = humanizeIdentifier(node.args[0].name, labels);
        return condVal
          ? `${formatNumPt(chosenVal)} por ${cLabel}`
          : `${formatNumPt(chosenVal)} (${cLabel} inativo)`;
      }
      return formatNumPt(chosenVal);
    }
    return formatNumPt(val);
  }
  return formatNumPt(evalNode(node, scope));
}

function flattenAddSub(node: AstNode, sign = 1): { node: AstNode; sign: 1 | -1 }[] {
  if (node.kind === 'bin' && node.op === '+') {
    return [...flattenAddSub(node.left, sign), ...flattenAddSub(node.right, sign)];
  }
  if (node.kind === 'bin' && node.op === '-') {
    return [...flattenAddSub(node.left, sign), ...flattenAddSub(node.right, sign * -1)];
  }
  return [{ node, sign: sign >= 0 ? 1 : -1 }];
}

function explainTerm(
  node: AstNode,
  sign: 1 | -1,
  isFirst: boolean,
  isOnly: boolean,
  scope: FormulaScope,
  labels: Record<string, string>
): string {
  const rawVal = evalNode(node, scope);
  const val = rawVal * sign;

  // Literal numérico puro
  if (node.kind === 'num') {
    if (isOnly) return `${formatNumPt(val)} fixo`;
    if (isFirst) return `${formatNumPt(val)} de base`;
    return `${signedValue(val)} de bônus`;
  }

  // Identificador simples
  if (node.kind === 'ident') {
    const label = humanizeIdentifier(node.name, labels);
    if (isFirst) return `${formatNumPt(val)} de ${label}`;
    return `${signedValue(val)} de ${label}`;
  }

  // Condicional booleano
  if (node.kind === 'call' && node.name === 'if' && node.args.length === 3) {
    const condActive = evalNode(node.args[0], scope) !== 0;
    const prefix = isFirst ? formatNumPt(val) : signedValue(val);
    if (node.args[0].kind === 'ident') {
      const cLabel = humanizeIdentifier(node.args[0].name, labels);
      return condActive
        ? `${prefix} por ${cLabel}`
        : `${prefix} (${cLabel} inativo)`;
    }
    return condActive ? `${prefix} (condição ativa)` : `${prefix} (condição inativa)`;
  }

  // Piso/teto com constante ou comparação entre dois termos
  if (node.kind === 'call' && (node.name === 'max' || node.name === 'min') && node.args.length === 2) {
    const a = evalNode(node.args[0], scope);
    const b = evalNode(node.args[1], scope);
    const prefix = isFirst ? formatNumPt(val) : signedValue(val);
    const isMinBound = node.name === 'max';

    if (node.args[0].kind === 'num' && node.args[1].kind !== 'num') {
      const inner = describeInline(node.args[1], scope, labels);
      const hitBound = isMinBound ? a > b : a < b;
      const boundWord = isMinBound ? 'mínimo' : 'máximo';
      return hitBound
        ? `${prefix} (${boundWord} garantido; ${inner} deu ${formatNumPt(b)})`
        : `${prefix} (${inner}, ${boundWord} ${formatNumPt(a)})`;
    }
    if (node.args[1].kind === 'num' && node.args[0].kind !== 'num') {
      const inner = describeInline(node.args[0], scope, labels);
      const hitBound = isMinBound ? b > a : b < a;
      const boundWord = isMinBound ? 'mínimo' : 'máximo';
      return hitBound
        ? `${prefix} (${boundWord} garantido; ${inner} deu ${formatNumPt(a)})`
        : `${prefix} (${inner}, ${boundWord} ${formatNumPt(b)})`;
    }
    const cmpWord = isMinBound ? 'maior' : 'menor';
    return `${prefix} (${cmpWord} entre ${describeInline(node.args[0], scope, labels)} e ${describeInline(node.args[1], scope, labels)})`;
  }

  // Arredondamentos
  if (
    node.kind === 'call' &&
    (node.name === 'ceil' || node.name === 'floor' || node.name === 'round') &&
    node.args[0]
  ) {
    const innerVal = evalNode(node.args[0], scope);
    const innerDesc = describeInline(node.args[0], scope, labels);
    const prefix = isFirst ? formatNumPt(val) : signedValue(val);
    if (Number.isInteger(innerVal)) return `${prefix} (${innerDesc})`;
    const dir =
      node.name === 'ceil'
        ? 'arredondado para cima'
        : node.name === 'floor'
          ? 'arredondado para baixo'
          : 'arredondado';
    return `${prefix} (${innerDesc}, ${dir})`;
  }

  // Multiplicação / divisão / demais expressões
  const prefix = isFirst ? formatNumPt(val) : signedValue(val);
  const inline = describeInline(node, scope, labels);
  if (inline === formatNumPt(rawVal)) return prefix;
  return `${prefix} (${inline})`;
}

export function explainFormulaHuman(
  formula: string,
  scope: FormulaScope,
  labels: Record<string, string>
): { total: number; parts: string[]; summary: string } {
  const trimmed = formula.trim();
  if (!trimmed) return { total: 0, parts: [], summary: 'Sem cálculo configurado.' };

  try {
    const ast = parseAst(trimmed);
    const total = evalNode(ast, scope);
    const terms = flattenAddSub(ast, 1);
    const parts = terms.map((t, idx) =>
      explainTerm(t.node, t.sign, idx === 0, terms.length === 1, scope, labels)
    );
    return { total, parts, summary: parts.join(', ') };
  } catch {
    return { total: 0, parts: [], summary: 'Cálculo indisponível.' };
  }
}

function describePool(
  count: number,
  sides: number,
  keepMode: 'kh' | 'kl' | undefined,
  keepCount: number | undefined,
  sourceLabel?: string
): string {
  const diceTxt = formatCountPt(count, 'dado', 'dados');
  const noteParts: string[] = [];
  if (sourceLabel) noteParts.push(sourceLabel);
  if (keepMode === 'kh') {
    if (!keepCount || keepCount === 1) noteParts.push('fica com o maior');
    else noteParts.push(`fica com os ${keepCount} maiores`);
  } else if (keepMode === 'kl') {
    if (!keepCount || keepCount === 1) noteParts.push('fica com o menor');
    else noteParts.push(`fica com os ${keepCount} menores`);
  }
  const suffix = noteParts.length ? ` (${noteParts.join(', ')})` : '';
  return `${diceTxt} de ${sides}${suffix}`;
}

function extractDpoolSpans(input: string): { start: number; end: number; countExpr: string; sidesExpr: string }[] {
  const spans: { start: number; end: number; countExpr: string; sidesExpr: string }[] = [];
  const lower = input.toLowerCase();
  let i = 0;
  while (i < input.length) {
    const isDpool =
      lower.startsWith('dpool(', i) &&
      (i === 0 || !/[a-z0-9_]/i.test(input[i - 1]));
    if (!isDpool) {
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
    if (commaIdx === -1 || endIdx === -1) break;
    spans.push({
      start: i,
      end: endIdx + 1,
      countExpr: input.slice(startArgs, commaIdx).trim(),
      sidesExpr: input.slice(commaIdx + 1, endIdx).trim(),
    });
    i = endIdx + 1;
  }
  return spans;
}

function describeModifierParts(
  remainder: string,
  scope: FormulaScope,
  labels: Record<string, string>
): string[] {
  const cleaned = remainder.replace(/__DICE_\d+__/g, '0').trim();
  if (!cleaned) return [];
  try {
    const ast = parseAst(cleaned);
    const terms = flattenAddSub(ast, 1);
    const out: string[] = [];
    for (const t of terms) {
      if (t.node.kind === 'num' && t.node.value === 0) continue;
      if (t.node.kind === 'num') {
        const val = t.node.value * t.sign;
        out.push(`${signedValue(val)} de bônus`);
      } else {
        out.push(explainTerm(t.node, t.sign, false, false, scope, labels));
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function explainRollExpressionHuman(
  expression: string,
  scope: FormulaScope,
  labels: Record<string, string>,
  extraParts: string[] = []
): string {
  const trimmed = expression.trim();
  if (!trimmed) return 'Rolagem indisponível.';

  const diceDescs: string[] = [];
  let working = trimmed;

  // 1. dpool(expr, sides)
  const dpoolSpans = extractDpoolSpans(working);
  for (let i = dpoolSpans.length - 1; i >= 0; i -= 1) {
    const sp = dpoolSpans[i];
    try {
      const rawCount = Math.round(evaluateFormula(sp.countExpr, scope));
      const sides = Math.round(evaluateFormula(sp.sidesExpr, scope));
      const isSimpleIdent = /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(sp.countExpr);
      const srcLabel = isSimpleIdent
        ? `${humanizeIdentifier(sp.countExpr, labels)} ${formatNumPt(rawCount)}`
        : `valor ${formatNumPt(rawCount)}`;
      const actualDice = rawCount >= 1 ? Math.min(rawCount, 50) : Math.min(2 - rawCount, 50);
      const keepMode: 'kh' | 'kl' = rawCount >= 1 ? 'kh' : 'kl';
      diceDescs.unshift(describePool(actualDice, sides, keepMode, 1, srcLabel));
    } catch {
      diceDescs.unshift('dados');
    }
    working = `${working.slice(0, sp.start)}__DICE_${i}__${working.slice(sp.end)}`;
  }

  // 2. {expr}dY(kh|kl)K
  working = working.replace(
    /\{([^}]+)\}d(\d+)(?:(kh|kl)(\d+))?/gi,
    (_m, countExpr: string, sidesStr: string, keepMode?: string, keepCountStr?: string) => {
      try {
        const count = Math.round(evaluateFormula(countExpr, scope));
        const sides = Number.parseInt(sidesStr, 10);
        const keepCount = keepCountStr ? Number.parseInt(keepCountStr, 10) : undefined;
        diceDescs.push(
          describePool(
            Math.max(1, count),
            sides,
            keepMode?.toLowerCase() as 'kh' | 'kl' | undefined,
            keepCount
          )
        );
      } catch {
        diceDescs.push('dados');
      }
      return '__DICE_0__';
    }
  );

  // 3. NdY(kh|kl)K
  working = working.replace(
    /(\d*)d(\d+)(?:(kh|kl)(\d+))?/gi,
    (_m, countStr: string, sidesStr: string, keepMode?: string, keepCountStr?: string) => {
      const count = countStr ? Number.parseInt(countStr, 10) : 1;
      const sides = Number.parseInt(sidesStr, 10);
      const keepCount = keepCountStr ? Number.parseInt(keepCountStr, 10) : undefined;
      diceDescs.push(
        describePool(
          count,
          sides,
          keepMode?.toLowerCase() as 'kh' | 'kl' | undefined,
          keepCount
        )
      );
      return '__DICE_0__';
    }
  );

  const modParts =
    extraParts.length > 0 ? extraParts : describeModifierParts(working, scope, labels);
  const allParts = [...diceDescs, ...modParts];
  return allParts.join(', ') || 'Rolagem pronta';
}

export function formatRollHuman(
  result: DiceRollResult,
  scope: FormulaScope,
  labels: Record<string, string>,
  extraModifierParts?: string[]
): string {
  const segments: string[] = [];

  for (const r of result.rolls) {
    const allVals = r.all && r.all.length > 0 ? r.all : [...r.kept, ...r.dropped];
    const totalDice = allVals.length;
    if (totalDice === 1) {
      segments.push(`1 dado de ${r.sides} → ${r.kept[0] ?? r.subtotal}`);
    } else if (r.keepMode === 'kh') {
      if (r.kept.length === 1) {
        segments.push(`${totalDice} dados de ${r.sides} (${allVals.join(', ')}) → maior ${r.kept[0]}`);
      } else {
        segments.push(
          `${totalDice} dados de ${r.sides} (${allVals.join(', ')}) → ${r.kept.length} maiores = ${r.subtotal}`
        );
      }
    } else if (r.keepMode === 'kl') {
      if (r.kept.length === 1) {
        segments.push(`${totalDice} dados de ${r.sides} (${allVals.join(', ')}) → menor ${r.kept[0]}`);
      } else {
        segments.push(
          `${totalDice} dados de ${r.sides} (${allVals.join(', ')}) → ${r.kept.length} menores = ${r.subtotal}`
        );
      }
    } else {
      segments.push(`${totalDice} dados de ${r.sides} (${allVals.join(', ')}) → ${r.subtotal}`);
    }
  }

  const diceSum = result.rolls.reduce((acc, r) => acc + r.subtotal, 0);
  const mod = Math.round((result.total - diceSum) * 100) / 100;

  if (extraModifierParts && extraModifierParts.length > 0) {
    segments.push(...extraModifierParts);
  } else if (mod !== 0) {
    // Tenta extrair nomes humanos dos modificadores na expressão original
    let stripped = result.expression;
    for (const sp of [...extractDpoolSpans(stripped)].reverse()) {
      stripped = `${stripped.slice(0, sp.start)}__DICE_0__${stripped.slice(sp.end)}`;
    }
    stripped = stripped
      .replace(/\{([^}]+)\}d(\d+)(?:(kh|kl)(\d+))?/gi, '__DICE_0__')
      .replace(/(\d*)d(\d+)(?:(kh|kl)(\d+))?/gi, '__DICE_0__');
    const modParts = describeModifierParts(stripped, scope, labels);
    if (modParts.length > 0) {
      segments.push(...modParts);
    } else {
      segments.push(mod > 0 ? `+${formatNumPt(mod)} de bônus` : `−${formatNumPt(Math.abs(mod))} de penalidade`);
    }
  }

  return segments.join(', ') || formatNumPt(result.total);
}
