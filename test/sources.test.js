import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClaudeSource, normalizeSessionFile, surfaceFromEntrypoint } from '../src/server/sources/claude.js';
import { CodexSource, normalizeCodexMeta, parseSessionIndex } from '../src/server/sources/codex.js';
import { isForbiddenFile, readTailLines, readJsonSafe, readFirstLine } from '../src/server/lib/safe-fs.js';
import { isPidAlive, toMs, claudeProjectDirName } from '../src/server/lib/util.js';
import { tempHome, claudeSession, codexRollout, iso } from './helpers.js';

const NOW = Date.parse('2026-03-10T12:00:00Z');

test('safe-fs refuses credential-like files', () => {
  for (const n of ['abc.key', 'auth.json', 'oauth_tokens.json', 'my-secret.txt', '.env.local', 'credentials.json']) {
    assert.ok(isForbiddenFile(`/x/${n}`), n);
  }
  for (const n of ['123.json', 'rollout-1.jsonl', 'session_index.jsonl']) assert.ok(!isForbiddenFile(n), n);
  const home = tempHome();
  const p = join(home, 'x.key');
  writeFileSync(p, '{"a":1}');
  assert.equal(readJsonSafe(p), null);
  assert.deepEqual(readTailLines(p), []);
});

test('readTailLines drops the partial first line', () => {
  const home = tempHome();
  const p = join(home, 'a.jsonl');
  writeFileSync(p, ['{"n":1}', '{"n":2}', '{"n":3}'].join('\n') + '\n');
  const lines = readTailLines(p, 12);
  assert.ok(lines.every((l) => l.startsWith('{"n"')));
  assert.equal(lines.at(-1), '{"n":3}');
});

test('readFirstLine reads long first lines', () => {
  const home = tempHome();
  const p = join(home, 'b.jsonl');
  writeFileSync(p, JSON.stringify({ big: 'y'.repeat(200_000) }) + '\nsecond\n');
  assert.equal(JSON.parse(readFirstLine(p)).big.length, 200_000);
});

