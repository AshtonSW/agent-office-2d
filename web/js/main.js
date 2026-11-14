// App wiring: data → agents → canvas, plus DOM controls.
import { Camera } from './engine/camera.js';
import { hitTest } from './engine/iso.js';
import { Seating, projectKey } from './sim/layout.js';
import { Agent, SpotBook, intentFor, SLEEP_AFTER_MS } from './sim/behavior.js';
import { appearanceFor, fnv1a } from './sim/hash.js';
import { renderScene } from './render/scene.js';
import { sceneBounds } from './render/office.js';
import { skyFor, phaseFor } from './render/timeofday.js';
import { drawCharacter } from './render/character.js';
import { strings, detectLang } from './ui/i18n.js';
import { loadPrefs, savePrefs, matches, countStates } from './ui/store.js';
import { connect } from './ui/api.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------------ state
const prefs = Object.assign({ lang: detectLang(), sky: 'auto', reduced: null }, loadPrefs());
if (params.get('lang')) prefs.lang = params.get('lang') === 'ko' ? 'ko' : 'en';
if (params.get('sky')) prefs.sky = params.get('sky');
const systemReduced = matchMedia('(prefers-reduced-motion: reduce)');

const app = {
  sessions: new Map(),
  agents: new Map(), // id -> { agent, look, helpers }
  seating: new Seating(),
  books: new Map(), // floor -> SpotBook
  floor: 0,
  selectedId: null,
  hoverId: null,
  filter: { provider: 'all', state: 'all', query: '' },
  mode: 'live',
  loaded: false,
  hits: [],
  stats: { fps: 0, frameMs: 0, frames: 0 },
  t: 0,
};

const ACCENTS = ['#ffb3c1', '#ffd6a5', '#c8f0a8', '#9bf6ff', '#a0c4ff', '#bdb2ff', '#ffc6ff', '#b8e0d2', '#f7d08a', '#cdb4db'];
const accentFor = (project) => ACCENTS[fnv1a(project) % ACCENTS.length];

const reduced = () => (prefs.reduced ?? systemReduced.matches);
const T = () => strings(prefs.lang);
const book = (f) => { if (!app.books.has(f)) app.books.set(f, new SpotBook()); return app.books.get(f); };

// ------------------------------------------------------------------ canvas
const canvas = $('office');
const ctx = canvas.getContext('2d');
const cam = new Camera({ minZoom: 0.3, maxZoom: 3.2 });
let dpr = 1;
let userMovedCamera = false;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  cam.setViewport(w, h);
  if (!userMovedCamera) fitCamera();
}

function fitCamera() {
  const b = sceneBounds();
  const narrow = cam.viewW < 640;
  // leave room for the header/filters on top and floor tabs below
  const topPad = narrow ? 150 : 110, bottomPad = 64;
  const usableH = Math.max(120, cam.viewH - topPad - bottomPad);
  const z = Math.min((cam.viewW - 24) / (b.maxX - b.minX), usableH / (b.maxY - b.minY));
  cam.bounds = b;
  cam.zoom = cam.clampZoom(z);
  cam.x = (b.minX + b.maxX) / 2;
  cam.y = (b.minY + b.maxY) / 2 - (topPad - bottomPad) / 2 / cam.zoom;
}

// ------------------------------------------------------------------ data
function topLevel(sessions) {
  return sessions.filter((s) => !s.isSubagent || !s.parentId || !sessions.some((p) => p.id === s.parentId));
}

