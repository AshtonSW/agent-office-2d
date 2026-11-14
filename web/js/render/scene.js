// Assembles one frame: room shell → depth-sorted furniture & characters → lighting → overlays.
import { toScreen, depthKey, sortByDepth } from '../engine/iso.js';
import { drawFloor, drawWalls, drawStatusBoard, drawPodPlates, drawPodLabel, sceneBounds } from './office.js';
import { staticDrawables, podDrawables, SEAT_Z } from './furniture.js';
import { drawCharacter, drawAskBubble, drawZzz, drawNameTag, CHAR_H, CHAR_SCALE } from './character.js';
import { glow, shadow } from './shapes.js';
import { rgba } from './color.js';
import { DOOR, FLOOR_W, FLOOR_H } from '../sim/layout.js';

const SOFA_DEPTH = { 5: depthKey(0, 5, 1, 2), 6: depthKey(0, 5, 1, 2), 8: depthKey(0, 8, 1, 2), 9: depthKey(0, 8, 1, 2) };
const SOFA_SEAT_Z = 19;

/** Where (scene px) and at which depth a character is drawn. */
export function placeAgent(agent) {
  const { pos, pose, seat } = agent;
  const onChair = agent.tile.x === seat.chair.x && agent.tile.y === seat.chair.y && !agent.path.length;
  if ((pose === 'sit' || pose === 'sleep-desk') && onChair) {
    // nudge toward the backrest so the sitter reads as sitting *in* the chair
    const back = seat.side === 'A' ? -0.08 : 0.08;
    const p = toScreen(pos.x + back, pos.y, SEAT_Z - 10 * CHAR_SCALE + 1);
    return { x: p.x, y: p.y, depth: depthKey(seat.chair.x, seat.chair.y, 1, 1) - 0.3, seated: true };
  }
  if ((pose === 'sleep' || pose === 'sofa') && SOFA_DEPTH[agent.tile.y] != null && agent.tile.x === 0 && !agent.path.length) {
    const p = toScreen(pos.x + 0.02, pos.y, SOFA_SEAT_Z - 10 * CHAR_SCALE + 1);
    return { x: p.x, y: p.y, depth: SOFA_DEPTH[agent.tile.y] + 0.1, seated: true };
  }
  const p = toScreen(pos.x, pos.y, 0);
  return { x: p.x, y: p.y, depth: pos.x + pos.y + 0.5, seated: false };
}

export function screenStateFor(agent, session) {
  if (!agent || !session || session.gone) return 'off';
  if (session.state === 'waiting') return 'waiting';
  if (session.state === 'working') return 'working';
  return agent.intent === 'sleep' ? 'off' : 'idle';
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} w world view: { floor, pods, agents:[{agent, session, look, dim}], sky, t, reduced,
 *                  selectedId, hoverId, counts, labels, floorLabel, accentFor }
 * @returns {Array} hit items (scene-space shapes)
 */
