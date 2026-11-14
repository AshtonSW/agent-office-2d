import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapStatusField, analyzeClaudeTranscript, resolveClaudeState, analyzeCodexEvents, describeTool, THRESHOLDS } from '../src/server/state.js';

const T0 = Date.parse('2026-01-01T10:00:00Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();

const user = (s, text) => ({ type: 'user', timestamp: at(s), message: { role: 'user', content: text } });
const toolResult = (s, id) => ({ type: 'user', timestamp: at(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
const asstText = (s, text, stop = 'end_turn') => ({ type: 'assistant', timestamp: at(s), message: { role: 'assistant', stop_reason: stop, content: [{ type: 'text', text }] } });
const asstTool = (s, id, name, input = {}) => ({ type: 'assistant', timestamp: at(s), message: { role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] } });

test('mapStatusField by keyword', () => {
  assert.equal(mapStatusField('waiting_for_permission'), 'waiting');
  assert.equal(mapStatusField('needs_input'), 'waiting');
  assert.equal(mapStatusField('busy'), 'working');
  assert.equal(mapStatusField('running'), 'working');
  assert.equal(mapStatusField('idle'), 'idle');
  assert.equal(mapStatusField('???'), null);
  assert.equal(mapStatusField(undefined), null);
  assert.equal(mapStatusField(5), null);
});

test('user prompt last → working', () => {
  const r = analyzeClaudeTranscript([user(0, 'do it')], T0 + 5000);
  assert.equal(r.state, 'working');
  assert.equal(r.activity.at(-1).kind, 'user');
});

test('assistant end_turn → idle', () => {
  const r = analyzeClaudeTranscript([user(0, 'hi'), asstText(2, 'done')], T0 + 5000);
  assert.equal(r.state, 'idle');
});

test('fresh pending tool → working, old pending tool → waiting', () => {
  const entries = [user(0, 'run'), asstTool(1, 't1', 'Bash', { command: 'npm test' })];
  assert.equal(analyzeClaudeTranscript(entries, T0 + 3000).state, 'working');
  const late = analyzeClaudeTranscript(entries, T0 + 1000 + THRESHOLDS.pendingToolWaitMs + 1);
  assert.equal(late.state, 'waiting');
});

test('tool result clears pending → working (model continues)', () => {
  const entries = [user(0, 'run'), asstTool(1, 't1', 'Read'), toolResult(2, 't1')];
  assert.equal(analyzeClaudeTranscript(entries, T0 + 999_000).state, 'working');
});

test('AskUserQuestion pending → waiting immediately', () => {
  const entries = [user(0, 'plan'), asstTool(1, 'q1', 'AskUserQuestion', {})];
  const r = analyzeClaudeTranscript(entries, T0 + 1500);
  assert.equal(r.state, 'waiting');
  assert.match(r.reason, /asking/);
});

test('interrupt → idle', () => {
  const entries = [user(0, 'go'), asstTool(1, 't1', 'Bash'), user(2, '[Request interrupted by user for tool use]')];
  assert.equal(analyzeClaudeTranscript(entries, T0 + 60_000).state, 'idle');
});

test('sidechain entries do not drive main state', () => {
  const side = { ...user(5, 'helper prompt'), isSidechain: true };
  const r = analyzeClaudeTranscript([user(0, 'hi'), asstText(2, 'done'), side], T0 + 6000);
  assert.equal(r.state, 'idle');
});

test('meta/command text is not shown as user prose', () => {
  const r = analyzeClaudeTranscript([user(0, '<command-name>/clear</command-name>'), asstText(1, 'ok')], T0 + 2000);
  assert.ok(!r.activity.some((a) => a.kind === 'user'));
});

test('activity text is redacted', () => {
  const r = analyzeClaudeTranscript([user(0, 'use key sk-ant-api03-abcdefghijklmnopqrstuvwxyz')], T0 + 1);
  assert.ok(!r.activity[0].text.includes('abcdefghijklmnop'));
});

test('garbage entries are ignored', () => {
  const r = analyzeClaudeTranscript([null, 5, 'x', { type: 'summary' }, { type: 'assistant', message: null }], T0);
  assert.ok(r.state === 'idle' || r.state === null || r.state === 'working');
});

test('empty transcript → null state', () => {
  assert.equal(analyzeClaudeTranscript([], T0).state, null);
});

test('resolveClaudeState: field wins, transcript is fallback (estimated)', () => {
  assert.deepEqual(resolveClaudeState({ statusField: 'idle', transcript: { state: 'working', reason: 'x' } }).state, 'idle');
  const fb = resolveClaudeState({ statusField: null, transcript: { state: 'waiting', reason: 'tool pending' } });
  assert.equal(fb.state, 'waiting');
  assert.equal(fb.estimated, true);
  const ask = resolveClaudeState({ statusField: 'busy', transcript: { state: 'waiting', reason: 'asking: AskUserQuestion' } });
  assert.equal(ask.state, 'waiting');
  assert.equal(resolveClaudeState({}).state, 'idle');
});

test('describeTool shortens paths', () => {
  assert.equal(describeTool('Read', { file_path: '/a/b/c/d.js' }), 'Read · c/d.js');
  assert.equal(describeTool('Bash', { command: 'ls' }), 'Bash · ls');
  assert.equal(describeTool('Foo', null), 'Foo');
});

// ---- Codex
const ev = (s, type, extra = {}) => ({ timestamp: at(s), type: 'event_msg', payload: { type, ...extra } });
const item = (s, payload) => ({ timestamp: at(s), type: 'response_item', payload });

test('codex task lifecycle', () => {
  assert.equal(analyzeCodexEvents([ev(0, 'task_started')], T0 + 1000).state, 'working');
  assert.equal(analyzeCodexEvents([ev(0, 'task_started'), ev(5, 'task_complete')], T0 + 6000).state, 'idle');
  assert.equal(analyzeCodexEvents([ev(0, 'task_started'), ev(5, 'turn_aborted')], T0 + 6000).state, 'idle');
});

test('codex approval request → waiting; always estimated', () => {
  const r = analyzeCodexEvents([ev(0, 'task_started'), ev(2, 'exec_approval_request')], T0 + 3000);
  assert.equal(r.state, 'waiting');
  assert.equal(r.estimated, true);
});

test('codex stale working degrades to idle', () => {
  const r = analyzeCodexEvents([ev(0, 'task_started')], T0 + THRESHOLDS.codexStaleWorkingMs + 5000);
  assert.equal(r.state, 'idle');
  assert.match(r.reason, /stale/);
});

test('codex activity: messages and tools, deduped, meta skipped', () => {
  const lines = [
    ev(0, 'task_started'),
    item(1, { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>x</environment_context>' }] }),
    item(2, { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'fix the bug' }] }),
    ev(2, 'user_message', { message: 'fix the bug' }),
    item(3, { type: 'function_call', name: 'shell', arguments: '{"cmd":"ls"}' }),
    item(4, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'done' }] }),
    ev(5, 'task_complete'),
  ];
  const r = analyzeCodexEvents(lines, T0 + 6000);
  const kinds = r.activity.map((a) => `${a.kind}:${a.text}`);
  assert.deepEqual(kinds, ['user:fix the bug', 'tool:shell', 'assistant:done', 'system:task complete']);
});

test('codex ignores unknown and malformed lines', () => {
  const r = analyzeCodexEvents([null, {}, { type: 'world_state', payload: 3 }, ev(0, 'brand_new_event')], T0);
  assert.equal(r.state, 'idle');
});
