// Collects sessions from all sources, records state transitions, and produces snapshots.

import { ClaudeSource } from './sources/claude.js';
import { CodexSource } from './sources/codex.js';
import { createDemo } from '../../web/js/demo/generator.js';
import { statSafe } from './lib/safe-fs.js';
import { join } from 'node:path';

const MAX_TRANSITIONS = 8;

export class Hub {
  /**
   * @param {{ mode: 'live'|'demo', home?: string, now?: () => number, demoCount?: number, demoSeed?: number, codexWindowMs?: number }} opts
   */
  constructor({ mode = 'live', home, now = () => Date.now(), demoCount = 14, demoSeed = 7, codexWindowMs } = {}) {
    this.mode = mode;
    this.now = now;
    this.home = home;
    this.transitions = new Map(); // id -> { state, list: [{t, kind:'state', text}] }
    this.version = 0;
    this.lastJson = '';
    if (mode === 'demo') {
      this.demo = createDemo({ seed: demoSeed, count: demoCount, now: now() });
    } else {
      this.claude = new ClaudeSource({ home, now });
      this.codex = new CodexSource({ home, now, ...(codexWindowMs ? { presenceMs: codexWindowMs } : {}) });
    }
  }

  sourcesInfo() {
    if (this.mode === 'demo') return { demo: { available: true } };
    return {
      claude: { available: Boolean(statSafe(join(this.home, '.claude'))), errors: this.claude.errors },
      codex: { available: Boolean(statSafe(join(this.home, '.codex'))), errors: this.codex.errors },
    };
  }

  collectRaw() {
    if (this.mode === 'demo') {
      this.demo.tick(this.now());
      return this.demo.snapshot();
    }
    let out = [];
    try { out = out.concat(this.claude.collect()); } catch { /* source failure is isolated */ }
    try { out = out.concat(this.codex.collect()); } catch { /* source failure is isolated */ }
    return out;
  }

  /** Merge server-observed state transitions into each session's activity. */
  track(sessions) {
    const t = this.now();
    const seen = new Set();
    for (const s of sessions) {
      seen.add(s.id);
      let rec = this.transitions.get(s.id);
      if (!rec) {
        rec = { state: s.state, list: [] };
        this.transitions.set(s.id, rec);
      } else if (rec.state !== s.state) {
        rec.list.push({ t, kind: 'state', text: s.state });
        if (rec.list.length > MAX_TRANSITIONS) rec.list.shift();
        rec.state = s.state;
      }
      if (rec.list.length) {
        s.activity = [...s.activity, ...rec.list].sort((a, b) => (a.t ?? 0) - (b.t ?? 0)).slice(-16);
      }
    }
    for (const id of this.transitions.keys()) if (!seen.has(id)) this.transitions.delete(id);
    return sessions;
  }

  snapshot() {
    const sessions = this.track(this.collectRaw());
    sessions.sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || a.id.localeCompare(b.id));
    const body = { mode: this.mode, sources: this.sourcesInfo(), sessions };
    const json = JSON.stringify(body);
    if (json !== this.lastJson) {
      this.version++;
      this.lastJson = json;
    }
    return { ...body, version: this.version, generatedAt: this.now() };
  }
}
