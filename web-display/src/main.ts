import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import type { DiceRollRecord, DisplaySnapshot } from '../../src/types/domain';
import type { Point2D } from '../../src/engine/visibility';
import { BoardRenderer, type CameraState } from './renderer';

declare const __VESSAL_SUPABASE_URL__: string;
declare const __VESSAL_SUPABASE_ANON_KEY__: string;

const STORAGE_DEVICE_TOKEN = 'vessal_display_device_token';
const STORAGE_PAIRING = 'vessal_display_pairing';

const supabase = createClient(__VESSAL_SUPABASE_URL__, __VESSAL_SUPABASE_ANON_KEY__, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const pairScreen = document.getElementById('pair-screen') as HTMLElement;
const boardScreen = document.getElementById('board-screen') as HTMLElement;
const pairForm = document.getElementById('pair-form') as HTMLFormElement;
const codeInput = document.getElementById('display-code') as HTMLInputElement;
const labelInput = document.getElementById('device-label') as HTMLInputElement;
const pairSubmit = document.getElementById('pair-submit') as HTMLButtonElement;
const pairStatus = document.getElementById('pair-status') as HTMLElement;

const canvas = document.getElementById('board') as HTMLCanvasElement;
const initPanel = document.getElementById('initiative-panel') as HTMLElement;
const initRound = document.getElementById('init-round') as HTMLElement;
const initList = document.getElementById('init-list') as HTMLElement;
const rollToast = document.getElementById('roll-toast') as HTMLElement;
const rollMeta = document.getElementById('roll-meta') as HTMLElement;
const rollExpr = document.getElementById('roll-expr') as HTMLElement;
const rollTotal = document.getElementById('roll-total') as HTMLElement;
const emptyBanner = document.getElementById('empty-scene-banner') as HTMLElement;
const hudControls = document.getElementById('hud-controls') as HTMLElement;
const sceneBadge = document.getElementById('scene-badge') as HTMLElement;
const cameraModeBtn = document.getElementById('camera-mode-btn') as HTMLButtonElement;
const fullscreenBtn = document.getElementById('fullscreen-btn') as HTMLButtonElement;
const disconnectBtn = document.getElementById('disconnect-btn') as HTMLButtonElement;

const renderer = new BoardRenderer(canvas);

let pairing: { displayId: string; code: string; deviceLabel: string } | null = null;
let deviceTokenHash = '';
let snapshot: DisplaySnapshot | null = null;
let channel: RealtimeChannel | null = null;
let activeChannelSecret: string | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let flickerTimer: ReturnType<typeof setInterval> | null = null;
let flickerTick = 0;
let dragOverrides: Record<string, Point2D> = {};

let camera: CameraState = { tx: 40, ty: 40, scale: 0.9 };
let followGm = true;
let hasFittedSceneId: string | null = null;
let lastRollId: string | null = null;
let rollToastTimer: ReturnType<typeof setTimeout> | null = null;
let hudIdleTimer: ReturnType<typeof setTimeout> | null = null;

function setStatus(message: string, kind: 'pending' | 'error' | 'info') {
  pairStatus.textContent = message;
  pairStatus.className = `pair-status ${kind === 'info' ? '' : kind}`;
  pairStatus.classList.remove('hidden');
}

function getOrCreateDeviceToken(): string {
  const existing = localStorage.getItem(STORAGE_DEVICE_TOKEN);
  if (existing && existing.length >= 32) return existing;
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(STORAGE_DEVICE_TOKEN, hex);
  return hex;
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fitCameraToScene() {
  const scene = snapshot?.scene;
  if (!scene) return;
  const cw = window.innerWidth;
  const ch = window.innerHeight;
  const scale = Math.max(0.2, Math.min(2.0, Math.min((cw - 48) / scene.width, (ch - 48) / scene.height)));
  camera = {
    scale,
    tx: (cw - scene.width * scale) / 2,
    ty: (ch - scene.height * scale) / 2,
  };
  hasFittedSceneId = scene.id;
}

function applyGmCamera(centerX: number, centerY: number, scale: number) {
  if (!followGm) return;
  const s = Math.max(0.25, Math.min(3.5, scale));
  camera = {
    scale: s,
    tx: window.innerWidth / 2 - centerX * s,
    ty: window.innerHeight / 2 - centerY * s,
  };
  scheduleRender();
}

function updateCameraModeUi() {
  cameraModeBtn.textContent = followGm ? 'Seguindo mestre' : 'Câmera livre';
  cameraModeBtn.classList.toggle('active', followGm);
}

let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    if (snapshot?.authorized) {
      renderer.render(snapshot, camera, dragOverrides, flickerTick);
    }
  });
}

