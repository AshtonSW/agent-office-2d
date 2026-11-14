// Character behaviour: maps a session state to where a character goes and what it does.
// Pure logic + injected rng, so it is testable without a canvas.

import { findPath } from './pathfind.js';
import { facingFor } from '../engine/iso.js';
import { SPOTS, OUTSIDE, DOOR, seatGeometry, makeGrid } from './layout.js';

export const SLEEP_AFTER_MS = 30 * 60_000;
const WALK_SPEED = 1.9; // tiles per second

/**
 * What the character should be doing for a session.
 * @returns {'desk-work'|'desk-wait'|'wander'|'sleep'|'leave'}
 */
export function intentFor(session, now) {
  if (!session || session.gone) return 'leave';
  if (session.state === 'working') return 'desk-work';
  if (session.state === 'waiting') return 'desk-wait';
  const idleFor = now - (session.lastChangeAt ?? now);
  return idleFor >= SLEEP_AFTER_MS ? 'sleep' : 'wander';
}

/** Shared per-floor bookkeeping so two characters never take the same spot. */
export class SpotBook {
  constructor() { this.taken = new Map(); }
  isFree(spotId, by) { const o = this.taken.get(spotId); return !o || o === by; }
  take(spotId, by) { this.release(by); this.taken.set(spotId, by); }
  release(by) { for (const [k, v] of this.taken) if (v === by) this.taken.delete(k); }
}

export class Agent {
  /**
   * @param {string} id
   * @param {{ floor:number, slot:number, seat:number }} seatRef
   * @param {{ arrive?: boolean, rand?: () => number }} opts
   */
  constructor(id, seatRef, { arrive = false, rand = Math.random } = {}) {
    this.id = id;
    this.rand = rand;
    this.grid = makeGrid();
    this.setSeat(seatRef);
    const start = arrive ? OUTSIDE : this.seat.chair;
    this.pos = { x: start.x + 0.5, y: start.y + 0.5 };
    this.tile = { x: start.x, y: start.y };
    this.path = [];
    this.goal = null;
    this.facing = arrive ? 'SW' : this.seat.facing;
    this.pose = arrive ? 'walk' : 'sit';
    this.intent = null;
    this.lingerUntil = 0;
    this.waveUntil = 0;
    this.done = false; // true when it has left the building
    this.alpha = arrive ? 0 : 1;
    this.walkT = 0;
    this.arriving = arrive;
  }

  setSeat(seatRef) {
    this.seatRef = seatRef;
    this.floor = seatRef.floor;
    this.seat = seatGeometry(seatRef.slot, seatRef.seat);
  }

  /** Called when the seat assignment changed (e.g. project moved). */
  reseat(seatRef, book) {
    const changed = !this.seatRef || seatRef.floor !== this.seatRef.floor || seatRef.slot !== this.seatRef.slot || seatRef.seat !== this.seatRef.seat;
    if (!changed) return;
    const floorChanged = seatRef.floor !== this.floor;
    this.setSeat(seatRef);
    book?.release(this.id);
    if (floorChanged) {
      // different floor: appear at its door
      this.pos = { x: DOOR.x + 0.5, y: DOOR.y + 0.5 };
      this.tile = { ...DOOR };
    }
    this.goal = null;
    this.intent = null;
  }

