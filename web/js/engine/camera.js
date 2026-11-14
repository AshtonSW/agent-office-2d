// Camera: pan + zoom between "scene" pixels (iso screen space) and canvas CSS pixels.
// Pure math; no DOM.

export class Camera {
  constructor({ minZoom = 0.35, maxZoom = 3 } = {}) {
    this.x = 0; // scene px at the viewport center
    this.y = 0;
    this.zoom = 1;
    this.minZoom = minZoom;
    this.maxZoom = maxZoom;
    this.viewW = 1;
    this.viewH = 1;
    this.bounds = null; // { minX, maxX, minY, maxY } in scene px
  }

  setViewport(w, h) {
    this.viewW = Math.max(1, w);
    this.viewH = Math.max(1, h);
  }

  /** Scene px → view (CSS) px. */
  toView(sx, sy) {
    return {
      x: (sx - this.x) * this.zoom + this.viewW / 2,
      y: (sy - this.y) * this.zoom + this.viewH / 2,
    };
  }

  /** View (CSS) px → scene px. */
  toScene(vx, vy) {
    return {
      x: (vx - this.viewW / 2) / this.zoom + this.x,
      y: (vy - this.viewH / 2) / this.zoom + this.y,
    };
  }

  clampZoom(z) {
    return Math.min(this.maxZoom, Math.max(this.minZoom, z));
  }

  /** Zoom by factor keeping the scene point under view point (vx, vy) fixed. */
  zoomAt(vx, vy, factor) {
    const before = this.toScene(vx, vy);
    this.zoom = this.clampZoom(this.zoom * factor);
    const after = this.toScene(vx, vy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
    this.clampPan();
  }

  /** Pan by a drag delta in view px. */
  panBy(dvx, dvy) {
    this.x -= dvx / this.zoom;
    this.y -= dvy / this.zoom;
    this.clampPan();
  }

  /** Fit a scene rect into the viewport with padding (px). */
  fit(rect, pad = 24) {
    this.bounds = rect;
    const w = rect.maxX - rect.minX;
    const h = rect.maxY - rect.minY;
    const z = Math.min((this.viewW - pad * 2) / w, (this.viewH - pad * 2) / h);
    this.zoom = this.clampZoom(z);
    this.x = (rect.minX + rect.maxX) / 2;
    this.y = (rect.minY + rect.maxY) / 2;
  }

  /** Keep the room center within the scene bounds so the office can't be lost off-screen. */
  clampPan() {
    if (!this.bounds) return;
    const b = this.bounds;
    this.x = Math.min(b.maxX, Math.max(b.minX, this.x));
    this.y = Math.min(b.maxY, Math.max(b.minY, this.y));
  }
}
