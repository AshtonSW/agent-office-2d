// Codex CLI / Codex Desktop reader.
//   ~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<uuid>.jsonl   (line 1 = session_meta)
//   ~/.codex/session_index.jsonl                                 ({ id, thread_name, updated_at })
// There is no live status file: every state is an estimate from the last records.

import { join } from 'node:path';
import { listDirSafe, readFirstLine, readTailLines, parseJsonLines, statSafe } from '../lib/safe-fs.js';
import { redact, tildify } from '../lib/redact.js';
import { toMs, lastPathSegment, pickString } from '../lib/util.js';
import { analyzeCodexEvents, THRESHOLDS } from '../state.js';

const TAIL_BYTES = 192 * 1024;

// Fields from session_meta that are never kept (account identifiers, bulky text).
export const CODEX_DROPPED_FIELDS = Object.freeze([
  'creator_user_id', 'creator_account_id', 'account_id', 'user_id', 'email',
  'base_instructions', 'runtime_workspace_roots',
]);

/** Keep only the session_meta fields we use. Account ids never survive this. */
export function normalizeCodexMeta(line) {
  if (!line || typeof line !== 'object' || line.type !== 'session_meta') return null;
  const p = line.payload && typeof line.payload === 'object' ? line.payload : {};
  const id = pickString(p.id, p.session_id);
  if (!id) return null;
  let surface = 'cli';
  const src = p.source;
  const originator = typeof p.originator === 'string' ? p.originator : '';
  if (typeof src === 'string' && /vscode|ide/i.test(src)) surface = 'vscode';
  else if (/desktop/i.test(originator)) surface = 'desktop';
  else if (/vscode/i.test(originator)) surface = 'vscode';
  const isSubagent = Boolean(src && typeof src === 'object' && 'subagent' in src) || Boolean(p.parent_thread_id);
  return {
    id,
    cwd: pickString(p.cwd),
    startedAt: toMs(p.timestamp ?? line.timestamp),
    surface,
    parentId: pickString(p.parent_thread_id),
    isSubagent,
    threadSource: pickString(p.thread_source),
    cliVersion: pickString(p.cli_version),
  };
}

/** Parse session_index.jsonl text → Map(id → { name, updatedAt }). Last line wins. */
export function parseSessionIndex(text) {
  const map = new Map();
  if (!text) return map;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const j = JSON.parse(line);
      if (j && typeof j.id === 'string') {
        map.set(j.id, { name: typeof j.thread_name === 'string' ? j.thread_name : null, updatedAt: toMs(j.updated_at) });
      }
    } catch { /* skip broken line */ }
  }
  return map;
}

function pad(n) { return String(n).padStart(2, '0'); }

export class CodexSource {
  constructor({ home, now = () => Date.now(), presenceMs = THRESHOLDS.codexPresenceMs, lookbackDays = 7 } = {}) {
    this.home = home;
    this.root = join(home, '.codex');
    this.sessionsDir = join(this.root, 'sessions');
    this.now = now;
    this.presenceMs = presenceMs;
    this.lookbackDays = lookbackDays;
    this.metaCache = new Map();
    this.cache = new Map();
    this.index = { mtime: -1, map: new Map() };
    this.errors = 0;
  }

  loadIndex() {
    const p = join(this.root, 'session_index.jsonl');
    const st = statSafe(p);
    if (!st) return this.index.map;
    if (st.mtimeMs !== this.index.mtime) {
      // index holds only id/name/time; read up to 2 MiB from the end
      const lines = readTailLines(p, 2 * 1024 * 1024);
      this.index = { mtime: st.mtimeMs, map: parseSessionIndex(lines.join('\n')) };
    }
    return this.index.map;
  }

  /** Rollout files changed within the presence window, newest dirs first. */
  recentFiles() {
    const out = [];
    const now = this.now();
    for (let i = 0; i < this.lookbackDays; i++) {
      const d = new Date(now - i * 86_400_000);
      const dir = join(this.sessionsDir, String(d.getFullYear()), pad(d.getMonth() + 1), pad(d.getDate()));
      for (const f of listDirSafe(dir)) {
        if (!f.isFile() || !/^rollout-.*\.jsonl$/.test(f.name)) continue;
        const p = join(dir, f.name);
        const st = statSafe(p);
        if (st && now - st.mtimeMs <= this.presenceMs) out.push({ path: p, st });
      }
    }
    return out;
  }

  read(path, st) {
    let meta = this.metaCache.get(path);
    if (meta === undefined) {
      const first = readFirstLine(path);
      let parsed = null;
      try { parsed = first ? JSON.parse(first) : null; } catch { parsed = null; }
      meta = normalizeCodexMeta(parsed);
      this.metaCache.set(path, meta);
    }
    if (!meta) return null;
    const key = `${st.size}:${st.mtimeMs}`;
    const hit = this.cache.get(path);
    if (hit && hit.key === key && this.now() - hit.at < 5000) return { meta, a: hit.value };
    const lines = parseJsonLines(readTailLines(path, TAIL_BYTES)).filter((l) => l.type !== 'session_meta');
    const a = analyzeCodexEvents(lines, this.now(), { fileMtimeMs: st.mtimeMs });
    this.cache.set(path, { key, at: this.now(), value: a });
    return { meta, a };
  }

  collect() {
    const index = this.loadIndex();
    const all = [];
    for (const { path, st } of this.recentFiles()) {
      try {
        const r = this.read(path, st);
        if (!r) continue;
        const { meta, a } = r;
        const named = index.get(meta.id)?.name;
        const cwd = meta.cwd || '';
        all.push({
          id: `codex:${meta.id}`,
          provider: 'codex',
          surface: meta.surface,
          name: redact(named || lastPathSegment(cwd) || meta.id.slice(0, 8), 48),
          cwd: tildify(cwd, this.home),
          project: lastPathSegment(cwd) || 'unknown',
          branch: null,
          state: a.state,
          estimated: true,
          reason: a.reason,
          startedAt: meta.startedAt,
          lastChangeAt: a.lastStateAt ?? a.lastAt ?? st.mtimeMs,
          activity: a.activity,
          parentId: meta.parentId ? `codex:${meta.parentId}` : null,
          isSubagent: meta.isSubagent,
          subagents: [],
        });
      } catch {
        this.errors++;
      }
    }
    // attach child threads to a present parent; orphans stay as small standalone characters
    const byId = new Map(all.map((s) => [s.id, s]));
    const top = [];
    for (const s of all) {
      const parent = s.isSubagent && s.parentId ? byId.get(s.parentId) : null;
      if (parent && !parent.isSubagent) {
        if (s.state !== 'idle') parent.subagents.push({ id: s.id, name: s.name, state: s.state, lastChangeAt: s.lastChangeAt });
      } else if (!s.isSubagent || s.state !== 'idle') {
        // idle orphan helper threads (e.g. finished reviews) would only add clutter
        top.push(s);
      }
    }
    return top;
  }
}