test('util helpers', () => {
  assert.equal(toMs(1700000000), 1700000000000);
  assert.equal(toMs(1700000000000), 1700000000000);
  assert.equal(toMs('2026-01-01T00:00:00Z'), Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(toMs('nope'), null);
  assert.equal(isPidAlive(process.pid), true);
  assert.equal(isPidAlive(-1), false);
  assert.equal(isPidAlive(123, () => { const e = new Error(); e.code = 'EPERM'; throw e; }), true);
  assert.equal(isPidAlive(123, () => { const e = new Error(); e.code = 'ESRCH'; throw e; }), false);
  assert.equal(claudeProjectDirName('/Users/a/my.app'), '-Users-a-my-app');
});

test('normalizeSessionFile keeps known fields only', () => {
  const s = normalizeSessionFile({ pid: 5, sessionId: 'abc', cwd: '/p', name: 'n', status: 'busy', token: 'zzz' }, '5.json');
  assert.deepEqual(Object.keys(s).sort(), ['cwd', 'entrypoint', 'name', 'pid', 'sessionId', 'startedAt', 'status', 'updatedAt']);
  assert.equal(normalizeSessionFile({ pid: 1 }, '1.json'), null);
  assert.equal(normalizeSessionFile(null, 'x'), null);
});

test('surfaceFromEntrypoint', () => {
  assert.equal(surfaceFromEntrypoint('claude-vscode'), 'vscode');
  assert.equal(surfaceFromEntrypoint('cli'), 'cli');
  assert.equal(surfaceFromEntrypoint(''), 'unknown');
});

test('ClaudeSource: live sessions, dead pids skipped, broken files tolerated', () => {
  const home = tempHome();
  claudeSession(home, {
    pid: 111, sessionId: 's-alive', cwd: '/w/alpha', status: 'busy', name: 'Alpha task', entrypoint: 'claude-vscode',
    transcript: [{ type: 'user', timestamp: iso(NOW - 5000), message: { role: 'user', content: 'start' } }],
  });
  claudeSession(home, {
    pid: 222, sessionId: 's-dead', cwd: '/w/beta', status: 'idle', transcript: [],
  });
  // no status field → transcript decides
  claudeSession(home, {
    pid: 333, sessionId: 's-fallback', cwd: '/w/gamma', status: undefined,
    transcript: [
      { type: 'user', timestamp: iso(NOW - 60_000), message: { role: 'user', content: 'go' } },
      { type: 'assistant', timestamp: iso(NOW - 50_000), message: { role: 'assistant', content: [{ type: 'tool_use', id: 'x', name: 'Bash', input: { command: 'rm -rf build' } }] } },
    ],
  });
  const sdir = join(home, '.claude', 'sessions');
  writeFileSync(join(sdir, '444.json'), '{ not json');
  writeFileSync(join(sdir, 'abc.key'), 'SECRET');
  const src = new ClaudeSource({ home, now: () => NOW, pidAlive: (pid) => pid !== 222 });
  const list = src.collect();
  const ids = list.map((s) => s.id).sort();
  assert.deepEqual(ids, ['claude:s-alive', 'claude:s-fallback']);
  const alive = list.find((s) => s.id === 'claude:s-alive');
  assert.equal(alive.state, 'working');
  assert.equal(alive.estimated, false);
  assert.equal(alive.surface, 'vscode');
  assert.equal(alive.project, 'alpha');
  const fb = list.find((s) => s.id === 'claude:s-fallback');
  assert.equal(fb.state, 'waiting');
  assert.equal(fb.estimated, true);
  assert.ok(!JSON.stringify(list).includes('SECRET'));
});

test('ClaudeSource: missing ~/.claude → empty list', () => {
  assert.deepEqual(new ClaudeSource({ home: tempHome() }).collect(), []);
});

test('ClaudeSource: subagent transcripts become small helpers', () => {
  const home = tempHome();
  const p = claudeSession(home, {
    pid: 9, sessionId: 's-main', cwd: '/w/delta', status: 'busy',
    transcript: [{ type: 'user', timestamp: iso(NOW - 1000), message: { role: 'user', content: 'x' } }],
  });
  const sub = join(p.replace(/\.jsonl$/, ''), 'subagents');
  mkdirSync(sub, { recursive: true });
  writeFileSync(join(sub, 'agent-a1.jsonl'), JSON.stringify({ type: 'user', timestamp: iso(NOW - 500), message: { role: 'user', content: 'sub task' } }) + '\n');
  const src = new ClaudeSource({ home, now: () => Date.now(), pidAlive: () => true });
  const [s] = src.collect();
  assert.equal(s.subagents.length, 1);
  assert.equal(s.subagents[0].state, 'working');
});

test('normalizeCodexMeta drops account ids and detects subagents', () => {
  const m = normalizeCodexMeta({ type: 'session_meta', timestamp: iso(NOW), payload: { id: 'c1', cwd: '/w', creator_user_id: 'u', creator_account_id: 'a', source: { subagent: {} }, parent_thread_id: 'p1', originator: 'Codex Desktop' } });
  assert.equal(m.isSubagent, true);
  assert.equal(m.parentId, 'p1');
  assert.equal(m.surface, 'desktop');
  assert.ok(!JSON.stringify(m).includes('creator'));
  assert.equal(normalizeCodexMeta({ type: 'event_msg' }), null);
  assert.equal(normalizeCodexMeta(null), null);
});

test('parseSessionIndex: last wins, broken lines skipped', () => {
  const m = parseSessionIndex(['{"id":"a","thread_name":"one"}', '{oops', '{"id":"a","thread_name":"two"}'].join('\n'));
  assert.equal(m.get('a').name, 'two');
});

test('CodexSource: presence window, names, child threads, no account ids', () => {
  const home = tempHome();
  const start = NOW - 10 * 60_000;
  codexRollout(home, start, {
    id: 'parent-1', cwd: '/w/omega',
    lines: [{ timestamp: iso(NOW - 30_000), ordinal: 1, type: 'event_msg', payload: { type: 'task_started' } }],
    mtime: NOW - 30_000,
  });
  codexRollout(home, start, {
    id: 'child-1', cwd: '/w/omega', parent: 'parent-1',
    lines: [{ timestamp: iso(NOW - 20_000), ordinal: 1, type: 'event_msg', payload: { type: 'task_started' } }],
    mtime: NOW - 20_000,
  });
  codexRollout(home, start, {
    id: 'old-1', cwd: '/w/old',
    lines: [{ timestamp: iso(NOW - 5 * 3600_000), ordinal: 1, type: 'event_msg', payload: { type: 'task_complete' } }],
    mtime: NOW - 5 * 3600_000,
  });
  const p = codexRollout(home, start, { id: 'broken-1', cwd: '/w/b', lines: [], mtime: NOW - 1000 });
  writeFileSync(p, '{broken first line\n{"type":"event_msg"}\n');
  writeFileSync(join(home, '.codex', 'session_index.jsonl'), JSON.stringify({ id: 'parent-1', thread_name: 'Tidy the logs', updated_at: iso(NOW) }) + '\n');
  writeFileSync(join(home, '.codex', 'auth.json'), '{"tokens":"NEVER"}');

  const src = new CodexSource({ home, now: () => NOW });
  const list = src.collect();
  assert.equal(list.length, 1);
  const [s] = list;
  assert.equal(s.id, 'codex:parent-1');
  assert.equal(s.name, 'Tidy the logs');
  assert.equal(s.state, 'working');
  assert.equal(s.estimated, true);
  assert.equal(s.subagents.length, 1);
  const json = JSON.stringify(list);
  assert.ok(!json.includes('SHOULD-NOT-LEAK'));
  assert.ok(!json.includes('NEVER'));
});
