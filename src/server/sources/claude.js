// Claude Code reader (CLI and VS Code panel share the same files).
// Layout (observed, undocumented — see docs/data-sources.md):
//   ~/.claude/sessions/<pid>.json
//   ~/.claude/projects/<cwd as dashes>/<sessionId>.jsonl
//   ~/.claude/projects/<cwd as dashes>/<sessionId>/subagents/*.jsonl

import { join } from 'node:path';
import { listDirSafe, readJsonSafe, readTailLines, parseJsonLines, statSafe, isForbiddenFile } from '../lib/safe-fs.js';
import { redact, tildify } from '../lib/redact.js';
import { toMs, isPidAlive, claudeProjectDirName, lastPathSegment, pickString } from '../lib/util.js';
import { analyzeClaudeTranscript, resolveClaudeState } from '../state.js';

const TAIL_BYTES = 256 * 1024;

export function surfaceFromEntrypoint(ep) {
  const s = String(ep || '').toLowerCase();
  if (!s) return 'unknown';
  if (s.includes('vscode') || s.includes('ide') || s.includes('cursor') || s.includes('jetbrains')) return 'vscode';
  if (s.includes('desktop')) return 'desktop';
  if (s.includes('cli') || s.includes('terminal') || s.includes('sdk')) return 'cli';
  return 'unknown';
}

/** Keep only fields we understand; everything else is dropped here. */
export function normalizeSessionFile(raw, fileName) {
  if (!raw || typeof raw !== 'object') return null;
  const pidFromName = Number(String(fileName).replace(/\.json$/, ''));
  const pid = Number.isInteger(raw.pid) ? raw.pid : (Number.isInteger(pidFromName) ? pidFromName : null);
  const sessionId = pickString(raw.sessionId, raw.session_id, raw.id);
  if (!sessionId) return null;
  return {
    pid,
    sessionId,
    cwd: pickString(raw.cwd, raw.projectPath, raw.workingDirectory),
    name: pickString(raw.name, raw.title, raw.summary),
    status: pickString(raw.status, raw.state),
    startedAt: toMs(raw.startedAt ?? raw.started_at ?? raw.createdAt),
    updatedAt: toMs(raw.updatedAt ?? raw.updated_at ?? raw.lastActivityAt),
    entrypoint: pickString(raw.entrypoint, raw.kind, raw.client),
  };
}

function findTranscript(projectsDir, cwd, sessionId) {
  if (cwd) {
    const p = join(projectsDir, claudeProjectDirName(cwd), `${sessionId}.jsonl`);
    if (statSafe(p)) return p;
  }
  // fallback: search every project dir (cheap: one stat per dir)
  for (const d of listDirSafe(projectsDir)) {
    if (!d.isDirectory()) continue;
    const p = join(projectsDir, d.name, `${sessionId}.jsonl`);
    if (statSafe(p)) return p;
  }
  return null;
}

/**
 * Reads Claude Code sessions. Caches transcript analysis by (path, size, mtime).
 */
export class ClaudeSource {
  constructor({ home, now = () => Date.now(), pidAlive = isPidAlive } = {}) {
    this.home = home;
    this.root = join(home, '.claude');
    this.sessionsDir = join(this.root, 'sessions');
    this.projectsDir = join(this.root, 'projects');
    this.now = now;
    this.pidAlive = pidAlive;
    this.cache = new Map();
    this.errors = 0;
  }

  analyze(path) {
    const st = statSafe(path);
    if (!st) return null;
    const key = `${st.size}:${st.mtimeMs}`;
    const hit = this.cache.get(path);
    // pending-tool → waiting depends on the clock, so re-run cheap analysis when stale
    if (hit && hit.key === key && this.now() - hit.at < 5000) return hit.value;
    const entries = parseJsonLines(readTailLines(path, TAIL_BYTES));
    const value = { ...analyzeClaudeTranscript(entries, this.now()), mtimeMs: st.mtimeMs };
    this.cache.set(path, { key, at: this.now(), value });
    return value;
  }

  subagents(transcriptPath, parentId) {
    if (!transcriptPath) return [];
    const dir = join(transcriptPath.replace(/\.jsonl$/, ''), 'subagents');
    const out = [];
    for (const d of listDirSafe(dir)) {
      if (!d.isFile() || !d.name.endsWith('.jsonl') || isForbiddenFile(d.name)) continue;
      const p = join(dir, d.name);
      const st = statSafe(p);
      if (!st || this.now() - st.mtimeMs > 10 * 60_000) continue; // only recently active helpers
      const entries = parseJsonLines(readTailLines(p, 64 * 1024)).map((e) => ({ ...e, isSidechain: false }));
      const a = analyzeClaudeTranscript(entries, this.now(), { maxActivity: 6 });
      if (a.state === 'idle') continue;
      const agentId = d.name.replace(/\.jsonl$/, '');
      out.push({
        id: `claude:${parentId}:${agentId}`,
        name: redact(agentId.replace(/^agent-/, 'helper '), 32),
        state: a.state ?? 'working',
        lastChangeAt: a.lastAt ?? st.mtimeMs,
      });
    }
    return out.slice(0, 4);
  }

  collect() {
    const sessions = [];
    for (const d of listDirSafe(this.sessionsDir)) {
      if (!d.isFile() || !d.name.endsWith('.json')) continue;
      if (isForbiddenFile(d.name)) continue;
      try {
        const raw = readJsonSafe(join(this.sessionsDir, d.name), 64 * 1024);
        const s = normalizeSessionFile(raw, d.name);
        if (!s) continue;
        if (s.pid != null && !this.pidAlive(s.pid)) continue; // stale file from a dead process
        const tPath = findTranscript(this.projectsDir, s.cwd, s.sessionId);
        const tr = tPath ? this.analyze(tPath) : null;
        const resolved = resolveClaudeState({ statusField: s.status, transcript: tr });
        const cwd = s.cwd || tr?.cwd || '';
        const lastChangeAt = Math.max(s.updatedAt ?? 0, tr?.lastAt ?? 0, tr?.mtimeMs ?? 0) || s.startedAt || this.now();
        sessions.push({
          id: `claude:${s.sessionId}`,
          provider: 'claude',
          surface: surfaceFromEntrypoint(s.entrypoint || tr?.entrypoint),
          name: redact(s.name || lastPathSegment(cwd) || s.sessionId.slice(0, 8), 48),
          cwd: tildify(cwd, this.home),
          project: lastPathSegment(cwd) || 'unknown',
          branch: tr?.gitBranch ? redact(tr.gitBranch, 40) : null,
          state: resolved.state,
          estimated: resolved.estimated,
          reason: resolved.reason,
          startedAt: s.startedAt,
          lastChangeAt,
          activity: tr?.activity ?? [],
          subagents: this.subagents(tPath, s.sessionId),
        });
      } catch {
        this.errors++; // never let one session break the snapshot
      }
    }
    return sessions;
  }
}
