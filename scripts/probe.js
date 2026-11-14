#!/usr/bin/env node
// Prints the *shape* of local agent data so docs/data-sources.md can be checked
// on a new machine or after an update. Output contains only:
//   - file counts, key paths and value types
//   - short enum-like values of a few known keys (type, status, entrypoint, …)
// It never prints free text, ids, paths, names, or anything from credential files.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { listDirSafe, readJsonSafe, readTailLines, parseJsonLines, isForbiddenFile, readFirstLine } from '../src/server/lib/safe-fs.js';

const HOME = process.env.AGENT_OFFICE_HOME || homedir();
const ENUM_KEYS = new Set(['type', 'status', 'state', 'entrypoint', 'kind', 'role', 'stop_reason', 'originator', 'thread_source', 'userType']);
const ENUM_RE = /^[A-Za-z][A-Za-z0-9_\- ]{0,30}$/;
const DROP = /(user_id|account|email|token|secret|key)$/i;

function shape(obj, paths, enums, prefix = '', depth = 0) {
  if (depth > 3 || obj == null || typeof obj !== 'object') return;
  const entries = Array.isArray(obj) ? (obj.length ? [['[]', obj[0]]] : []) : Object.entries(obj);
  for (const [k, v] of entries) {
    const p = k === '[]' ? `${prefix}[]` : prefix ? `${prefix}.${k}` : k;
    if (/^[\/~]|[\\/].*[\\/]/.test(k)) continue; // keys that look like paths
    const t = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
    paths.set(`${p}: ${t}`, (paths.get(`${p}: ${t}`) ?? 0) + 1);
    if (ENUM_KEYS.has(k) && typeof v === 'string' && ENUM_RE.test(v) && !DROP.test(k)) {
      const m = enums.get(p) ?? new Map();
      m.set(v, (m.get(v) ?? 0) + 1);
      enums.set(p, m);
    }
    shape(v, paths, enums, p, depth + 1);
  }
}

function print(title, paths, enums) {
  console.log(`\n## ${title}`);
  for (const [k, n] of [...paths].sort()) console.log(`  ${String(n).padStart(5)}  ${k}`);
  if (enums.size) {
    console.log('  enum-like values:');
    for (const [k, m] of enums) console.log(`    ${k}: ${[...m].map(([v, n]) => `${v}(${n})`).join(', ')}`);
  }
}

// ---- Claude Code
const claude = join(HOME, '.claude');
const sessDir = join(claude, 'sessions');
const files = listDirSafe(sessDir).filter((d) => d.isFile());
console.log(`# agent-office probe (shape only)\n\n~/.claude/sessions: ${files.length} files (${files.filter((d) => isForbiddenFile(d.name)).length} credential-like, skipped)`);
{
  const paths = new Map(), enums = new Map();
  for (const d of files) {
    if (!d.name.endsWith('.json') || isForbiddenFile(d.name)) continue;
    const j = readJsonSafe(join(sessDir, d.name));
    if (j) shape(j, paths, enums);
  }
  print('Claude sessions/<pid>.json', paths, enums);
}
{
  const paths = new Map(), enums = new Map();
  let n = 0, sub = 0;
  for (const proj of listDirSafe(join(claude, 'projects'))) {
    if (!proj.isDirectory()) continue;
    for (const f of listDirSafe(join(claude, 'projects', proj.name))) {
      if (f.isDirectory() && listDirSafe(join(claude, 'projects', proj.name, f.name, 'subagents')).length) sub++;
      if (!f.isFile() || !f.name.endsWith('.jsonl') || n >= 15) continue;
      n++;
      for (const e of parseJsonLines(readTailLines(join(claude, 'projects', proj.name, f.name), 64 * 1024))) shape(e, paths, enums);
    }
  }
  print(`Claude transcripts (tails of ${n} files; ${sub} sessions with subagents/)`, paths, enums);
}

// ---- Codex
const codex = join(HOME, '.codex', 'sessions');
{
  const metaPaths = new Map(), metaEnums = new Map(), paths = new Map(), enums = new Map();
  let n = 0;
  const walk = (dir, depth) => {
    for (const d of listDirSafe(dir)) {
      if (n >= 15) return;
      const p = join(dir, d.name);
      if (d.isDirectory() && depth < 3) walk(p, depth + 1);
      else if (d.isFile() && /^rollout-.*\.jsonl$/.test(d.name)) {
        n++;
        try { shape(JSON.parse(readFirstLine(p) ?? 'null'), metaPaths, metaEnums); } catch { /* skip */ }
        for (const e of parseJsonLines(readTailLines(p, 64 * 1024))) shape(e, paths, enums);
      }
    }
  };
  walk(codex, 0);
  print(`Codex session_meta (${n} files)`, metaPaths, metaEnums);
  print('Codex events (tails)', paths, enums);
}
console.log('\nNothing above contains values except short enum-like tokens. Paste it into an issue if a format changed.');
