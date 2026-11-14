# AGENTS.md — working rules

Rules for any human or AI agent working in this repository. Read this first.

## Project in one line

A local, view-only dashboard that renders every AI coding session on this machine
(Claude Code CLI, Claude Code in VS Code, Codex CLI / Desktop) as a character in an
isometric miniature office. Working name: `agent-office` (final name undecided).

## Hard rules (safety — never break)

1. **Read-only on agent data.** Never write, move, or delete anything inside
   `~/.claude` or `~/.codex`. Open files with read flags only.
2. **Never read secrets.** Skip any file whose name looks like a credential
   (`*.key`, `*token*`, `*secret*`, `auth.json`, `credentials*`, `*.pem`).
   The allow-list in `src/server/lib/safe-fs.js` is the single place that decides.
3. **Drop account identifiers at parse time.** `creator_user_id`,
   `creator_account_id`, `account*`, `email`, `user_id`, `org*` never leave the parser.
4. **Truncate and redact** any conversation text before it reaches the browser
   (`src/server/lib/redact.js`). Default 140 chars.
5. **Loopback only.** The server binds to `127.0.0.1`. No outbound network calls,
   no telemetry, no accounts, no hosting.
6. **Synthetic data only** in tests, fixtures, screenshots, docs and examples.
   No real session logs, company names, or people's names. Use the demo generator.
7. Push, remote setup, license, and project name are decided by the maintainer.

## Tech constraints

- Node.js >= 22, built-in modules only. **Zero runtime dependencies.**
- Browser UI: plain ES modules + Canvas 2D. No build step, no images, no fonts
  downloaded. Every pixel is drawn from code.
- Dev-only tools (Playwright for screenshots) are optional and must not be in
  `dependencies`.

## Layout

```
bin/agent-office.js        CLI entry (npm start / npm run demo)
src/server/                HTTP + SSE server, data sources, state rules
src/server/sources/        claude.js, codex.js, demo.js
src/server/lib/            safe-fs, tail reader, redact, jsonl, process check
web/                       static UI (served as-is)
web/js/engine/             pure isometric math (unit-tested in Node)
web/js/sim/                pathfinding, behavior, office layout (pure, tested)
web/js/render/             Canvas drawing (office, furniture, characters)
web/js/ui/                 panels, i18n, controls
test/                      node:test suites
docs/                      vision, roadmap, data sources, design, phase-2 research
scripts/                   probe (schema only), capture (dev screenshots)
```

## Conventions

- Code, comments, English README: English. Korean README: `README.ko.md`.
- Small commits, Conventional Commit types (`feat`, `fix`, `docs`, `test`,
  `refactor`, `chore`, `perf`) + short summary. No co-author trailers, no agent names.
- Pure logic (math, state rules, parsing) lives in modules without DOM or fs side
  effects so it can be unit-tested.
- Parsers must tolerate unknown fields, missing fields, and broken lines. One bad
  file must never break the whole snapshot.
- Run `npm test` before every commit.

## Work log

Append one entry per task to `.devlog/SESSION_LOG.md` (git-ignored):
real time from `date -Iseconds`, request, decisions, done, not done, next.