function onSnapshot(snap) {
  app.mode = snap.mode;
  const list = topLevel(snap.sessions ?? []);
  const incoming = new Map(list.map((s) => [s.id, s]));
  for (const [id, s] of app.sessions) if (!incoming.has(id) && !s.gone) app.sessions.set(id, { ...s, gone: true });
  for (const s of list) app.sessions.set(s.id, s);

  const where = app.seating.update(list);
  for (const s of list) {
    const ref = where.get(s.id);
    if (!ref) continue;
    let entry = app.agents.get(s.id);
    if (!entry) {
      const agent = new Agent(s.id, ref, { arrive: app.loaded && !reduced(), rand: mulberry(fnv1a(s.id)) });
      entry = { agent, look: appearanceFor(s.id), helpers: [] };
      app.agents.set(s.id, entry);
    } else {
      entry.agent.reseat(ref, book(entry.agent.floor));
    }
    entry.helpers = (s.subagents ?? []).slice(0, 3).map((h) => ({ id: h.id, look: appearanceFor(h.id) }));
  }
  app.loaded = true;
  if (app.floor >= app.seating.floorCount()) app.floor = app.seating.floorCount() - 1;
  renderChrome();
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function liveSessions() {
  return [...app.sessions.values()].filter((s) => !s.gone);
}

function displayState(s, now = Date.now()) {
  if (s.gone) return 'leaving';
  if (s.state === 'idle' && now - (s.lastChangeAt ?? now) >= SLEEP_AFTER_MS) return 'sleeping';
  return s.state;
}

// ------------------------------------------------------------------ loop
let last = performance.now();
let fpsAcc = 0, fpsFrames = 0, msAcc = 0;

function frame(nowPerf) {
  const dt = Math.min(0.1, (nowPerf - last) / 1000);
  last = nowPerf;
  const t0 = performance.now();
  const now = Date.now();
  app.t += dt;

  for (const [id, entry] of app.agents) {
    const s = app.sessions.get(id);
    entry.agent.update(dt, s && !s.gone ? s : { gone: true }, now, book(entry.agent.floor), { reducedMotion: reduced() });
    if (entry.agent.done) {
      app.agents.delete(id);
      app.sessions.delete(id);
      book(entry.agent.floor).release(id);
      if (app.selectedId === id) closePanel();
      renderChrome();
    }
  }

  draw(now);
  const ms = performance.now() - t0;
  msAcc += ms; fpsAcc += dt; fpsFrames++;
  if (fpsAcc >= 1) {
    app.stats = { fps: Math.round(fpsFrames / fpsAcc), frameMs: +(msAcc / fpsFrames).toFixed(2), frames: app.stats.frames + fpsFrames };
    fpsAcc = 0; fpsFrames = 0; msAcc = 0;
  }
  requestAnimationFrame(frame);
}

let lastPhase = null;
function currentSky() {
  const sky = skyFor(prefs.sky === 'auto' ? new Date() : prefs.sky);
  if (sky.phase !== lastPhase) {
    lastPhase = sky.phase;
    $('app').dataset.phase = sky.phase;
    document.body.style.setProperty('--bg1', sky.bg1);
    document.body.style.setProperty('--bg2', sky.bg2);
  }
  return sky;
}

function draw(now) {
  const sky = currentSky();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, dpr * (cam.viewW / 2 - cam.x * cam.zoom), dpr * (cam.viewH / 2 - cam.y * cam.zoom));

  const floorPods = app.seating.podsOn(app.floor).map((p) => ({ ...p, label: labelFor(p.project) }));
  const agents = [];
  for (const [id, entry] of app.agents) {
    if (entry.agent.floor !== app.floor) continue;
    const session = app.sessions.get(id);
    const dim = session && !session.gone ? !matches(session, app.filter, now) : false;
    agents.push({ agent: entry.agent, session, look: entry.look, dim, helpers: entry.helpers });
  }
  const floorSessions = agents.map((a) => a.session).filter(Boolean);
  const c = countStates(floorSessions);
  const t = T();
  app.hits = renderScene(ctx, {
    floor: app.floor,
    pods: floorPods,
    agents,
    sky,
    t: app.t,
    reduced: reduced(),
    selectedId: app.selectedId,
    hoverId: app.hoverId,
    counts: c,
    labels: { present: t.present, working: t.working, waiting: t.waiting },
    floorLabel: t.floorName(app.floor + 1),
    accentFor,
  });
}

function labelFor(projectPath) {
  const s = [...app.sessions.values()].find((x) => projectKey(x) === projectPath);
  return s?.project || String(projectPath).split(/[\\/]/).pop() || '—';
}