function updateFlickerLoop() {
  const need = Boolean(snapshot?.authorized && renderer.hasFlicker(snapshot));
  if (need && !flickerTimer) {
    flickerTimer = setInterval(() => {
      flickerTick = (flickerTick + 1) % 60;
      scheduleRender();
    }, 100);
  } else if (!need && flickerTimer) {
    clearInterval(flickerTimer);
    flickerTimer = null;
  }
}

function updateInitiativeUi(snap: DisplaySnapshot) {
  const entries = (snap.initiative ?? []).filter((e) => !e.gm_only);
  if (entries.length === 0) {
    initPanel.classList.add('hidden');
    return;
  }
  initRound.textContent = `R${entries[0].round_number || 1}`;
  initList.innerHTML = '';
  for (const e of entries) {
    const li = document.createElement('li');
    li.className = `init-item${e.is_active_turn ? ' active' : ''}`;
    const name = document.createElement('span');
    name.textContent = e.label;
    const val = document.createElement('span');
    val.className = 'init-val';
    val.textContent = String(e.initiative_value);
    li.appendChild(name);
    li.appendChild(val);
    initList.appendChild(li);
  }
  initPanel.classList.remove('hidden');
}

function maybeShowPublicRollToast(rolls: DiceRollRecord[] | undefined) {
  const pub = (rolls ?? []).filter((r) => !r.gm_only);
  if (pub.length === 0) return;
  const newest = pub[0];
  if (lastRollId === null) {
    // Evita toast antigo no primeiro load; exibe só se tiver menos de 20s
    const ageMs = Date.now() - new Date(newest.created_at).getTime();
    lastRollId = newest.id;
    if (ageMs > 20000) return;
  } else if (newest.id === lastRollId) {
    return;
  } else {
    lastRollId = newest.id;
  }

  rollMeta.textContent = newest.character_name || 'Rolagem pública';
  rollExpr.textContent = newest.resolved_expression || newest.expression;
  rollTotal.textContent = String(newest.total);
  rollToast.classList.remove('hidden');
  if (rollToastTimer) clearTimeout(rollToastTimer);
  rollToastTimer = setTimeout(() => {
    rollToast.classList.add('hidden');
  }, 6000);
}

function showBoardView() {
  pairScreen.classList.add('hidden');
  boardScreen.classList.remove('hidden');
  updateCameraModeUi();
  bumpHud();
}

function showPairView(msg?: string, kind: 'pending' | 'error' = 'pending') {
  boardScreen.classList.add('hidden');
  pairScreen.classList.remove('hidden');
  if (msg) setStatus(msg, kind);
}

function detachRealtime() {
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
  activeChannelSecret = null;
}

function ensureRealtime(secret: string) {
  if (activeChannelSecret === secret && channel) return;
  detachRealtime();
  activeChannelSecret = secret;
  channel = supabase
    .channel(`vessal-display:${secret}`)
    .on('broadcast', { event: 'camera' }, ({ payload }) => {
      if (
        typeof payload?.centerX === 'number' &&
        typeof payload?.centerY === 'number' &&
        typeof payload?.scale === 'number'
      ) {
        applyGmCamera(payload.centerX, payload.centerY, payload.scale);
      }
    })
    .on('broadcast', { event: 'token_drag' }, ({ payload }) => {
      if (payload?.elementId && typeof payload.x === 'number' && typeof payload.y === 'number') {
        dragOverrides = { ...dragOverrides, [payload.elementId]: { x: payload.x, y: payload.y } };
        scheduleRender();
      }
    })
    .on('broadcast', { event: 'sync' }, () => {
      refreshSnapshot();
    })
    .on('broadcast', { event: 'revoked' }, () => {
      snapshot = null;
      detachRealtime();
      showPairView('Acesso revogado pelo mestre. Peça um novo parecer para reconectar.', 'error');
    })
    .subscribe();
}

