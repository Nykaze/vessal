/**
 * Testes automatizados e benchmark do motor puro de visibilidade e colisão (Bloco 3).
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  VisibilityCache,
  computeVisibilityPolygon,
  computeWallsSignature,
  isPointInPolygon,
  simplifyPolygon,
} from '../src/engine/visibility.ts';
import { resolveTokenMovement } from '../src/engine/movement.ts';

const BOUNDS = { minX: 0, minY: 0, maxX: 1600, maxY: 1200 };

function makeWall(id, x1, y1, x2, y2, flags = {}) {
  return {
    id,
    x1,
    y1,
    x2,
    y2,
    blocksVision: flags.blocksVision ?? true,
    blocksLight: flags.blocksLight ?? true,
    blocksMovement: flags.blocksMovement ?? true,
  };
}

function testClosedRoom() {
  const walls = [
    makeWall('t', 100, 100, 300, 100),
    makeWall('r', 300, 100, 300, 300),
    makeWall('b', 300, 300, 100, 300),
    makeWall('l', 100, 300, 100, 100),
  ];
  const poly = computeVisibilityPolygon({ x: 200, y: 200 }, walls, {
    mode: 'vision',
    maxRange: 500,
    bounds: BOUNDS,
  });
  assert.ok(poly.length >= 4);
  assert.equal(isPointInPolygon({ x: 150, y: 150 }, poly), true, 'Ponto interno deve ser visível');
  assert.equal(isPointInPolygon({ x: 280, y: 280 }, poly), true, 'Canto interno deve ser visível');
  assert.equal(isPointInPolygon({ x: 350, y: 200 }, poly), false, 'Fora da sala à direita NÃO pode ser visível');
  assert.equal(isPointInPolygon({ x: 200, y: 50 }, poly), false, 'Acima da sala NÃO pode ser visível');
  console.log('OK [1] Sala fechada.');
}

function testDoorClosedAndOpen() {
  const baseWalls = [
    makeWall('t', 100, 100, 300, 100),
    makeWall('b', 100, 300, 300, 300),
    makeWall('l', 100, 100, 100, 300),
    makeWall('r1', 300, 100, 300, 170),
    makeWall('r2', 300, 230, 300, 300),
    // corredor fora
    makeWall('ct', 300, 170, 520, 170),
    makeWall('cb', 300, 230, 520, 230),
    makeWall('ce', 520, 170, 520, 230),
  ];

  const doorClosed = makeWall('door', 300, 170, 300, 230, {
    blocksVision: true,
    blocksLight: true,
    blocksMovement: true,
  });
  const polyClosed = computeVisibilityPolygon({ x: 200, y: 200 }, [...baseWalls, doorClosed], {
    mode: 'light',
    maxRange: 500,
    bounds: BOUNDS,
  });
  assert.equal(isPointInPolygon({ x: 400, y: 200 }, polyClosed), false, 'Porta fechada deve bloquear corredor');

  const doorOpen = makeWall('door', 300, 170, 300, 230, {
    blocksVision: false,
    blocksLight: false,
    blocksMovement: false,
  });
  const polyOpen = computeVisibilityPolygon({ x: 200, y: 200 }, [...baseWalls, doorOpen], {
    mode: 'light',
    maxRange: 500,
    bounds: BOUNDS,
  });
  assert.equal(isPointInPolygon({ x: 400, y: 200 }, polyOpen), true, 'Porta aberta deve revelar corredor');
  assert.equal(isPointInPolygon({ x: 400, y: 120 }, polyOpen), false, 'Parede do corredor ainda bloqueia acima');
  console.log('OK [2] Porta fechada bloqueia luz e porta aberta revela corredor.');
}

function testWindow() {
  const windowSeg = makeWall('win', 300, 100, 300, 300, {
    blocksVision: false,
    blocksLight: false,
    blocksMovement: true,
  });
  const polyVision = computeVisibilityPolygon({ x: 200, y: 200 }, [windowSeg], {
    mode: 'vision',
    maxRange: 400,
    bounds: BOUNDS,
  });
  const polyLight = computeVisibilityPolygon({ x: 200, y: 200 }, [windowSeg], {
    mode: 'light',
    maxRange: 400,
    bounds: BOUNDS,
  });
  assert.equal(isPointInPolygon({ x: 380, y: 200 }, polyVision), true, 'Janela deixa passar visão');
  assert.equal(isPointInPolygon({ x: 380, y: 200 }, polyLight), true, 'Janela deixa passar luz');

  const move = resolveTokenMovement({ x: 260, y: 200 }, { x: 360, y: 200 }, [windowSeg], {
    restrictThroughWalls: true,
    tokenRadius: 24,
  });
  assert.equal(move.allowed, false, 'Janela deve bloquear movimento');
  assert.ok(move.position.x < 300, `Token não pode atravessar janela (x=${move.position.x})`);
  console.log('OK [3] Janela passa visão/luz e bloqueia movimento.');
}

function testCornerLeak() {
  // Canto em L com micro-folga de 0.5px (simula imprecisão de toque)
  const wallsL = [
    makeWall('w1', 200, 200, 400, 200),
    makeWall('w2', 400.5, 200.2, 400.5, 400),
  ];
  const polyL = computeVisibilityPolygon({ x: 300, y: 300 }, wallsL, {
    mode: 'light',
    maxRange: 400,
    bounds: BOUNDS,
  });
  assert.equal(isPointInPolygon({ x: 430, y: 170 }, polyL), false, 'Canto em L (folga 0.5px) não pode vazar luz');

  // Junção em T (parede vertical encosta no meio de parede horizontal)
  const wallsT = [
    makeWall('h', 100, 200, 500, 200),
    makeWall('v', 300, 200, 300, 400),
  ];
  const polyT = computeVisibilityPolygon({ x: 200, y: 300 }, wallsT, {
    mode: 'light',
    maxRange: 400,
    bounds: BOUNDS,
  });
  assert.equal(isPointInPolygon({ x: 380, y: 300 }, polyT), false, 'Junção em T não pode vazar luz');
  assert.equal(isPointInPolygon({ x: 340, y: 150 }, polyT), false, 'Atrás da parede em T não pode vazar luz');
  console.log('OK [4] Canto em L (micro-folga 0.5px) e junção em T sem vazamento de luz.');
}

function testDiagonalWall() {
  const diag = [makeWall('d', 200, 400, 400, 200)];
  const poly = computeVisibilityPolygon({ x: 200, y: 200 }, diag, {
    mode: 'vision',
    maxRange: 500,
    bounds: BOUNDS,
  });
  assert.equal(isPointInPolygon({ x: 250, y: 250 }, poly), true, 'Lado da origem deve ser visível');
  assert.equal(isPointInPolygon({ x: 380, y: 380 }, poly), false, 'Sombra atrás da parede diagonal não deve ser visível');
  console.log('OK [5] Parede diagonal.');
}

function testOriginTouchingWall() {
  const walls = [
    makeWall('w', 200, 100, 200, 400),
  ];
  // 0.05px do lado direito da parede
  const polyNear = computeVisibilityPolygon({ x: 200.05, y: 250 }, walls, {
    mode: 'vision',
    maxRange: 300,
    bounds: BOUNDS,
  });
  assert.ok(polyNear.length >= 3);
  assert.equal(isPointInPolygon({ x: 280, y: 250 }, polyNear), true, 'Lado livre a 0.05px deve ser visível');
  assert.equal(isPointInPolygon({ x: 140, y: 250 }, polyNear), false, 'Lado oposto a 0.05px não deve vazar');

  // Exatamente em 0px na parede
  const polyZero = computeVisibilityPolygon({ x: 200, y: 250 }, walls, {
    mode: 'vision',
    maxRange: 300,
    bounds: BOUNDS,
  });
  assert.ok(polyZero.length >= 3, 'Origem em 0px deve gerar polígono válido');
  console.log('OK [6] Token encostado na parede (0.05px e 0px).');
}

function testNoWalls() {
  const poly = computeVisibilityPolygon({ x: 500, y: 500 }, [], {
    mode: 'vision',
    maxRange: 250,
    bounds: BOUNDS,
  });
  assert.ok(poly.length >= 4);
  assert.equal(isPointInPolygon({ x: 700, y: 500 }, poly), true);
  assert.equal(isPointInPolygon({ x: 300, y: 700 }, poly), true);
  assert.equal(isPointInPolygon({ x: 900, y: 500 }, poly), false, 'Fora do maxRange deve ficar fora');
  console.log('OK [7] Cena sem paredes respeita maxRange.');
}

function testCacheInvalidation() {
  const cache = new VisibilityCache(32);
  const walls = [makeWall('door', 300, 100, 300, 300, { blocksVision: true, blocksLight: true, blocksMovement: true })];
  const opts = { mode: 'vision', maxRange: 400, bounds: BOUNDS };

  const p1 = cache.getOrCompute({ x: 200, y: 200 }, walls, opts);
  assert.equal(cache.stats.misses, 1);
  assert.equal(cache.stats.hits, 0);

  const p2 = cache.getOrCompute({ x: 200, y: 200 }, walls, opts);
  assert.equal(cache.stats.hits, 1);
  assert.deepEqual(p1, p2);
  assert.equal(isPointInPolygon({ x: 380, y: 200 }, p2), false);

  // Abre porta -> assinatura muda -> cache invalida automaticamente
  const wallsOpen = [makeWall('door', 300, 100, 300, 300, { blocksVision: false, blocksLight: false, blocksMovement: false })];
  const p3 = cache.getOrCompute({ x: 200, y: 200 }, wallsOpen, opts);
  assert.equal(cache.stats.misses, 2);
  assert.equal(isPointInPolygon({ x: 380, y: 200 }, p3), true);

  // Token move -> cache recalcula
  cache.getOrCompute({ x: 210, y: 200 }, wallsOpen, opts);
  assert.equal(cache.stats.misses, 3);
  const simp = simplifyPolygon(p3, 8, 64);
  assert.ok(simp.length <= 64);
  console.log('OK [8] Cache LRU e invalidação ao abrir porta ou mover token.');
}

function runBenchmark() {
  // Gera 200 segmentos (grade de 20 salas + obstáculos) e 8 luzes
  const walls = [];
  let idx = 0;
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 10; c += 1) {
      const x = 100 + c * 140;
      const y = 100 + r * 200;
      walls.push(makeWall(`h-${idx++}`, x, y, x + 100, y));
      walls.push(makeWall(`v-${idx++}`, x, y, x, y + 140));
      walls.push(makeWall(`d-${idx++}`, x + 100, y, x + 130, y + 30));
      walls.push(makeWall(`s-${idx++}`, x + 30, y + 140, x + 100, y + 140));
    }
  }
  assert.equal(walls.length, 200);

  const lights = [
    { x: 150, y: 160 }, { x: 430, y: 160 }, { x: 710, y: 160 }, { x: 1050, y: 160 },
    { x: 290, y: 560 }, { x: 570, y: 560 }, { x: 850, y: 560 }, { x: 1200, y: 760 },
  ];

  const cache = new VisibilityCache(128);
  const sig = computeWallsSignature(walls, 'light');
  const opts = { mode: 'light', maxRange: 384, bounds: BOUNDS };

  const t0 = performance.now();
  for (const origin of lights) {
    cache.getOrCompute(origin, walls, opts, sig);
  }
  const coldMs = performance.now() - t0;

  const t1 = performance.now();
  for (const origin of lights) {
    cache.getOrCompute(origin, walls, opts, sig);
  }
  const warmMs = performance.now() - t1;

  console.log(
    `BENCH [9] 200 segmentos + 8 luzes: frio=${coldMs.toFixed(2)}ms (${(coldMs / 8).toFixed(2)}ms/luz) | quente=${warmMs.toFixed(3)}ms (hits=${cache.stats.hits})`
  );
  assert.ok(coldMs < 25, `Tempo a frio (${coldMs.toFixed(2)}ms) acima do orçamento de 25ms!`);
}

testClosedRoom();
testDoorClosedAndOpen();
testWindow();
testCornerLeak();
testDiagonalWall();
testOriginTouchingWall();
testNoWalls();
testCacheInvalidation();
runBenchmark();
console.log('BLOCO 3 — TODOS OS TESTES E BENCHMARK PASSARAM!');
