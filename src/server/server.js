// Loopback-only HTTP server: static UI + JSON snapshot + Server-Sent Events.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hub } from './hub.js';

const WEB_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web');
export const HOST = '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** Only accept requests addressed to the loopback name we bound (DNS-rebinding guard). */
export function isAllowedHost(hostHeader, port) {
  if (!hostHeader) return false;
  const allowed = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  return allowed.includes(String(hostHeader).toLowerCase());
}

/** Resolve a URL path inside WEB_ROOT, or null if it escapes. */
export function resolveStatic(urlPath, root = WEB_ROOT) {
  let p;
  try { p = decodeURIComponent(urlPath.split('?')[0]); } catch { return null; }
  if (p.includes('\0')) return null;
  if (p === '/' || p === '') p = '/index.html';
  const full = normalize(join(root, p));
  if (!full.startsWith(root + sep)) return null;
  if (!TYPES[extname(full)]) return null;
  return full;
}

export function startServer({ port = 4777, mode = 'live', home, pollMs = 1500, demoCount, codexWindowMs, log = console.log } = {}) {
  const hub = new Hub({ mode, home, demoCount, codexWindowMs });
  const clients = new Set();
  let current = hub.snapshot();
  let lastSentVersion = current.version;

  const timer = setInterval(() => {
    try {
      current = hub.snapshot();
    } catch {
      return;
    }
    if (current.version !== lastSentVersion) {
      lastSentVersion = current.version;
      const data = `event: snapshot\ndata: ${JSON.stringify(current)}\n\n`;
      for (const res of clients) res.write(data);
    }
  }, pollMs);
  const keepAlive = setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 20_000);

  const server = createServer(async (req, res) => {
    const actualPort = server.address()?.port ?? port;
    if (!isAllowedHost(req.headers.host, actualPort)) {
      res.writeHead(421, { 'Content-Type': 'text/plain' });
      return res.end('Misdirected request');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY_HEADERS });
      return res.end();
    }
    const url = req.url || '/';
    if (url === '/api/snapshot') {
      res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
      return res.end(JSON.stringify(current));
    }
    if (url === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        ...SECURITY_HEADERS,
      });
      res.write(`retry: 3000\nevent: snapshot\ndata: ${JSON.stringify(current)}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    const file = resolveStatic(url);
    if (!file) {
      res.writeHead(404, SECURITY_HEADERS);
      return res.end('Not found');
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)], 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, SECURITY_HEADERS);
      res.end('Not found');
    }
  });

  server.on('close', () => {
    clearInterval(timer);
    clearInterval(keepAlive);
    for (const res of clients) res.end();
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      const p = server.address().port;
      log?.(`agent-office ${mode === 'demo' ? '(demo) ' : ''}→ http://${HOST}:${p}`);
      resolve({ server, port: p, hub, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}
