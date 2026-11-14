// Builds a synthetic ~/.claude and ~/.codex tree in a temp dir. No real data.
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tempHome() {
  return mkdtempSync(join(tmpdir(), 'agent-office-test-'));
}

export function writeJsonl(path, rows, { broken = false } = {}) {
  const lines = rows.map((r) => JSON.stringify(r));
  if (broken) lines.splice(1, 0, '{"type": "user", "message": {broken');
  writeFileSync(path, lines.join('\n') + '\n');
}

export function iso(ms) { return new Date(ms).toISOString(); }

export function claudeSession(home, { pid, sessionId, cwd, status, name, entrypoint, transcript = [], mtime }) {
  const sdir = join(home, '.claude', 'sessions');
  mkdirSync(sdir, { recursive: true });
  writeFileSync(join(sdir, `${pid}.json`), JSON.stringify({ pid, sessionId, cwd, status, name, startedAt: 1, updatedAt: 2, someFutureField: { x: 1 } }));
  const pdir = join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
  mkdirSync(pdir, { recursive: true });
  const p = join(pdir, `${sessionId}.jsonl`);
  writeJsonl(p, transcript.map((e) => ({ entrypoint, cwd, sessionId, ...e })));
  if (mtime) utimesSync(p, mtime / 1000, mtime / 1000);
  return p;
}

export function codexRollout(home, date, { id, cwd, lines, parent = null, meta = {}, mtime }) {
  const d = new Date(date);
  const dir = join(home, '.codex', 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
  mkdirSync(dir, { recursive: true });
  const p = join(dir, `rollout-2026-01-01T00-00-00-${id}.jsonl`);
  const first = {
    timestamp: iso(date), ordinal: 0, type: 'session_meta',
    payload: {
      id, session_id: id, cwd, originator: 'codex_cli_rs', cli_version: '0.0.0',
      creator_user_id: 'user-SHOULD-NOT-LEAK', creator_account_id: 'acct-SHOULD-NOT-LEAK',
      base_instructions: { text: 'x'.repeat(100_000) },
      ...(parent ? { parent_thread_id: parent, source: { subagent: { kind: 'review' } } } : { source: 'cli' }),
      ...meta,
    },
  };
  writeJsonl(p, [first, ...lines]);
  if (mtime) utimesSync(p, mtime / 1000, mtime / 1000);
  return p;
}
