export interface BoardCamera {
  tx: number;
  ty: number;
  scale: number;
}

export interface BoardTextBoxLayout {
  boxX: number;
  boxY: number;
  boxWidth: number;
  boxHeight: number;
  lines: string[];
  truncated: boolean;
}

export const LIGHT_BRIGHT_MIN = 0;
export const LIGHT_BRIGHT_MAX = 24;
export const LIGHT_DIM_MIN = 1;
export const LIGHT_DIM_MAX = 30;

/**
 * Garante a invariante: raio brilhante nunca ultrapassa o raio de penumbra.
 * Quando corrigido ou bloqueado, devolve aviso visível ao usuário.
 */
export function normalizeLightRadii(
  brightRaw: number,
  dimRaw: number,
  changed: 'bright' | 'dim'
): {
  brightCells: number;
  dimCells: number;
  clamped: boolean;
  warning: string | null;
} {
  let dim = Math.max(LIGHT_DIM_MIN, Math.min(LIGHT_DIM_MAX, Number.isFinite(dimRaw) ? dimRaw : 1));
  let bright = Math.max(LIGHT_BRIGHT_MIN, Math.min(LIGHT_BRIGHT_MAX, Number.isFinite(brightRaw) ? brightRaw : 0));

  if (bright > dim) {
    if (changed === 'bright') {
      return {
        brightCells: dim,
        dimCells: dim,
        clamped: true,
        warning: `Raio brilhante não pode passar da penumbra (${dim} cél.). Aumente a penumbra primeiro.`,
      };
    }
    return {
      brightCells: dim,
      dimCells: dim,
      clamped: true,
      warning: `Raio brilhante ajustado para ${dim} cél. para não passar da penumbra.`,
    };
  }

  return {
    brightCells: bright,
    dimCells: dim,
    clamped: bright !== brightRaw || dim !== dimRaw,
    warning: null,
  };
}

/**
 * Quebra e trunca texto no quadro dentro de uma caixa limitada que nunca estoura
 * as próprias bordas nem sai para fora dos limites da cena.
 */
export function layoutBoardTextBox(
  rawText: string,
  x: number,
  y: number,
  sceneWidth: number,
  sceneHeight: number,
  opts?: {
    maxWidth?: number;
    maxLines?: number;
    avgCharWidth?: number;
    lineHeight?: number;
    paddingX?: number;
    paddingY?: number;
  }
): BoardTextBoxLayout {
  const maxWidth = opts?.maxWidth ?? 260;
  const maxLines = opts?.maxLines ?? 4;
  const avgCharWidth = opts?.avgCharWidth ?? 9.8;
  const lineHeight = opts?.lineHeight ?? 22;
  const paddingX = opts?.paddingX ?? 10;
  const paddingY = opts?.paddingY ?? 8;

  const usableWidth = Math.max(60, maxWidth - paddingX * 2);
  const maxCharsPerLine = Math.max(8, Math.floor(usableWidth / avgCharWidth));

  const clean = String(rawText ?? '').replace(/\r\n/g, '\n').trim() || 'Texto';
  const paragraphs = clean.split('\n');
  const wrapped: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';

    for (const word of words) {
      if (word.length > maxCharsPerLine) {
        if (current) {
          wrapped.push(current);
          current = '';
        }
        let rest = word;
        while (rest.length > maxCharsPerLine) {
          wrapped.push(rest.slice(0, maxCharsPerLine));
          rest = rest.slice(maxCharsPerLine);
        }
        current = rest;
        continue;
      }

      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= maxCharsPerLine) {
        current = candidate;
      } else {
        if (current) wrapped.push(current);
        current = word;
      }
    }
    if (current) wrapped.push(current);
  }

  let truncated = false;
  let lines = wrapped.length > 0 ? wrapped : ['Texto'];
  if (lines.length > maxLines) {
    truncated = true;
    lines = lines.slice(0, maxLines);
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length >= maxCharsPerLine
        ? `${last.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
        : `${last}…`;
  }

  const longest = Math.max(...lines.map((l) => l.length));
  const boxWidth = Math.min(
    Math.min(maxWidth, Math.max(64, sceneWidth - 16)),
    Math.max(68, Math.ceil(longest * avgCharWidth) + paddingX * 2)
  );
  const boxHeight = lines.length * lineHeight + paddingY * 2;

  const minX = 8;
  const minY = 8;
  const maxX = Math.max(minX, sceneWidth - boxWidth - 8);
  const maxY = Math.max(minY, sceneHeight - boxHeight - 8);

  const boxX = Math.max(minX, Math.min(maxX, x));
  const boxY = Math.max(minY, Math.min(maxY, y - boxHeight / 2));

  return {
    boxX,
    boxY,
    boxWidth,
    boxHeight,
    lines,
    truncated,
  };
}

/**
 * Calcula zoom e deslocamento para enquadrar e centralizar toda a cena na tela.
 */
export function computeCenteredCamera(
  viewportWidth: number,
  viewportHeight: number,
  sceneWidth: number,
  sceneHeight: number,
  padding = 16
): BoardCamera {
  const safeVw = Math.max(100, viewportWidth);
  const safeVh = Math.max(100, viewportHeight);
  const safeSw = Math.max(100, sceneWidth);
  const safeSh = Math.max(100, sceneHeight);

  const fitX = (safeVw - padding * 2) / safeSw;
  const fitY = (safeVh - padding * 2) / safeSh;
  const scale = Math.max(0.25, Math.min(1.2, Math.min(fitX, fitY)));

  const tx = (safeVw - safeSw * scale) / 2;
  const ty = (safeVh - safeSh * scale) / 2;

  return { tx, ty, scale };
}
