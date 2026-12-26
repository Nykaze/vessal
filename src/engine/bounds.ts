import type { SystemField } from '../types/domain';

export const DEFAULT_NUMBER_MIN = -9999;
export const DEFAULT_NUMBER_MAX = 9999;
export const BAR_MIN = 0;
export const BAR_MAX = 9999;
export const INITIATIVE_MIN = -50;
export const INITIATIVE_MAX = 200;
export const ITEM_QTY_MIN = 0;
export const ITEM_QTY_MAX = 9999;
export const ITEM_WEIGHT_MIN = 0;
export const ITEM_WEIGHT_MAX = 1000;
export const SKILL_OTHER_MIN = -50;
export const SKILL_OTHER_MAX = 100;
export const DICE_MODIFIER_LIMIT = 1000;
export const DISPLAY_NAME_MAX = 40;

export function getFieldBounds(field: Pick<SystemField, 'min' | 'max' | 'unit'>): {
  min: number;
  max: number;
} {
  if (typeof field.min === 'number' && typeof field.max === 'number') {
    return { min: field.min, max: field.max };
  }
  const min =
    typeof field.min === 'number'
      ? field.min
      : field.unit === '%'
        ? 0
        : DEFAULT_NUMBER_MIN;
  const max =
    typeof field.max === 'number'
      ? field.max
      : field.unit === '%'
        ? 100
        : DEFAULT_NUMBER_MAX;
  return { min, max };
}

export function clampNumberWithNotice(
  value: number,
  min: number,
  max: number,
  label: string,
  unit?: string
): { value: number; clamped: boolean; warning: string | null } {
  const suffix = unit ? unit : '';
  if (!Number.isFinite(value)) {
    const fallback = Math.max(min, Math.min(max, 0));
    return {
      value: fallback,
      clamped: true,
      warning: `${label}: use um número válido entre ${min}${suffix} e ${max}${suffix}.`,
    };
  }
  if (value < min) {
    return {
      value: min,
      clamped: true,
      warning: `${label}: valor mínimo permitido é ${min}${suffix}. Ajustado de ${value}${suffix} para ${min}${suffix}.`,
    };
  }
  if (value > max) {
    return {
      value: max,
      clamped: true,
      warning: `${label}: valor máximo permitido é ${max}${suffix}. Ajustado de ${value}${suffix} para ${max}${suffix}.`,
    };
  }
  return { value, clamped: false, warning: null };
}

export function evaluateBarBounds(
  currentRaw: number,
  maxRaw: number,
  label: string
): {
  current: number;
  max: number;
  clamped: boolean;
  warning: string | null;
} {
  const curCheck = clampNumberWithNotice(currentRaw, BAR_MIN, BAR_MAX, `${label} (atual)`);
  const maxCheck = clampNumberWithNotice(maxRaw, BAR_MIN, BAR_MAX, `${label} (máximo)`);
  const warnings: string[] = [];
  if (curCheck.warning) warnings.push(curCheck.warning);
  if (maxCheck.warning) warnings.push(maxCheck.warning);
  if (curCheck.value > maxCheck.value) {
    warnings.push(
      `${label}: ${curCheck.value}/${maxCheck.value} — valor temporário acima do máximo.`
    );
  }
  return {
    current: curCheck.value,
    max: maxCheck.value,
    clamped: curCheck.clamped || maxCheck.clamped,
    warning: warnings.length > 0 ? warnings.join(' ') : null,
  };
}