// ------------------------------------------------------------------ input: pointer
const pointers = new Map();
let drag = null;
let pinch = null;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    drag = null;
  } else {
    drag = { x: e.offsetX, y: e.offsetY, moved: false };
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch.d > 0) cam.zoomAt(pinch.cx, pinch.cy, d / pinch.d);
    pinch.d = d;
    userMovedCamera = true;
    return;
  }
  if (drag) {
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (drag.moved || Math.hypot(dx, dy) > 4) {
      drag.moved = true;
      canvas.classList.add('dragging');
      cam.panBy(dx, dy);
      drag.x = e.offsetX; drag.y = e.offsetY;
      userMovedCamera = true;
    }
    return;
  }
  const hit = pick(e.offsetX, e.offsetY);
  app.hoverId = hit?.id ?? null;
  canvas.classList.toggle('hovering', Boolean(hit));
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (drag && !drag.moved && e.type === 'pointerup') {
    const hit = pick(e.offsetX, e.offsetY);
    if (hit) select(hit.id); else closePanel();
  }
  drag = null;
  canvas.classList.remove('dragging');
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { if (!drag) { app.hoverId = null; canvas.classList.remove('hovering'); } });

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
  cam.zoomAt(e.offsetX, e.offsetY, factor);
  userMovedCamera = true;
}, { passive: false });

function pick(vx, vy) {
  const p = cam.toScene(vx, vy);
  return hitTest(app.hits, p.x, p.y);
}

// ------------------------------------------------------------------ input: keyboard
function agentsOnFloor() {
  return [...app.agents.values()]
    .filter((e) => e.agent.floor === app.floor && !app.sessions.get(e.agent.id)?.gone)
    .sort((a, b) => (a.agent.seatRef.slot - b.agent.seatRef.slot) || (a.agent.seatRef.seat - b.agent.seatRef.seat));
}

function cycle(dir) {
  const list = agentsOnFloor();
  if (!list.length) return;
  const i = list.findIndex((e) => e.agent.id === app.selectedId);
  const next = list[(i + dir + list.length) % list.length];
  select(next.agent.id);
}

function nextWaiting() {
  const waiting = liveSessions().filter((s) => s.state === 'waiting');
  if (!waiting.length) return;
  const i = waiting.findIndex((s) => s.id === app.selectedId);
  select(waiting[(i + 1) % waiting.length].id);
}

document.addEventListener('keydown', (e) => {
  const inField = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  if (e.key === 'Escape') {
    if (!$('menu').hidden) return toggleMenu(false);
    if (inField) { e.target.blur(); return; }
    return closePanel();
  }
  if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
  const step = 60;
  switch (e.key) {
    case '/': e.preventDefault(); $('q').focus(); return;
    case '?': openHelp(); return;
    case 'n': case 'N': case ']': cycle(1); return;
    case 'p': case 'P': case '[': cycle(-1); return;
    case 'w': case 'W': nextWaiting(); return;
    case 'PageUp': setFloor(app.floor + 1); return;
    case 'PageDown': setFloor(app.floor - 1); return;
    case '0': userMovedCamera = false; fitCamera(); return;
    case '+': case '=': cam.zoomAt(cam.viewW / 2, cam.viewH / 2, 1.2); userMovedCamera = true; return;
    case '-': case '_': cam.zoomAt(cam.viewW / 2, cam.viewH / 2, 1 / 1.2); userMovedCamera = true; return;
  }
  if (document.activeElement === canvas) {
    if (e.key === 'ArrowLeft') { cam.panBy(step, 0); userMovedCamera = true; e.preventDefault(); }
    else if (e.key === 'ArrowRight') { cam.panBy(-step, 0); userMovedCamera = true; e.preventDefault(); }
    else if (e.key === 'ArrowUp') { cam.panBy(0, step); userMovedCamera = true; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { cam.panBy(0, -step); userMovedCamera = true; e.preventDefault(); }
    else if ((e.key === 'Enter' || e.key === ' ') && !app.selectedId) { e.preventDefault(); cycle(1); }
  }
  if (/^[1-9]$/.test(e.key)) setFloor(Number(e.key) - 1);
});

// ------------------------------------------------------------------ selection + panel
function select(id) {
  const entry = app.agents.get(id);
  if (!entry) return;
  if (entry.agent.floor !== app.floor) setFloor(entry.agent.floor);
  app.selectedId = id;
  renderPanel();
  $('panel').hidden = false;
  announce(app.sessions.get(id));
}

function closePanel() {
  app.selectedId = null;
  $('panel').hidden = true;
}

function announce(s) {
  if (!s) return;
  $('canvasHelp').textContent = `${s.name} — ${stateLabel(displayState(s))}`;
}

function stateLabel(st) {
  const t = T();
  return { working: t.working, waiting: t.waiting, idle: t.idle, sleeping: t.sleeping, leaving: t.leaving }[st] ?? st;
}

function ago(ms) {
  if (!ms) return '—';
  return T().ago(Math.max(0, (Date.now() - ms) / 1000));
}

function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('aria-') || k === 'role' || k === 'title' || k === 'datetime') n.setAttribute(k, v);
    else n[k] = v;
  }
  for (const c of children) if (c != null) n.append(c);
  return n;
}

