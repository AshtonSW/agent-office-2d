// A* on a tile grid, 4-neighbour (axis-aligned in tile space = diagonal on screen).
// Pure. `isBlocked(x, y)` decides walkability; start and goal may be blocked
// (e.g. a chair tile you sit on) — only intermediate tiles must be free.

export function findPath(start, goal, { width, height, isBlocked, maxNodes = 4000, allowOutside = null }) {
  const key = (x, y) => `${x},${y}`;
  const inside = (x, y) => (x >= 0 && y >= 0 && x < width && y < height) || (allowOutside && allowOutside(x, y));
  if (start.x === goal.x && start.y === goal.y) return [];
  if (!inside(goal.x, goal.y)) return null;

  const open = [{ x: start.x, y: start.y, g: 0, f: h(start, goal) }];
  const came = new Map();
  const gScore = new Map([[key(start.x, start.y), 0]]);
  const closed = new Set();
  let expanded = 0;

  while (open.length) {
    // small grids: linear scan is fine and keeps this dependency-free
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f || (open[i].f === open[bi].f && open[i].g > open[bi].g)) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = key(cur.x, cur.y);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (cur.x === goal.x && cur.y === goal.y) return rebuild(came, cur, start);
    if (++expanded > maxNodes) return null;

    for (const [dx, dy] of NEIGHBOURS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inside(nx, ny)) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      const isGoal = nx === goal.x && ny === goal.y;
      if (!isGoal && isBlocked(nx, ny)) continue;
      const g = cur.g + 1;
      if (g < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g);
        came.set(nk, { x: cur.x, y: cur.y });
        open.push({ x: nx, y: ny, g, f: g + h({ x: nx, y: ny }, goal) });
      }
    }
  }
  return null;
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function h(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function rebuild(came, end, start) {
  const out = [];
  let cur = { x: end.x, y: end.y };
  while (!(cur.x === start.x && cur.y === start.y)) {
    out.push(cur);
    cur = came.get(`${cur.x},${cur.y}`);
    if (!cur) break;
  }
  return out.reverse();
}
