#!/usr/bin/env node
// agent-office CLI. Usage:
//   agent-office            show real local sessions
//   agent-office --demo     synthetic sessions
// Options: --port <n> (default 4777), --open, --demo-count <n>, --codex-window <minutes>
import { homedir } from 'node:os';
import { spawn } from 'node:child_process';
import { startServer } from '../src/server/server.js';

const [major] = process.versions.node.split('.').map(Number);
if (major < 22) {
  console.error(`agent-office needs Node.js 22 or newer (found ${process.versions.node}).`);
  process.exit(1);
}

export function parseArgs(argv) {
  const opts = { demo: false, port: 4777, open: false, demoCount: 14, codexWindowMin: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--demo') opts.demo = true;
    else if (a === '--open') opts.open = true;
    else if (a === '--port' || a === '-p') opts.port = Number(next());
    else if (a === '--demo-count') opts.demoCount = Math.max(1, Math.min(64, Number(next()) || 14));
    else if (a === '--codex-window') opts.codexWindowMin = Number(next());
    else if (a === '--help' || a === '-h') opts.help = true;
  }
  if (!Number.isInteger(opts.port) || opts.port < 0 || opts.port > 65535) opts.port = 4777;
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(`agent-office — your AI coding sessions as tiny coworkers

  --demo               synthetic sessions (no real data read)
  --demo-count <n>     number of demo sessions (default 14)
  --port <n>           port on 127.0.0.1 (default 4777, 0 = any free port)
  --open               open the browser
  --codex-window <m>   show Codex threads changed in the last m minutes (default 120)`);
  process.exit(0);
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch { /* ignore */ }
}

startServer({
  port: opts.port,
  mode: opts.demo ? 'demo' : 'live',
  home: homedir(),
  demoCount: opts.demoCount,
  codexWindowMs: opts.codexWindowMin ? opts.codexWindowMin * 60_000 : undefined,
}).then(({ port }) => {
  if (opts.open) openBrowser(`http://127.0.0.1:${port}`);
}).catch((e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${opts.port} is busy. Try --port 0 or another port.`);
  else console.error(e.message);
  process.exit(1);
});

const stop = () => process.exit(0);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
