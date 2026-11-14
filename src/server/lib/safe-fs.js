// Read-only, failure-tolerant file helpers.
// Every read of agent data goes through this module so the secret filter is
// enforced in exactly one place.
import { openSync, readSync, closeSync, fstatSync, readdirSync, statSync, constants } from 'node:fs';
import { basename } from 'node:path';

// File names we refuse to open, no matter where they are.
const FORBIDDEN = [
  /\.key$/i,
  /\.pem$/i,
  /token/i,
  /secret/i,
  /credential/i,
  /^auth\.json$/i,
  /^\.env/i,
  /oauth/i,
  /password/i,
];

export function isForbiddenFile(path) {
  const name = basename(String(path));
  return FORBIDDEN.some((re) => re.test(name));
}

function openReadOnly(path) {
  if (isForbiddenFile(path)) {
    const err = new Error(`refusing to read credential-like file: ${basename(path)}`);
    err.code = 'EFORBIDDEN';
    throw err;
  }
  // O_RDONLY only. Never pass write/create/truncate flags.
  return openSync(path, constants.O_RDONLY);
}

/** stat that returns null instead of throwing. */
export function statSafe(path) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}

/** readdir that returns [] instead of throwing. */
export function listDirSafe(path) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Read a whole small file as UTF-8 (capped). Returns null on any error. */
export function readSmallText(path, maxBytes = 256 * 1024) {
  let fd;
  try {
    fd = openReadOnly(path);
    const size = Math.min(fstatSync(fd).size, maxBytes);
    const buf = Buffer.alloc(size);
    let off = 0;
    while (off < size) {
      const n = readSync(fd, buf, off, size - off, off);
      if (n <= 0) break;
      off += n;
    }
    return buf.subarray(0, off).toString('utf8');
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* ignore */ }
  }
}

/** Parse a small JSON file. Returns null on any error (missing, broken, forbidden). */
export function readJsonSafe(path, maxBytes) {
  const text = readSmallText(path, maxBytes);
  if (text == null) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Read the last `maxBytes` of a file and return complete lines.
 * When the read starts mid-file the first (partial) line is dropped.
 */
export function readTailLines(path, maxBytes = 256 * 1024) {
  let fd;
  try {
    fd = openReadOnly(path);
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - maxBytes);
    const len = size - start;
    const buf = Buffer.alloc(len);
    let off = 0;
    while (off < len) {
      const n = readSync(fd, buf, off, len - off, start + off);
      if (n <= 0) break;
      off += n;
    }
    let text = buf.subarray(0, off).toString('utf8');
    let lines = text.split('\n');
    if (start > 0) lines = lines.slice(1);
    return lines.filter((l) => l.trim().length > 0);
  } catch {
    return [];
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* ignore */ }
  }
}

/**
 * Read the first line of a file (up to `maxBytes`). Used for Codex session_meta,
 * which can be large because it embeds instructions.
 */
export function readFirstLine(path, maxBytes = 2 * 1024 * 1024) {
  let fd;
  try {
    fd = openReadOnly(path);
    const chunk = 64 * 1024;
    const parts = [];
    let pos = 0;
    while (pos < maxBytes) {
      const buf = Buffer.alloc(chunk);
      const n = readSync(fd, buf, 0, chunk, pos);
      if (n <= 0) break;
      const nl = buf.subarray(0, n).indexOf(10);
      if (nl >= 0) {
        parts.push(buf.subarray(0, nl));
        return Buffer.concat(parts).toString('utf8');
      }
      parts.push(buf.subarray(0, n));
      pos += n;
    }
    return parts.length ? Buffer.concat(parts).toString('utf8') : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* ignore */ }
  }
}

/** JSON.parse each line, silently skipping broken ones. */
export function parseJsonLines(lines) {
  const out = [];
  for (const line of lines) {
    try {
      const v = JSON.parse(line);
      if (v && typeof v === 'object') out.push(v);
    } catch {
      /* skip broken line */
    }
  }
  return out;
}
