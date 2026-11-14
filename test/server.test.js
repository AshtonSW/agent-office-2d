import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { startServer, isAllowedHost, resolveStatic } from '../src/server/server.js';
import { Hub } from '../src/server/hub.js';
import { createDemo } from '../web/js/demo/generator.js';
import { tempHome } from './helpers.js';

function get(port, path, host = `127.0.0.1:${port}`, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { host } }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; if (path === '/api/stream') { res.destroy(); resolve({ status: res.statusCode, headers: res.headers, body }); } });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', (e) => (e.code === 'ECONNRESET' ? null : reject(e)));
    req.end();
  });
}

test('host guard and static path resolution', () => {
  assert.ok(isAllowedHost('127.0.0.1:4777', 4777));
  assert.ok(isAllowedHost('localhost:4777', 4777));
  assert.ok(!isAllowedHost('evil.example:4777', 4777));
  assert.ok(!isAllowedHost(undefined, 4777));
  assert.equal(resolveStatic('/../package.json'), null);
  assert.equal(resolveStatic('/%2e%2e/package.json'), null);
  assert.equal(resolveStatic('/%E0%A4%A'), null);
  assert.ok(resolveStatic('/').endsWith('index.html'));
});

test('server binds loopback, serves snapshot, rejects foreign Host', async () => {
  const srv = await startServer({ port: 0, mode: 'demo', log: null, pollMs: 50 });
  try {
    assert.equal(srv.server.address().address, '127.0.0.1');
    const snap = await get(srv.port, '/api/snapshot');
    assert.equal(snap.status, 200);
    const j = JSON.parse(snap.body);
    assert.equal(j.mode, 'demo');
    assert.ok(j.sessions.length > 0);
    assert.match(snap.headers['content-security-policy'], /default-src 'self'/);
    const bad = await get(srv.port, '/api/snapshot', 'attacker.test');
    assert.equal(bad.status, 421);
    const post = await get(srv.port, '/api/snapshot', undefined, 'POST');
    assert.equal(post.status, 405);
    const trav = await get(srv.port, '/../../etc/passwd');
    assert.equal(trav.status, 404);
    const stream = await get(srv.port, '/api/stream');
    assert.match(stream.body, /event: snapshot/);
  } finally {
    await srv.close();
  }
});

test('live hub with empty home returns no sessions and does not throw', () => {
  const hub = new Hub({ mode: 'live', home: tempHome() });
  const s = hub.snapshot();
  assert.equal(s.mode, 'live');
  assert.deepEqual(s.sessions, []);
  assert.equal(s.sources.claude.available, false);
});

test('hub records state transitions into activity', () => {
  let t = Date.parse('2026-01-01T00:00:00Z');
  const hub = new Hub({ mode: 'demo', now: () => t, demoCount: 5 });
  const first = hub.snapshot();
  const target = first.sessions[0];
  hub.demo.sessions.get(target.id).state = target.state === 'working' ? 'idle' : 'working';
  t += 1000;
  const second = hub.snapshot();
  const s = second.sessions.find((x) => x.id === target.id);
  assert.ok(s.activity.some((a) => a.kind === 'state'));
  assert.ok(second.version > first.version);
});

test('demo generator is deterministic and has all states', () => {
  const a = createDemo({ seed: 3, count: 10, now: 1e12 }).snapshot();
  const b = createDemo({ seed: 3, count: 10, now: 1e12 }).snapshot();
  assert.deepEqual(a, b);
  const states = new Set(a.map((s) => s.state));
  for (const s of ['working', 'waiting', 'idle']) assert.ok(states.has(s), s);
  assert.ok(a.some((s) => s.provider === 'codex') && a.some((s) => s.provider === 'claude'));
  const demo = createDemo({ seed: 1, count: 8, now: 0 });
  let changed = 0;
  for (let t = 0; t < 120_000; t += 1000) if (demo.tick(t)) changed++;
  assert.ok(changed > 5);
});
