// Small pure helpers shared by data sources.

/** Accept ISO strings, epoch seconds, or epoch ms. Returns ms or null. */
export function toMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v < 1e12 ? Math.round(v * 1000) : Math.round(v);
  }
  if (typeof v === 'string') {
    if (/^\d+(\.\d+)?$/.test(v)) return toMs(Number(v));
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

/** Returns true if a process with this pid exists (EPERM counts as alive). */
export function isPidAlive(pid, kill = process.kill.bind(process)) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    kill(n, 0);
    return true;
  } catch (e) {
    return e && e.code === 'EPERM';
  }
}

/** Claude Code project dir name: every non-alphanumeric char becomes '-'. */
export function claudeProjectDirName(cwd) {
  return String(cwd || '').replace(/[^A-Za-z0-9]/g, '-');
}

export function lastPathSegment(p) {
  const parts = String(p || '').split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

export function pickString(...vals) {
  for (const v of vals) if (typeof v === 'string' && v.trim()) return v.trim();
  return null;
}
