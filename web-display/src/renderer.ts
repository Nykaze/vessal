import type { DisplaySnapshot, Scene, SceneElement, SceneWall, TokenData } from '../../src/types/domain';
import { VisibilityCache, wallToSegment, type Point2D } from '../../src/engine/visibility';
import {
  extractSceneLightsAndVision,
  hexToRgba,
  isPlayerVisionToken,
  isTokenVisibleToPlayer,
} from '../../src/engine/sceneLighting';

export interface CameraState {
  tx: number;
  ty: number;
  scale: number;
}

export class BoardRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly lightCanvas: HTMLCanvasElement;
  private readonly lightCtx: CanvasRenderingContext2D;
  private readonly memCanvas: HTMLCanvasElement;
  private readonly memCtx: CanvasRenderingContext2D;
  private readonly fogCanvas: HTMLCanvasElement;
  private readonly fogCtx: CanvasRenderingContext2D;

  private readonly visCache = new VisibilityCache(128);
  private readonly imageCache = new Map<string, HTMLImageElement>();
  private readonly emptyOwned = new Set<string>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.lightCanvas = document.createElement('canvas');
    this.lightCtx = this.lightCanvas.getContext('2d')!;
    this.memCanvas = document.createElement('canvas');
    this.memCtx = this.memCanvas.getContext('2d')!;
    this.fogCanvas = document.createElement('canvas');
    this.fogCtx = this.fogCanvas.getContext('2d')!;
  }

  private getImage(url: string | undefined): HTMLImageElement | null {
    if (!url) return null;
    const cached = this.imageCache.get(url);
    if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    this.imageCache.set(url, img);
    return null;
  }

  private syncOffscreenSize(w: number, h: number) {
    if (this.lightCanvas.width !== w || this.lightCanvas.height !== h) {
      this.lightCanvas.width = w;
      this.lightCanvas.height = h;
      this.memCanvas.width = w;
      this.memCanvas.height = h;
      this.fogCanvas.width = w;
      this.fogCanvas.height = h;
    }
  }

  private tracePolygon(ctx: CanvasRenderingContext2D, pts: Point2D[]) {
    if (pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
  }

  private drawGrid(ctx: CanvasRenderingContext2D, scene: Scene) {
    if (!scene.grid_enabled) return;
    const opacity = Math.max(0, Math.min(1, Number(scene.grid_opacity ?? 0.18)));
    if (opacity <= 0) return;

    const step = Math.max(16, Number(scene.grid_size) || 64);
    const ox = Number(scene.grid_offset_x) || 0;
    const oy = Number(scene.grid_offset_y) || 0;
    ctx.strokeStyle = `rgba(237,241,245,${opacity.toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();

    if (scene.grid_type === 'square') {
      for (let x = ox; x <= scene.width; x += step) {
        if (x < 0) continue;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, scene.height);
      }
      for (let y = oy; y <= scene.height; y += step) {
        if (y < 0) continue;
        ctx.moveTo(0, y);
        ctx.lineTo(scene.width, y);
      }
    } else {
      const r = step / 2;
      const flat = scene.grid_type === 'hex_flat';
      if (flat) {
        const colStep = r * 1.5;
        const rowStep = Math.sqrt(3) * r;
        for (let col = -1; col <= Math.ceil(scene.width / colStep) + 1; col += 1) {
          const cx = ox + col * colStep;
          const yShift = (Math.abs(col) % 2) * (rowStep / 2);
          for (let row = -1; row <= Math.ceil(scene.height / rowStep) + 1; row += 1) {
            const cy = oy + row * rowStep + yShift;
            if (cx + r < 0 || cx - r > scene.width || cy + r < 0 || cy - r > scene.height) continue;
            for (let k = 0; k < 6; k += 1) {
              const ang = (Math.PI / 3) * k;
              const vx = cx + r * Math.cos(ang);
              const vy = cy + r * Math.sin(ang);
              if (k === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
          }
        }
      } else {
        const colStep = Math.sqrt(3) * r;
        const rowStep = r * 1.5;
        for (let row = -1; row <= Math.ceil(scene.height / rowStep) + 1; row += 1) {
          const cy = oy + row * rowStep;
          const xShift = (Math.abs(row) % 2) * (colStep / 2);
          for (let col = -1; col <= Math.ceil(scene.width / colStep) + 1; col += 1) {
            const cx = ox + col * colStep + xShift;
            if (cx + r < 0 || cx - r > scene.width || cy + r < 0 || cy - r > scene.height) continue;
            for (let k = 0; k < 6; k += 1) {
              const ang = (Math.PI / 3) * k - Math.PI / 6;
              const vx = cx + r * Math.cos(ang);
              const vy = cy + r * Math.sin(ang);
              if (k === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
          }
        }
      }
    }

    ctx.stroke();
  }

  private drawToken(
    ctx: CanvasRenderingContext2D,
    el: SceneElement,
    pos: Point2D,
    signedUrls: Record<string, string>
  ) {
    const w = Number(el.width) || 56;
    const h = Number(el.height) || 56;
    const cx = pos.x + w / 2;
    const cy = pos.y + h / 2;
    const r = Math.min(w, h) / 2;
    const d = el.data_json as unknown as TokenData;
    const label = String(d.label ?? 'Token');
    const color = String(d.color ?? '#4FA997');
    const imgUrl = el.asset_id ? signedUrls[el.asset_id] : undefined;
    const img = this.getImage(imgUrl);

    ctx.save();
    ctx.translate(cx, cy);
    const rot = ((Number(el.rotation) || 0) * Math.PI) / 180;
    if (rot !== 0) ctx.rotate(rot);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, r - 2), 0, Math.PI * 2);
      ctx.clip();
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      const scale = Math.max((r * 2) / iw, (r * 2) / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = '#121518';
      ctx.font = `700 ${Math.max(11, Math.round(r * 0.65))}px -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 2).toUpperCase(), 0, 1);
    }

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#121518';
    ctx.stroke();
    ctx.restore();

    if (Boolean(d.showHpBar) && Number(d.hpMax ?? 0) > 0) {
      const ratio = Math.max(0, Math.min(1, Number(d.hpCurrent ?? 0) / Math.max(1, Number(d.hpMax ?? 1))));
      ctx.fillStyle = 'rgba(10,12,15,0.85)';
      ctx.fillRect(pos.x + 2, pos.y - 10, w - 4, 6);
      ctx.fillStyle = ratio > 0.5 ? '#4FA997' : ratio > 0.25 ? '#E6BE6A' : '#D9534F';
      ctx.fillRect(pos.x + 3, pos.y - 9, Math.max(0, (w - 6) * ratio), 4);
    }

    ctx.font = '600 13px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(4,5,8,0.75)';
    ctx.fillText(label.slice(0, 18), cx + 1, pos.y + h + 6);
    ctx.fillStyle = '#EDF1F5';
    ctx.fillText(label.slice(0, 18), cx, pos.y + h + 5);
  }

  public hasFlicker(snapshot: DisplaySnapshot): boolean {
    const els = snapshot.elements ?? [];
    return els.some((el) => {
      if (el.type === 'light') return Boolean((el.data_json as { flicker?: boolean }).flicker);
      if (el.type === 'token') return Boolean((el.data_json as unknown as TokenData).light?.flicker);
      return false;
    });
  }

  public render(
    snapshot: DisplaySnapshot,
    camera: CameraState,
    dragOverrides: Record<string, Point2D>,
    flickerTick: number
  ) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#040508';
    ctx.fillRect(0, 0, width, height);

    const scene = snapshot.scene;
    if (!scene) return;

    const elements = (snapshot.elements ?? []).filter((e) => e.layer === 'shared');
    const walls: SceneWall[] = snapshot.walls ?? [];
    const wallSegments = walls.map(wallToSegment);
    const exploredFog = snapshot.explored_fog ?? [];
    const signedUrls = snapshot.signed_urls ?? {};

    const { lights, visionSources } = extractSceneLightsAndVision(
      scene,
      elements,
      wallSegments,
      this.visCache,
      {
        isGm: false,
        currentUserId: '',
        ownedCharacterIds: this.emptyOwned,
        dragOverrides,
      }
    );

    const fogEnabled = scene.fog_enabled !== false;
    const legacyFog = elements.filter((e) => e.type === 'fog_add' || e.type === 'fog_cut');
    const shouldRenderFog =
      fogEnabled && (visionSources.length > 0 || exploredFog.length > 0 || legacyFog.length > 0);
    const ambientDarkness = Math.max(0, Math.min(1, Number(scene.ambient_darkness ?? 0)));

    this.syncOffscreenSize(width, height);

    const tx = camera.tx * dpr;
    const ty = camera.ty * dpr;
    const scale = camera.scale * dpr;

    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, tx, ty);

    // 1. MAPA
    ctx.fillStyle = '#171C21';
    ctx.fillRect(0, 0, scene.width, scene.height);
    const mapUrl = scene.map_asset_id ? signedUrls[scene.map_asset_id] : undefined;
    const mapImg = this.getImage(mapUrl);
    if (mapImg) {
      const iw = mapImg.naturalWidth;
      const ih = mapImg.naturalHeight;
      const cover = Math.max(scene.width / iw, scene.height / ih);
      const dw = iw * cover;
      const dh = ih * cover;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, scene.width, scene.height);
      ctx.clip();
      ctx.drawImage(mapImg, (scene.width - dw) / 2, (scene.height - dh) / 2, dw, dh);
      ctx.restore();
    }
    ctx.strokeStyle = '#3B4652';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, scene.width, scene.height);

    // 2. GRADE
    this.drawGrid(ctx, scene);

    // 3. TRAÇOS, TEXTOS E TOKENS
    for (const el of elements) {
      if (el.type !== 'stroke') continue;
      const pts = (el.data_json.points as Point2D[] | undefined) ?? [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = String(el.data_json.color ?? '#C99A45');
      ctx.lineWidth = Number(el.data_json.strokeWidth ?? 4);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    for (const el of elements) {
      if (el.type !== 'text') continue;
      ctx.font = '700 18px -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = String(el.data_json.color ?? '#EDF1F5');
      ctx.fillText(String(el.data_json.text ?? ''), Number(el.x), Number(el.y));
    }

    for (const el of elements) {
      if (el.type !== 'token') continue;
      const ov = dragOverrides[el.id];
      const pos = { x: ov ? ov.x : Number(el.x), y: ov ? ov.y : Number(el.y) };
      const w = Number(el.width) || 56;
      const h = Number(el.height) || 56;
      if (shouldRenderFog && !isPlayerVisionToken(el, '', this.emptyOwned)) {
        if (!isTokenVisibleToPlayer({ x: pos.x + w / 2, y: pos.y + h / 2 }, visionSources, exploredFog, fogEnabled)) {
          continue;
        }
      }
      this.drawToken(ctx, el, pos, signedUrls);
    }

    // 4. LUZES E ESCURIDÃO
    const getFlickerScale = (id: string, enabled: boolean) => {
      if (!enabled) return 1;
      let seed = 0;
      for (let i = 0; i < id.length; i += 1) seed += id.charCodeAt(i);
      return 1 + Math.sin((flickerTick + seed) * 0.85) * 0.032 + Math.cos((flickerTick + seed) * 1.9) * 0.014;
    };

    if (ambientDarkness > 0.01) {
      const lctx = this.lightCtx;
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.clearRect(0, 0, width, height);
      lctx.setTransform(scale, 0, 0, scale, tx, ty);
      lctx.globalCompositeOperation = 'source-over';
      lctx.fillStyle = `rgba(5,7,12,${ambientDarkness.toFixed(2)})`;
      lctx.fillRect(0, 0, scene.width, scene.height);

      lctx.globalCompositeOperation = 'destination-out';
      for (const light of lights) {
        if (light.polygon.length < 3) continue;
        const dimR = light.dimPx * getFlickerScale(light.id, light.flicker);
        const brightRatio = Math.max(0.05, Math.min(0.95, light.brightPx / Math.max(1, light.dimPx)));
        lctx.save();
        this.tracePolygon(lctx, light.polygon);
        lctx.clip();
        const grad = lctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, dimR);
        grad.addColorStop(0, `rgba(0,0,0,${light.intensity.toFixed(2)})`);
        grad.addColorStop(brightRatio, `rgba(0,0,0,${light.intensity.toFixed(2)})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.arc(light.x, light.y, dimR, 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();
      }
      for (const vis of visionSources) {
        if (!vis.darkvisionPolygon || vis.darkvisionPx <= 0) continue;
        lctx.save();
        this.tracePolygon(lctx, vis.darkvisionPolygon);
        lctx.clip();
        const grad = lctx.createRadialGradient(vis.x, vis.y, 0, vis.x, vis.y, vis.darkvisionPx);
        grad.addColorStop(0, 'rgba(0,0,0,0.58)');
        grad.addColorStop(0.7, 'rgba(0,0,0,0.35)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.arc(vis.x, vis.y, vis.darkvisionPx, 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.lightCanvas, 0, 0);
      ctx.restore();
    }

    if (lights.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const light of lights) {
        if (light.polygon.length < 3) continue;
        const dimR = light.dimPx * getFlickerScale(light.id, light.flicker);
        const brightRatio = Math.max(0.05, Math.min(0.95, light.brightPx / Math.max(1, light.dimPx)));
        ctx.save();
        this.tracePolygon(ctx, light.polygon);
        ctx.clip();
        const grad = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, dimR);
        grad.addColorStop(0, hexToRgba(light.color, 0.30 * light.intensity));
        grad.addColorStop(brightRatio, hexToRgba(light.color, 0.12 * light.intensity));
        grad.addColorStop(1, hexToRgba(light.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(light.x, light.y, dimR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 5. NÉVOA EM 3 ESTADOS
    if (shouldRenderFog) {
      // 5a. Véu de memória (explorado fora da visão atual fica escurecido)
      const mctx = this.memCtx;
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.clearRect(0, 0, width, height);
      mctx.setTransform(scale, 0, 0, scale, tx, ty);
      mctx.globalCompositeOperation = 'source-over';
      mctx.fillStyle = 'rgba(6,8,13,0.62)';
      mctx.fillRect(0, 0, scene.width, scene.height);

      for (const vis of visionSources) {
        if (vis.polygon.length < 3) continue;
        mctx.save();
        mctx.globalCompositeOperation = 'destination-out';
        this.tracePolygon(mctx, vis.polygon);
        mctx.clip();
        mctx.beginPath();
        mctx.arc(vis.x, vis.y, vis.rangePx, 0, Math.PI * 2);
        mctx.fill();
        mctx.restore();
      }
      for (const f of exploredFog) {
        if (f.source !== 'manual' || !Array.isArray(f.points_json) || f.points_json.length < 3) continue;
        mctx.globalCompositeOperation = f.op === 'reveal' ? 'destination-out' : 'source-over';
        mctx.fillStyle = 'rgba(6,8,13,0.62)';
        this.tracePolygon(mctx, f.points_json);
        mctx.fill();
      }
      for (const el of legacyFog) {
        mctx.globalCompositeOperation = el.type === 'fog_cut' ? 'destination-out' : 'source-over';
        mctx.fillStyle = 'rgba(6,8,13,0.62)';
        mctx.fillRect(el.x, el.y, el.width, el.height);
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.memCanvas, 0, 0);
      ctx.restore();

      // 5b. Manto não explorado (preto total)
      const fctx = this.fogCtx;
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.clearRect(0, 0, width, height);
      fctx.setTransform(scale, 0, 0, scale, tx, ty);
      fctx.globalCompositeOperation = 'source-over';
      fctx.fillStyle = '#040508';
      fctx.fillRect(0, 0, scene.width, scene.height);

      for (const f of exploredFog) {
        if (!Array.isArray(f.points_json) || f.points_json.length < 3) continue;
        fctx.globalCompositeOperation = f.op === 'reveal' ? 'destination-out' : 'source-over';
        fctx.fillStyle = '#040508';
        this.tracePolygon(fctx, f.points_json);
        fctx.fill();
      }
      for (const el of legacyFog) {
        fctx.globalCompositeOperation = el.type === 'fog_cut' ? 'destination-out' : 'source-over';
        fctx.fillStyle = '#040508';
        fctx.fillRect(el.x, el.y, el.width, el.height);
      }
      for (const vis of visionSources) {
        if (vis.polygon.length < 3) continue;
        fctx.save();
        fctx.globalCompositeOperation = 'destination-out';
        this.tracePolygon(fctx, vis.polygon);
        fctx.clip();
        fctx.beginPath();
        fctx.arc(vis.x, vis.y, vis.rangePx, 0, Math.PI * 2);
        fctx.fill();
        fctx.restore();
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.fogCanvas, 0, 0);
      ctx.restore();
    }

    // 6. INTERFACE: marcadores discretos de portas/janelas reais visíveis
    for (const w of walls) {
      if (w.wall_type !== 'door' && w.wall_type !== 'window') continue;
      const mx = (Number(w.x1) + Number(w.x2)) / 2;
      const my = (Number(w.y1) + Number(w.y2)) / 2;
      if (shouldRenderFog && !isTokenVisibleToPlayer({ x: mx, y: my }, visionSources, exploredFog, fogEnabled)) {
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(Number(w.x1), Number(w.y1));
      ctx.lineTo(Number(w.x2), Number(w.y2));
      ctx.strokeStyle =
        w.wall_type === 'window'
          ? 'rgba(94,196,212,0.82)'
          : w.door_state === 'open'
            ? 'rgba(79,169,151,0.75)'
            : 'rgba(230,190,106,0.88)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }
}
