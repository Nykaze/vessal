/**
 * Motor puro de visibilidade por raycasting 2D (zero dependências de React/Skia).
 * Serve igualmente para linha de visão de tokens, luz que para em paredes e névoa de guerra.
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface WallSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  blocksVision: boolean;
  blocksLight: boolean;
  blocksMovement: boolean;
}

export type VisibilityMode = 'vision' | 'light';

export interface Bounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface VisibilityOptions {
  mode: VisibilityMode;
  maxRange: number;
  bounds: Bounds2D;
}

interface RawSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const RAY_ANGLE_EPS = 1e-5;
const VERTEX_SNAP_EPS = 0.75; // fecha micro-frestas (< 0.75px) em cantos de paredes
const CORNER_LEAK_GUARD = 0.6;

/** Converte um registro de banco (SceneWall) para segmento geométrico puro. */
export function wallToSegment(wall: {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  blocks_vision: boolean;
  blocks_light: boolean;
  blocks_movement: boolean;
}): WallSegment {
  return {
    id: wall.id,
    x1: Number(wall.x1),
    y1: Number(wall.y1),
    x2: Number(wall.x2),
    y2: Number(wall.y2),
    blocksVision: Boolean(wall.blocks_vision),
    blocksLight: Boolean(wall.blocks_light),
    blocksMovement: Boolean(wall.blocks_movement),
  };
}

/** Assinatura determinística rápida do conjunto de paredes bloqueantes ativas. */
export function computeWallsSignature(segments: WallSegment[], mode: VisibilityMode): string {
  let hash = 2166136261;
  let count = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    const blocks = mode === 'vision' ? s.blocksVision : s.blocksLight;
    if (!blocks) continue;
    count += 1;
    const key = `${Math.round(s.x1 * 10)},${Math.round(s.y1 * 10)},${Math.round(s.x2 * 10)},${Math.round(s.y2 * 10)}`;
    for (let j = 0; j < key.length; j += 1) {
      hash ^= key.charCodeAt(j);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `${mode}:${count}:${(hash >>> 0).toString(36)}`;
}

function snapKey(x: number, y: number, eps = VERTEX_SNAP_EPS): string {
  return `${Math.round(x / eps)}:${Math.round(y / eps)}`;
}

function intersectSegmentsStrict(a: RawSeg, b: RawSeg): Point2D | null {
  const dax = a.x2 - a.x1;
  const day = a.y2 - a.y1;
  const dbx = b.x2 - b.x1;
  const dby = b.y2 - b.y1;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-8) return null;

  const qpx = b.x1 - a.x1;
  const qpy = b.y1 - a.y1;
  const t = (qpx * dby - qpy * dbx) / denom;
  const u = (qpx * day - qpy * dax) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: a.x1 + t * dax, y: a.y1 + t * day };
  }
  return null;
}

function closestPointOnSegment(px: number, py: number, s: RawSeg): { x: number; y: number; distSq: number } {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    const ex = px - s.x1;
    const ey = py - s.y1;
    return { x: s.x1, y: s.y1, distSq: ex * ex + ey * ey };
  }
  const t = Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / lenSq));
  const cx = s.x1 + t * dx;
  const cy = s.y1 + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return { x: cx, y: cy, distSq: ex * ex + ey * ey };
}

/**
 * Calcula o polígono de visibilidade por raycasting clássico.
 * Para cada vértice único (extremidades, interseções e cantos da caixa), lança
 * raios em angle - eps, angle e angle + eps mantendo o impacto mais próximo.
 */
