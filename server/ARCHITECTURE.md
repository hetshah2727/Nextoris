# Nextoris architecture

Nextoris lets you change the code of projects on your home server by talking or
typing. You use the web app on your laptop; the work happens on the server.

```text
 LAPTOP (8 GB, Wi-Fi)                         HOME SERVER (16 GB)
 ┌───────────────────────────┐                ┌─────────────────────────────────────────────────┐
 │ Browser                   │   HTTP + WS    │ Next.js web app  :3000   (UI only)              │
 │  • Nextoris web app       │◄──────────────►│                                                 │
 │  • voice (browser speech  │                │ nextoris-server  :8787   (Rust, this folder)    │
 │    or your voice API)     │◄──────────────►│  ├─ API + WebSocket          api.rs             │
 │  • shared tab + agent ball│   token auth   │  ├─ task orchestrator        agent/mod.rs       │
 └───────────────────────────┘                │  ├─ Claude Code runner       agent/claude.rs ──►│ claude -p (CLI)
                                              │  ├─ git branch per task      agent/git.rs    ──►│ git
                                              │  ├─ storage (JSON files)     store.rs           │
                                              │  └─ provider slots           providers/      ──►│ your 3 APIs
                                              │                                                 │
                                              │ /srv/projects/shopfront, /srv/projects/api, …   │
                                              └─────────────────────────────────────────────────┘
```

The browser talks to the Rust server directly (REST for actions, one WebSocket
for live updates). The Next.js app only serves the UI. Claude's model runs in
Anthropic's cloud; the server runs the Claude Code CLI, which edits files in
the project folders.

## What happens when you say something

```text
"make the checkout button green"  (+ screenshot of the shared tab)
   │
   ▼  POST /api/tasks
1. Task created (or continued, when sent inside a task's chat). Your message is
   added to the chat; the screenshot is saved to data/shots/.
2. Reply API → "On it. Opening Shopfront…" (acknowledge)
3. Project lock: one Claude run per project at a time (runs share the folder).
   A second task on the same project waits and says so in its chat.
4. Git: a new task gets its own branch `nextoris/<task>` from the current
   branch (refuses if the folder has uncommitted changes of yours).
   A follow-up switches back to its task's branch.
5. Prompt API → the prompt Claude receives (your words + project + screenshot path).
6. Claude Code runs headless in the project folder:
     claude -p --output-format stream-json --verbose --permission-mode acceptEdits
            --allowedTools … --append-system-prompt <protocol> [--resume <session>]
   Every tool call becomes a progress line in the chat, live
   ("Reading src/Button.tsx", "Running `npm run lint`").
7. Everything Claude changed is committed on the task branch (as "Nextoris").
8. Claude asked a question?
     → Reply API may answer it from context ("Answered by Nextoris"), then Claude
       continues in the same session (max 3 in a row).
     → otherwise the question goes to you: status "needs-you", toast, options in
       the chat. Your pick (or a typed reply) resumes the same Claude session.
9. Done: result card with the branch, the changed files (git diff against the
   base) and a one-line summary (Reply API). Status "done".
10. You review, then Merge (into the base branch, --no-ff) or Undo (delete the branch).
```

Statuses: `running` → `needs-you` ⇄ `running` → `done` | `failed`.
Stopping a run (`POST /cancel`) kills the Claude process; what it changed so far
is committed on the task branch, so Undo still removes it cleanly.

### How Claude asks a question

Headless Claude Code can't prompt in a terminal, so Nextoris appends a short
protocol to its system prompt (`agent/claude.rs` → `PROTOCOL`): don't touch git,
and if a decision is needed, end the reply with

````text
```nextoris-question
{"question": "Should the banner show to logged-out visitors?", "options": ["Yes, everyone", "Only logged-in users"]}
```
````

The server parses that block into a question card. Answers go back with
`--resume <session>`, so Claude keeps its full memory of the task.

## The three API slots

Each slot is a Rust trait with a built-in default, so everything runs before any
API is connected. Set `NEXTORIS_<SLOT>_PROVIDER=http` with a URL and key to use
yours.

| Slot | Used for | Default without an API | Trait |
|---|---|---|---|
| **Reply** (to-and-fro) | acknowledge, auto-answer Claude's questions, summarise results | fixed wording; every question goes to you; summary = Claude's last line | `ReplyProvider` |
| **Voice** (to-and-fro) | speech-to-text, text-to-speech | none: the browser's own speech recognition | `VoiceProvider` |
| **Prompt** (agentic) | your comment → the prompt Claude Code gets | a template: comment + project + screenshot + house rules | `PromptProvider` |

### Provider contracts (http)

All calls are `POST` with `Authorization: Bearer <KEY>`. These are Nextoris's own
shapes; when you share your real API, only the small request/response mapping
in `providers/http.rs` changes.

