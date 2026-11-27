<p align="center">
  <img src="docs/media/demo.gif" alt="A tiny isometric office where each coding session is a character: some type at desks, one waits with a question bubble, one naps on the sofa" width="800">
</p>

<h1 align="center">agent office</h1>

<p align="center">
  Your local AI coding sessions as tiny coworkers in an isometric miniature office.<br>
  Claude Code (terminal <b>and</b> VS Code panel) and Codex, together, on one screen.
</p>

<p align="center"><a href="README.ko.md">한국어</a></p>

> Working name. The final project name is not decided yet.

## Why

When you run several agent sessions at once, the question is always the same: **which one needs me?**
agent office answers it at a glance. Typing means working. A yellow screen and a `?` bubble mean a
session is waiting for you. Someone dozing on the sofa has been idle for a while.

## Features

- **Isometric diorama office**, drawn entirely from vector shapes — no images, crisp at any zoom
- **All Claude Code surfaces**: terminal sessions *and* sessions in the VS Code panel
- **Claude Code + Codex** in the same office (Codex state is labelled *estimated*)
- **States become behaviour**: arrive through the door, type at the desk, raise a `?`, wander to the coffee
  machine, nap after 30 minutes, wave goodbye when the session ends
- **"Needs you" list** and per-floor badges so a waiting session is never missed
- **Detail panel**: name, state, last change, folder, branch, recent activity timeline
- **Search and filters** (Claude / Codex, by state), **floors** when you have many projects
- **Real-time sky**: day, sunset and night follow your local time
- **Korean / English**, keyboard control, reduced motion, works on a 390 px phone screen
- **Private by design**: read-only, binds to `127.0.0.1`, zero runtime dependencies, no telemetry

| Day | Sunset | Night |
|---|---|---|
| ![Office during the day](docs/media/office-day.png) | ![Office at sunset](docs/media/office-sunset.png) | ![Office at night](docs/media/office-night.png) |

| Waiting session | Detail panel | Phone (390 px) |
|---|---|---|
| ![A session waiting with a question bubble and the "Needs you" list](docs/media/waiting.png) | ![Detail panel with state, folder, branch and recent activity](docs/media/detail-panel.png) | ![Office on a 390 px phone screen](docs/media/mobile-390.png) |

## Quick start

Requires **Node.js 22+**. No install step, no dependencies.

```bash
git clone https://github.com/AshtonSW/agent-office-2d.git && cd agent-office-2d
npm start          # your real sessions → http://127.0.0.1:4777
npm run demo       # synthetic sessions, nothing read from disk
```

Options: `--port <n>`, `--open`, `--demo-count <n>`, `--codex-window <minutes>`.

A one-line `npx` install and a Claude Code plugin are planned (see [roadmap](docs/roadmap.md)).

## Keyboard

| Key | Action |
|---|---|
| `N` / `P` | next / previous character |
| `W` | jump to the next session that needs you |
| `Enter` / `Esc` | open / close details |
| arrows, `+` `−`, `0` | pan, zoom, fit |
| `PgUp` `PgDn`, `1`–`9` | change floor |
| `/` | search |
| `?` | help |

## What it reads

| Tool | Files | Notes |
|---|---|---|
| Claude Code | `~/.claude/sessions/<pid>.json`, the tail of `~/.claude/projects/…/<session>.jsonl` | Live sessions only (PID check) |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, `~/.codex/session_index.jsonl` | No live status file, so state is estimated from the last record |

These formats are undocumented and may change; see [docs/data-sources.md](docs/data-sources.md).
`npm run probe` prints only the *shape* (key names and types) of your local files, which helps when a format
changes.

## Privacy and safety

- Never writes to `~/.claude` or `~/.codex`. Files are opened read-only.
- Never opens credential-like files (`*.key`, `auth.json`, `*token*`, …).
- Account identifiers are dropped while parsing and never reach the browser.
- Conversation snippets are shortened, and anything that looks like a secret is masked.
- The server listens on `127.0.0.1` only, rejects foreign `Host` headers, serves a strict CSP, and makes no
  outbound requests.

## Development

```bash
npm test                       # unit tests (node:test)
node scripts/capture.mjs       # browser checks + README media (needs Playwright as a dev tool)
```

Project rules for humans and agents: [AGENTS.md](AGENTS.md). Vision and quality bar:
[docs/vision.md](docs/vision.md). Design notes: [docs/design.md](docs/design.md).
Phase 2 (sending instructions to a session) research: [docs/phase2-messaging.md](docs/phase2-messaging.md).

## Status

Phase 1 (view only) is functional. Verified on macOS data layout for Codex and in headless Chromium on Linux.
Not yet verified: Claude Code file layout on a real machine, Linux/Windows agent paths, 60 fps on real GPUs.

## License

[MIT](LICENSE)
