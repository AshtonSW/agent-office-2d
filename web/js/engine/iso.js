// Pure 2:1 isometric math. No DOM. Unit-tested in Node.
//
// World space: tile coordinates (x, y) on the floor plane, z = height in pixels.
//   +x runs down-right on screen, +y runs down-left.
// Screen space: pixels before camera transform, origin at tile (0,0) top corner.

export const TILE_W = 64;
export const TILE_H = 32;

/** World (tile x, tile y, height z px) → screen px. */
export function toScreen(x, y, z = 0) {
  return {
    x: (x - y) * (TILE_W / 2),
    y: (x + y) * (TILE_H / 2) - z,
  };
}

/** Screen px → world tile coords on the plane z (default floor). */
export function toWorld(sx, sy, z = 0) {
  const a = sx / (TILE_W / 2);
  const b = (sy + z) / (TILE_H / 2);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** Screen px → integer tile under that point (floor plane). */
export function screenToTile(sx, sy) {
  const w = toWorld(sx, sy);
  return { x: Math.floor(w.x), y: Math.floor(w.y) };
}

/** Center of a tile in world coords. */
export function tileCenter(tx, ty) {
  return { x: tx + 0.5, y: ty + 0.5 };
}

/**
 * Depth key for painter's algorithm. An object whose footprint covers
 * [x, x+w) × [y, y+d) is keyed by its front-most corner so that larger
 * x+y draws later (closer to the viewer). `bias` breaks ties between items
 * that share a footprint (e.g. a character sitting on a chair).
 */
export function depthKey(x, y, w = 0, d = 0, bias = 0) {
  return (x + w) + (y + d) + bias;
}

/**
 * Sort drawables back-to-front. Stable for equal keys (keeps insertion order),
 * secondary key `z` lets taller stacks draw above.
 */
export function sortByDepth(items) {
  return items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => (a.it.depth - b.it.depth) || ((a.it.z ?? 0) - (b.it.z ?? 0)) || (a.i - b.i))
    .map((x) => x.it);
}

/** Point-in-polygon (even-odd) for hit shapes in screen space. */
export function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Screen-space diamond of a floor tile. */
export function tilePolygon(tx, ty) {
  return [toScreen(tx, ty), toScreen(tx + 1, ty), toScreen(tx + 1, ty + 1), toScreen(tx, ty + 1)];
}

/**
 * Hit test against drawables carrying a `hit` shape in screen space:
 *   { kind: 'rect', x, y, w, h } or { kind: 'poly', pts }.
 * The front-most (highest depth) match wins.
 */
export function hitTest(items, sx, sy) {
  let best = null;
  for (const it of items) {
    const h = it.hit;
    if (!h) continue;
    let inside = false;
    if (h.kind === 'rect') inside = sx >= h.x && sx <= h.x + h.w && sy >= h.y && sy <= h.y + h.h;
    else if (h.kind === 'poly') inside = pointInPolygon(sx, sy, h.pts);
    if (inside && (!best || it.depth > best.depth || (it.depth === best.depth && (it.z ?? 0) >= (best.z ?? 0)))) best = it;
  }
  return best;
}

/** Screen bounding box of a rectangular room of size w×h tiles with walls of height wallH. */
export function roomBounds(w, h, wallH = 0) {
  const top = toScreen(0, 0, wallH);
  const right = toScreen(w, 0);
  const bottom = toScreen(w, h);
  const left = toScreen(0, h);
  return { minX: left.x, maxX: right.x, minY: top.y, maxY: bottom.y };
}

/** Direction name for a step in tile space (4 diagonal screen directions). */
export function facingFor(dx, dy) {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'SE' : 'NW';
  return dy >= 0 ? 'SW' : 'NE';
}
