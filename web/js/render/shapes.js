// Vector primitives in iso space. Everything is a path, so it stays crisp at any zoom.
import { toScreen, TILE_W } from '../engine/iso.js';
import { faces, rgba } from './color.js';

export const ROUND = 2.2; // stroke width used to soften corners

export function path(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
}

/** Filled polygon with rounded corners (stroke in the same color, round joins). */
export function soft(ctx, pts, fill, r = ROUND) {
  path(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
  if (r > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = r;
    ctx.strokeStyle = fill;
    ctx.stroke();
  }
}

/**
 * Axis-aligned iso box. (x, y) tile coords of the back corner, w×d tiles, z/h in px.
 * Colors: string base or { top, left, right }.
 * "left" = face on the y+d plane (lower-left on screen), "right" = x+w plane.
 */
export function box(ctx, x, y, z, w, d, h, color, { r = ROUND, top = true } = {}) {
  const c = typeof color === 'string' ? faces(color) : color;
  const P = toScreen;
  if (h > 0) {
    soft(ctx, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], c.left, r);
    soft(ctx, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], c.right, r);
  }
  if (top) soft(ctx, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], c.top, r);
}

/** Flat quad on the floor plane at height z. */
export function floorQuad(ctx, x, y, w, d, z, fill, r = ROUND) {
  const P = toScreen;
  soft(ctx, [P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)], fill, r);
}

/** Ellipse radii for a circle of radius r (tiles) on the floor plane. */
export function isoRadii(r) {
  const rx = (TILE_W / 2) * Math.SQRT2 * r;
  return { rx, ry: rx / 2 };
}

/** Vertical cylinder centered at tile coords (cx, cy). */
export function cylinder(ctx, cx, cy, z, r, h, color, { topColor } = {}) {
  const c = typeof color === 'string' ? faces(color) : color;
  const { rx, ry } = isoRadii(r);
  const b = toScreen(cx, cy, z);
  const t = toScreen(cx, cy, z + h);
  const g = ctx.createLinearGradient(b.x - rx, 0, b.x + rx, 0);
  g.addColorStop(0, c.left);
  g.addColorStop(1, c.right);
  ctx.beginPath();
  ctx.moveTo(b.x - rx, t.y);
  ctx.lineTo(b.x - rx, b.y);
  ctx.ellipse(b.x, b.y, rx, ry, 0, Math.PI, 0, true);
  ctx.lineTo(b.x + rx, t.y);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(t.x, t.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = topColor ?? c.top;
  ctx.fill();
}

/** Soft contact shadow on the floor. */
export function shadow(ctx, cx, cy, r, alpha = 0.18, z = 0) {
  const { rx, ry } = isoRadii(r);
  const p = toScreen(cx, cy, z);
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rx);
  g.addColorStop(0, `rgba(70,60,110,${alpha})`);
  g.addColorStop(1, 'rgba(70,60,110,0)');
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(1, ry / rx);
  ctx.translate(-p.x, -p.y);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Radial glow (used for lamps and monitors at night). */
export function glow(ctx, x, y, radius, color, alpha) {
  if (alpha <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Set a transform that maps local text space onto a wall or floor plane.
 * plane: 'back' (y=0 wall, text runs +x), 'left' (x=0 wall, text runs -y), 'floor' (runs +x).
 * origin: scene px.
 */
export function planeTransform(ctx, plane, origin) {
  const ux = 0.8944, uy = 0.4472; // unit vector of a tile edge on screen
  if (plane === 'back') ctx.transform(ux, uy, 0, 1, origin.x, origin.y);
  else if (plane === 'left') ctx.transform(ux, -uy, 0, 1, origin.x, origin.y);
  else ctx.transform(ux, uy, -ux, uy, origin.x, origin.y);
}
