// Synthetic sessions for `npm run demo`, tests and screenshots.
// Pure and deterministic for a given seed. Runs in Node (server) and the browser
// (static demo). Contains no real data: every project, name and line is made up.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROJECTS = [
  'moon-bakery', 'paper-planes', 'tidepool-api', 'cactus-ui', 'lantern-docs',
  'otter-cli', 'mint-garden', 'pebble-sync',
];

const TASKS = [
  'Add dark mode toggle to settings', 'Fix flaky date parsing test', 'Refactor cart reducer',
  'Write migration for user prefs', 'Speed up image thumbnails', 'Translate onboarding copy',
  'Investigate memory spike in worker', 'Add pagination to search', 'Draft release notes',
  'Clean up unused CSS', 'Port script to Node 22', 'Add retry to webhook sender',
  'Review accessibility of modal', 'Split long component', 'Add e2e test for login form',
  'Tune cache headers', 'Document the plugin API', 'Fix typo in error message',
];

const TOOLS = [
  'Read · src/app.ts', 'Edit · cart/reducer.ts', 'Bash · npm test', 'Grep · TODO', 'Read · README.md',
  'Bash · git status', 'Edit · styles/theme.css', 'Glob · **/*.test.ts', 'Bash · npm run lint',
  'Write · docs/guide.md', 'WebSearch · node fs watch', 'apply_patch', 'shell · cargo check',
];

const SAYS = [
  'Found the cause: the parser assumes UTC.', 'Tests pass locally now.', 'I will split this into two commits.',
  'The build is green.', 'This needs your approval to run the migration.', 'Here is a short summary of the changes.',
  'I could not find the config file; shall I create one?', 'Done. 3 files changed.',
];

const ASKS = ['Allow Bash · npm install?', 'Proceed with the plan?', 'Which option do you prefer?', 'Allow Edit · package.json?'];

function pick(rand, arr) { return arr[Math.floor(rand() * arr.length)]; }

function hex(rand, n) {
  let s = '';
  for (let i = 0; i < n; i++) s += Math.floor(rand() * 16).toString(16);
  return s;
}

function makeId(rand) {
  return `${hex(rand, 8)}-${hex(rand, 4)}-${hex(rand, 4)}-${hex(rand, 4)}-${hex(rand, 12)}`;
}

/**
 * Create a demo world.
 * @param {{seed?: number, count?: number, now?: number}} opts
 */
