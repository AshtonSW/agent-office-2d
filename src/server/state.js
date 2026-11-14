// Pure state rules. No fs, no clock: callers pass `now`.
//
// Session states shown in the office:
//   working  – the agent is producing output or running tools
//   waiting  – a human is needed (permission prompt, question, plan approval)
//   idle     – turn finished; the session is open but nobody is talking to it
// "sleeping" (idle for 30+ min) and "arriving"/"leaving" are derived in the UI.

import { redact } from './lib/redact.js';
import { toMs } from './lib/util.js';

export const STATES = Object.freeze(['working', 'waiting', 'idle']);

export const THRESHOLDS = Object.freeze({
  // A tool call with no result for this long is probably blocked on a permission prompt.
  pendingToolWaitMs: 20_000,
  // Codex: "working" with no new record for this long degrades to idle.
  codexStaleWorkingMs: 10 * 60_000,
  // Codex: a thread is shown if its file changed within this window.
  codexPresenceMs: 2 * 60 * 60_000,
  sleepAfterMs: 30 * 60_000,
});

// Tools that always mean "the agent is asking the human something".
const INTERACTIVE_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode', 'request_user_input']);

/** Map a free-form status string from a sessions/<pid>.json file to a state, or null. */
export function mapStatusField(status) {
  if (typeof status !== 'string' || !status.trim()) return null;
  const s = status.toLowerCase();
  if (/(wait|permission|approv|input|ask|prompt|blocked)/.test(s)) return 'waiting';
  if (/(busy|run|work|think|tool|stream|generat|active|process)/.test(s)) return 'working';
  if (/(idle|ready|done|complete|finish|stopp)/.test(s)) return 'idle';
  return null;
}

function contentItems(message) {
  const c = message?.content;
  if (Array.isArray(c)) return c.filter((x) => x && typeof x === 'object');
  if (typeof c === 'string') return [{ type: 'text', text: c }];
  return [];
}

function isMeta(text) {
  // command wrappers, system reminders, local-command output: not user prose
  return /^\s*<[a-z_-]+[>\s]/i.test(text) || /^\s*Caveat:/.test(text);
}

const INTERRUPT = /\[Request interrupted by user/;

/**
 * Turn Claude Code transcript entries (already JSON-parsed, oldest first) into
 * a compact activity list and a transcript-derived state.
 * Sidechain (sub-agent) entries are excluded from the main state.
 */
export function analyzeClaudeTranscript(entries, now, { maxActivity = 14 } = {}) {
  const activity = [];
  const pending = new Map(); // tool_use id -> { name, t }
  let lastMain = null; // { kind, t, stop }
  let lastAt = null;
  let entrypoint = null;
  let cwd = null;
  let gitBranch = null;

  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const t = toMs(e.timestamp);
    if (typeof e.entrypoint === 'string') entrypoint = e.entrypoint;
    if (typeof e.cwd === 'string') cwd = e.cwd;
    if (typeof e.gitBranch === 'string') gitBranch = e.gitBranch;
    if (e.type !== 'user' && e.type !== 'assistant') continue;
    if (e.isSidechain === true) continue;
    if (t != null) lastAt = Math.max(lastAt ?? 0, t);
    const items = contentItems(e.message);

    if (e.type === 'user') {
      let sawPrompt = false;
      for (const it of items) {
        if (it.type === 'tool_result') {
          pending.delete(it.tool_use_id);
        } else if (it.type === 'text' && typeof it.text === 'string') {
          if (INTERRUPT.test(it.text)) {
            pending.clear();
            lastMain = { kind: 'interrupted', t };
            activity.push({ t, kind: 'system', text: 'interrupted' });
          } else if (!isMeta(it.text) && !e.isMeta) {
            sawPrompt = true;
            activity.push({ t, kind: 'user', text: redact(it.text) });
          }
        }
      }
      if (lastMain?.kind !== 'interrupted' || sawPrompt) lastMain = { kind: 'user', t };
      if (sawPrompt) pending.clear();
      continue;
    }

    // assistant
    const stop = e.message?.stop_reason ?? null;
    let hadTool = false;
    for (const it of items) {
      if (it.type === 'tool_use') {
        hadTool = true;
        const name = typeof it.name === 'string' ? it.name : 'tool';
        if (it.id) pending.set(it.id, { name, t });
        activity.push({ t, kind: 'tool', text: redact(describeTool(name, it.input), 100) });
      } else if (it.type === 'text' && typeof it.text === 'string' && it.text.trim()) {
        activity.push({ t, kind: 'assistant', text: redact(it.text) });
      }
    }
    lastMain = { kind: hadTool ? 'assistant_tool' : 'assistant', t, stop };
  }

  let state = null;
  let reason = 'no transcript';
  if (lastMain) {
    const pendingList = [...pending.values()];
    const interactive = pendingList.find((p) => INTERACTIVE_TOOLS.has(p.name));
    if (interactive) {
      state = 'waiting';
      reason = `asking: ${interactive.name}`;
    } else if (pendingList.length) {
      const oldest = Math.min(...pendingList.map((p) => p.t ?? now));
      if (now - oldest >= THRESHOLDS.pendingToolWaitMs) {
        state = 'waiting';
        reason = 'tool pending (likely permission prompt)';
      } else {
        state = 'working';
        reason = 'running tool';
      }
    } else if (lastMain.kind === 'user') {
      state = 'working';
      reason = 'thinking';
    } else if (lastMain.kind === 'interrupted') {
      state = 'idle';
      reason = 'interrupted';
    } else if (lastMain.kind === 'assistant') {
      state = lastMain.stop && lastMain.stop !== 'end_turn' && lastMain.stop !== 'stop_sequence' ? 'working' : 'idle';
      reason = state === 'idle' ? 'turn finished' : 'streaming';
    } else {
      state = 'working';
      reason = 'tool results pending';
    }
  }

  return {
    state,
    reason,
    lastAt,
    entrypoint,
    cwd,
    gitBranch,
    activity: activity.slice(-maxActivity),
  };
}

