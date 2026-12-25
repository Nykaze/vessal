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
import { Scene, SceneElement, SceneLayer } from '../../types/domain';
import { colors } from '../../theme/tokens';

export type BoardTool = 'select' | 'ruler' | 'draw' | 'text' | 'fog_add' | 'fog_cut';

interface Point {
  x: number;
  y: number;
}

interface TabletopCanvasProps {
  scene: Scene;
  elements: SceneElement[];
  mapUrl: string | null;
  tokenUrls: Record<string, string>;
  tool: BoardTool;
  activeLayer: SceneLayer;
  isGm: boolean;
  currentUserId: string;
  ownedCharacterIds: Set<string>;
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
  mapUrl,
  tokenUrls,
  tool,
  activeLayer,
  isGm,
  currentUserId,
  ownedCharacterIds,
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

  const snapCoord = (value: number, step: number) => {
    if (!scene.grid_snap || step <= 0) return value;
    return Math.round(value / step) * step;
  };

  const canDragToken = (el: SceneElement) => {
    if (el.type !== 'token') return false;
    if (isGm) return true;
    if (el.layer === 'gm') return false;
    if (el.owner_id === currentUserId) return true;
    if (el.character_id && ownedCharacterIds.has(el.character_id)) return true;
    return false;
  };

  const findTokenAt = (wx: number, wy: number): SceneElement | null => {
    for (let i = elements.length - 1; i >= 0; i -= 1) {
      const el = elements[i];
      if (el.type !== 'token') continue;
      if (!isGm && el.layer === 'gm') continue;
      const r = Math.max(el.width, el.height) / 2 + 10;
      const cx = (dragState?.id === el.id ? dragState.x : el.x) + el.width / 2;
      const cy = (dragState?.id === el.id ? dragState.y : el.y) + el.height / 2;
      const dx = wx - cx;
      const dy = wy - cy;
      if (dx * dx + dy * dy <= r * r) return el;
    }
    return null;
  };

  // Viewport culling: evita renderizar fora da tela para fluidez em aparelhos fracos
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

  const gridLines = useMemo(() => {
    if (!scene.grid_enabled) return { vertical: [] as number[], horizontal: [] as number[] };
    const step = Math.max(16, Number(scene.grid_size) || 64);
    const startX = Math.max(0, Math.floor(viewport.minX / step) * step);
    const endX = Math.min(scene.width, Math.ceil(viewport.maxX / step) * step);
    const startY = Math.max(0, Math.floor(viewport.minY / step) * step);
    const endY = Math.min(scene.height, Math.ceil(viewport.maxY / step) * step);

    const vertical: number[] = [];
    for (let x = startX; x <= endX; x += step) vertical.push(x);
    const horizontal: number[] = [];
    for (let y = startY; y <= endY; y += step) horizontal.push(y);
    return { vertical, horizontal };
  }, [scene.grid_enabled, scene.grid_size, scene.width, scene.height, viewport]);

  const pinchGesture = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => {
      camStartRef.current = camera;
    })
    .onUpdate((e) => {
      const base = camStartRef.current;
      const nextScale = Math.max(0.3, Math.min(3.0, base.scale * e.scale));
      const ratio = nextScale / base.scale;
      const tx = e.focalX - (e.focalX - base.tx) * ratio;
      const ty = e.focalY - (e.focalY - base.ty) * ratio;
      setCamera({ tx, ty, scale: nextScale });
    });

  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .maxPointers(1)
    .onStart((e) => {
      const world = screenToWorld(e.x, e.y);

      if (tool === 'select') {
        const hit = findTokenAt(world.x, world.y);
        if (hit && canDragToken(hit)) {
          dragTokenRef.current = { el: hit, startX: hit.x, startY: hit.y };
          setDragState({ id: hit.id, x: hit.x, y: hit.y });
          onSelectElement?.(hit);
          return;
        }
        onSelectElement?.(hit ?? null);
        dragTokenRef.current = null;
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
        const finalX = Math.max(0, Math.min(scene.width - el.width, snapCoord(dragState.x, step)));
        const finalY = Math.max(0, Math.min(scene.height - el.height, snapCoord(dragState.y, step)));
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
      } else if (tool === 'select') {
        onSelectElement?.(findTokenAt(world.x, world.y));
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
  const fogElements = useMemo(
    () => elements.filter((e) => e.type === 'fog_add' || e.type === 'fog_cut'),
    [elements]
  );
  const gmElements = useMemo(
    () => (isGm ? elements.filter((e) => e.layer === 'gm') : []),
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
    if (!isRectVisible(x, y, w, h + 20)) return null;

    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = Math.min(w, h) / 2;
    const tokenColor = String(el.data_json.color ?? '#4FA997');
    const label = String(el.data_json.label ?? 'Token');
    const isSelected = selectedElementId === el.id;
    const avatarUrl = el.character_id ? tokenUrls[el.character_id] : undefined;

    return (
      <Group key={el.id} opacity={isGmLayer ? 0.85 : 1}>
        <Circle cx={cx} cy={cy} r={r} color={tokenColor} />
        {avatarUrl ? (
          <TokenAvatarImage url={avatarUrl} cx={cx} cy={cy} radius={r} />
        ) : labelFont ? (
          <SkiaText
            x={cx - (label.slice(0, 2).length * 4)}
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

            {/* 2. Grade opcional (somente dentro do viewport) */}
            {scene.grid_enabled
              ? gridLines.vertical.map((x) => (
                  <Line
                    key={`v-${x}`}
                    p1={vec(x, 0)}
                    p2={vec(x, scene.height)}
                    color="rgba(237,241,245,0.12)"
                    strokeWidth={1}
                  />
                ))
              : null}
            {scene.grid_enabled
              ? gridLines.horizontal.map((y) => (
                  <Line
                    key={`h-${y}`}
                    p1={vec(0, y)}
                    p2={vec(scene.width, y)}
                    color="rgba(237,241,245,0.12)"
                    strokeWidth={1}
                  />
                ))
              : null}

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

            {/* 5. Névoa de guerra (fog_add + fog_cut com dstOut) */}
            {fogElements.length > 0 ? (
              <Group layer opacity={isGm ? 0.55 : 0.96}>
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

            {/* 6. Camada exclusiva do GM */}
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

            {/* 7. Régua ativa */}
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
