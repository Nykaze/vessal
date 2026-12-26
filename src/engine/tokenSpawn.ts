export interface TokenPosition {
  x: number;
  y: number;
}

/**
 * Encontra a próxima posição livre em espiral de grade a partir do centro da cena,
 * garantindo que tokens novos nunca nasçam empilhados no mesmo ponto.
 */
export function findNextTokenSpawnPosition({
  sceneWidth,
  sceneHeight,
  cellSize,
  existingTokens,
  maxRings = 16,
}: {
  sceneWidth: number;
  sceneHeight: number;
  cellSize: number;
  existingTokens: TokenPosition[];
  maxRings?: number;
}): TokenPosition {
  const step = Math.max(32, Math.round(cellSize || 64));
  const maxX = Math.max(0, sceneWidth - step);
  const maxY = Math.max(0, sceneHeight - step);

  const centerCol = Math.max(0, Math.floor((sceneWidth / 2 - step / 2) / step));
  const centerRow = Math.max(0, Math.floor((sceneHeight / 2 - step / 2) / step));

  const minDist = step * 0.45;
  const isOccupied = (x: number, y: number) =>
    existingTokens.some((t) => Math.hypot(t.x - x, t.y - y) < minDist);

  const clampPos = (col: number, row: number): TokenPosition => ({
    x: Math.min(maxX, Math.max(0, Math.round(col * step))),
    y: Math.min(maxY, Math.max(0, Math.round(row * step))),
  });

  const center = clampPos(centerCol, centerRow);
  if (!isOccupied(center.x, center.y)) return center;

  for (let ring = 1; ring <= maxRings; ring += 1) {
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
        const candidate = clampPos(centerCol + dx, centerRow + dy);
        if (!isOccupied(candidate.x, candidate.y)) {
          return candidate;
        }
      }
    }
  }

  const offset = (existingTokens.length % 12) * Math.round(step * 0.5);
  return {
    x: Math.min(maxX, Math.max(0, center.x + offset)),
    y: Math.min(maxY, Math.max(0, center.y + offset)),
  };
}
