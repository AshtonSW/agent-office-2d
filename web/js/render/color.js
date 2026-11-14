// Tiny color helpers (hex in, CSS out).

export function hexToRgb(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function toHex({ r, g, b }) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** amt in [-1, 1]: negative darkens toward a cool shadow, positive lightens. */
export function shade(hex, amt) {
  const c = hexToRgb(hex);
  if (amt >= 0) return toHex({ r: c.r + (255 - c.r) * amt, g: c.g + (255 - c.g) * amt, b: c.b + (255 - c.b) * amt });
  const k = 1 + amt;
  // shadows lean slightly violet for a soft pastel look
  return toHex({ r: c.r * k + 12 * -amt, g: c.g * k + 6 * -amt, b: c.b * k + 30 * -amt });
}

export function mix(a, b, t) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return toHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}

export function rgba(hex, a) {
  const c = hexToRgb(hex);
  return `rgba(${c.r},${c.g},${c.b},${a})`;
}

/** Top / left / right face colors for a box of base color. */
export function faces(base) {
  return { top: base, left: shade(base, -0.1), right: shade(base, -0.2) };
}