  /** Decide a goal tile for the current intent. */
  plan(intent, now, book) {
    if (intent === 'leave') {
      book.release(this.id);
      this.waveUntil = now + 1400;
      return { tile: OUTSIDE, facing: 'NE', pose: 'stand', kind: 'exit' };
    }
    if (intent === 'desk-work' || intent === 'desk-wait') {
      book.release(this.id);
      return { tile: this.seat.chair, facing: this.seat.facing, pose: 'sit', kind: 'seat' };
    }
    if (intent === 'sleep') {
      const sofa = SPOTS.find((s) => s.kind === 'sofa' && book.isFree(s.id, this.id));
      if (sofa) {
        book.take(sofa.id, this.id);
        return { tile: sofa, facing: sofa.facing, pose: 'sleep', kind: 'sofa' };
      }
      book.release(this.id);
      return { tile: this.seat.chair, facing: this.seat.facing, pose: 'sleep-desk', kind: 'seat' };
    }
    // wander: a free spot, sometimes back to the desk to "read"
    if (this.rand() < 0.2) {
      book.release(this.id);
      this.lingerUntil = now + 8000 + this.rand() * 10000;
      return { tile: this.seat.chair, facing: this.seat.facing, pose: 'sit', kind: 'seat' };
    }
    const free = SPOTS.filter((s) => book.isFree(s.id, this.id) && (s.kind !== 'sofa' || this.rand() < 0.5));
    const spot = free.length ? free[Math.floor(this.rand() * free.length)] : null;
    this.lingerUntil = now + 7000 + this.rand() * 12000;
    if (!spot) return { tile: this.seat.chair, facing: this.seat.facing, pose: 'sit', kind: 'seat' };
    book.take(spot.id, this.id);
    return { tile: spot, facing: spot.facing, pose: spot.pose === 'sofa' ? 'sofa' : 'stand', kind: spot.kind };
  }

  /**
   * Advance one frame.
   * @param {number} dt seconds
   * @param {object} session current session (or {gone:true})
   * @param {number} now ms
   * @param {SpotBook} book
   * @param {{ reducedMotion?: boolean }} opts
   */
  update(dt, session, now, book, { reducedMotion = false } = {}) {
    const intent = intentFor(session, now);
    const intentChanged = intent !== this.intent;
    const wanderAgain = intent === 'wander' && !this.path.length && now >= this.lingerUntil;
    if (intentChanged || wanderAgain || !this.goal) {
      this.intent = intent;
      this.goal = this.plan(intent, now, book);
      const from = { x: Math.round(this.pos.x - 0.5), y: Math.round(this.pos.y - 0.5) };
      const path = findPath(from, this.goal.tile, this.grid);
      this.path = path ?? [];
      if (!path) this.snapTo(this.goal.tile); // unreachable: never get stuck
      if (reducedMotion && intent !== 'leave') this.snapTo(this.goal.tile);
    }

    // waving before leaving
    if (intent === 'leave' && now < this.waveUntil) {
      this.pose = 'wave';
      return;
    }
    if (intent === 'leave' && reducedMotion) {
      this.done = true;
      return;
    }

    if (this.path.length) {
      const next = this.path[0];
      const tx = next.x + 0.5, ty = next.y + 0.5;
      const dx = tx - this.pos.x, dy = ty - this.pos.y;
      const dist = Math.hypot(dx, dy);
      const step = WALK_SPEED * dt;
      this.facing = facingFor(dx, dy);
      this.pose = 'walk';
      this.walkT += dt;
      if (dist <= step) {
        this.pos = { x: tx, y: ty };
        this.tile = { x: next.x, y: next.y };
        this.path.shift();
      } else {
        this.pos = { x: this.pos.x + (dx / dist) * step, y: this.pos.y + (dy / dist) * step };
      }
    } else if (this.goal) {
      this.pose = this.goal.pose;
      this.facing = this.goal.facing;
      this.arriving = false;
      if (this.goal.kind === 'exit') this.done = true;
    }

    // fade in on arrival, fade out right before the door
    const target = intent === 'leave' && this.path.length <= 1 ? 0 : 1;
    const rate = reducedMotion ? 1 : dt * 2.5;
    this.alpha += Math.max(-rate, Math.min(rate, target - this.alpha));
    if (intent === 'leave' && this.alpha <= 0.01 && this.path.length <= 1) this.done = true;
  }

  snapTo(tile) {
    this.pos = { x: tile.x + 0.5, y: tile.y + 0.5 };
    this.tile = { x: tile.x, y: tile.y };
    this.path = [];
  }
}
