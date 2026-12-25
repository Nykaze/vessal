/**
 * Utilitários puros de formatação e pluralização em português (zero deps React Native).
 */

export function formatNumPt(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

export function pluralizePt(count: number, singular: string, plural: string): string {
  return Math.abs(count) === 1 ? singular : plural;
}

export function formatCountPt(count: number, singular: string, plural: string): string {
  return `${formatNumPt(count)} ${pluralizePt(count, singular, plural)}`;
}

const UNIT_MAP: Record<string, { singular: string; plural: string }> = {
  'espaços': { singular: 'espaço', plural: 'espaços' },
  'espaço': { singular: 'espaço', plural: 'espaços' },
  'espacos': { singular: 'espaço', plural: 'espaços' },
  'espaco': { singular: 'espaço', plural: 'espaços' },
  'peso / espaços': { singular: 'espaço', plural: 'espaços' },
  'itens': { singular: 'item', plural: 'itens' },
  'item': { singular: 'item', plural: 'itens' },
  'pontos': { singular: 'ponto', plural: 'pontos' },
  'ponto': { singular: 'ponto', plural: 'pontos' },
  'slots': { singular: 'slot', plural: 'slots' },
  'slot': { singular: 'slot', plural: 'slots' },
  'quilos': { singular: 'quilo', plural: 'quilos' },
  'quilo': { singular: 'quilo', plural: 'quilos' },
  'unidades': { singular: 'unidade', plural: 'unidades' },
  'unidade': { singular: 'unidade', plural: 'unidades' },
  'paredes': { singular: 'parede', plural: 'paredes' },
  'parede': { singular: 'parede', plural: 'paredes' },
  'dados': { singular: 'dado', plural: 'dados' },
  'dado': { singular: 'dado', plural: 'dados' },
  'células': { singular: 'célula', plural: 'células' },
  'célula': { singular: 'célula', plural: 'células' },
};

function preserveCase(source: string, target: string): string {
  if (!source) return target;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return target.toUpperCase();
  }
  const first = source[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target;
}

/**
 * Converte um rótulo de unidade (ex.: "Espaços", "espaços", "Peso / Espaços", "itens")
 * para singular ou plural conforme `count`, preservando abreviações como "kg" ou "lb".
 */
export function formatUnitLabelPt(count: number, unitLabel: string): string {
  const trimmed = unitLabel.trim();
  if (!trimmed) return '';
  const key = trimmed.toLowerCase();
  const mapped = UNIT_MAP[key];
  if (!mapped) return trimmed;
  const chosen = Math.abs(count) === 1 ? mapped.singular : mapped.plural;
  return preserveCase(trimmed, chosen);
}