export function createDemo({ seed = 7, count = 14, now = Date.now(), churn = true } = {}) {
  const rand = mulberry32(seed);
  const sessions = new Map();
  let nextChange = now;

  function newSession(t, opts = {}) {
    const provider = opts.provider ?? (rand() < 0.62 ? 'claude' : 'codex');
    const project = opts.project ?? PROJECTS[Math.floor(Math.pow(rand(), 1.4) * PROJECTS.length)];
    const id = `${provider}:${makeId(rand)}`;
    const surface = provider === 'claude' ? (rand() < 0.45 ? 'vscode' : 'cli') : (rand() < 0.5 ? 'desktop' : 'cli');
    const task = pick(rand, TASKS);
    const states = ['working', 'working', 'working', 'idle', 'waiting'];
    const state = opts.state ?? pick(rand, states);
    const age = opts.age ?? Math.floor(rand() * 50 * 60_000);
    const s = {
      id,
      provider,
      surface,
      name: task,
      cwd: `~/code/${project}`,
      project,
      branch: rand() < 0.7 ? `feat/${task.toLowerCase().split(' ').slice(0, 2).join('-')}` : 'main',
      state,
      estimated: provider === 'codex',
      reason: 'demo',
      startedAt: t - age - 5 * 60_000,
      lastChangeAt: t - (state === 'idle' ? age : Math.floor(rand() * 90_000)),
      activity: [],
      subagents: [],
    };
    // seed a short history
    let at = s.startedAt;
    s.activity.push({ t: at, kind: 'user', text: task });
    for (let i = 0; i < 4; i++) {
      at += 30_000 + rand() * 120_000;
      if (at > t) break;
      s.activity.push({ t: Math.round(at), kind: rand() < 0.65 ? 'tool' : 'assistant', text: rand() < 0.65 ? pick(rand, TOOLS) : pick(rand, SAYS) });
    }
    if (state === 'waiting') s.activity.push({ t: s.lastChangeAt, kind: 'system', text: pick(rand, ASKS) });
    if (provider === 'claude' && state === 'working' && rand() < 0.3) {
      s.subagents.push({ id: `${id}:helper-${hex(rand, 4)}`, name: 'helper', state: 'working', lastChangeAt: t });
    }
    sessions.set(id, s);
    return s;
  }

  // initial population: make sure each state appears and one session is very sleepy
  for (let i = 0; i < count; i++) {
    const opts = {};
    if (i === 0) Object.assign(opts, { state: 'waiting', provider: 'claude', project: PROJECTS[0] });
    if (i === 1) Object.assign(opts, { state: 'idle', age: 45 * 60_000, provider: 'codex', project: PROJECTS[1] });
    if (i === 2) Object.assign(opts, { state: 'waiting', provider: 'codex', project: PROJECTS[2] });
    if (i === 3) Object.assign(opts, { state: 'idle', age: 4 * 60_000, project: PROJECTS[0] });
    if (i === 4) Object.assign(opts, { state: 'working', provider: 'claude', project: PROJECTS[0] });
    newSession(now, opts);
  }

  function addActivity(s, t, kind, text) {
    s.activity.push({ t, kind, text });
    if (s.activity.length > 14) s.activity.splice(0, s.activity.length - 14);
  }

  /** Advance the simulation to time t. Returns true if anything changed. */
  function tick(t) {
    let changed = false;
    // light activity on working sessions
    for (const s of sessions.values()) {
      if (s.state === 'working' && rand() < 0.08) {
        addActivity(s, t, rand() < 0.7 ? 'tool' : 'assistant', rand() < 0.7 ? pick(rand, TOOLS) : pick(rand, SAYS));
        changed = true;
      }
    }
    if (t < nextChange) return changed;
    nextChange = t + 3_000 + rand() * 5_000;
    const list = [...sessions.values()];
    if (!list.length) { newSession(t, { age: 0 }); return true; }
    const r = rand();
    if (churn && r < 0.08 && sessions.size < count + 3) {
      const s = newSession(t, { state: 'working', age: 0 });
      s.startedAt = t; s.lastChangeAt = t;
      s.activity = [{ t, kind: 'user', text: s.name }];
      return true;
    }
    if (churn && r < 0.14 && sessions.size > Math.max(3, count - 3)) {
      const s = pick(rand, list.filter((x) => x.state === 'idle') .concat(list.slice(0, 1)));
      sessions.delete(s.id);
      return true;
    }
    const s = pick(rand, list);
    const prev = s.state;
    const next = prev === 'working' ? (rand() < 0.35 ? 'waiting' : 'idle')
      : prev === 'waiting' ? 'working'
      : 'working';
    // keep the deliberately sleepy one asleep so screenshots always show it
    if (prev === 'idle' && t - s.lastChangeAt > 30 * 60_000 && rand() < 0.85) return changed;
    s.state = next;
    s.lastChangeAt = t;
    if (next === 'waiting') addActivity(s, t, 'system', pick(rand, ASKS));
    else if (next === 'working') addActivity(s, t, prev === 'waiting' ? 'system' : 'user', prev === 'waiting' ? 'approved' : pick(rand, TASKS));
    else addActivity(s, t, 'assistant', pick(rand, SAYS));
    s.subagents = next === 'working' && s.provider === 'claude' && rand() < 0.3
      ? [{ id: `${s.id}:helper-${hex(rand, 4)}`, name: 'helper', state: 'working', lastChangeAt: t }]
      : [];
    return true;
  }

  function snapshot() {
    return [...sessions.values()].map((s) => ({ ...s, activity: s.activity.slice(), subagents: s.subagents.slice() }));
  }

  return { tick, snapshot, sessions };
}
