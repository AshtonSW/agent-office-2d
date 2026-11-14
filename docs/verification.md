# Verification record

Date: 2026-11-14. Environment: Linux container, Node.js 22.23, headless Chromium (Playwright 1.63,
software rendering, no GPU). All data synthetic (demo generator).

## Unit tests — `npm test`

70 tests, 70 pass, 0 fail. Covered: Claude/Codex parsing, PID liveness, broken/unknown lines and files,
credential-file refusal, account-id dropping, redaction, state rules (incl. pending tool → waiting,
interactive tools, interrupts, sidechains, Codex staleness), server Host guard / path traversal / methods /
loopback bind / SSE, demo determinism, 2:1 projection and its inverse, tile picking, depth sorting, hit
testing, camera zoom/pan/fit, A* pathfinding, reachability of every seat and spot, stable seating and floor
overflow, appearance hashing, behaviour (arrive, sit, wander, nap on sofa, leave, reduced motion, sofa
exclusivity), filters, counts, i18n key parity, time-of-day phases, colors.

## Browser checks — `node scripts/capture.mjs` (synthetic demo)

| Check | Result |
|---|---|
| Waiting sessions exist; "needs you" list visible | pass |
| Click a character → detail panel with meta + timeline | pass |
| Waiting session shows the waiting state (`?` bubble visible in `waiting.png`) | pass |
| Floor switching | pass |
| Keyboard `W` jumps to a waiting session, `Esc` closes | pass |
| 390 px: no horizontal page overflow; detail sheet within the screen | pass |
| Reduced motion follows the system setting | pass |
| Console errors | 0 |

## Frame timing — 24 sessions (busiest floor shown, 12 characters on it, night sky)

| Viewport | fps (avg / min) | JS render per frame (avg / max) |
|---|---|---|
| 1440×900 @1x | 57.8 / 54 | 2.8 ms / 3.2 ms |
| 1440×900 @2x (2880×1800 backing store) | 22.8 / 20 | 4.2 ms / 5.0 ms |

The @2x fps is limited by software rasterization in headless Chromium (no GPU); JS work stays under 5 ms.
**60 fps on a real GPU-backed browser is not verified.**

## Not verified

- Claude Code file layout on a real machine (access to `~/.claude` was not available while building).
  The reader follows the brief and is defensive; confirm with `npm run probe`.
- Exact values of the Claude `status` field (mapped by keyword).
- Codex reader against the real `~/.codex` tree end-to-end (the schema was inspected key-by-key on macOS;
  the parser is tested against fixtures built from that schema).
- Linux and Windows paths for both tools; Windows `npm start`.
- 60 fps on real hardware; Safari and Firefox rendering.
- VS Code panel sessions appearing as `surface: vscode` (depends on the `entrypoint` field).