export function computeVisibilityPolygon(
  origin: Point2D,
  segments: WallSegment[],
  options: VisibilityOptions
): Point2D[] {
  const range = Math.max(1, Number(options.maxRange) || 1);
  const boxMinX = Math.max(options.bounds.minX, origin.x - range);
  const boxMinY = Math.max(options.bounds.minY, origin.y - range);
  const boxMaxX = Math.min(options.bounds.maxX, origin.x + range);
  const boxMaxY = Math.min(options.bounds.maxY, origin.y + range);

  if (boxMaxX <= boxMinX || boxMaxY <= boxMinY) {
    return [];
  }

  const ox = origin.x;
  const oy = origin.y;

  // 1. Filtra segmentos bloqueantes dentro do AABB de alcance
  const active: RawSeg[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const blocks = options.mode === 'vision' ? seg.blocksVision : seg.blocksLight;
    if (!blocks) continue;
    const sMinX = seg.x1 < seg.x2 ? seg.x1 : seg.x2;
    const sMaxX = seg.x1 > seg.x2 ? seg.x1 : seg.x2;
    const sMinY = seg.y1 < seg.y2 ? seg.y1 : seg.y2;
    const sMaxY = seg.y1 > seg.y2 ? seg.y1 : seg.y2;
    if (sMaxX < boxMinX - CORNER_LEAK_GUARD || sMinX > boxMaxX + CORNER_LEAK_GUARD) continue;
    if (sMaxY < boxMinY - CORNER_LEAK_GUARD || sMinY > boxMaxY + CORNER_LEAK_GUARD) continue;
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    if (dx * dx + dy * dy < 1e-6) continue;
    active.push({ x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 });
  }

  // 2. Fecha micro-frestas (< 0.75px) em junções de vértices para impedir vazamento de luz em cantos
  const canonicalPoints = new Map<string, Point2D>();
  const getCanonical = (x: number, y: number): Point2D => {
    const key = snapKey(x, y);
    const existing = canonicalPoints.get(key);
    if (existing) return existing;
    // Verifica vizinhos de grade para evitar efeito de borda de célula
    const gx = Math.round(x / VERTEX_SNAP_EPS);
    const gy = Math.round(y / VERTEX_SNAP_EPS);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        if (dx === 0 && dy === 0) continue;
        const nb = canonicalPoints.get(`${gx + dx}:${gy + dy}`);
        if (nb && Math.hypot(nb.x - x, nb.y - y) <= VERTEX_SNAP_EPS) {
          return nb;
        }
      }
    }
    const pt = { x, y };
    canonicalPoints.set(key, pt);
    return pt;
  };

  const wallSegs: RawSeg[] = [];
  for (let i = 0; i < active.length; i += 1) {
    const p1 = getCanonical(active[i].x1, active[i].y1);
    const p2 = getCanonical(active[i].x2, active[i].y2);
    if (p1.x === p2.x && p1.y === p2.y) continue;
    wallSegs.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
  }

  // 3. Adiciona os 4 segmentos da caixa limite (garante polígono fechado mesmo com 0 paredes)
  wallSegs.push(
    { x1: boxMinX, y1: boxMinY, x2: boxMaxX, y2: boxMinY },
    { x1: boxMaxX, y1: boxMinY, x2: boxMaxX, y2: boxMaxY },
    { x1: boxMaxX, y1: boxMaxY, x2: boxMinX, y2: boxMaxY },
    { x1: boxMinX, y1: boxMaxY, x2: boxMinX, y2: boxMinY }
  );

  // 4. Coleta pontos únicos (extremidades + interseções entre paredes que se cruzam)
  const vertexMap = new Map<string, Point2D>();
  const addVertex = (x: number, y: number) => {
    const k = `${Math.round(x * 100)},${Math.round(y * 100)}`;
    if (!vertexMap.has(k)) vertexMap.set(k, { x, y });
  };

  for (let i = 0; i < wallSegs.length; i += 1) {
    addVertex(wallSegs[i].x1, wallSegs[i].y1);
    addVertex(wallSegs[i].x2, wallSegs[i].y2);
  }

  // Calcula interseções apenas entre paredes reais (exceto os 4 lados da caixa no final)
  const realWallCount = wallSegs.length - 4;
  for (let i = 0; i < realWallCount; i += 1) {
    const a = wallSegs[i];
    const aMinX = a.x1 < a.x2 ? a.x1 : a.x2;
    const aMaxX = a.x1 > a.x2 ? a.x1 : a.x2;
    const aMinY = a.y1 < a.y2 ? a.y1 : a.y2;
    const aMaxY = a.y1 > a.y2 ? a.y1 : a.y2;
    for (let j = i + 1; j < wallSegs.length; j += 1) {
      const b = wallSegs[j];
      const bMinX = b.x1 < b.x2 ? b.x1 : b.x2;
      const bMaxX = b.x1 > b.x2 ? b.x1 : b.x2;
      const bMinY = b.y1 < b.y2 ? b.y1 : b.y2;
      const bMaxY = b.y1 > b.y2 ? b.y1 : b.y2;
      if (aMaxX < bMinX || bMaxX < aMinX || aMaxY < bMinY || bMaxY < aMinY) continue;
      const hit = intersectSegmentsStrict(a, b);
      if (hit) addVertex(hit.x, hit.y);
    }
  }

  // 5. Tratamento de token encostado na parede: guarda a distância mínima
  let originOnWallSeg: RawSeg | null = null;
  for (let i = 0; i < realWallCount; i += 1) {
    const cp = closestPointOnSegment(ox, oy, wallSegs[i]);
    if (cp.distSq < 1e-4) {
      originOnWallSeg = wallSegs[i];
      break;
    }
  }

  // 6. Lança 3 raios por ângulo único (angle - eps, angle, angle + eps)
  const angles: number[] = [];
  vertexMap.forEach((pt) => {
    const dx = pt.x - ox;
    const dy = pt.y - oy;
    if (dx * dx + dy * dy < 1e-6) return;
    const ang = Math.atan2(dy, dx);
    angles.push(ang - RAY_ANGLE_EPS, ang, ang + RAY_ANGLE_EPS);
  });

  // Se não houver vértices válidos (extremo), retorna caixa vazia
  if (angles.length === 0) return [];

  // Ordena ângulos antes para já gerar polígono em ordem anti-horária sem alocação extra
  angles.sort((a, b) => a - b);

  // Deduplica ângulos quase idênticos (economiza bastante raycast em paredes alinhadas!)
  const uniqueAngles: number[] = [angles[0]];
  for (let i = 1; i < angles.length; i += 1) {
    if (angles[i] - uniqueAngles[uniqueAngles.length - 1] > 1e-6) {
      uniqueAngles.push(angles[i]);
    }
  }

  const segCount = wallSegs.length;
  const sx1 = new Float64Array(segCount);
  const sy1 = new Float64Array(segCount);
  const sdx = new Float64Array(segCount);
  const sdy = new Float64Array(segCount);
  for (let i = 0; i < segCount; i += 1) {
    sx1[i] = wallSegs[i].x1;
    sy1[i] = wallSegs[i].y1;
    sdx[i] = wallSegs[i].x2 - wallSegs[i].x1;
    sdy[i] = wallSegs[i].y2 - wallSegs[i].y1;
  }

  // Limite máximo de distância do raio (diagonal da caixa)
  const maxDist = Math.hypot(boxMaxX - boxMinX, boxMaxY - boxMinY) + 1;
  const rawPoints: Point2D[] = [];

  for (let a = 0; a < uniqueAngles.length; a += 1) {
    const ang = uniqueAngles[a];
    const rdx = Math.cos(ang);
    const rdy = Math.sin(ang);

    let bestT = maxDist;
    for (let i = 0; i < segCount; i += 1) {
      const dx = sdx[i];
      const dy = sdy[i];
      const denom = rdx * dy - rdy * dx;
      if (denom === 0) continue;

      const qx = sx1[i] - ox;
      const qy = sy1[i] - oy;
      const t = (qx * dy - qy * dx) / denom;
      if (t < 0 || t >= bestT) continue;

      // Se a origem está colada em um segmento, ignora apenas hit exatamente em t=0 desse segmento
      if (originOnWallSeg && t < 1e-4) {
        const ws = wallSegs[i];
        if (
          ws.x1 === originOnWallSeg.x1 &&
          ws.y1 === originOnWallSeg.y1 &&
          ws.x2 === originOnWallSeg.x2 &&
          ws.y2 === originOnWallSeg.y2
        ) {
          continue;
        }
      }

      const u = (qx * rdy - qy * rdx) / denom;
      if (u >= -1e-6 && u <= 1 + 1e-6) {
        bestT = t;
      }
    }

    const hx = ox + rdx * bestT;
    const hy = oy + rdy * bestT;
    const prev = rawPoints[rawPoints.length - 1];
    if (!prev || Math.abs(hx - prev.x) > 0.05 || Math.abs(hy - prev.y) > 0.05) {
      rawPoints.push({ x: hx, y: hy });
    }
  }

  // Remove último ponto se coincidir com o primeiro
  if (rawPoints.length > 2) {
    const first = rawPoints[0];
    const last = rawPoints[rawPoints.length - 1];
    if (Math.abs(first.x - last.x) <= 0.05 && Math.abs(first.y - last.y) <= 0.05) {
      rawPoints.pop();
    }
  }

  return rawPoints;
}

