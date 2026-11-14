// Office floor plan + seating. Pure (no DOM).
//
// One floor is a W×H tile room. Back walls run along x=0 (left) and y=0 (right).
// Up to 4 "pods" of 4 desks each; a pod belongs to one project.

export const FLOOR_W = 16;
export const FLOOR_H = 12;
export const SEATS_PER_POD = 4;
export const PODS_PER_FLOOR = 4;
export const POD_ORIGINS = [
  { x: 4, y: 3 },
  { x: 10, y: 3 },
  { x: 4, y: 7 },
  { x: 10, y: 7 },
];
export const DOOR = { x: 14, y: 0 };
export const OUTSIDE = { x: 14, y: -1 };

/** Seat geometry for pod slot p, seat s (0..3). */
export function seatGeometry(p, s) {
  const o = POD_ORIGINS[p];
  const row = s % 2;
  const sideA = s < 2;
  return {
    chair: { x: sideA ? o.x : o.x + 3, y: o.y + row },
    desk: { x: sideA ? o.x + 1 : o.x + 2, y: o.y + row },
    facing: sideA ? 'SE' : 'NW', // A faces +x (toward viewer), B faces -x (screen visible)
    side: sideA ? 'A' : 'B',
  };
}

/** Static furniture and amenity spots (same on every floor). */
export function staticFurniture() {
  return [
    { type: 'counter', x: 1, y: 0 },
    { type: 'coffee', x: 2, y: 0 },
    { type: 'plant', x: 0, y: 0, size: 'big' },
    { type: 'bookshelf', x: 3, y: 0 },
    { type: 'cooler', x: 9, y: 0 },
    { type: 'sofa', x: 0, y: 5, len: 2 },
    { type: 'sideTable', x: 0, y: 7 },
    { type: 'sofa', x: 0, y: 8, len: 2 },
    { type: 'plant', x: 0, y: 11, size: 'small' },
    { type: 'plant', x: 15, y: 11, size: 'big' },
    { type: 'plant', x: 15, y: 1, size: 'small' },
    { type: 'printer', x: 15, y: 6 },
  ];
}

export const WINDOWS = [
  { wall: 'back', from: 5, to: 8 }, // along y=0, x range
  { wall: 'back', from: 10, to: 13 },
  { wall: 'left', from: 1, to: 4 }, // along x=0, y range
];

/** Places idle characters go. kind decides the pose on arrival. */
export const SPOTS = [
  { id: 'coffee-1', kind: 'coffee', x: 1, y: 1, facing: 'NE', pose: 'stand' },
  { id: 'coffee-2', kind: 'coffee', x: 2, y: 1, facing: 'NE', pose: 'stand' },
  { id: 'window-1', kind: 'window', x: 6, y: 1, facing: 'NE', pose: 'stand' },
  { id: 'window-2', kind: 'window', x: 11, y: 1, facing: 'NE', pose: 'stand' },
  { id: 'window-3', kind: 'window', x: 1, y: 3, facing: 'NW', pose: 'stand' },
  { id: 'cooler-1', kind: 'cooler', x: 9, y: 1, facing: 'NE', pose: 'stand' },
  { id: 'sofa-1', kind: 'sofa', x: 0, y: 5, facing: 'SE', pose: 'sofa' },
  { id: 'sofa-2', kind: 'sofa', x: 0, y: 6, facing: 'SE', pose: 'sofa' },
  { id: 'sofa-3', kind: 'sofa', x: 0, y: 8, facing: 'SE', pose: 'sofa' },
  { id: 'sofa-4', kind: 'sofa', x: 0, y: 9, facing: 'SE', pose: 'sofa' },
  { id: 'printer-1', kind: 'printer', x: 14, y: 6, facing: 'SE', pose: 'stand' },
];

/** Blocked-tile set for one floor (furniture footprints). */
export function blockedTiles() {
  const set = new Set();
  const add = (x, y) => set.add(`${x},${y}`);
  for (const f of staticFurniture()) {
    const len = f.len ?? 1;
    for (let i = 0; i < len; i++) add(f.x, f.y + i);
  }
  for (let p = 0; p < PODS_PER_FLOOR; p++) {
    for (let s = 0; s < SEATS_PER_POD; s++) {
      const g = seatGeometry(p, s);
      add(g.desk.x, g.desk.y);
      add(g.chair.x, g.chair.y);
    }
  }
  return set;
}

export function makeGrid() {
  const blocked = blockedTiles();
  return {
    width: FLOOR_W,
    height: FLOOR_H,
    isBlocked: (x, y) => blocked.has(`${x},${y}`),
    allowOutside: (x, y) => x === OUTSIDE.x && y === OUTSIDE.y,
  };
}

/**
 * Stable seating. Keeps a session at the same desk across snapshots; packs projects
 * into pods (4 seats) and pods into floors (4 pods).
 */
export class Seating {
  constructor() {
    this.pods = []; // { floor, slot, project, seats: [id|null ×4] }
    this.where = new Map(); // id -> { floor, slot, seat }
  }

  floorCount() {
    return Math.max(1, ...this.pods.map((p) => p.floor + 1));
  }

  podsOn(floor) {
    return this.pods.filter((p) => p.floor === floor);
  }

  /** @param {{id:string, project:string}[]} sessions */
  update(sessions) {
    const present = new Map(sessions.map((s) => [s.id, s]));
    // release seats of sessions that are gone or changed project
    for (const [id, w] of this.where) {
      const s = present.get(id);
      const pod = this.pods.find((p) => p.floor === w.floor && p.slot === w.slot);
      if (!s || !pod || pod.project !== projectKey(s)) {
        if (pod) pod.seats[w.seat] = null;
        this.where.delete(id);
      }
    }
    this.pods = this.pods.filter((p) => p.seats.some(Boolean));
    // seat newcomers, in a stable order
    const newcomers = sessions.filter((s) => !this.where.has(s.id));
    for (const s of newcomers) this.seat(s);
    return this.where;
  }

  seat(s) {
    const project = projectKey(s);
    let pod = this.pods.find((p) => p.project === project && p.seats.some((x) => x === null));
    if (!pod) pod = this.newPod(project);
    const seat = pod.seats.indexOf(null);
    pod.seats[seat] = s.id;
    this.where.set(s.id, { floor: pod.floor, slot: pod.slot, seat });
  }

  newPod(project) {
    // prefer a floor that already hosts this project, then the lowest floor with room
    const used = (f) => new Set(this.podsOn(f).map((p) => p.slot));
    const floors = [...new Set(this.pods.filter((p) => p.project === project).map((p) => p.floor))];
    for (let f = 0; f < 64; f++) if (!floors.includes(f)) floors.push(f);
    for (const f of floors) {
      const u = used(f);
      for (let slot = 0; slot < PODS_PER_FLOOR; slot++) {
        if (!u.has(slot)) {
          const pod = { floor: f, slot, project, seats: Array(SEATS_PER_POD).fill(null) };
          this.pods.push(pod);
          return pod;
        }
      }
    }
    throw new Error('office is full');
  }
}

export function projectKey(s) {
  return s.cwd || s.project || 'unknown';
}
