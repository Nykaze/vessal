import React, { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Image as SkiaImage,
  Line,
  Path as SkiaPath,
  Rect,
  Skia,
  Text as SkiaText,
  matchFont,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  LightData,
  Scene,
  SceneElement,
  SceneLayer,
  SceneWall,
  TokenData,
} from '../../types/domain';
import { colors } from '../../theme/tokens';

export type BoardTool =
  | 'select'
  | 'ruler'
  | 'draw'
  | 'text'
  | 'fog_add'
  | 'fog_cut'
  | 'wall'
  | 'light';

interface Point {
  x: number;
  y: number;
}

interface TabletopCanvasProps {
  scene: Scene;
  elements: SceneElement[];
  walls: SceneWall[];
  mapUrl: string | null;
  tokenUrls: Record<string, string>;
  tool: BoardTool;
  activeLayer: SceneLayer;
  isGm: boolean;
  currentUserId: string;
  ownedCharacterIds: Set<string>;
  wallSnapEnabled: boolean;
  draftWallStart: Point | null;
  onWallTapPoint: (pt: Point) => void;
  onSelectWall: (wall: SceneWall | null) => void;
  selectedWallId?: string | null;
  onPlaceLightAt: (x: number, y: number) => void;
  onMoveTokenCommit: (el: SceneElement, x: number, y: number) => void;
  onCreateStroke: (points: Point[], color: string) => void;
  onCreateFogRect: (type: 'fog_add' | 'fog_cut', x: number, y: number, w: number, h: number) => void;
  onRequestTextAt: (x: number, y: number) => void;
  onSelectElement?: (el: SceneElement | null) => void;
  selectedElementId?: string | null;
}

const FONT_FAMILY = Platform.OS === 'ios' ? 'Helvetica' : 'sans-serif';

function buildStrokePath(points: Point[]) {
  if (points.length === 0) return Skia.Path.Make();
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    d += ` L ${points[i].x} ${points[i].y}`;
  }
  return Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make();
}

function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function buildHexGridPath(
  width: number,
  height: number,
  cellSize: number,
  offsetX: number,
  offsetY: number,
  flat: boolean,
  viewport: { minX: number; minY: number; maxX: number; maxY: number }
) {
  const r = Math.max(16, cellSize) / 2;
  const parts: string[] = [];

  if (flat) {
    const colStep = r * 1.5;
    const rowStep = Math.sqrt(3) * r;
    const minCol = Math.max(-1, Math.floor((viewport.minX - offsetX) / colStep) - 1);
    const maxCol = Math.min(Math.ceil(width / colStep) + 1, Math.ceil((viewport.maxX - offsetX) / colStep) + 1);
    const minRow = Math.max(-1, Math.floor((viewport.minY - offsetY) / rowStep) - 1);
    const maxRow = Math.min(Math.ceil(height / rowStep) + 1, Math.ceil((viewport.maxY - offsetY) / rowStep) + 1);

    for (let col = minCol; col <= maxCol; col += 1) {
      const cx = offsetX + col * colStep;
      const yShift = (Math.abs(col) % 2) * (rowStep / 2);
      for (let row = minRow; row <= maxRow; row += 1) {
        const cy = offsetY + row * rowStep + yShift;
        if (cx + r < 0 || cx - r > width || cy + r < 0 || cy - r > height) continue;
        for (let k = 0; k < 6; k += 1) {
          const ang = (Math.PI / 3) * k;
          const vx = cx + r * Math.cos(ang);
          const vy = cy + r * Math.sin(ang);
          parts.push(`${k === 0 ? 'M' : 'L'} ${vx.toFixed(1)} ${vy.toFixed(1)}`);
        }
        parts.push('Z');
      }
    }
  } else {
    const colStep = Math.sqrt(3) * r;
    const rowStep = r * 1.5;
    const minCol = Math.max(-1, Math.floor((viewport.minX - offsetX) / colStep) - 1);
    const maxCol = Math.min(Math.ceil(width / colStep) + 1, Math.ceil((viewport.maxX - offsetX) / colStep) + 1);
    const minRow = Math.max(-1, Math.floor((viewport.minY - offsetY) / rowStep) - 1);
    const maxRow = Math.min(Math.ceil(height / rowStep) + 1, Math.ceil((viewport.maxY - offsetY) / rowStep) + 1);

    for (let row = minRow; row <= maxRow; row += 1) {
      const cy = offsetY + row * rowStep;
      const xShift = (Math.abs(row) % 2) * (colStep / 2);
      for (let col = minCol; col <= maxCol; col += 1) {
        const cx = offsetX + col * colStep + xShift;
        if (cx + r < 0 || cx - r > width || cy + r < 0 || cy - r > height) continue;
        for (let k = 0; k < 6; k += 1) {
          const ang = (Math.PI / 3) * k - Math.PI / 6;
          const vx = cx + r * Math.cos(ang);
          const vy = cy + r * Math.sin(ang);
          parts.push(`${k === 0 ? 'M' : 'L'} ${vx.toFixed(1)} ${vy.toFixed(1)}`);
        }
        parts.push('Z');
      }
    }
  }

  return parts.length > 0 ? Skia.Path.MakeFromSVGString(parts.join(' ')) : null;
}

