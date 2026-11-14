// Furniture drawables. Each returns { depth, draw(ctx, frame) } for the painter's sort.
import { toScreen, depthKey } from '../engine/iso.js';
import { seatGeometry, staticFurniture, PODS_PER_FLOOR, SEATS_PER_POD } from '../sim/layout.js';
import { box, cylinder, shadow, soft, glow, roundRect, planeTransform } from './shapes.js';
import { shade, rgba, mix } from './color.js';

const WOOD = '#f2d6ae';
const WOOD_LEG = '#d9b68a';
export const DESK_Z = 30;
export const SEAT_Z = 15;

export const SCREEN = {
  off: '#4a4866',
  idle: '#9db8e8',
  working: '#c6f0ff',
  waiting: '#ffd84d',
};

function P(x, y, z = 0) { return toScreen(x, y, z); }

/** Desk + monitor + keyboard. screenState: off | idle | working | waiting */
export function deskDrawable(geom, screenState, accent, frame, seedPhase = 0) {
  const { desk, side } = geom;
  const x = desk.x, y = desk.y;
  return {
    depth: depthKey(x, y, 1, 1),
    draw(ctx) {
      shadow(ctx, x + 0.5, y + 0.5, 0.55, 0.12);
      // legs
      for (const [lx, ly] of [[0.12, 0.1], [0.82, 0.1], [0.12, 0.84], [0.82, 0.84]]) box(ctx, x + lx, y + ly, 0, 0.06, 0.06, DESK_Z - 3, WOOD_LEG, { r: 1 });
      // modesty panel facing the chair side so the desk reads as a desk from any angle
      box(ctx, x + 0.1, y + 0.08, 8, 0.8, 0.84, DESK_Z - 11, shade(WOOD, -0.05), { r: 1.2, top: false });
      box(ctx, x + 0.04, y + 0.03, DESK_Z - 3, 0.92, 0.94, 3, WOOD, { r: 2.5 });
      // monitor: on side A the screen faces -x (we see its back), side B faces +x (screen visible)
      const mx = side === 'A' ? x + 0.62 : x + 0.3;
      const mz = DESK_Z;
      box(ctx, mx - 0.03, y + 0.42, mz, 0.08, 0.16, 2, '#c9c3db', { r: 1 }); // foot
      box(ctx, mx, y + 0.47, mz + 2, 0.03, 0.06, 7, '#b9b3cc', { r: 1 }); // neck
      box(ctx, mx - 0.03, y + 0.18, mz + 8, 0.07, 0.64, 22, { top: '#e9e5f5', left: '#d6d1e6', right: '#c3bdd6' }, { r: 2 });
      const st = SCREEN[screenState] ?? SCREEN.off;
      const pulse = screenState === 'waiting' ? 0.75 + 0.25 * Math.sin(frame.t * 5) : 1;
      if (side === 'B') {
        // visible screen on the +x face
        const sx = mx + 0.04 + 0.001;
        const pts = [P(sx, y + 0.22, mz + 28), P(sx, y + 0.78, mz + 28), P(sx, y + 0.78, mz + 10), P(sx, y + 0.22, mz + 10)];
        soft(ctx, pts, screenState === 'waiting' ? mix('#ffb800', st, pulse) : st, 1);
        if (screenState === 'working') {
          // scrolling "code" bars
          ctx.save();
          ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.clip();
          const rows = 5;
          const scroll = (frame.reduced ? 0 : frame.t * 6 + seedPhase * 10) % 1;
          for (let r = 0; r < rows + 1; r++) {
            const zz = mz + 26 - (r + scroll) * 3.4;
            const len = 0.18 + ((r * 7 + Math.floor(seedPhase * 10)) % 5) * 0.07;
            const a = P(sx, y + 0.28, zz), b = P(sx, y + 0.28 + len, zz);
            ctx.strokeStyle = ['#7aa7ff', '#ff9ec7', '#7ed6a8', '#b49cff'][r % 4];
            ctx.lineWidth = 1.6; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
          ctx.restore();
        } else if (screenState === 'waiting') {
          const c = P(sx, y + 0.5, mz + 19);
          ctx.save();
          planeTransform(ctx, 'left', { x: c.x, y: c.y });
          ctx.fillStyle = '#7a5600';
          ctx.font = '800 12px ui-rounded, system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('?', 0, 0);
          ctx.restore();
        }
      } else {
        // back of the monitor: a small status light shows the state from behind
        const lp = P(mx - 0.03, y + 0.5, mz + 26);
        const lit = screenState === 'off' ? '#8c88a6' : st;
        ctx.fillStyle = lit;
        ctx.beginPath(); ctx.ellipse(lp.x, lp.y, 4.2, 2.3, -0.46, 0, Math.PI * 2); ctx.fill();
        // light spilling over the top edge of the monitor
        if (screenState !== 'off') {
          const top = P(mx - 0.05, y + 0.5, mz + 31);
          glow(ctx, top.x, top.y + 2, 18, screenState === 'waiting' ? '#ffd84d' : '#bfe8ff', screenState === 'waiting' ? 0.45 * pulse : 0.22);
        }
      }
      // keyboard on the chair side
      const kx = side === 'A' ? x + 0.18 : x + 0.6;
      box(ctx, kx, y + 0.3, DESK_Z, 0.22, 0.4, 1.5, '#ffffff', { r: 1 });
      // accent object: mug or tiny plant
      if (seedPhase > 0.5) cylinder(ctx, side === 'A' ? x + 0.25 : x + 0.75, y + 0.85, DESK_Z, 0.06, 6, accent);
      else {
        cylinder(ctx, side === 'A' ? x + 0.25 : x + 0.75, y + 0.86, DESK_Z, 0.05, 4, '#f7b2a5');
        const lp = P(side === 'A' ? x + 0.25 : x + 0.75, y + 0.86, DESK_Z + 9);
        ctx.fillStyle = '#8fd19e';
        ctx.beginPath(); ctx.ellipse(lp.x, lp.y, 3.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      }
    },
    screen: { side, x: mx(side, x), y: y + 0.5, z: DESK_Z + 19, state: screenState },
  };
}

function mx(side, x) { return side === 'A' ? x + 0.62 : x + 0.34; }

/** Office chair. Seat + base draws behind a seated character; the backrest is split out. */
export function chairDrawables(geom, accent) {
  const { chair, side } = geom;
  const x = chair.x, y = chair.y;
  const color = mix(accent, '#ffffff', 0.15);
  const base = {
    depth: depthKey(x, y, 1, 1) - 0.6,
    draw(ctx) {
      shadow(ctx, x + 0.5, y + 0.5, 0.4, 0.14);
      cylinder(ctx, x + 0.5, y + 0.5, 0, 0.22, 2, '#bdb6d1');
      cylinder(ctx, x + 0.5, y + 0.5, 2, 0.04, SEAT_Z - 5, '#a9a2c2');
      box(ctx, x + 0.22, y + 0.22, SEAT_Z - 4, 0.56, 0.56, 4, color, { r: 3 });
      if (side === 'A') backrest(ctx, x, y, side, color); // behind the sitter (far side)
    },
  };
  const out = [base];
  if (side === 'B') {
    // backrest is between the sitter and the viewer: draw it after the sitter
    out.push({ depth: depthKey(x, y, 1, 1) + 0.05, draw(ctx) { backrest(ctx, x, y, side, color); } });
  }
  return out;
}

function backrest(ctx, x, y, side, color) {
  const bx = side === 'A' ? x + 0.16 : x + 0.74;
  box(ctx, bx, y + 0.24, SEAT_Z, 0.1, 0.52, side === 'A' ? 22 : 12, color, { r: 3 });
}

const STATIC = {
  counter(ctx, f) {
    box(ctx, f.x + 0.04, f.y + 0.06, 0, 0.92, 0.88, 34, '#f8f3ec', { r: 2.5 });
    box(ctx, f.x, f.y + 0.02, 34, 1, 0.96, 3, '#cbb8e6', { r: 2.5 });
    // cups
    for (let i = 0; i < 3; i++) cylinder(ctx, f.x + 0.25 + i * 0.22, f.y + 0.45, 37, 0.06, 6, ['#ffb3c1', '#9bf6ff', '#fdffb6'][i]);
  },
  coffee(ctx, f, fr) {
    box(ctx, f.x + 0.04, f.y + 0.06, 0, 0.92, 0.88, 34, '#f8f3ec', { r: 2.5 });
    box(ctx, f.x, f.y + 0.02, 34, 1, 0.96, 3, '#cbb8e6', { r: 2.5 });
    box(ctx, f.x + 0.2, f.y + 0.18, 37, 0.6, 0.5, 30, { top: '#7d7899', left: '#6a6588', right: '#5a5577' }, { r: 4 });
    box(ctx, f.x + 0.28, f.y + 0.6, 40, 0.44, 0.1, 10, '#3d3a52', { r: 2 }); // spout area
    const led = P(f.x + 0.75, f.y + 0.68, 60);
    ctx.fillStyle = fr.coffeeBusy ? '#7ef0b0' : '#ffb3c1';
    ctx.beginPath(); ctx.arc(led.x, led.y, 1.8, 0, Math.PI * 2); ctx.fill();
    if (fr.coffeeBusy && !fr.reduced) {
      const s = P(f.x + 0.5, f.y + 0.68, 52);
      for (let i = 0; i < 3; i++) {
        const k = ((fr.t * 0.7 + i / 3) % 1);
        ctx.fillStyle = `rgba(255,255,255,${0.6 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(s.x + Math.sin(k * 6 + i) * 3, s.y - k * 22, 2.5 + k * 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  },
  bookshelf(ctx, f) {
    box(ctx, f.x + 0.06, f.y + 0.1, 0, 0.88, 0.5, 86, '#e7cfa8', { r: 2.5 });
    const cols = ['#ffadad', '#ffd6a5', '#a0c4ff', '#bdb2ff', '#caffbf', '#ffc6ff', '#9bf6ff'];
    for (let shelf = 0; shelf < 3; shelf++) {
      let bx = f.x + 0.12;
      let i = shelf * 3;
      while (bx < f.x + 0.86) {
        const w = 0.07 + ((i * 13) % 4) * 0.015;
        const h = 18 + ((i * 7) % 3) * 3;
        const pts = [P(bx, f.y + 0.6, 6 + shelf * 27), P(bx + w, f.y + 0.6, 6 + shelf * 27), P(bx + w, f.y + 0.6, 6 + shelf * 27 + h), P(bx, f.y + 0.6, 6 + shelf * 27 + h)];
        soft(ctx, pts, cols[i % cols.length], 0.8);
        bx += w + 0.012;
        i++;
      }
    }
  },
  cooler(ctx, f) {
    box(ctx, f.x + 0.25, f.y + 0.25, 0, 0.5, 0.5, 40, '#f4f4fb', { r: 4 });
    cylinder(ctx, f.x + 0.5, f.y + 0.5, 40, 0.2, 26, { top: '#d6f0ff', left: '#a8dcff', right: '#86c8f5' });
    const tap = P(f.x + 0.5, f.y + 0.76, 30);
    ctx.fillStyle = '#6ec6ff'; ctx.beginPath(); ctx.arc(tap.x, tap.y, 2, 0, Math.PI * 2); ctx.fill();
  },
  sofa(ctx, f) {
    const c = '#b9b0e8';
    const len = f.len ?? 2;
    shadow(ctx, f.x + 0.5, f.y + len / 2, 0.9, 0.12);
    box(ctx, f.x + 0.08, f.y + 0.05, 0, 0.84, len - 0.1, 14, c, { r: 5 });
    for (let i = 0; i < len; i++) box(ctx, f.x + 0.3, f.y + 0.1 + i, 14, 0.6, 0.8, 5, shade(c, 0.25), { r: 5 });
    box(ctx, f.x + 0.06, f.y + 0.05, 14, 0.24, len - 0.1, 22, shade(c, 0.05), { r: 6 }); // backrest
    box(ctx, f.x + 0.3, f.y + 0.02, 12, 0.62, 0.14, 12, shade(c, 0.1), { r: 5 }); // armrests
    box(ctx, f.x + 0.3, f.y + len - 0.16, 12, 0.62, 0.14, 12, shade(c, 0.1), { r: 5 });
    // cushion
    box(ctx, f.x + 0.32, f.y + len - 0.62, 19, 0.16, 0.36, 12, '#ffd6a5', { r: 5 });
  },
  sideTable(ctx, f, fr) {
    cylinder(ctx, f.x + 0.45, f.y + 0.5, 0, 0.04, 22, '#d9b68a');
    cylinder(ctx, f.x + 0.45, f.y + 0.5, 22, 0.3, 3, WOOD);
    cylinder(ctx, f.x + 0.45, f.y + 0.5, 25, 0.06, 18, '#c9c3db');
    cylinder(ctx, f.x + 0.45, f.y + 0.5, 43, 0.2, 12, { top: '#fff3c4', left: '#ffe08a', right: '#f5cf6b' });
    if (fr.sky.glow > 0.3) { const g = P(f.x + 0.45, f.y + 0.5, 46); glow(ctx, g.x, g.y, 60, '#ffd98a', 0.35 * fr.sky.glow); }
  },
  plant(ctx, f, fr) {
    const big = f.size === 'big';
    cylinder(ctx, f.x + 0.5, f.y + 0.5, 0, big ? 0.24 : 0.17, big ? 18 : 13, { top: '#c58a6a', left: '#f2a88f', right: '#de9276' });
    const sway = fr.reduced ? 0 : Math.sin(fr.t * 1.3 + f.x) * 1.2;
    const c = P(f.x + 0.5, f.y + 0.5, big ? 18 : 13);
    const leaves = big
      ? [[-10, -22, 9, 16, -0.5], [10, -22, 9, 16, 0.5], [0, -30, 9, 18, 0], [-6, -14, 8, 12, -0.9], [7, -13, 8, 12, 0.9]]
      : [[-6, -12, 6, 11, -0.5], [6, -12, 6, 11, 0.5], [0, -17, 6, 12, 0]];
    for (const [dx, dy, rx, ry, rot] of leaves) {
      ctx.fillStyle = rot === 0 ? '#7ccf9a' : rot < 0 ? '#8fdcaa' : '#6bbf8a';
      ctx.beginPath(); ctx.ellipse(c.x + dx + sway * (dy / -20), c.y + dy, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
    }
  },
  printer(ctx, f) {
    box(ctx, f.x + 0.15, f.y + 0.15, 0, 0.7, 0.7, 26, '#e8e6f3', { r: 3 });
    box(ctx, f.x + 0.12, f.y + 0.12, 26, 0.76, 0.76, 12, '#f7f6fc', { r: 4 });
    box(ctx, f.x + 0.3, f.y + 0.25, 38, 0.4, 0.5, 1.5, '#ffffff', { r: 1 });
    const led = P(f.x + 0.85, f.y + 0.4, 33);
    ctx.fillStyle = '#7ef0b0'; ctx.beginPath(); ctx.arc(led.x, led.y, 1.6, 0, Math.PI * 2); ctx.fill();
  },
};

export function staticDrawables() {
  return staticFurniture().map((f) => ({
    depth: depthKey(f.x, f.y, 1, f.len ?? 1),
    kind: f.type,
    draw(ctx, fr) { STATIC[f.type]?.(ctx, f, fr); },
  }));
}

/** All desks and chairs on a floor; occupied seats get state-colored screens. */
export function podDrawables(pods, screenStateFor, accentFor, frame) {
  const out = [];
  for (const pod of pods) {
    const accent = accentFor(pod.project);
    for (let s = 0; s < SEATS_PER_POD; s++) {
      const geom = seatGeometry(pod.slot, s);
      const id = pod.seats[s];
      const d = deskDrawable(geom, id ? screenStateFor(id) : 'off', accent, frame, ((pod.slot * 4 + s) * 0.37) % 1);
      out.push(d);
      out.push(...chairDrawables(geom, accent));
    }
  }
  // empty pod slots still get furniture so the floor looks furnished
  const used = new Set(pods.map((p) => p.slot));
  for (let p = 0; p < PODS_PER_FLOOR; p++) {
    if (used.has(p)) continue;
    for (let s = 0; s < SEATS_PER_POD; s++) {
      const geom = seatGeometry(p, s);
      out.push(deskDrawable(geom, 'off', '#d8d2ea', frame, ((p * 4 + s) * 0.37) % 1));
      out.push(...chairDrawables(geom, '#d8d2ea'));
    }
  }
  return out;
}

export { rgba, roundRect };
