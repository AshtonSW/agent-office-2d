# Vision & quality bar

## Why

Developers now run several AI coding sessions at once: a couple of Claude Code
terminals, the Claude panel inside VS Code, a Codex window. The question
"which one is waiting for me?" costs attention every few minutes.

agent-office answers it with one glance at a cozy isometric office: every session is a
little character at a desk. Typing means working. A yellow monitor and a `?` bubble
mean "a human is needed here". Someone on the sofa is idle.

## Who it is for

- People running 2–20 local agent sessions across terminals and editors.
- People who want a calm ambient display on a second monitor.

## Differentiators (keep these)

1. **Isometric, original art** — a miniature diorama viewed from above at 2:1, drawn
   entirely with vector shapes. Not retro pixel art.
2. **All Claude Code surfaces**, including sessions from the VS Code panel, not only
   sessions launched by this tool.
3. **Claude and Codex together** in one office.
4. (Phase 2, opt-in) click a character to send that session an instruction.

Other tools in this space were looked at for feature lists only. No code, art, names
or layouts are copied.

## Quality bar for 1.0

- **First impression**: within 3 seconds of `npm run demo`, the screen should read
  "cute, I want to try this". Soft pastel palette, soft shadows, rounded corners,
  gentle idle animation, real-time sky (day / sunset / night).
- **One-line install** shows the user's real sessions with no configuration.
- **Trustworthy**: read-only, loopback-only, zero runtime deps, no secrets shown,
  "estimated" labels where state is inferred.
- **Never crashes on bad data**: unknown fields ignored, broken lines skipped.
- **Accessible**: keyboard navigation, reduced motion, readable at 390 px width,
  Korean and English.
- **Fast**: 24 sessions render smoothly on a laptop (measured, not assumed).

## Non-goals (for now)

- Remote/cloud sessions, team dashboards, accounts, telemetry.
- Editing or deleting agent data.
- Showing full transcripts. This is a glanceable status view, not a log viewer.
