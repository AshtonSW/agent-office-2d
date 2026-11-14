// Data feed: SSE from the local server, with polling fallback, or an in-browser demo.
import { createDemo } from '../demo/generator.js';

export function connect({ onSnapshot, onStatus, staticDemo = false, demoCount = 14 }) {
  if (staticDemo) {
    const demo = createDemo({ count: demoCount, now: Date.now() });
    const push = () => {
      demo.tick(Date.now());
      onSnapshot({ mode: 'demo', static: true, sessions: demo.snapshot(), generatedAt: Date.now() });
    };
    push();
    onStatus?.('ok');
    const id = setInterval(push, 1500);
    return () => clearInterval(id);
  }

  let es = null;
  let pollTimer = null;
  let stopped = false;

  const poll = async () => {
    try {
      const r = await fetch('/api/snapshot', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      onSnapshot(await r.json());
      onStatus?.('ok');
    } catch {
      onStatus?.('down');
    }
    if (!stopped) pollTimer = setTimeout(poll, 3000);
  };

  if ('EventSource' in globalThis) {
    es = new EventSource('/api/stream');
    es.addEventListener('snapshot', (ev) => {
      try { onSnapshot(JSON.parse(ev.data)); onStatus?.('ok'); } catch { /* ignore bad frame */ }
    });
    es.onerror = () => onStatus?.(es.readyState === 2 ? 'down' : 'retry');
  } else {
    poll();
  }

  return () => {
    stopped = true;
    es?.close();
    clearTimeout(pollTimer);
  };
}
