/**
 * Extração pura de fontes de luz e visão da cena (zero dependências de RN/Skia).
 * Reutilizado tanto no app mobile (Skia) quanto no Telão Web (Canvas 2D).
 */
import type {
  LightData,
  Scene,
  SceneElement,
  SceneFogExplored,
  TokenData,
} from '../types/domain';
import {
  VisibilityCache,
  computeWallsSignature,
  isPointInPolygon,
  type Bounds2D,
  type Point2D,
  type WallSegment,
} from './visibility';

export interface ResolvedLightSource {
  id: string;
  x: number;
  y: number;
  brightPx: number;
  dimPx: number;
  color: string;
  intensity: number;
  flicker: boolean;
  polygon: Point2D[];
}

export interface ResolvedVisionSource {
  id: string;
  x: number;
  y: number;
  rangePx: number;
  darkvisionPx: number;
  polygon: Point2D[];
  darkvisionPolygon: Point2D[] | null;
}

export function hexToRgba(hex: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const clean = String(hex || '#F5B54D').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(245,181,77,${a.toFixed(3)})`;
  }
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

export function isPlayerVisionToken(
  el: SceneElement,
  currentUserId: string,
  ownedCharacterIds: Set<string>
): boolean {
  if (el.type !== 'token' || el.layer !== 'shared') return false;
  const d = el.data_json as unknown as TokenData;
  if (d.isPlayerVision === true) return true;
  if (d.isPlayerVision === false) return false;
  if (currentUserId && el.owner_id === currentUserId) return true;
  if (el.character_id && ownedCharacterIds.has(el.character_id)) return true;
  return false;
}

export function extractSceneLightsAndVision(
  scene: Scene,
  elements: SceneElement[],
  wallSegments: WallSegment[],
  cache: VisibilityCache,
  options: {
    isGm: boolean;
    currentUserId: string;
    ownedCharacterIds: Set<string>;
    dragOverrides?: Record<string, Point2D>;
  }
): {
  lights: ResolvedLightSource[];
  visionSources: ResolvedVisionSource[];
  visionSig: string;
  lightSig: string;
} {
  const gridSize = Math.max(16, Number(scene.grid_size) || 64);
  const bounds: Bounds2D = { minX: 0, minY: 0, maxX: scene.width, maxY: scene.height };
  const visionSig = computeWallsSignature(wallSegments, 'vision');
  const lightSig = computeWallsSignature(wallSegments, 'light');

  const lights: ResolvedLightSource[] = [];
  const visionSources: ResolvedVisionSource[] = [];

  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i];
    if (!options.isGm && el.layer === 'gm') continue;

    if (el.type === 'light') {
      const d = el.data_json as unknown as LightData;
      if (d.enabled === false) continue;
      const override = options.dragOverrides?.[el.id];
      const x = override ? override.x : Number(el.x);
      const y = override ? override.y : Number(el.y);
      const dimPx = Math.max(gridSize * 0.5, Number(d.dimCells ?? 8) * gridSize);
      const brightPx = Math.max(0, Math.min(dimPx, Number(d.brightCells ?? 4) * gridSize));
      const polygon = cache.getOrCompute(
        { x, y },
        wallSegments,
        { mode: 'light', maxRange: dimPx, bounds },
        lightSig
      );
      lights.push({
        id: el.id,
        x,
        y,
        brightPx,
        dimPx,
        color: String(d.color ?? '#F5B54D'),
        intensity: Math.max(0.05, Math.min(1, Number(d.intensity ?? 0.9))),
        flicker: Boolean(d.flicker),
        polygon,
      });
      continue;
    }

    if (el.type === 'token') {
      const d = el.data_json as unknown as TokenData;
      const override = options.dragOverrides?.[el.id];
      const tx = override ? override.x : Number(el.x);
      const ty = override ? override.y : Number(el.y);
      const w = Number(el.width) || gridSize;
      const h = Number(el.height) || gridSize;
      const cx = tx + w / 2;
      const cy = ty + h / 2;

      if (d.light?.enabled) {
        const dimPx = Math.max(gridSize * 0.5, Number(d.light.dimCells ?? 8) * gridSize);
        const brightPx = Math.max(0, Math.min(dimPx, Number(d.light.brightCells ?? 4) * gridSize));
        const polygon = cache.getOrCompute(
          { x: cx, y: cy },
          wallSegments,
          { mode: 'light', maxRange: dimPx, bounds },
          lightSig
        );
        lights.push({
          id: `${el.id}:light`,
          x: cx,
          y: cy,
          brightPx,
          dimPx,
          color: String(d.light.color ?? '#F5B54D'),
          intensity: Math.max(0.05, Math.min(1, Number(d.light.intensity ?? 0.85))),
          flicker: Boolean(d.light.flicker),
          polygon,
        });
      }

      const countsAsPlayerVision = isPlayerVisionToken(
        el,
        options.currentUserId,
        options.ownedCharacterIds
      );
      if (countsAsPlayerVision && d.vision?.enabled !== false) {
        const rangePx = Math.max(1, Number(d.vision?.rangeCells ?? 8)) * gridSize;
        const darkvisionPx = Math.max(0, Number(d.vision?.darkvisionCells ?? 0)) * gridSize;
        const polygon = cache.getOrCompute(
          { x: cx, y: cy },
          wallSegments,
          { mode: 'vision', maxRange: rangePx, bounds },
          visionSig
        );
        const darkvisionPolygon =
          darkvisionPx > 0
            ? cache.getOrCompute(
                { x: cx, y: cy },
                wallSegments,
                { mode: 'vision', maxRange: Math.min(rangePx, darkvisionPx), bounds },
                visionSig
              )
            : null;
        visionSources.push({
          id: el.id,
          x: cx,
          y: cy,
          rangePx,
          darkvisionPx: Math.min(rangePx, darkvisionPx),
          polygon,
          darkvisionPolygon,
        });
      }
    }
  }

  return { lights, visionSources, visionSig, lightSig };
}

/**
 * Decide se um token não-jogador compartilhado está atualmente visível na névoa.
 * Áreas apenas exploradas (memória) NÃO revelam monstros/NPCs que se moveram.
 */
export function isTokenVisibleToPlayer(
  tokenCenter: Point2D,
  visionSources: ResolvedVisionSource[],
  fogEntries: SceneFogExplored[],
  fogEnabled: boolean
): boolean {
  if (!fogEnabled) return true;

  for (let i = 0; i < visionSources.length; i += 1) {
    const v = visionSources[i];
    if (Math.hypot(tokenCenter.x - v.x, tokenCenter.y - v.y) <= v.rangePx + 12) {
      if (isPointInPolygon(tokenCenter, v.polygon)) return true;
    }
  }

  // Respeita revelações/ocultações manuais do GM em ordem cronológica
  let manuallyRevealed = false;
  for (let i = 0; i < fogEntries.length; i += 1) {
    const entry = fogEntries[i];
    if (entry.source !== 'manual') continue;
    if (!Array.isArray(entry.points_json) || entry.points_json.length < 3) continue;
    if (isPointInPolygon(tokenCenter, entry.points_json)) {
      manuallyRevealed = entry.op === 'reveal';
    }
  }
  return manuallyRevealed;
}
