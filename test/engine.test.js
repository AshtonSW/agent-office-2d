import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toScreen, toWorld, screenToTile, depthKey, sortByDepth, hitTest, pointInPolygon, tilePolygon, facingFor, roomBounds, TILE_W, TILE_H } from '../web/js/engine/iso.js';
import { Camera } from '../web/js/engine/camera.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('2:1 projection of unit steps', () => {
  assert.deepEqual(toScreen(0, 0), { x: 0, y: 0 });
  assert.deepEqual(toScreen(1, 0), { x: TILE_W / 2, y: TILE_H / 2 });
  assert.deepEqual(toScreen(0, 1), { x: -TILE_W / 2, y: TILE_H / 2 });
  assert.deepEqual(toScreen(1, 1), { x: 0, y: TILE_H });
  assert.equal(toScreen(0, 0, 10).y, -10);
  // 2:1 ratio: one tile step moves twice as far horizontally as vertically
  const p = toScreen(1, 0);
  assert.equal(p.x / p.y, 2);
});

test('toWorld inverts toScreen (incl. height plane)', () => {
  for (const [x, y, z] of [[0, 0, 0], [3.25, 7.5, 0], [-2, 5, 0], [10, 1, 24]]) {
    const s = toScreen(x, y, z);
    const w = toWorld(s.x, s.y, z);
    close(w.x, x); close(w.y, y);
  }
});

test('screenToTile picks the tile under a point, including edges', () => {
  const c = toScreen(4.5, 2.5);
  assert.deepEqual(screenToTile(c.x, c.y), { x: 4, y: 2 });
  const nearTop = toScreen(4.01, 2.01);
  assert.deepEqual(screenToTile(nearTop.x, nearTop.y), { x: 4, y: 2 });
  const neg = toScreen(-0.5, 0.5);
  assert.deepEqual(screenToTile(neg.x, neg.y), { x: -1, y: 0 });
});

test('depth: front-most corner, bias breaks ties', () => {
  assert.ok(depthKey(2, 2) > depthKey(1, 2));
  assert.ok(depthKey(0, 0, 2, 2) === depthKey(1, 1, 1, 1));
  assert.ok(depthKey(1, 1, 1, 1, 0.01) > depthKey(1, 1, 1, 1));
});

test('sortByDepth draws back to front and is stable', () => {
  const items = [
    { name: 'front', depth: 5 },
    { name: 'back', depth: 1 },
    { name: 'tieA', depth: 3 },
    { name: 'tieB', depth: 3 },
    { name: 'tallTie', depth: 3, z: 1 },
  ];
  assert.deepEqual(sortByDepth(items).map((i) => i.name), ['back', 'tieA', 'tieB', 'tallTie', 'front']);
});

test('a character walking past a desk swaps draw order at the right moment', () => {
  // desk on tile (5,3) keyed by its front corner; character keyed by its feet
  const desk = { name: 'desk', depth: depthKey(5, 3, 1, 1) };
  const behind = { name: 'char', depth: depthKey(4.5, 3.4) + 0.5 }; // feet behind the desk
  const infront = { name: 'char', depth: depthKey(6.5, 4.5) + 0.5 };
  assert.equal(sortByDepth([behind, desk])[1].name, 'desk');
  assert.equal(sortByDepth([infront, desk])[1].name, 'char');
});

test('pointInPolygon and tilePolygon', () => {
  const poly = tilePolygon(2, 3);
  const c = toScreen(2.5, 3.5);
  assert.ok(pointInPolygon(c.x, c.y, poly));
  const out = toScreen(1.5, 3.5);
  assert.ok(!pointInPolygon(out.x, out.y, poly));
});

test('hitTest returns the front-most overlapping item', () => {
  const items = [
    { id: 'back', depth: 1, hit: { kind: 'rect', x: 0, y: 0, w: 50, h: 50 } },
    { id: 'front', depth: 2, hit: { kind: 'rect', x: 20, y: 20, w: 50, h: 50 } },
    { id: 'noHit', depth: 9 },
    { id: 'diamond', depth: 0.5, hit: { kind: 'poly', pts: tilePolygon(10, 10) } },
  ];
  assert.equal(hitTest(items, 30, 30).id, 'front');
  assert.equal(hitTest(items, 5, 5).id, 'back');
  assert.equal(hitTest(items, 500, 500), null);
  const d = toScreen(10.5, 10.5);
  assert.equal(hitTest(items, d.x, d.y).id, 'diamond');
});

test('facing for tile steps', () => {
  assert.equal(facingFor(1, 0), 'SE');
  assert.equal(facingFor(-1, 0), 'NW');
  assert.equal(facingFor(0, 1), 'SW');
  assert.equal(facingFor(0, -1), 'NE');
});

test('roomBounds covers all four corners', () => {
  const b = roomBounds(16, 12, 100);
  assert.equal(b.minY, -100);
  assert.equal(b.maxX, 16 * TILE_W / 2);
  assert.equal(b.minX, -12 * TILE_W / 2);
  assert.equal(b.maxY, 28 * TILE_H / 2);
});

test('camera: toView/toScene round trip at any zoom', () => {
  const cam = new Camera();
  cam.setViewport(800, 600);
  cam.x = 120; cam.y = -40; cam.zoom = 1.7;
  const v = cam.toView(33, 77);
  const s = cam.toScene(v.x, v.y);
  close(s.x, 33); close(s.y, 77);
  // viewport center shows the camera position
  const c = cam.toScene(400, 300);
  close(c.x, 120); close(c.y, -40);
});

test('camera: zoomAt keeps the point under the cursor fixed and clamps', () => {
  const cam = new Camera({ minZoom: 0.5, maxZoom: 2 });
  cam.setViewport(800, 600);
  const before = cam.toScene(100, 100);
  cam.zoomAt(100, 100, 1.5);
  const after = cam.toScene(100, 100);
  close(before.x, after.x, 1e-6); close(before.y, after.y, 1e-6);
  cam.zoomAt(0, 0, 100);
  assert.equal(cam.zoom, 2);
  cam.zoomAt(0, 0, 0.0001);
  assert.equal(cam.zoom, 0.5);
});

test('camera: fit and pan clamp', () => {
  const cam = new Camera();
  cam.setViewport(390, 700);
  const rect = { minX: -400, maxX: 500, minY: -100, maxY: 450 };
  cam.fit(rect, 10);
  assert.ok(cam.zoom > 0 && cam.zoom <= 1);
  close(cam.x, 50); close(cam.y, 175);
  cam.panBy(100000, 0);
  assert.equal(cam.x, rect.minX);
});
