# Phase 2 research: sending an instruction from the office to a session

Status: **research only. Nothing here is implemented.** Implementation waits for maintainer approval.
Researched 2026-11-14 against the public Claude Code docs. Re-check before building: these features are new and move fast.

## What we want

Click a character → type a short instruction → it reaches that session. Requirements from the brief:
view-only by default, sending must be switched on by the user, loopback only, every sent
instruction recorded in the timeline.

## What Claude Code offers today

### Cross-session messaging (`ListAgents` / `SendMessage`) — official

- Shipped in Claude Code **v2.1.224** (macOS, Linux, WSL 2); native Windows from v2.1.234. On by default.
- Same-machine delivery uses a **per-session Unix domain socket** (named pipe on Windows) and never
  touches Anthropic servers. The socket is restricted to the OS user.
- A session shows its socket in `/status` (`Peer address`, prefixed `uds:`) and exports it to hooks and
  Bash as `CLAUDE_CODE_MESSAGING_SOCKET`, with a per-session `CLAUDE_CODE_MESSAGING_TOKEN`.
  The docs explicitly mention "a script or hook to post into a session". The first line of a connection may
  be `{"type":"auth","token":"…"}` (optional on macOS/Linux, required on Windows). A connection must send a
  complete line within 30 s.
- Delivery: during an active turn the message is read **between tool calls** (a running tool is never
  interrupted); an **idle session starts a new turn** with it.
- The receiving Claude is told the message came from **another session, not from the user**:
  it cannot approve permission prompts, cannot change configuration/CLAUDE.md, slash commands in the text
  do not run, and the session's own permission prompts still fire.
- Inbound control `crossSessionInbound`: `accept` / `hold` / `refuse`. Default when unset:
  a session that prompts for permissions **delivers**; a session in bypass-permissions mode **holds** for
  approval. **VS Code extension and Desktop sessions cannot show the approval dialog**: a held message waits
  until `dialogExpiry` (default 5 min) and is then dropped.
- `refuse` drops messages **with no visible change** to the sender.
- Limits: plain text only, ~1 M characters max, burst limits per receiving inbox, loop throttling,
  at most 50 queued accepted messages.
- Cost: a delivered message **counts toward usage like a typed prompt** (it starts or extends a turn in the
  receiving session).

### Channels (`--channels`) — official, research preview

An MCP server that pushes events into a running session. Officially supported way for a *non-Claude*
program to inject messages, two-way capable. Constraints: research preview; the session must be **started
with `--channels <plugin>`** (cannot attach to an already-running session); only allow-listed plugins
(custom ones need `--dangerously-load-development-channels`); Team/Enterprise orgs must enable
`channelsEnabled`; not available on Bedrock/Vertex/Foundry. Support inside the VS Code panel is not
documented.

### Codex

No documented way to inject a message into a running Codex CLI/Desktop thread. Phase 2 would be
Claude-only; for Codex the office can offer "copy instruction" + "open folder" only.

## Options

| | A. Post to the target's inbox socket | B. Relay through a Claude session | C. agent-office as a channel |
|---|---|---|---|
| How | Our local server connects to the target session's socket and writes a message line | A small companion plugin/command in one "front desk" Claude session; the office asks it to `SendMessage` the target | Ship an MCP channel server; sessions started with `--channels` receive office messages |
| Official? | Socket + script posting is documented; **the message line format and how to find *other* sessions' sockets are not** (sessions "register themselves in files on disk") | Yes, fully | Yes, but research preview |
| VS Code panel sessions | Yes (they bind sockets), but held messages expire after 5 min with no dialog | Same as A | Unknown |
| Already-running sessions | Yes | Yes | No (needs restart with flag) |
| Extra token cost | Only the receiving turn | Receiving turn **plus** a relay turn | Only the receiving turn |
| Fragility | High: depends on undocumented registry/line format | Low | Medium (preview flags may change) |
| Install friction | None | Plugin + one running relay session | Plugin + restart sessions with a flag |

## Risks (all options)

1. **Prompt injection by proxy** — anything typed in the office becomes model input in another session.
   Mitigations: text only, length cap (e.g. 2,000 chars), no file attachments, clear "from agent-office"
   prefix, receiving session's permissions still apply (enforced by Claude Code, not by us).
2. **Local web attack surface** — today the server is GET-only. Sending adds a POST endpoint:
   keep `127.0.0.1` binding + Host check (DNS rebinding), require a per-launch random token in a custom
   header (same-origin only; no CORS), confirm dialog in the UI, rate-limit per session.
3. **Silent non-delivery** — `refuse` and expired `hold` look like success to the sender. The UI must say
   "sent — delivery not confirmed" and only flip to "delivered" when the text shows up in the target's
   transcript tail (we already read it).
4. **Wrong target** — names can collide; address by session id → socket path, never by display name.
5. **Cost surprise** — each send starts a model turn. Show this in the send box.
6. **Format drift** — undocumented parts (option A) can break on any Claude Code update; feature-detect
   and disable sending with a clear message instead of guessing.

## Failure behaviour (proposed)

| Situation | Office shows |
|---|---|
| Target ended / socket gone (`ECONNREFUSED`, `ENOENT`) | "Session is gone — not sent" |
| Socket path not found or format unknown | Send button disabled with reason |
| Burst/size refused | "Too many/too long — not sent" |
| Written to socket, not yet in transcript after 60 s | "Sent, not confirmed (the session may hold or refuse messages from other sessions)" |
| Appears in transcript | "Delivered" + timeline entry |

## Recommendation

1. **Spike A first, behind a flag** (1–2 days): on the maintainer's Mac, run `npm run probe` to see whether
   `~/.claude/sessions/<pid>.json` carries the peer address, then test posting to a session's *own* socket
   from a Bash command to learn the line format. If either is missing or unclear, stop and do B.
2. **Ship B as the supported path** if A depends on guesses: it uses only documented tools, works for VS Code
   panel sessions the same way, and costs one extra small turn.
3. Keep **C** on the roadmap for users who already run sessions with channels; revisit when channels leave
   preview.
4. Codex: copy-to-clipboard only, labelled "Codex can't receive messages yet".

Defaults if implemented: off; a visible "Allow sending" toggle per browser; loopback only; confirm before
each send; every send (text, target, time, result) appended to the session's timeline and to a local
append-only log under the project's own data directory (never inside `~/.claude` or `~/.codex`).

## Sources

- Claude Code docs — Message your other Claude Code sessions: https://code.claude.com/docs/en/cross-session-messaging
- Claude Code docs — Push events into a running session with channels: https://code.claude.com/docs/en/channels
