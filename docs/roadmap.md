# Roadmap

Status keys: `[x]` done · `[~]` partial · `[ ]` todo · `[?]` undecided (maintainer decides)

## Phase 1 — view only (current)

1. Data & state
   - [x] Claude Code reader: `~/.claude/sessions/<pid>.json` + transcript tail
   - [x] PID liveness check, stale-file tolerance
   - [x] Codex reader: `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, estimated state
   - [x] Codex thread names from `session_index.jsonl`
   - [x] Sub-agents (Claude sidechains / Codex child threads) as small characters
   - [x] State rules + unit tests
2. Isometric engine
   - [x] 2:1 projection, inverse projection, depth sort, hit testing, camera pan/zoom
   - [x] Unit tests
3. [x] Office & furniture drawn as vector shapes, day / sunset / night by local time
4. [x] Characters (2–2.5 heads tall, hash-stable look), 4-way diagonal walking,
       sitting, typing, A* tile pathfinding, behavior rules
5. [x] Detail panel, activity timeline, search, filters (Claude / Codex, by state)
6. [x] Synthetic demo mode; [x] README GIF & screenshots (generated from demo by `scripts/capture.mjs`)
7. [x] Korean / English, reduced motion, keyboard control, 390 px layout

## Verification

- [x] Unit tests, browser checks, 24-session frame timing — see `docs/verification.md`
- [ ] Real-machine check of the Claude Code reader (`npm run probe` on macOS)
- [ ] 60 fps on a real GPU, Safari/Firefox, Linux/Windows paths

## Phase 2 — send instructions (research only, needs maintainer approval)

- [x] Research write-up: `docs/phase2-messaging.md`
- [ ] Implementation (blocked on approval). Defaults if approved: off by default,
      explicit opt-in toggle, loopback only, every sent instruction logged in the timeline.

## Distribution

- [ ] `npx <name>` one-liner (needs final name + npm publish)
- [ ] Claude Code plugin packaging (`.claude-plugin/plugin.json`, a `/office` command
      that starts the server and prints the URL)
- [ ] GitHub repo, CI (Node 22/24 × macOS/Linux/Windows)

## Undecided `[?]`

- [?] Project name (candidates in final report)
- [?] License (MIT suggested)
- [?] Final palette and character proportions
- [?] Phase 2 approach
- [?] Linux / Windows paths for Claude Code & Codex (only macOS layout observed)
- [?] Exact Claude Code `status` values in `sessions/<pid>.json` (not observed directly;
      reader maps by keyword, see `docs/data-sources.md`)

## Ideas backlog

- Desktop notification when a session starts waiting (opt-in)
- Per-project rooms with name plates
- Theme packs (all still code-drawn)
- Tiny "office pet" that visits whoever has waited longest