/** Short, safe description of a tool call: name + the most telling argument. */
export function describeTool(name, input) {
  if (!input || typeof input !== 'object') return name;
  const key = ['file_path', 'path', 'pattern', 'command', 'url', 'query', 'description', 'subject']
    .find((k) => typeof input[k] === 'string' && input[k].trim());
  if (!key) return name;
  let v = input[key];
  if (key === 'file_path' || key === 'path') v = v.split(/[\\/]/).slice(-2).join('/');
  return `${name} · ${v}`;
}

/**
 * Final Claude state: an explicit status field wins; transcript is the fallback.
 * Returns { state, estimated, reason }.
 */
export function resolveClaudeState({ statusField, transcript }) {
  const fromField = mapStatusField(statusField);
  if (fromField) {
    // The status file may say "busy" while a permission prompt is open; trust a
    // transcript-detected interactive question over a generic busy status.
    if (fromField === 'working' && transcript?.state === 'waiting' && /^asking/.test(transcript.reason)) {
      return { state: 'waiting', estimated: false, reason: transcript.reason };
    }
    return { state: fromField, estimated: false, reason: `status: ${String(statusField).slice(0, 24)}` };
  }
  if (transcript?.state) return { state: transcript.state, estimated: true, reason: transcript.reason };
  return { state: 'idle', estimated: true, reason: 'no signal' };
}

// ---------------------------------------------------------------- Codex

const CODEX_WAIT = /(approval_request|request_user_input|elicitation|user_input_request)/;

/**
 * Codex rollout lines (parsed, oldest first, excluding or including session_meta).
 * Codex has no live status file, so the result is always an estimate.
 */
export function analyzeCodexEvents(lines, now, { fileMtimeMs = null, maxActivity = 14 } = {}) {
  const activity = [];
  let state = null;
  let reason = 'no events';
  let lastAt = null;
  let lastStateAt = null;

  for (const l of lines) {
    if (!l || typeof l !== 'object') continue;
    const t = toMs(l.timestamp);
    if (t != null) lastAt = Math.max(lastAt ?? 0, t);
    const p = l.payload && typeof l.payload === 'object' ? l.payload : {};
    const pt = typeof p.type === 'string' ? p.type : '';

    if (l.type === 'event_msg') {
      if (pt === 'task_started') {
        state = 'working'; reason = 'task started'; lastStateAt = t;
      } else if (pt === 'task_complete') {
        state = 'idle'; reason = 'task complete'; lastStateAt = t;
        activity.push({ t, kind: 'system', text: 'task complete' });
      } else if (pt === 'turn_aborted') {
        state = 'idle'; reason = 'turn aborted'; lastStateAt = t;
        activity.push({ t, kind: 'system', text: 'interrupted' });
      } else if (CODEX_WAIT.test(pt)) {
        state = 'waiting'; reason = pt; lastStateAt = t;
        activity.push({ t, kind: 'system', text: 'needs approval' });
      } else if (pt === 'user_message' && typeof p.message === 'string') {
        if (!isMeta(p.message)) activity.push({ t, kind: 'user', text: redact(p.message) });
      } else if (pt === 'agent_message' && typeof p.message === 'string') {
        activity.push({ t, kind: 'assistant', text: redact(p.message) });
      } else if (state === 'waiting' && /(exec_command_begin|patch_apply_begin|item_completed)/.test(pt)) {
        state = 'working'; reason = 'resumed'; lastStateAt = t;
      }
      continue;
    }

    if (l.type === 'response_item') {
      if (pt === 'message' && Array.isArray(p.content)) {
        const text = p.content.map((c) => (c && typeof c.text === 'string' ? c.text : '')).join(' ').trim();
        if (!text || isMeta(text)) continue;
        if (p.role === 'user') activity.push({ t, kind: 'user', text: redact(text) });
        else if (p.role === 'assistant') activity.push({ t, kind: 'assistant', text: redact(text) });
      } else if (pt === 'function_call' || pt === 'custom_tool_call' || pt === 'local_shell_call') {
        const name = typeof p.name === 'string' ? p.name : 'tool';
        activity.push({ t, kind: 'tool', text: redact(name, 60) });
        if (state !== 'waiting') { state = 'working'; reason = 'tool call'; lastStateAt = t; }
      }
    }
  }

  const lastWrite = Math.max(lastAt ?? 0, fileMtimeMs ?? 0) || null;
  if (state === 'working' && lastWrite && now - lastWrite > THRESHOLDS.codexStaleWorkingMs) {
    state = 'idle';
    reason = 'no new records (stale)';
  }
  if (!state) state = 'idle';

  // collapse consecutive duplicate activity (Codex logs the same message twice:
  // once as event_msg and once as response_item)
  const deduped = [];
  for (const a of activity) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.kind === a.kind && prev.text === a.text) continue;
    deduped.push(a);
  }

  return { state, estimated: true, reason, lastAt: lastWrite, lastStateAt, activity: deduped.slice(-maxActivity) };
}