function renderPanel() {
  const s = app.sessions.get(app.selectedId);
  const entry = app.agents.get(app.selectedId);
  if (!s || !entry) return;
  const t = T();
  const st = displayState(s);
  $('pName').textContent = s.name;
  const badges = $('pBadges');
  badges.replaceChildren(...[
    el('span', { class: `pill ${s.provider}`, text: s.provider === 'claude' ? 'Claude Code' : 'Codex' }),
    el('span', { class: 'pill', text: t.surface[s.surface] ?? s.surface }),
    el('span', { class: `pill state-${st}`, text: stateLabel(st) }),
    s.estimated ? el('span', { class: 'pill est', text: t.estimated, title: t.estimatedHint }) : null,
  ].filter(Boolean));
  $('pEstimated').hidden = !s.estimated;
  $('pEstimated').textContent = t.estimatedHint;
  const meta = $('pMeta');
  const row = (k, v) => [el('dt', { text: k }), el('dd', {}, v)];
  const when = (ms) => el('time', { text: ago(ms), title: ms ? new Date(ms).toLocaleString(prefs.lang) : '', datetime: ms ? new Date(ms).toISOString() : '' });
  meta.replaceChildren(
    ...row(t.lastChange, when(s.lastChangeAt)),
    ...row(t.started, when(s.startedAt)),
    ...row(t.project, s.project || '—'),
    ...row(t.folder, el('code', { text: s.cwd || '—' })),
    ...(s.branch ? row(t.branch, el('code', { text: s.branch })) : []),
    ...((s.subagents?.length ?? 0) ? row(t.helpers, String(s.subagents.length)) : []),
  );
  const tl = $('pTimeline');
  const items = [...(s.activity ?? [])].reverse();
  tl.replaceChildren(...(items.length ? items.map((a) => el('li', { class: a.kind },
    el('div', { class: 'meta' }, el('span', { text: t.kind[a.kind] ?? a.kind }), el('span', { text: '·' }), when(a.t)),
    el('div', { class: 'txt', text: a.kind === 'state' ? t.stateTo(stateLabel(a.text)) : a.text }),
  )) : [el('li', { class: 'empty-tl', text: t.noActivity })]));
  drawAvatar(entry.look, s);
}

function drawAvatar(look, s) {
  const c = $('pAvatar');
  const g = c.getContext('2d');
  const r = Math.min(window.devicePixelRatio || 1, 2);
  c.width = 72 * r; c.height = 72 * r;
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, 72, 72);
  drawCharacter(g, 36, 66, look, { pose: 'stand', facing: 'SE', t: 0, walkT: 0, scale: 1.18, provider: s.provider, reduced: true });
}

$('pClose').addEventListener('click', () => { closePanel(); canvas.focus(); });

