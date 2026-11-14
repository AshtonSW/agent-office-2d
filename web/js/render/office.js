// Room shell: floor slab, tiles, rug, walls, windows with live sky, door, status board.
import { toScreen } from '../engine/iso.js';
import { FLOOR_W as W, FLOOR_H as H, WINDOWS, DOOR, POD_ORIGINS } from '../sim/layout.js';
import { soft, floorQuad, planeTransform, roundRect, path } from './shapes.js';
import { shade, mix, rgba } from './color.js';

export const WALL_H = 118;
const SLAB = 16;
const WALL_T = 0.22; // wall thickness in tiles

export const ROOM = {
  floorA: '#f6eee2',
  floorB: '#f1e6d6',
  grout: '#e6d9c6',
  wallBack: '#f7e4e1',
  wallLeft: '#fbefe6',
  wallTrim: '#f1d3cf',
  slab: '#d9c7e8',
  rug: '#cfe8e0',
  rugEdge: '#a9d6c8',
  door: '#c7a2d6',
};

function P(x, y, z = 0) { return toScreen(x, y, z); }

export function drawFloor(ctx, sky) {
  // diorama base slab
  soft(ctx, [P(0, H, 0), P(W, H, 0), P(W, H, -SLAB), P(0, H, -SLAB)], shade(ROOM.slab, -0.05), 3);
  soft(ctx, [P(W, 0, 0), P(W, H, 0), P(W, H, -SLAB), P(W, 0, -SLAB)], shade(ROOM.slab, -0.18), 3);
  // tiles (checker, 2×2 tile planks)
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const alt = ((x >> 1) + (y >> 1)) % 2 === 0;
      floorQuad(ctx, x, y, 1, 1, 0, alt ? ROOM.floorA : ROOM.floorB, 0.8);
    }
  }
  ctx.strokeStyle = rgba(ROOM.grout, 0.55);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 2) { const a = P(x, 0), b = P(x, H); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
  for (let y = 0; y <= H; y += 2) { const a = P(0, y), b = P(W, y); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
  ctx.stroke();

  // lounge rug
  floorQuad(ctx, 0.25, 4.3, 2.4, 6.4, 0.5, ROOM.rugEdge, 6);
  floorQuad(ctx, 0.45, 4.5, 2.0, 6.0, 0.6, ROOM.rug, 5);
  for (let i = 0; i < 3; i++) floorQuad(ctx, 0.45, 5.2 + i * 1.8, 2.0, 0.18, 0.7, rgba('#ffffff', 0.55), 0);

  // door mat
  floorQuad(ctx, DOOR.x + 0.1, DOOR.y + 0.15, 0.8, 0.7, 0.5, '#e9c9a9', 4);

  // sunlight through the windows
  if (sky.lightA > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const w of WINDOWS) {
      const len = 3.2;
      const pts = w.wall === 'back'
        ? [P(w.from + 0.2, 0), P(w.to - 0.2, 0), P(w.to + 0.9, len), P(w.from + 0.9, len)]
        : [P(0, w.from + 0.2), P(0, w.to - 0.2), P(len, w.to + 0.6), P(len, w.from + 0.6)];
      path(ctx, pts);
      ctx.fillStyle = rgba(sky.light, sky.lightA * 0.6);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Soft tinted rug under each pod (project color). */
export function drawPodPlates(ctx, pods, accentFor) {
  for (const pod of pods) {
    const o = POD_ORIGINS[pod.slot];
    floorQuad(ctx, o.x - 0.15, o.y - 0.18, 4.3, 2.36, 0.3, rgba(accentFor(pod.project), 0.3), 6);
  }
}

/** Project label pill under the pod's front corner (drawn on top so desks never hide it). */
export function drawPodLabel(ctx, pod, accent) {
  const o = POD_ORIGINS[pod.slot];
  const a = P(o.x + 4.05, o.y + 2.05, 0); // pod's front corner: open aisle below it
  ctx.save();
  ctx.font = '700 11.5px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
  const label = pod.label.length > 22 ? pod.label.slice(0, 21) + '…' : pod.label;
  const w = ctx.measureText(label).width + 22;
  const x = a.x - w / 2, y = a.y + 4;
  roundRect(ctx, x, y, w, 19, 9.5);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath(); ctx.arc(x + 9, y + 9.5, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = shade(accent, -0.55);
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 16, y + 10);
  ctx.restore();
}

function skyGradient(ctx, a, b, sky) {
  const g = ctx.createLinearGradient(0, a, 0, b);
  g.addColorStop(0, sky.top);
  g.addColorStop(1, sky.bottom);
  return g;
}

function windowPane(ctx, pts, sky, t, seed) {
  // pts: quad (top-left, top-right, bottom-right, bottom-left) in screen space
  ctx.save();
  path(ctx, pts);
  ctx.clip();
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  ctx.fillStyle = skyGradient(ctx, minY, maxY, sky);
  ctx.fillRect(minX - 2, minY - 2, maxX - minX + 4, maxY - minY + 4);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  if (sky.phase === 'night') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 7; i++) {
      const sx = minX + ((seed * 37 + i * 53) % 100) / 100 * (maxX - minX);
      const sy = minY + ((seed * 17 + i * 29) % 100) / 100 * (maxY - minY) * 0.8;
      const tw = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7 + seed);
      ctx.globalAlpha = 0.4 + tw * 0.6;
      ctx.beginPath(); ctx.arc(sx, sy, 0.9 + (i % 3) * 0.35, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (seed === 1) { // moon in one window
      ctx.fillStyle = '#fff6d6';
      ctx.beginPath(); ctx.arc(cx + 8, cy - 8, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sky.top;
      ctx.beginPath(); ctx.arc(cx + 12, cy - 11, 7, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    if (seed === 1) {
      const sunY = sky.phase === 'sunset' ? maxY - 6 : cy - 10;
      ctx.fillStyle = sky.phase === 'sunset' ? '#ff7e6b' : '#fff3a8';
      ctx.beginPath(); ctx.arc(cx - 6, sunY, sky.phase === 'sunset' ? 11 : 8, 0, Math.PI * 2); ctx.fill();
    }
    // drifting cloud
    const drift = ((t * 4 + seed * 40) % (maxX - minX + 60)) - 30;
    ctx.fillStyle = rgba('#ffffff', sky.phase === 'sunset' ? 0.55 : 0.85);
    const x0 = minX + drift, y0 = minY + (maxY - minY) * (0.35 + 0.1 * seed);
    for (const [dx, dy, r] of [[0, 0, 6], [7, -3, 8], [15, 0, 6], [7, 2, 6]]) {
      ctx.beginPath(); ctx.arc(x0 + dx, y0 + dy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

export function drawWalls(ctx, sky, t) {
  const wb = ROOM.wallBack, wl = ROOM.wallLeft;
  // back wall (y = 0 plane), seen from the front
  soft(ctx, [P(0, 0, 0), P(W, 0, 0), P(W, 0, WALL_H), P(0, 0, WALL_H)], wb, 2);
  // left wall (x = 0 plane)
  soft(ctx, [P(0, 0, 0), P(0, H, 0), P(0, H, WALL_H), P(0, 0, WALL_H)], wl, 2);
  // skirting
  soft(ctx, [P(0, 0, 0), P(W, 0, 0), P(W, 0, 7), P(0, 0, 7)], ROOM.wallTrim, 1);
  soft(ctx, [P(0, 0, 0), P(0, H, 0), P(0, H, 7), P(0, 0, 7)], shade(ROOM.wallTrim, 0.2), 1);
  // wall top caps (thickness)
  soft(ctx, [P(-WALL_T, -WALL_T, WALL_H), P(W, -WALL_T, WALL_H), P(W, 0, WALL_H), P(0, 0, WALL_H)], shade(wb, -0.12), 1.5);
  soft(ctx, [P(-WALL_T, -WALL_T, WALL_H), P(0, 0, WALL_H), P(0, H, WALL_H), P(-WALL_T, H, WALL_H)], shade(wl, -0.06), 1.5);
  // wall end faces at the cut-away edges
  soft(ctx, [P(W, -WALL_T, 0), P(W, 0, 0), P(W, 0, WALL_H), P(W, -WALL_T, WALL_H)], shade(wb, -0.25), 1);
  soft(ctx, [P(-WALL_T, H, 0), P(0, H, 0), P(0, H, WALL_H), P(-WALL_T, H, WALL_H)], shade(wl, -0.16), 1);

  // windows
  let seed = 0;
  for (const w of WINDOWS) {
    seed++;
    const z0 = 38, z1 = 100;
    const frame = '#ffffff';
    if (w.wall === 'back') {
      soft(ctx, [P(w.from - 0.08, 0, z1 + 4), P(w.to + 0.08, 0, z1 + 4), P(w.to + 0.08, 0, z0 - 4), P(w.from - 0.08, 0, z0 - 4)], frame, 3);
      windowPane(ctx, [P(w.from, 0, z1), P(w.to, 0, z1), P(w.to, 0, z0), P(w.from, 0, z0)], sky, t, seed);
      // mullions
      ctx.strokeStyle = frame; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      const mid = (w.from + w.to) / 2;
      ctx.beginPath();
      let a = P(mid, 0, z1), b = P(mid, 0, z0); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      a = P(w.from, 0, (z0 + z1) / 2); b = P(w.to, 0, (z0 + z1) / 2); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // sill
      soft(ctx, [P(w.from - 0.12, 0, z0 - 4), P(w.to + 0.12, 0, z0 - 4), P(w.to + 0.12, 0.25, z0 - 4), P(w.from - 0.12, 0.25, z0 - 4)], '#ffffff', 2);
    } else {
      soft(ctx, [P(0, w.from - 0.08, z1 + 4), P(0, w.to + 0.08, z1 + 4), P(0, w.to + 0.08, z0 - 4), P(0, w.from - 0.08, z0 - 4)], frame, 3);
      windowPane(ctx, [P(0, w.from, z1), P(0, w.to, z1), P(0, w.to, z0), P(0, w.from, z0)], sky, t, seed);
      ctx.strokeStyle = frame; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      const mid = (w.from + w.to) / 2;
      ctx.beginPath();
      let a = P(0, mid, z1), b = P(0, mid, z0); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      a = P(0, w.from, (z0 + z1) / 2); b = P(0, w.to, (z0 + z1) / 2); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.stroke();
      soft(ctx, [P(0, w.from - 0.12, z0 - 4), P(0.25, w.from - 0.12, z0 - 4), P(0.25, w.to + 0.12, z0 - 4), P(0, w.to + 0.12, z0 - 4)], '#ffffff', 2);
    }
  }

  // doorway on the back wall
  const d0 = DOOR.x + 0.08, d1 = DOOR.x + 0.92, dh = 84;
  soft(ctx, [P(d0 - 0.08, 0, dh + 5), P(d1 + 0.08, 0, dh + 5), P(d1 + 0.08, 0, 0), P(d0 - 0.08, 0, 0)], '#ffffff', 3);
  const hall = ctx.createLinearGradient(0, P(d0, 0, dh).y, 0, P(d0, 0, 0).y);
  hall.addColorStop(0, mix(sky.top, '#efe3ff', 0.6));
  hall.addColorStop(1, '#e3d6f2');
  soft(ctx, [P(d0, 0, dh), P(d1, 0, dh), P(d1, 0, 0), P(d0, 0, 0)], hall, 2);
  // open door leaf against the wall
  soft(ctx, [P(d1, 0, dh), P(d1 + 0.05, 0.62, dh - 2), P(d1 + 0.05, 0.62, 2), P(d1, 0, 0)], ROOM.door, 2);
  const knob = P(d1 + 0.04, 0.5, 40);
  ctx.fillStyle = '#ffe08a';
  ctx.beginPath(); ctx.arc(knob.x, knob.y, 2.2, 0, Math.PI * 2); ctx.fill();
  // little exit sign
  const sign = P(DOOR.x + 0.5, 0, dh + 18);
  ctx.save();
  planeTransform(ctx, 'back', { x: sign.x - 14, y: sign.y - 6 });
  roundRect(ctx, 0, 0, 30, 12, 4);
  ctx.fillStyle = '#9ee3c3';
  ctx.fill();
  ctx.fillStyle = '#2f6b55';
  ctx.font = '700 8px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IN/OUT', 15, 6.5);
  ctx.restore();
}

/** Status board on the left wall: present / working / waiting counts. */
export function drawStatusBoard(ctx, counts, labels, floorLabel) {
  const y0 = 5.0, y1 = 9.6, zTop = 108, zBot = 52;
  soft(ctx, [P(0, y0, zTop), P(0, y1, zTop), P(0, y1, zBot), P(0, y0, zBot)], '#5d5a7a', 5);
  soft(ctx, [P(0, y0 + 0.12, zTop - 4), P(0, y1 - 0.12, zTop - 4), P(0, y1 - 0.12, zBot + 4), P(0, y0 + 0.12, zBot + 4)], '#6f6c90', 4);
  const origin = P(0, y1 - 0.2, zTop - 6);
  ctx.save();
  planeTransform(ctx, 'left', origin);
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#e8e4ff';
  ctx.font = '700 9px ui-rounded, system-ui, sans-serif';
  ctx.fillText(floorLabel, 6, 2);
  const cols = [
    { n: counts.present, label: labels.present, color: '#ffffff' },
    { n: counts.working, label: labels.working, color: '#9fe8c4' },
    { n: counts.waiting, label: labels.waiting, color: '#ffe066' },
  ];
  const colW = 46;
  cols.forEach((c, i) => {
    const x = 8 + i * colW;
    ctx.fillStyle = c.color;
    ctx.font = '800 22px ui-rounded, system-ui, sans-serif';
    ctx.fillText(String(c.n), x, 14);
    ctx.fillStyle = '#d6d2f2';
    ctx.font = '600 8px ui-rounded, system-ui, sans-serif';
    ctx.fillText(c.label, x, 39, colW - 4);
  });
  ctx.restore();
}

/** Screen-space bounds for camera fitting. */
export function sceneBounds() {
  const top = P(-WALL_T, -WALL_T, WALL_H + 6);
  const right = P(W, 0, 0);
  const left = P(0, H, 0);
  const bottom = P(W, H, -SLAB);
  return { minX: left.x - 8, maxX: right.x + 8, minY: top.y - 30, maxY: bottom.y + 10 };
}
