#!/usr/bin/env node
// Dev-only: browser checks + README media from the synthetic demo.
// Needs Playwright (not a dependency):  npm i -D playwright && npx playwright install chromium
// Usage: node scripts/capture.mjs [--out docs/media] [--no-gif]
// Uses synthetic demo data only. Never point this at real sessions.
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer } from '../src/server/server.js';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'docs/media';
const GIF = !args.includes('--no-gif');
mkdirSync(OUT, { recursive: true });

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const report = { checks: {}, perf: {}, files: [] };
const ok = (name, pass, detail = '') => { report.checks[name] = { pass: Boolean(pass), detail }; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

async function withServer(count, fn) {
  const srv = await startServer({ port: 0, mode: 'demo', demoCount: count, log: null, pollMs: 1000 });
  try { return await fn(`http://127.0.0.1:${srv.port}`); } finally { await srv.close(); }
}

async function page(browser, viewport, errors, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 2, reducedMotion: opts.reducedMotion ?? 'no-preference', ...(opts.video ? { recordVideo: opts.video } : {}) });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(e.message));
  return { p, ctx };
}

const browser = await chromium.launch();
const errors = [];

await withServer(14, async (base) => {
  // ---------------------------------------------------------- desktop screenshots
  for (const sky of ['day', 'sunset', 'night']) {
    const { p, ctx } = await page(browser, { width: 1440, height: 900 }, errors);
    await p.goto(`${base}/?sky=${sky}&lang=en`);
    await p.waitForTimeout(2200);
    const f = join(OUT, `office-${sky}.png`);
    await p.screenshot({ path: f });
    report.files.push(f);
    await ctx.close();
  }

  // ---------------------------------------------------------- interaction checks
  const { p, ctx } = await page(browser, { width: 1440, height: 900 }, errors);
  await p.goto(`${base}/?sky=day&lang=ko`);
  await p.waitForTimeout(2500);

  const waiting = await p.evaluate(() => window.__office.waitingIds());
  ok('waiting sessions exist in demo', waiting.length > 0, `${waiting.length} waiting`);
  const needsVisible = await p.isVisible('#needs');
  ok('"needs you" list visible when a session waits', needsVisible);

  // click a character on the current floor → detail panel
  const ids = await p.evaluate(() => window.__office.ids().filter((id) => window.__office.floorOf(id) === window.__office.floor));
  let clicked = null;
  for (const id of ids) {
    const pt = await p.evaluate((i) => window.__office.screenOf(i), id);
    if (!pt) continue;
    await p.mouse.click(pt.x, pt.y);
    await p.waitForTimeout(250);
    const sel = await p.evaluate(() => window.__office.selected());
    if (sel && !(await p.isHidden('#panel'))) { clicked = sel; break; }
  }
  ok('click character → detail panel', clicked, clicked ? 'panel opened' : 'no character hit');
  if (clicked) {
    const tl = await p.locator('#pTimeline li').count();
    const meta = await p.locator('#pMeta dt').count();
    ok('detail shows meta + timeline', tl > 0 && meta >= 4, `${meta} fields, ${tl} timeline items`);
    const f = join(OUT, 'detail-panel.png');
    await p.screenshot({ path: f });
    report.files.push(f);
  }

  // a waiting session: its panel says waiting, and the canvas shows the bubble (verified by screenshot)
  await p.evaluate((id) => window.__office.select(id), waiting[0]);
  await p.waitForTimeout(400);
  const pillText = await p.locator('#pBadges .state-waiting').count();
  ok('waiting session shows waiting state', pillText === 1);
  const fw = join(OUT, 'waiting.png');
  await p.screenshot({ path: fw });
  report.files.push(fw);

  // floors
  const floorBtns = await p.locator('#floors .floor-btn').count();
  if (floorBtns > 1) {
    await p.keyboard.press('Escape');
    const before = await p.evaluate(() => window.__office.floor);
    await p.locator('#floors .floor-btn').first().click(); // highest floor (list is reversed)
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => window.__office.floor);
    ok('floor switching', after !== before, `${before + 1}F → ${after + 1}F`);
  } else {
    ok('floor switching', true, 'single floor in this demo');
  }

  // keyboard
  await p.focus('#office');
  await p.keyboard.press('Escape');
  await p.keyboard.press('w');
  await p.waitForTimeout(200);
  const kbSel = await p.evaluate(() => window.__office.selected());
  ok('keyboard W jumps to a waiting session', waiting.includes(kbSel));
  await p.keyboard.press('Escape');
  ok('Esc closes panel', await p.isHidden('#panel'));

  // search + filter dims non-matches (no crash, still renders)
  await p.fill('#q', 'zzz-no-match');
  await p.waitForTimeout(200);
  await p.fill('#q', '');
  await p.locator('#providerChips .chip').nth(2).click();
  await p.waitForTimeout(200);
  await p.locator('#providerChips .chip').nth(0).click();
  await ctx.close();

  // ---------------------------------------------------------- mobile 390px
  const m = await page(browser, { width: 390, height: 844 }, errors);
  await m.p.goto(`${base}/?sky=day&lang=ko`);
  await m.p.waitForTimeout(2000);
  const overflow = await m.p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bodySw: document.body.scrollWidth }));
  ok('390px: no horizontal page overflow', overflow.sw <= overflow.cw && overflow.bodySw <= overflow.cw, JSON.stringify(overflow));
  const mf = join(OUT, 'mobile-390.png');
  await m.p.screenshot({ path: mf });
  report.files.push(mf);
  const wid = await m.p.evaluate(() => window.__office.waitingIds()[0]);
  await m.p.evaluate((id) => window.__office.select(id), wid);
  await m.p.waitForTimeout(400);
  const box = await m.p.locator('#panel').boundingBox();
  ok('390px: detail sheet fits the screen', box && box.x >= 0 && box.x + box.width <= 390, box ? `${Math.round(box.x)}..${Math.round(box.x + box.width)}` : 'hidden');
  const mf2 = join(OUT, 'mobile-390-detail.png');
  await m.p.screenshot({ path: mf2 });
  report.files.push(mf2);
  await m.ctx.close();

  // ---------------------------------------------------------- reduced motion
  const r = await page(browser, { width: 1024, height: 700 }, errors, { reducedMotion: 'reduce', dpr: 1 });
  await r.p.goto(`${base}/?sky=day`);
  await r.p.waitForTimeout(1500);
  ok('reduced motion: switch reflects system setting', await r.p.isChecked('#motionChk'));
  await r.ctx.close();
});