// ------------------------------------------------------------------ chrome (counts, floors, filters, needs)
function renderChrome() {
  const t = T();
  const live = liveSessions();
  const c = countStates(live);
  const counts = $('counts');
  counts.replaceChildren(
    el('span', { class: 'count present' }, el('b', { text: String(c.present) }), ` ${t.present}`),
    el('span', { class: 'count working' }, el('span', { class: 'dot' }), el('b', { text: String(c.working) }), ` ${t.working}`),
    el('span', { class: `count waiting${c.waiting ? ' hot' : ''}` }, el('span', { class: 'dot' }), el('b', { text: String(c.waiting) }), ` ${t.waiting}`),
  );

  const badge = $('modeBadge');
  badge.hidden = app.mode !== 'demo';
  badge.textContent = t.demo;

  // floor tabs with "needs you" pips
  const floors = $('floors');
  const n = app.seating.floorCount();
  floors.hidden = n < 2;
  const waitingPerFloor = new Array(n).fill(0);
  for (const s of live) {
    const a = app.agents.get(s.id);
    if (a && s.state === 'waiting') waitingPerFloor[a.agent.floor]++;
  }
  floors.replaceChildren(...Array.from({ length: n }, (_, i) => {
    const b = el('button', { class: 'floor-btn', text: t.floor(i + 1), 'aria-label': t.floorName(i + 1) + (waitingPerFloor[i] ? ` · ${t.waiting} ${waitingPerFloor[i]}` : '') });
    if (i === app.floor) b.setAttribute('aria-current', 'true');
    if (waitingPerFloor[i]) b.append(el('span', { class: 'pip', text: String(waitingPerFloor[i]), 'aria-hidden': 'true' }));
    b.addEventListener('click', () => setFloor(i));
    return b;
  }).reverse());

  // needs-you list
  const waiting = live.filter((s) => s.state === 'waiting');
  $('needs').hidden = waiting.length === 0;
  $('needsList').replaceChildren(...waiting.map((s) => {
    const a = app.agents.get(s.id);
    const b = el('button', { class: 'need', title: s.cwd },
      el('span', { class: 'q', text: '?', 'aria-hidden': 'true' }),
      el('span', { class: 'nm', text: s.name }),
      n > 1 && a ? el('span', { class: 'fl', text: t.floor(a.agent.floor + 1) }) : null);
    b.addEventListener('click', () => select(s.id));
    return b;
  }));

  // screen-reader roster
  $('roster').replaceChildren(...live.map((s) => {
    const b = el('button', { text: `${s.name} — ${stateLabel(displayState(s))}${s.estimated ? ` (${t.estimated})` : ''}` });
    b.addEventListener('click', () => select(s.id));
    return el('li', {}, b);
  }));

  $('empty').hidden = live.length > 0 || !app.loaded;
  if (app.selectedId && !$('panel').hidden) renderPanel();
}

function setFloor(i) {
  const n = app.seating.floorCount();
  const f = Math.max(0, Math.min(n - 1, i));
  if (f === app.floor) return;
  app.floor = f;
  if (app.selectedId && app.agents.get(app.selectedId)?.agent.floor !== f) closePanel();
  renderChrome();
}

function chipGroup(container, options, current, onPick) {
  container.replaceChildren(...options.map((o) => {
    const b = el('button', { class: 'chip', role: 'radio', 'aria-checked': String(o.value === current) });
    if (o.swatch) b.append(el('span', { class: 'swatch' }));
    if (o.swatch) b.firstChild.style.background = o.swatch;
    b.append(o.label);
    b.addEventListener('click', () => onPick(o.value));
    return b;
  }));
}

function renderFilters() {
  const t = T();
  chipGroup($('providerChips'), [
    { value: 'all', label: t.all },
    { value: 'claude', label: 'Claude', swatch: '#ff9b7a' },
    { value: 'codex', label: 'Codex', swatch: '#5fd0b6' },
  ], app.filter.provider, (v) => { app.filter.provider = v; renderFilters(); });
  chipGroup($('stateChips'), [
    { value: 'all', label: t.all },
    { value: 'working', label: t.working, swatch: '#7ed6a8' },
    { value: 'waiting', label: t.waiting, swatch: '#ffd84d' },
    { value: 'idle', label: t.idle, swatch: '#a0c4ff' },
    { value: 'sleeping', label: t.sleeping, swatch: '#bdb2ff' },
  ], app.filter.state, (v) => { app.filter.state = v; renderFilters(); });
}

