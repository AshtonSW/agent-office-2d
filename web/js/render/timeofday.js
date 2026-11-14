// Sky and lighting by local time. Pure: pass a Date (or an override name).

export const PHASES = ['day', 'sunset', 'night'];

const SKIES = {
  dawn: { top: '#ffd1dc', bottom: '#fff1c9', tint: '#ffe3d1', tintA: 0.12, glow: 0.25, light: '#fff3c4', lightA: 0.12, bg1: '#ffe9e1', bg2: '#f6e7ff' },
  day: { top: '#9fd8ff', bottom: '#e8f7ff', tint: '#ffffff', tintA: 0, glow: 0.15, light: '#fffbe6', lightA: 0.2, bg1: '#eaf6ff', bg2: '#fff4ec' },
  sunset: { top: '#ff9a8b', bottom: '#ffd59e', tint: '#ffb38a', tintA: 0.16, glow: 0.45, light: '#ffc58f', lightA: 0.22, bg1: '#ffe2d4', bg2: '#f3dcff' },
  night: { top: '#1f2551', bottom: '#4b3f7a', tint: '#3a3f86', tintA: 0.42, glow: 1, light: '#9db4ff', lightA: 0.06, bg1: '#2c2f57', bg2: '#463a6b' },
};

/** Phase name for a local time. dawn uses the soft sunrise palette. */
export function phaseFor(date) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5.5 && h < 7) return 'dawn';
  if (h >= 7 && h < 17) return 'day';
  if (h >= 17 && h < 19.5) return 'sunset';
  return 'night';
}

export function skyFor(phaseOrDate) {
  const phase = typeof phaseOrDate === 'string' ? phaseOrDate : phaseFor(phaseOrDate);
  return { phase, ...(SKIES[phase] ?? SKIES.day) };
}