export function renderScene(ctx, w) {
  const frame = { t: w.t, reduced: w.reduced, sky: w.sky, coffeeBusy: false };
  drawFloor(ctx, w.sky);
  drawPodPlates(ctx, w.pods, w.accentFor);
  drawWalls(ctx, w.sky, w.t);
  drawStatusBoard(ctx, w.counts, w.labels, w.floorLabel);

  const byId = new Map(w.agents.map((a) => [a.agent.id, a]));
  frame.coffeeBusy = w.agents.some(({ agent }) => agent.goal?.kind === 'coffee' && !agent.path.length);

  const drawables = [...staticDrawables()];
  const pods = podDrawables(w.pods, (id) => {
    const a = byId.get(id);
    return a ? screenStateFor(a.agent, a.session) : 'off';
  }, w.accentFor, frame);
  drawables.push(...pods);

  const hits = [];
  const overlays = [];

  for (const entry of w.agents) {
    const { agent, session, look, dim } = entry;
    if (agent.alpha <= 0.01) continue;
    const place = placeAgent(agent);
    const alpha = agent.alpha * (dim ? 0.22 : 1);
    const state = session?.state;
    const pose = agent.pose;
    const selected = w.selectedId === agent.id;
    const hovered = w.hoverId === agent.id;
    const outsideDoor = agent.pos.y < 0.55;
    drawables.push({
      depth: place.depth,
      draw(c) {
        c.save();
        if (outsideDoor) clipDoorway(c);
        if (selected || hovered) {
          const base = place.seated ? toScreen(agent.pos.x, agent.pos.y, 0) : place;
          c.save();
          c.globalAlpha = selected ? 0.9 : 0.5;
          c.strokeStyle = '#8b7cf6'; c.lineWidth = 2.5;
          c.beginPath(); c.ellipse(base.x, base.y, 17, 8.5, 0, 0, Math.PI * 2); c.stroke();
          c.restore();
        }
        c.globalAlpha = alpha;
        drawCharacter(c, place.x, place.y, look, {
          pose,
          facing: agent.facing,
          t: w.t,
          walkT: agent.walkT,
          provider: session?.provider,
          typing: state === 'working' && pose === 'sit',
          worried: state === 'waiting',
          holding: agent.goal?.kind === 'coffee' && !agent.path.length ? 'mug' : null,
          reduced: w.reduced,
          alpha: 1,
        });
        for (const [i, sub] of (entry.helpers ?? []).entries()) {
          const side = agent.seat.side === 'A' ? -1 : 1;
          const hx = agent.seat.chair.x + 0.5 + side * 0.62;
          const hy = agent.seat.chair.y + 0.5 - 0.22 + i * 0.36;
          const hp = toScreen(hx, hy, 0);
          shadow(c, hx, hy, 0.18, 0.15);
          drawCharacter(c, hp.x, hp.y, sub.look, {
            pose: 'stand', facing: side < 0 ? 'SE' : 'SW', t: w.t, walkT: 0, scale: 0.6,
            provider: session?.provider, reduced: w.reduced,
          });
        }
        c.restore();
      },
    });

    const head = { x: place.x, y: place.y - CHAR_H * CHAR_SCALE * look.height - 2 };
    hits.push({
      id: agent.id,
      depth: place.depth,
      hit: { kind: 'rect', x: place.x - 18, y: head.y - 2, w: 36, h: place.y - head.y + 6 },
    });
    if (dim) continue;
    if (state === 'waiting' && !session.gone) overlays.push((c) => drawAskBubble(c, head.x + 8, head.y, w.t + look.phase, w.reduced));
    if (agent.intent === 'sleep' && (pose === 'sleep' || pose === 'sleep-desk')) overlays.push((c) => drawZzz(c, head.x, head.y + 6, w.t + look.phase * 3, w.reduced));
    if (selected || hovered) overlays.push((c) => drawNameTag(c, head.x, head.y - (state === 'waiting' ? 22 : 0), session?.name ?? '', { estimated: session?.estimated }));
  }

  for (const d of sortByDepth(drawables)) d.draw(ctx, frame);

  // lighting: tint the whole room, then add light sources back
  if (w.sky.tintA > 0) {
    const b = sceneBounds();
    ctx.save();
    // source-atop: tint only pixels that already exist (no tinted rectangle around the room)
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = rgba(w.sky.tint, w.sky.tintA);
    ctx.fillRect(b.minX - 50, b.minY - 50, b.maxX - b.minX + 100, b.maxY - b.minY + 100);
    ctx.restore();
  }
  if (w.sky.glow > 0.2) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of pods) {
      if (!d.screen || d.screen.state === 'off') continue;
      const p = toScreen(d.screen.x, d.screen.y, d.screen.z);
      const col = d.screen.state === 'waiting' ? '#ffcf40' : d.screen.state === 'working' ? '#7fd3ff' : '#8aa0e0';
      glow(ctx, p.x, p.y, d.screen.state === 'idle' ? 22 : 32, col, (d.screen.state === 'idle' ? 0.08 : d.screen.state === 'waiting' ? 0.26 : 0.16) * w.sky.glow);
    }
    const lamp = toScreen(0.45, 7.5, 46);
    glow(ctx, lamp.x, lamp.y, 70, '#ffcf8a', 0.3 * w.sky.glow);
    const door = toScreen(DOOR.x + 0.5, 0.2, 40);
    glow(ctx, door.x, door.y, 50, '#ffe6b0', 0.18 * w.sky.glow);
    ctx.restore();
  }

  for (const pod of w.pods) drawPodLabel(ctx, pod, w.accentFor(pod.project));
  for (const o of overlays) o(ctx);
  return hits;
}

/** Characters stepping through the door are clipped to the doorway + room floor. */
function clipDoorway(ctx) {
  const P = toScreen;
  ctx.beginPath();
  const pts = [P(DOOR.x + 0.08, 0, 84), P(DOOR.x + 0.92, 0, 84), P(DOOR.x + 0.92, 0, 0), P(FLOOR_W, 0, 0), P(FLOOR_W, FLOOR_H, 0), P(0, FLOOR_H, 0), P(0, 0, 0), P(DOOR.x + 0.08, 0, 0)];
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();
}
