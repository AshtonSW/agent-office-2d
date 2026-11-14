// Shortening + secret masking for any text that may reach the browser.

const MASK = '••••';

// Ordered: specific token shapes first, then generic high-entropy strings.
const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(sk|pk|rk)-(ant-|proj-|live-|test-)?[A-Za-z0-9_\-]{12,}/g, // API keys (Anthropic/OpenAI/Stripe style)
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, // Slack
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bAIza[0-9A-Za-z_\-]{30,}/g, // Google API key
  /\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{6,}/g, // JWT
  /\b(?:bearer|basic)\s+[A-Za-z0-9._~+\/=\-]{12,}/gi,
  /\b[A-Fa-f0-9]{32,}\b/g, // long hex
  /\b[A-Za-z0-9+\/_\-]{40,}={0,2}/g, // long base64-ish blobs
];

// key=value / key: value where the key looks secret. The key name is kept.
const KEY_VALUE = /\b([A-Za-z0-9_]*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|auth)[A-Za-z0-9_]*)(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi;

const EMAIL = /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/g;
const HOME_PATH = /(\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[^\/\\\s]+/g;

/** Mask secret-looking substrings. */
export function maskSecrets(text) {
  let s = String(text ?? '');
  s = s.replace(KEY_VALUE, (_m, key, sep) => `${key}${sep}${MASK}`);
  for (const re of PATTERNS) s = s.replace(re, MASK);
  s = s.replace(EMAIL, MASK);
  s = s.replace(HOME_PATH, '~');
  return s;
}

/** Collapse whitespace, mask secrets, and cut to `max` characters. */
export function redact(text, max = 140) {
  if (text == null) return '';
  let s = String(text).replace(/\s+/g, ' ').trim();
  // mask before cutting so a secret can't be half-revealed at the edge
  s = maskSecrets(s);
  if (s.length > max) s = s.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
  return s;
}

/** Replace the home directory prefix with ~ for display. */
export function tildify(path, home) {
  if (!path) return '';
  const p = String(path);
  if (home && p.startsWith(home)) return '~' + p.slice(home.length);
  return p.replace(HOME_PATH, '~');
}
