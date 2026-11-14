import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact, maskSecrets, tildify } from '../src/server/lib/redact.js';

test('masks common token shapes', () => {
  const samples = [
    'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123',
    'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    'xoxb-1234567890-abcdefghij',
    'AKIAABCDEFGHIJKLMNOP',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk',
    'Bearer abcdefghijklmnop1234',
    '0123456789abcdef0123456789abcdef0123',
  ];
  for (const s of samples) {
    const out = maskSecrets(`before ${s} after`);
    assert.ok(!out.includes(s), `leaked: ${s} -> ${out}`);
    assert.match(out, /before .*•••• after/);
  }
});

test('keeps key name in key=value secrets', () => {
  assert.equal(maskSecrets('API_KEY=hunter2hunter2'), 'API_KEY=••••');
  assert.equal(maskSecrets('password: "s3cret value"'), 'password: ••••');
});

test('masks emails and home paths', () => {
  const out = maskSecrets('mail someone@example.com in /Users/someone/code');
  assert.ok(!out.includes('example.com'));
  assert.ok(!out.includes('someone/'));
  assert.match(out, /~\/code/);
});

test('redact collapses whitespace and truncates with ellipsis', () => {
  const out = redact('a\n\n b   c ' + 'word '.repeat(60), 20);
  assert.equal(out.length, 20);
  assert.ok(out.startsWith('a b c'));
  assert.ok(out.endsWith('…'));
});

test('redact masks before truncating (no half secret at edge)', () => {
  const secret = 'sk-ant-api03-' + 'q'.repeat(40);
  const out = redact('token ' + secret, 30);
  assert.ok(!/q{5}/.test(out));
});

test('redact tolerates null and non-strings', () => {
  assert.equal(redact(null), '');
  assert.equal(redact(42), '42');
});

test('tildify', () => {
  assert.equal(tildify('/home/u/proj', '/home/u'), '~/proj');
  assert.equal(tildify('', '/home/u'), '');
});