async function refreshSnapshot() {
  if (!pairing) return;
  const { data, error } = await supabase.rpc('get_display_snapshot', {
    p_display_id: pairing.displayId,
    p_device_token_hash: deviceTokenHash,
  });
  if (error) {
    return;
  }
  const snap = data as DisplaySnapshot;
  if (!snap || !snap.authorized) {
    snapshot = null;
    detachRealtime();
    if (snap?.status === 'pending') {
      showPairView('Aguardando aprovação do mestre no app. Nenhum dado da mesa foi liberado ainda.', 'pending');
    } else if (snap?.status === 'revoked') {
      showPairView('Acesso revogado pelo mestre.', 'error');
    } else {
      localStorage.removeItem(STORAGE_PAIRING);
      pairing = null;
      showPairView('Pareamento não encontrado. Digite o código novamente.', 'error');
    }
    return;
  }

  snapshot = snap;
  dragOverrides = {};
  showBoardView();
  if (snap.channel_secret) ensureRealtime(snap.channel_secret);

  if (!snap.scene) {
    emptyBanner.classList.remove('hidden');
    sceneBadge.textContent = snap.campaign?.name ?? 'Vessal';
  } else {
    emptyBanner.classList.add('hidden');
    sceneBadge.textContent = `${snap.campaign?.name ?? 'Vessal'} · ${snap.scene.name}`;
    if (hasFittedSceneId !== snap.scene.id) {
      fitCameraToScene();
    }
  }

  updateInitiativeUi(snap);
  maybeShowPublicRollToast(snap.recent_public_rolls);
  updateFlickerLoop();
  scheduleRender();

  // Agenda redesenhos suaves enquanto imagens assinadas terminam de baixar
  setTimeout(scheduleRender, 450);
  setTimeout(scheduleRender, 1200);
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    refreshSnapshot();
  }, 2500);
}

pairForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const code = codeInput.value.trim().toUpperCase();
  const deviceLabel = labelInput.value.trim() || 'Telão da mesa';
  if (code.length < 4) {
    setStatus('Digite o código curto da mesa.', 'error');
    return;
  }
  pairSubmit.disabled = true;
  try {
    const { data, error } = await supabase.rpc('request_display_pairing', {
      p_display_code: code,
      p_device_token_hash: deviceTokenHash,
      p_device_label: deviceLabel,
    });
    if (error || !data?.display_id) {
      setStatus(error?.message || 'Código inválido.', 'error');
      return;
    }
    pairing = { displayId: data.display_id, code, deviceLabel };
    localStorage.setItem(STORAGE_PAIRING, JSON.stringify(pairing));
    setStatus('Aguardando aprovação do mestre no app...', 'pending');
    await refreshSnapshot();
    startPolling();
  } finally {
    pairSubmit.disabled = false;
  }
});

// Interação de câmera livre (mouse drag + wheel zoom + toque)
let dragging = false;
let dragStart = { x: 0, y: 0, tx: 0, ty: 0 };

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  dragStart = { x: e.clientX, y: e.clientY, tx: camera.tx, ty: camera.ty };
  canvas.classList.add('dragging');
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  bumpHud();
  if (!dragging) return;
  followGm = false;
  updateCameraModeUi();
  camera.tx = dragStart.tx + (e.clientX - dragStart.x);
  camera.ty = dragStart.ty + (e.clientY - dragStart.y);
  scheduleRender();
});
canvas.addEventListener('pointerup', () => {
  dragging = false;
  canvas.classList.remove('dragging');
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  bumpHud();
  followGm = false;
  updateCameraModeUi();
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  const nextScale = Math.max(0.2, Math.min(4.0, camera.scale * factor));
  const ratio = nextScale / camera.scale;
  camera.tx = e.clientX - (e.clientX - camera.tx) * ratio;
  camera.ty = e.clientY - (e.clientY - camera.ty) * ratio;
  camera.scale = nextScale;
  scheduleRender();
}, { passive: false });

cameraModeBtn.addEventListener('click', () => {
  followGm = !followGm;
  if (followGm) fitCameraToScene();
  updateCameraModeUi();
  scheduleRender();
});

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

disconnectBtn.addEventListener('click', () => {
  localStorage.removeItem(STORAGE_PAIRING);
  pairing = null;
  snapshot = null;
  hasFittedSceneId = null;
  if (pollTimer) clearInterval(pollTimer);
  detachRealtime();
  showPairView('Desconectado. Digite o código da mesa para conectar novamente.', 'pending');
});

function bumpHud() {
  hudControls.classList.remove('idle');
  if (hudIdleTimer) clearTimeout(hudIdleTimer);
  hudIdleTimer = setTimeout(() => {
    hudControls.classList.add('idle');
  }, 3000);
}

window.addEventListener('mousemove', bumpHud);
window.addEventListener('resize', () => {
  if (followGm) fitCameraToScene();
  scheduleRender();
});

async function bootstrap() {
  const rawToken = getOrCreateDeviceToken();
  deviceTokenHash = await sha256Hex(rawToken);

  const saved = localStorage.getItem(STORAGE_PAIRING);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed?.displayId && parsed?.code) {
        pairing = parsed;
        codeInput.value = parsed.code;
        labelInput.value = parsed.deviceLabel || '';
        setStatus('Verificando aprovação do mestre...', 'pending');
        await refreshSnapshot();
        startPolling();
      }
    } catch {
      localStorage.removeItem(STORAGE_PAIRING);
    }
  }
}

bootstrap();