// ---------------------------------------------------------- performance with 24 sessions
await withServer(24, async (base) => {
  for (const [label, vp, dpr] of [['1440x900@2x', { width: 1440, height: 900 }, 2], ['1440x900@1x', { width: 1440, height: 900 }, 1]]) {
    const { p, ctx } = await page(browser, vp, errors, { dpr });
    await p.goto(`${base}/?sky=night`);
    await p.waitForTimeout(1500);
    // measure: render cost per frame (JS) + achieved fps over 5 s, on the busiest floor
    const busiest = await p.evaluate(() => {
      const counts = {};
      for (const id of window.__office.ids()) { const f = window.__office.floorOf(id); counts[f] = (counts[f] ?? 0) + 1; }
      return Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    });
    await p.evaluate((f) => window.__office.setFloor(Number(f)), busiest[0]);
    const samples = await p.evaluate(() => new Promise((resolve) => {
      const out = [];
      const id = setInterval(() => out.push({ ...window.__office.stats }), 1000);
      setTimeout(() => { clearInterval(id); resolve(out); }, 5200);
    }));
    const fps = samples.map((s) => s.fps), ms = samples.map((s) => s.frameMs);
    report.perf[label] = {
      sessions: await p.evaluate(() => window.__office.count),
      floorShown: Number(busiest[0]) + 1,
      onFloor: busiest[1],
      fpsMin: Math.min(...fps), fpsAvg: +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1),
      renderMsAvg: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(2), renderMsMax: Math.max(...ms),
    };
    console.log('perf', label, JSON.stringify(report.perf[label]));
    if (label.endsWith('@2x')) {
      const f = join(OUT, 'office-24-sessions.png');
      await p.screenshot({ path: f });
      report.files.push(f);
    }
    await ctx.close();
  }
});

// ---------------------------------------------------------- GIF for the README
if (GIF) {
  await withServer(14, async (base) => {
    const vidDir = join(OUT, '.video');
    rmSync(vidDir, { recursive: true, force: true });
    const { p, ctx } = await page(browser, { width: 960, height: 600 }, errors, { dpr: 1, video: { dir: vidDir, size: { width: 960, height: 600 } } });
    await p.goto(`${base}/?sky=sunset&lang=en`);
    await p.waitForTimeout(5000);
    const id = await p.evaluate(() => window.__office.waitingIds()[0]);
    const pt = id ? await p.evaluate((i) => window.__office.screenOf(i), id) : null;
    if (pt) { await p.mouse.move(pt.x, pt.y, { steps: 12 }); await p.waitForTimeout(400); await p.mouse.click(pt.x, pt.y); }
    await p.waitForTimeout(3500);
    await ctx.close();
    const webm = readdirSync(vidDir).find((f) => f.endsWith('.webm'));
    const gif = join(OUT, 'demo.gif');
    try {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1.2', '-i', join(vidDir, webm), '-vf', 'fps=14,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', gif]);
      report.files.push(gif);
      console.log('gif', gif);
    } catch (e) {
      console.log('ffmpeg not available or failed; skipped GIF:', e.message);
    }
    rmSync(vidDir, { recursive: true, force: true });
  });
}

await browser.close();
ok('console errors: 0', errors.length === 0, errors.slice(0, 3).join(' | '));
report.consoleErrors = errors;
report.generatedAt = new Date().toISOString();
writeFileSync(join(OUT, 'capture-report.json'), JSON.stringify(report, null, 2));
const failed = Object.entries(report.checks).filter(([, v]) => !v.pass);
process.exit(failed.length ? 1 : 0);