function TokenAvatarImage({
  url,
  cx,
  cy,
  radius,
}: {
  url: string;
  cx: number;
  cy: number;
  radius: number;
}) {
  const img = useImage(url);
  if (!img) return null;
  const clip = Skia.Path.Circle(cx, cy, Math.max(1, radius - 2));
  return (
    <Group clip={clip}>
      <SkiaImage
        image={img}
        x={cx - radius}
        y={cy - radius}
        width={radius * 2}
        height={radius * 2}
        fit="cover"
      />
    </Group>
  );
}

export function TabletopCanvas({
  scene,
  elements,
  walls,
  mapUrl,
  tokenUrls,
  tool,
  activeLayer,
  isGm,
  currentUserId,
  ownedCharacterIds,
  wallSnapEnabled,
  draftWallStart,
  onWallTapPoint,
  onSelectWall,
  selectedWallId,
  onPlaceLightAt,
  onMoveTokenCommit,
  onCreateStroke,
  onCreateFogRect,
  onRequestTextAt,
  onSelectElement,
  selectedElementId,
}: TabletopCanvasProps) {
  const [size, setSize] = useState({ width: 360, height: 500 });
  const [camera, setCamera] = useState({ tx: 24, ty: 24, scale: 0.72 });
  const [dragState, setDragState] = useState<{ id: string; x: number; y: number } | null>(null);
  const [draftStroke, setDraftStroke] = useState<Point[]>([]);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ruler, setRuler] = useState<{ start: Point; end: Point } | null>(null);

  const camStartRef = useRef(camera);
  const dragTokenRef = useRef<{ el: SceneElement; startX: number; startY: number } | null>(null);
  const strokeRef = useRef<Point[]>([]);
  const rectStartRef = useRef<Point | null>(null);
  const rulerStartRef = useRef<Point | null>(null);

  const mapImage = useImage(mapUrl);

  const labelFont = useMemo(() => {
    try {
      return matchFont({ fontFamily: FONT_FAMILY, fontSize: 13, fontWeight: '600' });
    } catch {
      return null;
    }
  }, []);

  const worldTextFont = useMemo(() => {
    try {
      return matchFont({ fontFamily: FONT_FAMILY, fontSize: 18, fontWeight: '700' });
    } catch {
      return null;
    }
  }, []);

  const rulerFont = useMemo(() => {
    try {
      return matchFont({ fontFamily: FONT_FAMILY, fontSize: 14, fontWeight: '700' });
    } catch {
      return null;
    }
  }, []);

  const screenToWorld = (sx: number, sy: number): Point => ({
    x: (sx - camera.tx) / camera.scale,
    y: (sy - camera.ty) / camera.scale,
  });

  const snapCoord = (value: number, step: number, offset = 0) => {
    if (!scene.grid_snap || step <= 0) return value;
    return Math.round((value - offset) / step) * step + offset;
  };

  const snapWallPoint = (raw: Point): Point => {
    // 1. Snap magnético em vértices existentes (evita frestas entre paredes)
    const vertexSnapRadius = 18 / Math.max(0.4, camera.scale);
    let bestVertex: Point | null = null;
    let bestDist = vertexSnapRadius;
    for (const w of walls) {
      for (const v of [
        { x: w.x1, y: w.y1 },
        { x: w.x2, y: w.y2 },
      ]) {
        const d = Math.hypot(raw.x - v.x, raw.y - v.y);
        if (d < bestDist) {
          bestDist = d;
          bestVertex = v;
        }
      }
    }
    if (bestVertex) return bestVertex;

    // 2. Snap na grade opcional
    if (!wallSnapEnabled) return { x: Math.round(raw.x), y: Math.round(raw.y) };
    const step = Math.max(16, Number(scene.grid_size) || 64);
    const ox = Number(scene.grid_offset_x) || 0;
    const oy = Number(scene.grid_offset_y) || 0;
    return {
      x: Math.round((raw.x - ox) / step) * step + ox,
      y: Math.round((raw.y - oy) / step) * step + oy,
    };
  };

  const canDragToken = (el: SceneElement) => {
    if (el.type !== 'token' && el.type !== 'light') return false;
    if (isGm) return true;
    if (el.type === 'light') return false;
    if (el.layer === 'gm') return false;
    if (el.owner_id === currentUserId) return true;
    if (el.character_id && ownedCharacterIds.has(el.character_id)) return true;
    return false;
  };

  const findTokenOrLightAt = (wx: number, wy: number): SceneElement | null => {
    for (let i = elements.length - 1; i >= 0; i -= 1) {
      const el = elements[i];
      if (el.type !== 'token' && el.type !== 'light') continue;
      if (el.type === 'light' && !isGm) continue;
      if (!isGm && el.layer === 'gm') continue;
      const w = el.type === 'light' ? 32 : Number(el.width) || 56;
      const h = el.type === 'light' ? 32 : Number(el.height) || 56;
      const r = Math.max(w, h) / 2 + 10 / Math.max(0.5, camera.scale);
      const x = dragState?.id === el.id ? dragState.x : Number(el.x);
      const y = dragState?.id === el.id ? dragState.y : Number(el.y);
      const cx = el.type === 'light' ? x : x + w / 2;
      const cy = el.type === 'light' ? y : y + h / 2;
      const dx = wx - cx;
      const dy = wy - cy;
      if (dx * dx + dy * dy <= r * r) return el;
    }
    return null;
  };

  const findDoorMidpointAt = (wx: number, wy: number): SceneWall | null => {
    if (!isGm) return null;
    const hitRadius = 26 / Math.max(0.4, camera.scale);
    let best: SceneWall | null = null;
    let bestD = hitRadius;
    for (const w of walls) {
      if (w.wall_type !== 'door' && w.wall_type !== 'secret_door') continue;
      const mx = (w.x1 + w.x2) / 2;
      const my = (w.y1 + w.y2) / 2;
      const d = Math.hypot(wx - mx, wy - my);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  };

  const findWallAt = (wx: number, wy: number): SceneWall | null => {
    if (!isGm) return null;
    const hitRadius = 18 / Math.max(0.4, camera.scale);
    let best: SceneWall | null = null;
    let bestD = hitRadius;
    for (const w of walls) {
      const d = pointToSegmentDistance({ x: wx, y: wy }, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  };

  const viewport = useMemo(() => {
    const margin = 120;
    const minX = -camera.tx / camera.scale - margin;
    const minY = -camera.ty / camera.scale - margin;
    const maxX = (size.width - camera.tx) / camera.scale + margin;
    const maxY = (size.height - camera.ty) / camera.scale + margin;
    return { minX, minY, maxX, maxY };
  }, [camera, size]);

  const isRectVisible = (x: number, y: number, w: number, h: number) =>
    x + w >= viewport.minX &&
    x <= viewport.maxX &&
    y + h >= viewport.minY &&
    y <= viewport.maxY;

  const gridOpacity = Math.max(0, Math.min(1, Number(scene.grid_opacity ?? 0.18)));
  const gridColor = `rgba(237,241,245,${gridOpacity.toFixed(2)})`;

  const squareGridLines = useMemo(() => {
    if (!scene.grid_enabled || scene.grid_type !== 'square' || gridOpacity <= 0) {
      return { vertical: [] as number[], horizontal: [] as number[] };
    }
    const step = Math.max(16, Number(scene.grid_size) || 64);
    const ox = Number(scene.grid_offset_x) || 0;
    const oy = Number(scene.grid_offset_y) || 0;
    const startX = Math.max(0, Math.floor((viewport.minX - ox) / step) * step + ox);
    const endX = Math.min(scene.width, Math.ceil((viewport.maxX - ox) / step) * step + ox);
    const startY = Math.max(0, Math.floor((viewport.minY - oy) / step) * step + oy);
    const endY = Math.min(scene.height, Math.ceil((viewport.maxY - oy) / step) * step + oy);

    const vertical: number[] = [];
    for (let x = startX; x <= endX; x += step) if (x >= 0 && x <= scene.width) vertical.push(x);
    const horizontal: number[] = [];
    for (let y = startY; y <= endY; y += step) if (y >= 0 && y <= scene.height) horizontal.push(y);
    return { vertical, horizontal };
  }, [scene.grid_enabled, scene.grid_type, scene.grid_size, scene.grid_offset_x, scene.grid_offset_y, scene.width, scene.height, viewport, gridOpacity]);

  const hexGridPath = useMemo(() => {
    if (!scene.grid_enabled || scene.grid_type === 'square' || gridOpacity <= 0) return null;
    return buildHexGridPath(
      scene.width,
      scene.height,
      Number(scene.grid_size) || 64,
      Number(scene.grid_offset_x) || 0,
      Number(scene.grid_offset_y) || 0,
      scene.grid_type === 'hex_flat',
      viewport
    );
  }, [scene.grid_enabled, scene.grid_type, scene.grid_size, scene.grid_offset_x, scene.grid_offset_y, scene.width, scene.height, viewport, gridOpacity]);

  const pinchGesture = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => {
      camStartRef.current = camera;
    })
    .onUpdate((e) => {
      const base = camStartRef.current;
      const nextScale = Math.max(0.25, Math.min(3.5, base.scale * e.scale));
      const ratio = nextScale / base.scale;
      const tx = e.focalX - (e.focalX - base.tx) * ratio;
      const ty = e.focalY - (e.focalY - base.ty) * ratio;
      setCamera({ tx, ty, scale: nextScale });
    });

  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .maxPointers(1)
    .minDistance(6)
    .onStart((e) => {
      const world = screenToWorld(e.x, e.y);

      if (tool === 'select') {
        const hit = findTokenOrLightAt(world.x, world.y);
        if (hit && canDragToken(hit)) {
          dragTokenRef.current = { el: hit, startX: Number(hit.x), startY: Number(hit.y) };
          setDragState({ id: hit.id, x: Number(hit.x), y: Number(hit.y) });
          onSelectElement?.(hit);
          onSelectWall(null);
          return;
        }
        dragTokenRef.current = null;
        camStartRef.current = camera;
      } else if (tool === 'wall' || tool === 'light') {
        // Permite mover a câmera arrastando mesmo no editor de paredes/luzes
        camStartRef.current = camera;
      } else if (tool === 'draw') {
        strokeRef.current = [world];
        setDraftStroke([world]);
      } else if (tool === 'ruler') {
        rulerStartRef.current = world;
        setRuler({ start: world, end: world });
      } else if ((tool === 'fog_add' || tool === 'fog_cut') && isGm) {
        rectStartRef.current = world;
        setDraftRect({ x: world.x, y: world.y, w: 0, h: 0 });
      }
    })
    .onUpdate((e) => {
      const world = screenToWorld(e.x, e.y);

      if (tool === 'select') {
        if (dragTokenRef.current) {
          const { startX, startY, el } = dragTokenRef.current;
          setDragState({
            id: el.id,
            x: startX + e.translationX / camera.scale,
            y: startY + e.translationY / camera.scale,
          });
        } else {
          setCamera({
            ...camStartRef.current,
            tx: camStartRef.current.tx + e.translationX,
            ty: camStartRef.current.ty + e.translationY,
          });
        }
      } else if (tool === 'wall' || tool === 'light') {
        setCamera({
          ...camStartRef.current,
          tx: camStartRef.current.tx + e.translationX,
          ty: camStartRef.current.ty + e.translationY,
        });
      } else if (tool === 'draw') {
        const pts = strokeRef.current;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(world.x - last.x, world.y - last.y) >= 6) {
          const next = [...pts, world];
          strokeRef.current = next;
          setDraftStroke(next);
        }
      } else if (tool === 'ruler' && rulerStartRef.current) {
        setRuler({ start: rulerStartRef.current, end: world });
      } else if ((tool === 'fog_add' || tool === 'fog_cut') && rectStartRef.current && isGm) {
        const s = rectStartRef.current;
        setDraftRect({
          x: Math.min(s.x, world.x),
          y: Math.min(s.y, world.y),
          w: Math.abs(world.x - s.x),
          h: Math.abs(world.y - s.y),
        });
      }
    })
    .onEnd(() => {
      if (tool === 'select' && dragTokenRef.current && dragState) {
        const el = dragTokenRef.current.el;
        const step = Number(scene.grid_size) || 64;
        const ox = Number(scene.grid_offset_x) || 0;
        const oy = Number(scene.grid_offset_y) || 0;
        const maxX = el.type === 'light' ? scene.width : scene.width - el.width;
        const maxY = el.type === 'light' ? scene.height : scene.height - el.height;
        const finalX = Math.max(0, Math.min(maxX, snapCoord(dragState.x, step, ox)));
        const finalY = Math.max(0, Math.min(maxY, snapCoord(dragState.y, step, oy)));
        dragTokenRef.current = null;
        setDragState(null);
        if (Math.hypot(finalX - el.x, finalY - el.y) > 1) {
          onMoveTokenCommit(el, finalX, finalY);
        }
      } else if (tool === 'draw' && strokeRef.current.length >= 2) {
        const strokeColor = activeLayer === 'gm' ? '#E6BE6A' : '#C99A45';
        onCreateStroke(strokeRef.current, strokeColor);
        strokeRef.current = [];
        setDraftStroke([]);
      } else if (tool === 'ruler') {
        rulerStartRef.current = null;
      } else if ((tool === 'fog_add' || tool === 'fog_cut') && draftRect && isGm) {
        if (draftRect.w > 12 && draftRect.h > 12) {
          onCreateFogRect(tool, draftRect.x, draftRect.y, draftRect.w, draftRect.h);
        }
        rectStartRef.current = null;
        setDraftRect(null);
      }
    });

  const tapGesture = Gesture.Tap()
    .runOnJS(true)
    .onEnd((e) => {
      const world = screenToWorld(e.x, e.y);
      if (tool === 'text') {
        onRequestTextAt(world.x, world.y);
        return;
      }
      if (tool === 'light' && isGm) {
        const snapped = snapWallPoint(world);
        onPlaceLightAt(snapped.x, snapped.y);
        return;
      }
      if (tool === 'wall' && isGm) {
        if (!draftWallStart) {
          const hitWall = findWallAt(world.x, world.y);
          // Se o toque foi bem no meio de uma parede existente (longe dos vértices), seleciona para editar
          if (hitWall) {
            const d1 = Math.hypot(world.x - hitWall.x1, world.y - hitWall.y1);
            const d2 = Math.hypot(world.x - hitWall.x2, world.y - hitWall.y2);
            if (d1 > 20 && d2 > 20) {
              onSelectWall(hitWall);
              return;
            }
          }
        }
        onSelectWall(null);
        const pt = snapWallPoint(world);
        onWallTapPoint(pt);
        return;
      }
      if (tool === 'select') {
        const hitEl = findTokenOrLightAt(world.x, world.y);
        if (hitEl) {
          onSelectElement?.(hitEl);
          onSelectWall(null);
          return;
        }
        // Toque rápido em porta durante o jogo (sem precisar abrir o editor!)
        const hitDoor = findDoorMidpointAt(world.x, world.y);
        if (hitDoor) {
          onSelectWall(hitDoor);
          onSelectElement?.(null);
          return;
        }
        onSelectElement?.(null);
        onSelectWall(null);
      }
    });

  const composed = Gesture.Simultaneous(pinchGesture, Gesture.Race(panGesture, tapGesture));

  const sharedStrokes = useMemo(
    () => elements.filter((e) => e.layer === 'shared' && e.type === 'stroke'),
    [elements]
  );
  const sharedTexts = useMemo(
    () => elements.filter((e) => e.layer === 'shared' && e.type === 'text'),
    [elements]
  );
  const sharedTokens = useMemo(
    () => elements.filter((e) => e.layer === 'shared' && e.type === 'token'),
    [elements]
  );
  const lightElements = useMemo(
    () => (isGm ? elements.filter((e) => e.type === 'light') : []),
    [elements, isGm]
  );
  const fogElements = useMemo(
    () => elements.filter((e) => e.type === 'fog_add' || e.type === 'fog_cut'),
    [elements]
  );
  const gmElements = useMemo(
    () => (isGm ? elements.filter((e) => e.layer === 'gm' && e.type !== 'light') : []),
    [elements, isGm]
  );

  const rulerLabel = useMemo(() => {
    if (!ruler) return '';
    const distPx = Math.hypot(ruler.end.x - ruler.start.x, ruler.end.y - ruler.start.y);
    const units = (distPx / Math.max(16, Number(scene.grid_size) || 64)) * (Number(scene.grid_unit_value) || 1.5);
    return `${units.toFixed(1).replace('.', ',')} ${scene.grid_unit_label || 'm'}`;
  }, [ruler, scene.grid_size, scene.grid_unit_value, scene.grid_unit_label]);

  const renderStroke = (el: SceneElement, dashed = false) => {
    const pts = (el.data_json.points as Point[] | undefined) ?? [];
    if (pts.length < 2) return null;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    if (!isRectVisible(minX, minY, maxX - minX, maxY - minY)) return null;

    const path = buildStrokePath(pts);
    return (
      <SkiaPath
        key={el.id}
        path={path}
        color={String(el.data_json.color ?? '#C99A45')}
        style="stroke"
        strokeWidth={Number(el.data_json.strokeWidth ?? 4)}
        strokeJoin="round"
        strokeCap="round"
      >
        {dashed ? <DashPathEffect intervals={[8, 6]} /> : null}
      </SkiaPath>
    );
  };

  const renderToken = (el: SceneElement, isGmLayer = false) => {
    const x = dragState?.id === el.id ? dragState.x : Number(el.x);
    const y = dragState?.id === el.id ? dragState.y : Number(el.y);
    const w = Number(el.width) || 56;
    const h = Number(el.height) || 56;
    if (!isRectVisible(x, y, w, h + 24)) return null;

    const d = el.data_json as unknown as TokenData;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = Math.min(w, h) / 2;
    const tokenColor = String(d.color ?? '#4FA997');
    const label = String(d.label ?? 'Token');
    const isSelected = selectedElementId === el.id;
    const avatarUrl =
      (el.asset_id && tokenUrls[el.asset_id]) ||
      (el.character_id && tokenUrls[el.character_id]) ||
      undefined;
    const rotRad = ((Number(el.rotation) || 0) * Math.PI) / 180;
    const showHp = Boolean(d.showHpBar) && Number(d.hpMax ?? 0) > 0;
    const hpRatio = showHp
      ? Math.max(0, Math.min(1, Number(d.hpCurrent ?? 0) / Math.max(1, Number(d.hpMax ?? 1))))
      : 0;

    return (
      <Group key={el.id} opacity={isGmLayer ? 0.85 : 1}>
        <Group transform={rotRad !== 0 ? [{ rotate: rotRad }] : undefined} origin={vec(cx, cy)}>
          <Circle cx={cx} cy={cy} r={r} color={tokenColor} />
          {avatarUrl ? (
            <TokenAvatarImage url={avatarUrl} cx={cx} cy={cy} radius={r} />
          ) : labelFont ? (
            <SkiaText
              x={cx - label.slice(0, 2).length * 4}
              y={cy + 5}
              text={label.slice(0, 2).toUpperCase()}
              font={labelFont}
              color="#121518"
            />
          ) : null}
          <Circle
            cx={cx}
            cy={cy}
            r={r}
            style="stroke"
            strokeWidth={isSelected ? 4 : 2.5}
            color={isSelected ? '#EDF1F5' : isGmLayer ? '#E6BE6A' : '#121518'}
          >
            {isGmLayer ? <DashPathEffect intervals={[6, 4]} /> : null}
          </Circle>
        </Group>
        {showHp ? (
          <Group>
            <Rect x={x + 2} y={y - 10} width={w - 4} height={6} color="rgba(10,12,15,0.85)" />
            <Rect
              x={x + 3}
              y={y - 9}
              width={Math.max(0, (w - 6) * hpRatio)}
              height={4}
              color={hpRatio > 0.5 ? '#4FA997' : hpRatio > 0.25 ? '#E6BE6A' : '#D9534F'}
            />
          </Group>
        ) : null}
        {labelFont ? (
          <SkiaText
            x={cx - Math.min(label.length, 16) * 3.4}
            y={y + h + 15}
            text={label.slice(0, 16)}
            font={labelFont}
            color={isGmLayer ? '#E6BE6A' : '#EDF1F5'}
          />
        ) : null}
      </Group>
    );
  };

  const renderWall = (w: SceneWall) => {
    const minX = Math.min(w.x1, w.x2) - 20;
    const minY = Math.min(w.y1, w.y2) - 20;
    const rw = Math.abs(w.x2 - w.x1) + 40;
    const rh = Math.abs(w.y2 - w.y1) + 40;
    if (!isRectVisible(minX, minY, rw, rh)) return null;

    const isSelected = selectedWallId === w.id;
    const isDoor = w.wall_type === 'door' || w.wall_type === 'secret_door';
    const mx = (w.x1 + w.x2) / 2;
    const my = (w.y1 + w.y2) / 2;

    let strokeColor = '#EDF1F5';
    let strokeWidth = 5;
    let dashed: number[] | null = null;

    if (w.wall_type === 'window') {
      strokeColor = '#5EC4D4';
      strokeWidth = 4;
      dashed = [10, 5];
    } else if (w.wall_type === 'terrain') {
      strokeColor = '#D48A4E';
      strokeWidth = 4;
      dashed = [4, 7];
    } else if (w.wall_type === 'secret_door') {
      strokeColor = w.door_state === 'open' ? '#7CD1BF' : '#B892E6';
      strokeWidth = 6;
      dashed = [7, 5];
    } else if (w.wall_type === 'door') {
      strokeColor =
        w.door_state === 'open'
          ? '#4FA997'
          : w.door_state === 'locked'
            ? '#D9534F'
            : '#E6BE6A';
      strokeWidth = 6;
    }

    return (
      <Group key={w.id}>
        {isSelected ? (
          <Line
            p1={vec(w.x1, w.y1)}
            p2={vec(w.x2, w.y2)}
            color="#FFFFFF"
            strokeWidth={strokeWidth + 6}
            strokeCap="round"
            opacity={0.45}
          />
        ) : null}
        <Line
          p1={vec(w.x1, w.y1)}
          p2={vec(w.x2, w.y2)}
          color={strokeColor}
          strokeWidth={isSelected ? strokeWidth + 2 : strokeWidth}
          strokeCap="round"
        >
          {dashed ? <DashPathEffect intervals={dashed} /> : null}
        </Line>
        {isGm ? (
          <>
            <Circle cx={w.x1} cy={w.y1} r={4} color="#121518" />
            <Circle cx={w.x1} cy={w.y1} r={3} color={strokeColor} />
            <Circle cx={w.x2} cy={w.y2} r={4} color="#121518" />
            <Circle cx={w.x2} cy={w.y2} r={3} color={strokeColor} />
          </>
        ) : null}
        {isDoor && isGm ? (
          <Group>
            <Circle cx={mx} cy={my} r={11} color="#121518" />
            <Circle cx={mx} cy={my} r={11} style="stroke" strokeWidth={2.5} color={strokeColor} />
            {labelFont ? (
              <SkiaText
                x={mx - 4}
                y={my + 4.5}
                text={
                  w.wall_type === 'secret_door' && w.door_state === 'secret'
                    ? 'S'
                    : w.door_state === 'open'
                      ? 'A'
                      : w.door_state === 'locked'
                        ? 'T'
                        : 'F'
                }
                font={labelFont}
                color={strokeColor}
              />
            ) : null}
          </Group>
        ) : null}
      </Group>
    );
  };

  return (
    <View
      style={styles.container}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) setSize({ width, height });
      }}
    >
      <GestureDetector gesture={composed}>
        <Canvas style={styles.canvas}>
          <Group
            transform={[
              { translateX: camera.tx },
              { translateY: camera.ty },
              { scale: camera.scale },
            ]}
          >
            {/* 1. Fundo / Mapa */}
            <Rect x={0} y={0} width={scene.width} height={scene.height} color="#171C21" />
            {mapImage ? (
              <SkiaImage
                image={mapImage}
                x={0}
                y={0}
                width={scene.width}
                height={scene.height}
                fit="cover"
              />
            ) : null}
            <Rect
              x={0}
              y={0}
              width={scene.width}
              height={scene.height}
              style="stroke"
              strokeWidth={3}
              color="#3B4652"
            />

            {/* 2. Grade (quadrada ou hexagonal) */}
            {scene.grid_enabled && scene.grid_type === 'square' && gridOpacity > 0
              ? squareGridLines.vertical.map((x) => (
                  <Line
                    key={`v-${x}`}
                    p1={vec(x, 0)}
                    p2={vec(x, scene.height)}
                    color={gridColor}
                    strokeWidth={1}
                  />
                ))
              : null}
            {scene.grid_enabled && scene.grid_type === 'square' && gridOpacity > 0
              ? squareGridLines.horizontal.map((y) => (
                  <Line
                    key={`h-${y}`}
                    p1={vec(0, y)}
                    p2={vec(scene.width, y)}
                    color={gridColor}
                    strokeWidth={1}
                  />
                ))
              : null}
            {hexGridPath ? (
              <SkiaPath path={hexGridPath} color={gridColor} style="stroke" strokeWidth={1} />
            ) : null}

            {/* 3. Traços livres e textos (camada shared) */}
            {sharedStrokes.map((el) => renderStroke(el, false))}
            {draftStroke.length >= 2 ? (
              <SkiaPath
                path={buildStrokePath(draftStroke)}
                color={activeLayer === 'gm' ? '#E6BE6A' : '#C99A45'}
                style="stroke"
                strokeWidth={4}
                strokeCap="round"
                strokeJoin="round"
              />
            ) : null}
            {sharedTexts.map((el) => {
              const x = Number(el.x);
              const y = Number(el.y);
              if (!isRectVisible(x, y - 24, 240, 48) || !worldTextFont) return null;
              return (
                <SkiaText
                  key={el.id}
                  x={x}
                  y={y}
                  text={String(el.data_json.text ?? '')}
                  font={worldTextFont}
                  color={String(el.data_json.color ?? '#EDF1F5')}
                />
              );
            })}

            {/* 4. Tokens (camada shared) */}
            {sharedTokens.map((el) => renderToken(el, false))}

            {/* 5. Névoa de guerra manual (fog_add + fog_cut) */}
            {fogElements.length > 0 ? (
              <Group layer opacity={isGm ? 0.52 : 0.96}>
                {fogElements.map((el) => {
                  const x = Number(el.x);
                  const y = Number(el.y);
                  const w = Number(el.width);
                  const h = Number(el.height);
                  if (!isRectVisible(x, y, w, h)) return null;
                  if (el.type === 'fog_add') {
                    return <Rect key={el.id} x={x} y={y} width={w} height={h} color="#0A0D10" />;
                  }
                  return (
                    <Rect
                      key={el.id}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      color="#000000"
                      blendMode="dstOut"
                    />
                  );
                })}
              </Group>
            ) : null}

            {/* Preview de névoa sendo arrastada pelo GM */}
            {draftRect && isGm ? (
              <Rect
                x={draftRect.x}
                y={draftRect.y}
                width={draftRect.w}
                height={draftRect.h}
                color={tool === 'fog_add' ? 'rgba(10,13,16,0.55)' : 'rgba(79,169,151,0.28)'}
              />
            ) : null}

            {/* 6. Paredes/Portas/Janelas (exibidas para GM; portas e editor visíveis no app) */}
            {isGm ? walls.map(renderWall) : null}
            {isGm && draftWallStart ? (
              <Group>
                <Circle cx={draftWallStart.x} cy={draftWallStart.y} r={9} color="rgba(230,190,106,0.35)" />
                <Circle cx={draftWallStart.x} cy={draftWallStart.y} r={5} color="#E6BE6A" />
              </Group>
            ) : null}

            {/* 7. Marcadores de fontes de luz soltas (GM) */}
            {lightElements.map((el) => {
              const x = dragState?.id === el.id ? dragState.x : Number(el.x);
              const y = dragState?.id === el.id ? dragState.y : Number(el.y);
              const d = el.data_json as unknown as LightData;
              const isSelected = selectedElementId === el.id;
              const c = String(d.color ?? '#F5B54D');
              const enabled = d.enabled !== false;
              return (
                <Group key={el.id} opacity={enabled ? 0.95 : 0.4}>
                  <Circle
                    cx={x}
                    cy={y}
                    r={Math.max(12, Number(d.dimCells ?? 6) * Number(scene.grid_size || 64) * 0.16)}
                    color={c}
                    opacity={0.14}
                  />
                  <Circle cx={x} cy={y} r={14} color="#121518" />
                  <Circle cx={x} cy={y} r={12} color={c} opacity={0.85} />
                  {isSelected ? (
                    <Circle cx={x} cy={y} r={16} style="stroke" strokeWidth={3} color="#EDF1F5" />
                  ) : null}
                  {labelFont ? (
                    <SkiaText
                      x={x - Math.min(String(d.label ?? 'Luz').length, 14) * 3.4}
                      y={y + 26}
                      text={String(d.label ?? 'Luz').slice(0, 14)}
                      font={labelFont}
                      color={c}
                    />
                  ) : null}
                </Group>
              );
            })}

            {/* 8. Camada exclusiva do GM */}
            {gmElements.map((el) => {
              if (el.type === 'token') return renderToken(el, true);
              if (el.type === 'stroke') return renderStroke(el, true);
              if (el.type === 'text' && worldTextFont) {
                return (
                  <SkiaText
                    key={el.id}
                    x={Number(el.x)}
                    y={Number(el.y)}
                    text={String(el.data_json.text ?? '')}
                    font={worldTextFont}
                    color="#E6BE6A"
                  />
                );
              }
              return null;
            })}

            {/* 9. Régua ativa */}
            {ruler ? (
              <Group>
                <Line
                  p1={vec(ruler.start.x, ruler.start.y)}
                  p2={vec(ruler.end.x, ruler.end.y)}
                  color="#E6BE6A"
                  strokeWidth={3}
                >
                  <DashPathEffect intervals={[10, 6]} />
                </Line>
                <Circle cx={ruler.start.x} cy={ruler.start.y} r={5} color="#E6BE6A" />
                <Circle cx={ruler.end.x} cy={ruler.end.y} r={5} color="#E6BE6A" />
                {rulerFont ? (
                  <SkiaText
                    x={(ruler.start.x + ruler.end.x) / 2 + 8}
                    y={(ruler.start.y + ruler.end.y) / 2 - 8}
                    text={rulerLabel}
                    font={rulerFont}
                    color="#E6BE6A"
                  />
                ) : null}
              </Group>
            ) : null}
          </Group>
        </Canvas>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgBase,
    overflow: 'hidden',
  },
  canvas: {
    flex: 1,
  },
});
