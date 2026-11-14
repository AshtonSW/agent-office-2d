import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPath } from '../web/js/sim/pathfind.js';
import { Seating, makeGrid, SPOTS, seatGeometry, OUTSIDE, DOOR, FLOOR_W, FLOOR_H, PODS_PER_FLOOR, SEATS_PER_POD } from '../web/js/sim/layout.js';
import { appearanceFor, fnv1a } from '../web/js/sim/hash.js';
import { Agent, SpotBook, intentFor, SLEEP_AFTER_MS } from '../web/js/sim/behavior.js';
import { mulberry32 } from '../web/js/demo/generator.js';

test('A*: straight path, around walls, blocked goal allowed, unreachable → null', () => {
  const open = { width: 5, height: 5, isBlocked: () => false };
  assert.equal(findPath({ x: 0, y: 0 }, { x: 3, y: 0 }, open).length, 3);
  assert.deepEqual(findPath({ x: 1, y: 1 }, { x: 1, y: 1 }, open), []);
  const wall = new Set(['2,0', '2,1', '2,2', '2,3']);
  const g = { width: 5, height: 5, isBlocked: (x, y) => wall.has(`${x},${y}`) };
  const p = findPath({ x: 0, y: 0 }, { x: 4, y: 0 }, g);
  assert.ok(p.every((t) => !wall.has(`${t.x},${t.y}`)));
  assert.equal(p.at(-1).x, 4);
  assert.equal(p.length, 12); // must detour through row 4
  // each step is one axis-aligned tile (renders as a diagonal on screen)
  let prev = { x: 0, y: 0 };
  for (const t of p) { assert.equal(Math.abs(t.x - prev.x) + Math.abs(t.y - prev.y), 1); prev = t; }
  const goalBlocked = { width: 3, height: 1, isBlocked: (x) => x === 2 };
  assert.equal(findPath({ x: 0, y: 0 }, { x: 2, y: 0 }, goalBlocked).length, 2);
  const boxed = { width: 3, height: 3, isBlocked: (x, y) => !(x === 0 && y === 0) && !(x === 2 && y === 2) };
  assert.equal(findPath({ x: 0, y: 0 }, { x: 2, y: 2 }, boxed), null);
});

test('office floor: every seat and spot is reachable from the door', () => {
  const grid = makeGrid();
  for (let p = 0; p < PODS_PER_FLOOR; p++) {
    for (let s = 0; s < SEATS_PER_POD; s++) {
      const { chair } = seatGeometry(p, s);
      assert.ok(findPath(OUTSIDE, chair, grid), `seat ${p}/${s}`);
    }
  }
  for (const spot of SPOTS) assert.ok(findPath(OUTSIDE, spot, grid), spot.id);
  assert.ok(!grid.isBlocked(DOOR.x, DOOR.y));
  assert.ok(FLOOR_W > 0 && FLOOR_H > 0);
});

test('Seating: stable seats, project pods, overflow to new floors', () => {
  const seating = new Seating();
  const mk = (i, project) => ({ id: `s${i}`, cwd: `/w/${project}` });
  const first = [mk(1, 'a'), mk(2, 'a'), mk(3, 'b')];
  seating.update(first);
  const seatOf1 = { ...seating.where.get('s1') };
  const podA = seating.where.get('s1').slot;
  assert.equal(seating.where.get('s2').slot, podA);
  assert.notEqual(seating.where.get('s3').slot, podA);
  // adding and removing others never moves s1
  seating.update([mk(1, 'a'), mk(3, 'b'), mk(4, 'a'), mk(5, 'c')]);
  assert.deepEqual(seating.where.get('s1'), seatOf1);
  assert.equal(seating.where.has('s2'), false);
  // 24 sessions across 6 projects → more than one floor, no seat shared
  const many = Array.from({ length: 24 }, (_, i) => mk(100 + i, `p${i % 6}`));
  seating.update(many);
  assert.ok(seating.floorCount() >= 2);
  const keys = [...seating.where.values()].map((w) => `${w.floor}/${w.slot}/${w.seat}`);
  assert.equal(new Set(keys).size, keys.length);
  // a project's sessions share pods
  for (const pod of seating.pods) {
    const projects = new Set(pod.seats.filter(Boolean).map((id) => many.find((m) => m.id === id).cwd));
    assert.equal(projects.size, 1);
  }
});