$('q').addEventListener('input', (e) => { app.filter.query = e.target.value; });

// ------------------------------------------------------------------ menu, i18n, prefs
function applyI18n() {
  const t = T();
  document.documentElement.lang = prefs.lang;
  for (const n of document.querySelectorAll('[data-i18n]')) {
    const v = t[n.dataset.i18n];
    if (typeof v === 'string') n.textContent = v;
  }
  for (const n of document.querySelectorAll('[data-i18n-label]')) {
    const v = t[n.dataset.i18nLabel];
    n.setAttribute('aria-label', v); n.title = v;
  }
  $('q').placeholder = t.search;
  canvas.setAttribute('aria-label', t.canvasLabel);
  $('langSel').value = prefs.lang;
  const sky = $('skySel');
  sky.replaceChildren(...['auto', 'day', 'sunset', 'night'].map((v) => el('option', { value: v, text: v === 'auto' ? t.skyAuto : t[v] })));
  sky.value = prefs.sky;
  $('motionChk').checked = reduced();
  $('helpList').replaceChildren(...t.keys.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
  $('app').classList.toggle('reduced', reduced());
  renderFilters();
  renderChrome();
}

function toggleMenu(open = $('menu').hidden) {
  $('menu').hidden = !open;
  $('menuBtn').setAttribute('aria-expanded', String(open));
  if (open) $('langSel').focus();
}
$('menuBtn').addEventListener('click', () => toggleMenu());
document.addEventListener('pointerdown', (e) => {
  if (!$('menu').hidden && !$('menu').contains(e.target) && !$('menuBtn').contains(e.target)) toggleMenu(false);
});
$('langSel').addEventListener('change', (e) => { prefs.lang = e.target.value; savePrefs(prefs); applyI18n(); });
$('skySel').addEventListener('change', (e) => { prefs.sky = e.target.value; savePrefs(prefs); });
$('motionChk').addEventListener('change', (e) => { prefs.reduced = e.target.checked; savePrefs(prefs); applyI18n(); });
$('helpBtn').addEventListener('click', () => { toggleMenu(false); openHelp(); });
function openHelp() { const d = $('help'); if (!d.open) d.showModal(); }

$('zoomIn').addEventListener('click', () => { cam.zoomAt(cam.viewW / 2, cam.viewH / 2, 1.25); userMovedCamera = true; });
$('zoomOut').addEventListener('click', () => { cam.zoomAt(cam.viewW / 2, cam.viewH / 2, 0.8); userMovedCamera = true; });
$('zoomFit').addEventListener('click', () => { userMovedCamera = false; fitCamera(); });

systemReduced.addEventListener?.('change', applyI18n);
window.addEventListener('resize', resize);

// relative times in the panel and chrome tick over
setInterval(() => { if (app.selectedId) renderPanel(); }, 15_000);

// ------------------------------------------------------------------ boot
resize();
applyI18n();
const staticDemo = params.has('static') || location.protocol === 'file:';
connect({
  staticDemo,
  demoCount: Number(params.get('count')) || 14,
  onSnapshot,
  onStatus: (s) => {
    const c = $('conn');
    c.hidden = s === 'ok';
    c.textContent = T().disconnected;
  },
});
requestAnimationFrame((t) => { last = t; frame(t); });

// small hook for automated checks (frame timing, selection); harmless in normal use
window.__office = {
  get stats() { return app.stats; },
  get count() { return app.agents.size; },
  get floor() { return app.floor; },
  select,
  setFloor,
  ids: () => [...app.agents.keys()],
  waitingIds: () => liveSessions().filter((s) => s.state === 'waiting').map((s) => s.id),
  /** View-space center of a character's hit box (for automated click tests). */
  screenOf: (id) => {
    const h = app.hits.find((x) => x.id === id);
    if (!h) return null;
    return cam.toView(h.hit.x + h.hit.w / 2, h.hit.y + h.hit.h * 0.6);
  },
  floorOf: (id) => app.agents.get(id)?.agent.floor ?? null,
  selected: () => app.selectedId,
};

export { intentFor };
