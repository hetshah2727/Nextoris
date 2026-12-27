# Nextoris

Voice and chat agent that edits your projects using Claude.

## Setup on the home server

```bash
npm install
cp .env.example .env                                         # fill in your name and project paths
npm run dev                                                  # http://localhost:3000
```

The backend is the Rust server in [`server/`](server/README.md): it runs Claude Code in your
project folders, one git branch per task, and streams progress to the UI. Set
`NEXT_PUBLIC_NEXTORIS_API` and `NEXT_PUBLIC_NEXTORIS_TOKEN` in `.env` to connect to it.
The Projects view can read `NEXTORIS_PROJECTS_JSON` in `.env` before the agent is connected.
Set `DATABASE_URL` in the same file to store task history and chats in PostgreSQL.
The web app can display saved history while the agent is offline.
See [`server/ARCHITECTURE.md`](server/ARCHITECTURE.md) for the architecture.

Voice input needs Chrome or Edge, on `localhost` or HTTPS (for remote use: `tailscale serve`).

## Reply feedback

With the built-in Next.js task API, rate eligible Nextoris replies with Yes or No in the main conversation. A per-project contextual bandit uses these ratings to explore and select concise or explanatory replies. Ratings are stored in this browser; Settings can clear them. This changes reply presentation, not model weights or the decision to run a task. Conversation history and shared-page context continue to help interpret the request. The separate Rust backend does not yet support this feedback loop.

For the free-floating agent ball over your other tabs, install the extension in
[`extension/`](extension/README.md) (Load unpacked, once per browser). Without it,
the ball floats in a small Picture-in-Picture window instead.

## Status

- [x] Phase 0: UI shell (chat, home cards, preview panel, toasts, voice input), running on a mock agent
- [x] Speak → share a tab → floating agent ball (extension, or PiP fallback) with screen context on each command
- [x] Phase 1: Rust server, project registry, Claude Code runs + git branch per task (not yet run against a real project)
- [ ] Phase 2: Nextoris auto-answers Claude's questions from project context (hook in place: reply API `autoAnswer`)
- [ ] Phase 3: dev-server management, live preview, click-to-select element
- [ ] Phase 4: wake word, spoken replies, polish

## Layout

- `src/components/NextorisApp.tsx`: app shell and state
- `src/components/Thread.tsx`: chat items (messages, progress, questions, results)
- `src/lib/mockAgent.ts`: fake agent run, used when no server is configured
- `src/lib/backend.ts`: client for the Rust server (REST + live WebSocket)
- `server/`: the Rust backend (see its README and ARCHITECTURE)
- `src/lib/types.ts`: shared types (Project, Task, ChatItem)
- `src/components/AgentBall.tsx`, `AgentDock.tsx`, `src/lib/useAgentSession.ts`: the agent ball and tab sharing
- `src/lib/useBallExtension.ts` + `extension/`: the on-page ball drawn by the Chrome extension
