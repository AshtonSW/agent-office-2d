# Data sources

These formats are **observed, not documented** by their vendors. They can change in any
release. The readers ignore unknown fields, skip broken lines, and never let one bad
file break the snapshot.

Observation date: 2026-11-14, macOS (arm64). Only key names, value types and enum-like
`type` values were inspected — no conversation content was read or stored.

## Claude Code

| Path | Meaning |
|---|---|
| `~/.claude/sessions/<pid>.json` | One file per running session |
| `~/.claude/projects/<cwd with / and . replaced by ->/<sessionId>.jsonl` | Transcript, one event per line |
| `~/.claude/projects/<…>/<sessionId>/subagents/*.jsonl` | Sub-agent transcripts (newer versions) |

**Verification status: not verified on this machine.** Access to `~/.claude` is a
protected location for the tool that built this project, so the layout above comes
from the project brief. The reader is written defensively against it. Run
`npm run probe` on your machine: it prints **only key names and types**, never values,
so you can confirm or correct this page.

### `sessions/<pid>.json` (expected fields)

`pid`, `sessionId`, `cwd`, `name`, `status`, `startedAt`, `updatedAt`, possibly
`entrypoint`/`kind`. Timestamps may be ISO strings or epoch ms; both are accepted.

- Liveness: `process.kill(pid, 0)`. `ESRCH` → dead (stale file, ignored).
  `EPERM` → alive (owned by another user).
- `status` is mapped by keyword because exact values were not observed:
  - contains `wait`, `permission`, `approval`, `input`, `ask` → **waiting**
  - contains `busy`, `run`, `work`, `think`, `tool`, `stream` → **working**
  - contains `idle`, `ready`, `done` → **idle**
  - anything else → decided from the transcript tail.

### Transcript lines (`*.jsonl`)

Fields used: `type` (`user` / `assistant` / others ignored), `timestamp`, `cwd`,
`isSidechain`, `entrypoint`, `message.role`, `message.content[]` items of type
`text`, `tool_use` (`name`, `id`), `tool_result` (`tool_use_id`), `message.stop_reason`.

Only the last 256 KiB of each transcript is read.

### Never read

`~/.claude/sessions/*.key` and any credential-looking file (see `src/server/lib/safe-fs.js`).

### VS Code panel sessions

The VS Code extension runs the same Claude Code engine, so its sessions appear in the
same directories. The `entrypoint` field (when present) is shown as a badge
(`cli` / `vscode` / other).

## Codex CLI / Codex Desktop

**Verified on this machine** (26 rollout files, 5,846 lines, 0 unparsable).

| Path | Meaning |
|---|---|
| `~/.codex/sessions/YYYY/MM/DD/rollout-<YYYY-MM-DDTHH-MM-SS>-<uuid>.jsonl` | One thread |
| `~/.codex/session_index.jsonl` | `{ id, thread_name, updated_at }` per thread |

### Line envelope

Every line: `{ timestamp: ISO string, ordinal: int, type: string, payload: object }`.
Observed `type`: `session_meta` (always line 1), `event_msg`, `response_item`,
`turn_context`, `token_usage_record`, `world_state`, `compacted`.

### `session_meta.payload`

Used: `id` / `session_id`, `timestamp`, `cwd`, `originator` (e.g. `Codex Desktop`),
`cli_version`, `source` (string such as `vscode`, or an object like `{ subagent: … }`),
`thread_source` (`user`, `guardian_review`, …), `parent_thread_id`.

**Dropped at parse time:** `creator_user_id`, `creator_account_id`,
`base_instructions` (large, not needed), `runtime_workspace_roots`.

### Events used for state (`event_msg.payload.type`)

| Event | Estimated state |
|---|---|
| `task_started` | working |
| `task_complete`, `turn_aborted` | idle |
| `*approval_request*`, `request_user_input` (not observed here, known from CLI) | waiting |
| `item_completed` with `item.type` | activity line in the timeline |

`response_item.payload.type` (`message`, `function_call`, `custom_tool_call`, `reasoning`)
also counts as activity.

### No live status file

Codex has no per-process status file, so the state is **estimated** from the last record
time and last event. The UI labels Codex states "estimated". A Codex thread is
considered present in the office if its file changed within the last 2 hours
(`--codex-window` to change), and "working" degrades to idle if nothing was written
for 10 minutes.

### Sub-agents

Most threads on the observed machine were child threads (`parent_thread_id` set,
`source.subagent`). They are drawn as small characters next to their parent when the
parent is present, otherwise as a normal small character.

## Other files seen in `~/.codex` (not read)

`auth.json`, `config.toml`, sqlite databases, `memories*`, `logs_*`. None of these are
opened.
