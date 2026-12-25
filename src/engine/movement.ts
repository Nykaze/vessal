/**
 * Regras puras de colisão de movimento contra paredes/janelas/terreno e encaixe em grade.
 */
import type { GridType } from '../types/domain';
import type { Point2D, WallSegment } from './visibility';

export interface SegmentHit {
  hit: boolean;
  t: number;
  point: Point2D;
}

export function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): SegmentHit | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-8) return null;

  const qpx = b1.x - a1.x;
  const qpy = b1.y - a1.y;
  const t = (qpx * dby - qpy * dbx) / denom;
  const u = (qpx * day - qpy * dax) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return {
      hit: true,
      t,
      point: {
        x: a1.x + t * dax,
        y: a1.y + t * day,
      },
    };
  }
  return null;
}

function findFirstBlockingHit(
  from: Point2D,
  to: Point2D,
  segments: WallSegment[]
): { wall: WallSegment; hit: SegmentHit } | null {
  let best: { wall: WallSegment; hit: SegmentHit } | null = null;
  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    if (!s.blocksMovement) continue;
    const h = segmentsIntersect(from, to, { x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
    if (h && (!best || h.t < best.hit.t)) {
      best = { wall: s, hit: h };
    }
  }
  return best;
}

/**
 * Resolve movimento de um token impedindo atravessar segmentos com blocksMovement=true.
 * Quando bloqueado, tenta deslizamento tangencial ao longo da parede ou para antes do impacto.
 */
export function resolveTokenMovement(
  from: Point2D,
  to: Point2D,
  segments: WallSegment[],
  options?: { tokenRadius?: number; restrictThroughWalls?: boolean }
): { allowed: boolean; position: Point2D; blockedByWallId: string | null } {
  if (options?.restrictThroughWalls === false) {
    return { allowed: true, position: to, blockedByWallId: null };
  }

  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 1e-4) {
    return { allowed: true, position: from, blockedByWallId: null };
  }

  const first = findFirstBlockingHit(from, to, segments);
  if (!first) {
    return { allowed: true, position: to, blockedByWallId: null };
  }

  const backoff = Math.max(2, Math.min(8, (options?.tokenRadius ?? 20) * 0.2));
  const stopDist = Math.max(0, first.hit.t * dist - backoff);
  const stopRatio = dist > 0 ? stopDist / dist : 0;
  const safeStop: Point2D = {
    x: from.x + (to.x - from.x) * stopRatio,
    y: from.y + (to.y - from.y) * stopRatio,
  };

  // Tenta deslizar suavemente ao longo da parede bloqueante com o restante do vetor
  const wx = first.wall.x2 - first.wall.x1;
  const wy = first.wall.y2 - first.wall.y1;
  const wLen = Math.hypot(wx, wy);
  if (wLen > 1e-4) {
    const ux = wx / wLen;
    const uy = wy / wLen;
    const remX = to.x - safeStop.x;
    const remY = to.y - safeStop.y;
    const proj = remX * ux + remY * uy;
    if (Math.abs(proj) > 1) {
      const slideTarget: Point2D = {
        x: safeStop.x + ux * proj,
        y: safeStop.y + uy * proj,
      };
      if (!findFirstBlockingHit(safeStop, slideTarget, segments)) {
        return {
          allowed: false,
          position: slideTarget,
          blockedByWallId: first.wall.id,
        };
      }
    }
  }

  return {
    allowed: false,
    position: safeStop,
    blockedByWallId: first.wall.id,
  };
}

/** Encaixe de coordenadas em grade quadrada ou hexagonal. */
export function snapPointToGrid(
  point: Point2D,
  scene: {
    grid_type: GridType;
    grid_size: number;
    grid_offset_x: number;
    grid_offset_y: number;
    grid_snap: boolean;
  }
): Point2D {
  if (!scene.grid_snap) return point;
  const size = Math.max(16, Number(scene.grid_size) || 64);
  const ox = Number(scene.grid_offset_x) || 0;
  const oy = Number(scene.grid_offset_y) || 0;

  if (scene.grid_type === 'square') {
    return {
      x: Math.round((point.x - ox) / size) * size + ox,
      y: Math.round((point.y - oy) / size) * size + oy,
    };
  }

  const r = size / 2;
  if (scene.grid_type === 'hex_flat') {
    const colStep = r * 1.5;
    const rowStep = Math.sqrt(3) * r;
    const col = Math.round((point.x - ox) / colStep);
    const yShift = (Math.abs(col) % 2) * (rowStep / 2);
    const row = Math.round((point.y - oy - yShift) / rowStep);
    return {
      x: Math.round((ox + col * colStep - r) * 100) / 100,
      y: Math.round((oy + row * rowStep + yShift - r) * 100) / 100,
    };
  }

  // hex_pointy
  const colStep = Math.sqrt(3) * r;
  const rowStep = r * 1.5;
  const row = Math.round((point.y - oy) / rowStep);
  const xShift = (Math.abs(row) % 2) * (colStep / 2);
  const col = Math.round((point.x - ox - xShift) / colStep);
  return {
    x: Math.round((ox + col * colStep + xShift - r) * 100) / 100,
    y: Math.round((oy + row * rowStep - r) * 100) / 100,
  };
}
