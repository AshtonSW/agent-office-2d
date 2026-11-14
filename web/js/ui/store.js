// Tiny persisted preferences (per browser). Storage can be missing or throw.

const KEY = 'agent-office:prefs';

export function loadPrefs() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function savePrefs(p) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode or disabled storage: keep in memory only */
  }
}

/** Filter/search predicate. Pure, tested. */
export function matches(session, { provider = 'all', state = 'all', query = '' }, now = Date.now(), sleepAfter = 30 * 60_000) {
  if (provider !== 'all' && session.provider !== provider) return false;
  if (state !== 'all') {
    const sleeping = session.state === 'idle' && now - (session.lastChangeAt ?? now) >= sleepAfter;
    const s = sleeping ? 'sleeping' : session.state;
    if (state === 'idle' ? !(s === 'idle' || s === 'sleeping') : s !== state) return false;
  }
  const q = query.trim().toLowerCase();
  if (q) {
    const hay = `${session.name ?? ''} ${session.project ?? ''} ${session.cwd ?? ''} ${session.branch ?? ''}`.toLowerCase();
    if (!q.split(/\s+/).every((part) => hay.includes(part))) return false;
  }
  return true;
}

/** Counts shown on the wall board and the header. */
export function countStates(sessions) {
  const c = { present: 0, working: 0, waiting: 0, idle: 0 };
  for (const s of sessions) {
    if (s.gone) continue;
    c.present++;
    if (s.state in c) c[s.state]++;
  }
  return c;
}