/** Ray-casting even-odd clássico: verifica se um ponto está dentro do polígono. */
export function isPointInPolygon(point: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  const px = point.x;
  const py = point.y;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Reduz pontos muito próximos para gravar polígonos leves de memória explorada. */
export function simplifyPolygon(polygon: Point2D[], minEdgeDist = 8, maxPoints = 64): Point2D[] {
  if (polygon.length <= 3) return polygon;
  const out: Point2D[] = [polygon[0]];
  for (let i = 1; i < polygon.length; i += 1) {
    const prev = out[out.length - 1];
    const cur = polygon[i];
    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) >= minEdgeDist) {
      out.push({ x: Math.round(cur.x), y: Math.round(cur.y) });
    }
  }
  if (out.length <= maxPoints) return out;
  const step = out.length / maxPoints;
  const reduced: Point2D[] = [];
  for (let i = 0; i < maxPoints; i += 1) {
    reduced.push(out[Math.floor(i * step)]);
  }
  return reduced;
}

/** Cache LRU de polígonos por posição, modo, alcance e assinatura das paredes. */
export class VisibilityCache {
  private readonly maxEntries: number;
  private readonly map = new Map<string, Point2D[]>();
  public stats = { hits: 0, misses: 0 };

  constructor(maxEntries = 128) {
    this.maxEntries = maxEntries;
  }

  getOrCompute(
    origin: Point2D,
    segments: WallSegment[],
    options: VisibilityOptions,
    precomputedSignature?: string
  ): Point2D[] {
    const sig = precomputedSignature ?? computeWallsSignature(segments, options.mode);
    const key = `${sig}|${Math.round(origin.x * 4)}:${Math.round(origin.y * 4)}|${Math.round(options.maxRange)}`;
    const cached = this.map.get(key);
    if (cached) {
      this.stats.hits += 1;
      // Atualiza LRU
      this.map.delete(key);
      this.map.set(key, cached);
      return cached;
    }

    this.stats.misses += 1;
    const poly = computeVisibilityPolygon(origin, segments, options);
    this.map.set(key, poly);
    if (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    return poly;
  }

  clear(): void {
    this.map.clear();
    this.stats = { hits: 0, misses: 0 };
  }
}
