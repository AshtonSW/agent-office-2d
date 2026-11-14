// Chibi coworker (≈2.2 heads tall), drawn from shapes. Four diagonal facings:
// SE/SW show the face (mirror images), NE/NW show the back (mirror images).
import { roundRect } from './shapes.js';
import { shade, rgba } from './color.js';

export const CHAR_H = 50; // px from feet to top of hair at scale 1
export const CHAR_SCALE = 1.28; // characters are the stars: a bit larger than furniture scale

const PROVIDER_TAG = { claude: '#ff9b7a', codex: '#5fd0b6' };

function rr(ctx, x, y, w, h, r, fill) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} sx feet x (scene px)
 * @param {number} sy feet y (scene px) — for sitting poses pass the seat point
 * @param {object} look from appearanceFor()
 * @param {object} o { pose, facing, t, walkT, scale, provider, typing, eyesClosed, holding, reduced }
 */
export function drawCharacter(ctx, sx, sy, look, o) {
  const s = (o.scale ?? 1) * look.height * CHAR_SCALE;
  const front = o.facing === 'SE' || o.facing === 'SW';
  const flip = o.facing === 'SW' || o.facing === 'NW' ? -1 : 1;
  const t = o.reduced ? 0 : o.t + look.phase * 10;
  const sitting = o.pose === 'sit' || o.pose === 'sleep' || o.pose === 'sleep-desk' || o.pose === 'sofa';
  const sleeping = o.pose === 'sleep' || o.pose === 'sleep-desk';
  const walking = o.pose === 'walk';

  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(s * flip, s);
  ctx.globalAlpha *= o.alpha ?? 1;

  // shadow (standing only; seated ones get the chair's shadow)
  if (!sitting) ellipse(ctx, 0, 0, 11, 4.5, 'rgba(70,60,110,0.18)');

  const breathe = o.reduced ? 0 : Math.sin(t * 2.2) * 0.6;
  const step = walking ? Math.sin(o.walkT * 11) : 0;
  const bob = walking ? Math.abs(Math.cos(o.walkT * 11)) * -1.6 : breathe * 0.5;

  const bodyTop = -25 + bob;
  const headCY = -35 + bob + (sleeping ? 2 : 0);

  // long hair goes behind everything
  if (look.hairStyle === 'long') rr(ctx, -10.5, headCY - 4, 21, 22, 8, shade(look.hair, -0.08));

  // legs
  const pants = look.pants;
  const shoe = shade(pants, -0.35);
  if (sitting) {
    // thighs pointing forward, shins down
    const fwd = front ? 3 : -2;
    rr(ctx, -6 + fwd, -10, 5.5, 8, 2.5, pants);
    rr(ctx, 0.5 + fwd, -10, 5.5, 8, 2.5, shade(pants, -0.08));
    ellipse(ctx, -3.2 + fwd, -2, 3.2, 2, shoe);
    ellipse(ctx, 3.3 + fwd, -2, 3.2, 2, shoe);
  } else {
    const lA = Math.max(0, step) * 2.4, lB = Math.max(0, -step) * 2.4;
    rr(ctx, -5.8 + step * 1.2, -11 - lA, 5, 10, 2.4, pants);
    rr(ctx, 0.8 - step * 1.2, -11 - lB, 5, 10, 2.4, shade(pants, -0.08));
    ellipse(ctx, -3.3 + step * 1.2, -1 - lA, 3.4, 2.1, shoe);
    ellipse(ctx, 3.3 - step * 1.2, -1 - lB, 3.4, 2.1, shoe);
  }

  // arms behind the body for back views
  const shirt = look.shirt;
  const sleeve = shade(shirt, -0.12);
  const typing = o.typing && !o.reduced;
  const tap = typing ? Math.sin(o.t * 22 + look.phase * 6) : 0;
  const drawArms = () => {
    if (o.pose === 'wave') {
      const ang = -2.3 + (o.reduced ? 0 : Math.sin(o.t * 9) * 0.35);
      ctx.save();
      ctx.translate(6.5, bodyTop + 4);
      ctx.rotate(ang);
      rr(ctx, -2.2, -1, 4.4, 12, 2.2, sleeve);
      ellipse(ctx, 0, 11.5, 2.6, 2.6, look.skin);
      ctx.restore();
      rr(ctx, -9.5, bodyTop + 3, 4.2, 11, 2.1, sleeve);
      ellipse(ctx, -7.4, bodyTop + 14.5, 2.4, 2.4, look.skin);
      return;
    }
    if (sitting && !sleeping) {
      // forearms forward to the keyboard
      const f = front ? 1 : -1;
      rr(ctx, -9 + f * 2, bodyTop + 5 - Math.max(0, tap) * 1.5, 4.2, 9, 2.1, sleeve);
      rr(ctx, 4.8 + f * 2, bodyTop + 5 - Math.max(0, -tap) * 1.5, 4.2, 9, 2.1, sleeve);
      ellipse(ctx, -6.8 + f * 3, bodyTop + 14 - Math.max(0, tap) * 1.5, 2.4, 2.2, look.skin);
      ellipse(ctx, 7 + f * 3, bodyTop + 14 - Math.max(0, -tap) * 1.5, 2.4, 2.2, look.skin);
      return;
    }
    const swing = walking ? step * 2.5 : 0;
    rr(ctx, -10, bodyTop + 3 + swing * 0.3, 4.2, 11, 2.1, sleeve);
    rr(ctx, 5.8, bodyTop + 3 - swing * 0.3, 4.2, 11, 2.1, sleeve);
    ellipse(ctx, -7.9, bodyTop + 14.5 + swing * 0.3, 2.4, 2.4, look.skin);
    ellipse(ctx, 7.9, bodyTop + 14.5 - swing * 0.3, 2.4, 2.4, look.skin);
    if (o.holding === 'mug') {
      rr(ctx, 6, bodyTop + 9, 6, 6.5, 1.5, '#ffffff');
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(12.4, bodyTop + 12, 2, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    }
  };
  if (!front) drawArms();

  // body
  rr(ctx, -8, bodyTop, 16, 16, 6.5, shirt);
  rr(ctx, -8, bodyTop + 10, 16, 6, 3, shade(shirt, -0.06));
  if (front) {
    // collar + provider lanyard tag
    ctx.fillStyle = shade(shirt, 0.35);
    ctx.beginPath(); ctx.moveTo(-3.5, bodyTop + 0.5); ctx.lineTo(0, bodyTop + 4); ctx.lineTo(3.5, bodyTop + 0.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba(PROVIDER_TAG[o.provider] ?? '#c8c3dd', 0.9); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-2.5, bodyTop + 1); ctx.lineTo(1.5, bodyTop + 7); ctx.lineTo(3, bodyTop + 1); ctx.stroke();
    rr(ctx, -0.2, bodyTop + 6.5, 4.6, 5.4, 1.2, PROVIDER_TAG[o.provider] ?? '#c8c3dd');
    rr(ctx, 0.7, bodyTop + 8, 2.8, 1, 0.5, '#ffffff');
  }
  if (front) drawArms();

  // head (tilted when asleep)
  ctx.save();
  ctx.translate(0, headCY);
  if (sleeping) ctx.rotate(0.28);
  ellipse(ctx, 0, 0, 11.5, 11, look.skin);
  // ears
  ellipse(ctx, -11, 1, 2.3, 3, shade(look.skin, -0.06));
  ellipse(ctx, 11, 1, 2.3, 3, shade(look.skin, -0.06));
  if (front) drawFace(ctx, look, o, sleeping, t);
  drawHair(ctx, look, front);
  drawAccessory(ctx, look, front);
  ctx.restore();

  ctx.restore();
}

function drawFace(ctx, look, o, sleeping, t) {
  const fx = 2; // 3/4 view: features shifted toward the facing side
  const blink = !o.reduced && (t % 4.2) > 4.05;
  const eyeY = 1.5;
  ctx.fillStyle = '#3d3550';
  ctx.strokeStyle = '#3d3550';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  if (sleeping || o.eyesClosed || blink) {
    for (const ex of [-4 + fx, 4 + fx]) { ctx.beginPath(); ctx.arc(ex, eyeY, 2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
  } else {
    for (const ex of [-4 + fx, 4 + fx]) {
      ellipse(ctx, ex, eyeY, 1.9, 2.5, '#3d3550');
      ellipse(ctx, ex + 0.6, eyeY - 0.9, 0.7, 0.7, '#ffffff');
    }
  }
  ellipse(ctx, -6.5 + fx, 5, 2.4, 1.4, 'rgba(255,140,160,0.45)');
  ellipse(ctx, 6.5 + fx, 5, 2.4, 1.4, 'rgba(255,140,160,0.45)');
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (sleeping) ctx.arc(fx, 6, 1.2, 0, Math.PI * 2);
  else if (o.worried) ctx.arc(fx, 7.4, 1.8, 1.15 * Math.PI, 1.85 * Math.PI);
  else ctx.arc(fx, 5, 1.9, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

function drawHair(ctx, look, front) {
  const c = look.hair;
  const hi = shade(c, 0.18);
  ctx.fillStyle = c;
  switch (look.hairStyle) {
    case 'bob':
      ctx.beginPath(); ctx.arc(0, -1, 12.6, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      rr(ctx, -12.8, -2, 5, front ? 12 : 13, 2.5, c);
      rr(ctx, 7.8, -2, 5, front ? 12 : 13, 2.5, c);
      if (!front) rr(ctx, -12.6, -6, 25.2, 18, 7, c);
      break;
    case 'bun':
      ctx.beginPath(); ctx.arc(0, -1, 12, Math.PI, Math.PI * 2); ctx.fill();
      ellipse(ctx, 0, -13, 6, 5.5, c);
      if (!front) rr(ctx, -12, -4, 24, 12, 6, c);
      break;
    case 'spiky':
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      for (let i = 0; i <= 6; i++) {
        const a = Math.PI + (i / 6) * Math.PI;
        const r = i % 2 ? 16 : 12;
        ctx.lineTo(Math.cos(a) * r, -1 + Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill();
      if (!front) rr(ctx, -12, -4, 24, 12, 6, c);
      break;
    case 'long':
      ctx.beginPath(); ctx.arc(0, -1, 12.6, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      if (!front) rr(ctx, -12.5, -6, 25, 22, 8, c);
      break;
    case 'curly':
      for (const [x, y, r] of [[-9, -4, 5], [-5, -9, 5.5], [1, -11, 6], [7, -8, 5.5], [10, -3, 4.5], [-11, 1, 3.5], [11, 2, 3.5]]) ellipse(ctx, x, y, r, r, c);
      if (!front) rr(ctx, -12, -6, 24, 15, 7, c);
      break;
    default: // short
      ctx.beginPath(); ctx.arc(0, -1, 12.2, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
      if (front) { ctx.beginPath(); ctx.ellipse(4, -6, 8, 4, -0.3, 0, Math.PI * 2); ctx.fill(); }
      else rr(ctx, -12, -5, 24, 12, 6, c);
  }
  // soft highlight
  ctx.fillStyle = rgba(hi, 0.5);
  ctx.beginPath(); ctx.ellipse(-4, -9, 4.5, 1.8, -0.4, 0, Math.PI * 2); ctx.fill();
}

function drawAccessory(ctx, look, front) {
  switch (look.accessory) {
    case 'glasses':
      if (!front) return;
      ctx.strokeStyle = '#4b4560'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(-2, 1.5, 3.4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(6, 1.5, 3.4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1.4, 1.2); ctx.lineTo(2.6, 1.2); ctx.stroke();
      break;
    case 'headphones':
      ctx.strokeStyle = '#6d6790'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, -1, 13.5, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      rr(ctx, -15, -2, 5, 8, 2.5, '#8d86b5');
      rr(ctx, 10, -2, 5, 8, 2.5, '#8d86b5');
      break;
    case 'beanie': {
      const c = shade(look.shirt, -0.2);
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(0, -3, 12.8, Math.PI, Math.PI * 2); ctx.fill();
      rr(ctx, -13, -5, 26, 4.5, 2, shade(c, 0.15));
      ellipse(ctx, 0, -16.5, 3, 3, shade(c, 0.3));
      break;
    }
    case 'flower':
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ellipse(ctx, -9 + Math.cos(a) * 2.4, -7 + Math.sin(a) * 2.4, 1.9, 1.9, '#ffb3c1');
      }
      ellipse(ctx, -9, -7, 1.3, 1.3, '#ffe066');
      break;
    default:
  }
}

/** Speech bubble with a "?" for sessions that need a human. */
export function drawAskBubble(ctx, x, y, t, reduced) {
  const bob = reduced ? 0 : Math.sin(t * 4) * 1.6;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.shadowColor = 'rgba(80,60,0,0.25)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, -11, -24, 22, 20, 8);
  ctx.fillStyle = '#fff7cc';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath(); ctx.moveTo(-3, -5); ctx.lineTo(0, 1); ctx.lineTo(4, -5); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 2;
  roundRect(ctx, -11, -24, 22, 20, 8); ctx.stroke();
  ctx.fillStyle = '#b07a00';
  ctx.font = '900 14px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, -13.5);
  ctx.restore();
}

/** Floating zZ for sleepers. */
export function drawZzz(ctx, x, y, t, reduced) {
  ctx.save();
  ctx.fillStyle = '#7d74c9';
  ctx.textAlign = 'center';
  for (let i = 0; i < 3; i++) {
    const k = reduced ? i / 3 : ((t * 0.45 + i / 3) % 1);
    ctx.globalAlpha = reduced ? 0.8 : Math.sin(k * Math.PI);
    ctx.font = `800 ${8 + k * 6}px ui-rounded, system-ui, sans-serif`;
    ctx.fillText(i % 2 ? 'z' : 'Z', x + 6 + k * 10, y - k * 18);
  }
  ctx.restore();
}

/** Name tag pill (hover / selection). */
export function drawNameTag(ctx, x, y, text, { accent = '#7d74c9', estimated = false } = {}) {
  ctx.save();
  ctx.font = '700 11px ui-rounded, system-ui, sans-serif';
  const label = text.length > 26 ? text.slice(0, 25) + '…' : text;
  const w = ctx.measureText(label).width + (estimated ? 14 : 0) + 16;
  roundRect(ctx, x - w / 2, y - 20, w, 18, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#3d3550';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x - w / 2 + 8, y - 10.5);
  if (estimated) { ctx.fillStyle = '#9b93c9'; ctx.fillText('~', x + w / 2 - 14, y - 11); }
  ctx.restore();
}