```text
REPLY_API_URL
  { "kind": "ack",        "context": { comment, project, followUp } }                  → { "text": "…" }
  { "kind": "autoAnswer", "context": { comment, project, question, options, claudeText } }
                                                     → { "answer": "<one of options>", "reason": "…" }  or { "answer": null }
  { "kind": "summarize",  "context": { comment, project, claudeText, files } }          → { "text": "…" }

PROMPT_API_URL
  { comment, project: { id, name, type, path }, screenshotPath, tabLabel, followUp }    → { "prompt": "…" }

VOICE_STT_URL   raw audio bytes (Content-Type = recording MIME)                          → { "text": "…" }
VOICE_TTS_URL   { "text": "…" }                                                          → audio bytes (Content-Type e.g. audio/mpeg)
```

Failure rules: if the Reply API fails, Nextoris uses its built-in wording and
keeps going (a chat line is never worth failing a task). If the Prompt API fails,
the turn fails without starting Claude, so Claude never gets a prompt you didn't
intend. An auto-answer that isn't one of the offered options is ignored and the
question goes to you.

## Server API

All routes except `/api/health` need the token: `Authorization: Bearer <token>`,
or `?token=` where a header can't be sent (WebSocket, `<img>`).

| Method | Path | Body → Response |
|---|---|---|
| GET | `/api/health` | → `{ ok, providers, voice }` |
| GET | `/api/projects` | → `Project[]` (from `nextoris.projects.json`, read fresh each time) |
| GET | `/api/tasks` | → `Task[]`, newest first |
| GET | `/api/tasks/{id}` | → `{ task, items: ChatItem[] }` |
| POST | `/api/tasks` | `{ text, projectId?, taskId?, screenshot?, tabLabel? }` → `Task` |
| POST | `/api/tasks/{id}/answer` | `{ questionId, option }` → `Task` |
| POST | `/api/tasks/{id}/cancel` | → `{ stopped: true }` |
| POST | `/api/tasks/{id}/merge` | → `Task` (outcome `merged`) |
| POST | `/api/tasks/{id}/undo` | → `Task` (outcome `undone`) |
| GET | `/api/shots/{file}` | → JPEG |
| POST | `/api/voice/transcribe` | audio → `{ text }` (501 without a voice API) |
| POST | `/api/voice/speak` | `{ text }` → audio (501 without a voice API) |
| GET | `/ws` | live events |

Errors are `{ "error": "<one readable sentence>" }` with a fitting status
(400 bad input, 404 unknown, 409 conflict such as "still working").

`Task`, `ChatItem` and `Project` serialise exactly as `src/lib/types.ts` defines
them. WebSocket events:

```text
{ "type": "task", "task": Task }                      a task was created or changed: replace by id
{ "type": "item", "taskId": "…", "item": ChatItem }   a chat item was added or changed: upsert by id
{ "type": "resync" }                                  you missed events: refetch
```

## Storage

With `DATABASE_URL` configured, `tasks` and `chat_items` in PostgreSQL hold task
status, results, and chat history. On first startup the server imports existing
JSON history. The layout below describes the JSON fallback and the local
screenshot directory used in either mode.

```text
server/data/tasks.json          every task
server/data/chats/<task>.json   each task's chat
server/data/shots/<file>.jpg    screenshots sent with commands
```

Plain JSON, written atomically (temp file + rename). Tasks left `running` by a
crash or restart are marked `failed` on start. To start fresh, stop the server
and delete `data/`.

## Security

- The server can make Claude edit code, so it refuses to listen on the network
  without `NEXTORIS_TOKEN`. Keep it to your home network; for access from outside,
  use a VPN such as Tailscale, never a public port.
- The token sits in the web app's `NEXT_PUBLIC_NEXTORIS_TOKEN`, so anyone who can
  open the web app can use it. That's fine on a home network you control.
- Claude runs in `acceptEdits` mode with an allow-list of commands
  (`CLAUDE_ALLOWED_TOOLS`): it can edit files and run checks like lint/test/build,
  not arbitrary shell commands. Widen the list deliberately.
- Every change lands on its own branch; nothing reaches your main branch until
  you press Merge.

## Resource use

The server process itself is small (tens of MB). Each running task adds one
Claude Code process (~300–500 MB). Project dev servers you preview are the heavy
part (~1–2 GB each for Next.js). Runs on the same project are serialised; runs on
different projects go in parallel.

## Code map

| File | Role |
|---|---|
| `src/main.rs` | startup: config, providers, Claude check, serve |
| `src/config.rs` | environment / `.env` settings |
| `src/model.rs` | `Project`, `Task`, `ChatItem`, `Event` (the JSON contract with the UI) |
| `src/store.rs` | JSON file storage |
| `src/app.rs` | shared state: storage + live events + project locks + cancel handles |
| `src/api.rs` | REST routes, token check, WebSocket |
| `src/agent/mod.rs` | the orchestrator (steps 1–10 above), merge, undo |
| `src/agent/claude.rs` | runs `claude -p`, parses `stream-json`, the question protocol |
| `src/agent/git.rs` | branch, commit, diff, merge, discard |
| `src/providers/` | the three slots: traits (`mod.rs`), defaults (`mock.rs`), HTTP adapters (`http.rs`) |
| `../src/lib/backend.ts` | the web app's client for this API |