test('appearance is deterministic per id and varied across ids', () => {
  assert.deepEqual(appearanceFor('claude:abc'), appearanceFor('claude:abc'));
  assert.equal(fnv1a('a'), fnv1a('a'));
  const looks = new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(appearanceFor(`id-${i}`))));
  assert.ok(looks.size > 35);
});

test('intentFor maps states (incl. sleeping after 30 min)', () => {
  const now = 1e12;
  assert.equal(intentFor({ state: 'working' }, now), 'desk-work');
  assert.equal(intentFor({ state: 'waiting' }, now), 'desk-wait');
  assert.equal(intentFor({ state: 'idle', lastChangeAt: now - 1000 }, now), 'wander');
  assert.equal(intentFor({ state: 'idle', lastChangeAt: now - SLEEP_AFTER_MS }, now), 'sleep');
  assert.equal(intentFor({ gone: true }, now), 'leave');
  assert.equal(intentFor(null, now), 'leave');
});

function run(agent, session, book, seconds, start = 1e12, opts) {
  let now = start;
  for (let i = 0; i < seconds * 30; i++) { now += 1000 / 30; agent.update(1 / 30, session, now, book, opts); }
  return now;
}

test('Agent: arrives through the door and sits at its desk', () => {
  const book = new SpotBook();
  const a = new Agent('x', { floor: 0, slot: 0, seat: 0 }, { arrive: true, rand: mulberry32(1) });
  assert.equal(a.pos.y, OUTSIDE.y + 0.5);
  run(a, { state: 'working' }, book, 20);
  const chair = seatGeometry(0, 0).chair;
  assert.deepEqual(a.tile, chair);
  assert.equal(a.pose, 'sit');
  assert.equal(a.facing, 'SE');
  assert.ok(a.alpha > 0.99);
});

test('Agent: idle wanders to spots, sleeping goes to a sofa, leaving exits', () => {
  const book = new SpotBook();
  const a = new Agent('y', { floor: 0, slot: 1, seat: 2 }, { rand: mulberry32(5) });
  const now0 = 1e12;
  const visited = new Set();
  let now = now0;
  for (let i = 0; i < 90 * 30; i++) {
    now += 1000 / 30;
    a.update(1 / 30, { state: 'idle', lastChangeAt: now0 }, now, book);
    if (!a.path.length) visited.add(a.goal.kind);
  }
  assert.ok(visited.size >= 2, [...visited].join(','));
  run(a, { state: 'idle', lastChangeAt: now - SLEEP_AFTER_MS - 1 }, book, 20, now);
  assert.equal(a.pose, 'sleep');
  assert.ok(SPOTS.some((s) => s.kind === 'sofa' && s.x === a.tile.x && s.y === a.tile.y));
  run(a, { gone: true }, book, 25, now + 30_000);
  assert.equal(a.done, true);
});

test('Agent: reduced motion snaps instead of walking', () => {
  const book = new SpotBook();
  const a = new Agent('z', { floor: 0, slot: 2, seat: 1 }, { arrive: true, rand: mulberry32(2) });
  a.update(1 / 30, { state: 'working' }, 1e12, book, { reducedMotion: true });
  assert.deepEqual(a.tile, seatGeometry(2, 1).chair);
});

test('two sleepers never share a sofa seat', () => {
  const book = new SpotBook();
  const agents = [0, 1, 2, 3, 4, 5].map((i) => new Agent(`a${i}`, { floor: 0, slot: i % 4, seat: Math.floor(i / 4) }, { rand: mulberry32(i) }));
  const now = 1e12;
  for (const a of agents) a.update(1 / 30, { state: 'idle', lastChangeAt: now - SLEEP_AFTER_MS - 1 }, now, book);
  const sofaGoals = agents.filter((a) => a.goal.kind === 'sofa').map((a) => `${a.goal.tile.x},${a.goal.tile.y}`);
  assert.equal(new Set(sofaGoals).size, sofaGoals.length);
  assert.equal(sofaGoals.length, 4);
  assert.ok(agents.some((a) => a.goal.pose === 'sleep-desk'));
});
