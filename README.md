# Nextoris

Voice and chat agent that edits your projects using Claude.

## Setup on the home server

```bash
npm install
cp .env.example .env.local                                   # fill in your name
cp nextoris.projects.example.json nextoris.projects.json     # add real project paths
npm run dev                                                  # http://localhost:3000
```

The backend is the Rust server in [`server/`](server/README.md): it runs Claude Code in your
project folders, one git branch per task, and streams progress to the UI. Set
`NEXT_PUBLIC_NEXTORIS_API` and `NEXT_PUBLIC_NEXTORIS_TOKEN` in `.env.local` to connect to it;
without them the UI runs on the mock agent. Architecture: [`server/ARCHITECTURE.md`](server/ARCHITECTURE.md).

Voice input needs Chrome or Edge, on `localhost` or HTTPS (for remote use: `tailscale serve`).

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
