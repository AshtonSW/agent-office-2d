// Stable look-from-id. Same session id → same character, every time, on every machine.

export function fnv1a(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export const SKIN = ['#ffe0cc', '#f6cfae', '#e8b48f', '#c98e66', '#9d6a4a', '#f9d9c2'];
export const HAIR = ['#3b2f2f', '#6b4a3a', '#a86b4c', '#e8c27a', '#2f3b52', '#c96f8b', '#7d6bb3', '#e6e1da', '#4f6d5a'];
export const SHIRT = ['#ffb3c1', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#a0c4ff', '#bdb2ff', '#ffc6ff', '#b8e0d2', '#f1c0e8', '#cfe1b9'];
export const PANTS = ['#5c6b8a', '#6f5f7d', '#4f6a6a', '#7a6a5a', '#56657a'];
export const HAIR_STYLES = ['short', 'bob', 'bun', 'spiky', 'long', 'curly'];
export const ACCESSORIES = ['none', 'none', 'glasses', 'headphones', 'beanie', 'flower', 'none'];

/** Deterministic appearance for a session id. */
export function appearanceFor(id) {
  let h = fnv1a(id);
  const next = (n) => {
    const v = h % n;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    return v;
  };
  return {
    skin: SKIN[next(SKIN.length)],
    hair: HAIR[next(HAIR.length)],
    hairStyle: HAIR_STYLES[next(HAIR_STYLES.length)],
    shirt: SHIRT[next(SHIRT.length)],
    pants: PANTS[next(PANTS.length)],
    accessory: ACCESSORIES[next(ACCESSORIES.length)],
    // small per-character variation in timing so a room never animates in lockstep
    phase: next(1000) / 1000,
    height: 0.94 + next(13) / 100,
  };
}
