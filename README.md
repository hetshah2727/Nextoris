# Nextoris

Voice and chat agent that edits your projects using Claude.

## Setup on the home server

```bash
npm install
cp .env.example .env.local                                   # fill in your name
cp nextoris.projects.example.json nextoris.projects.json     # add real project paths
npm run dev                                                  # http://localhost:3000
```

Voice input needs Chrome or Edge, on `localhost` or HTTPS (for remote use: `tailscale serve`).

For the free-floating agent ball over your other tabs, install the extension in
[`extension/`](extension/README.md) (Load unpacked, once per browser). Without it,
the ball floats in a small Picture-in-Picture window instead.

## Status

- [x] Phase 0: UI shell (chat, home cards, preview panel, toasts, voice input), running on a mock agent
- [x] Speak → share a tab → floating agent ball (extension, or PiP fallback) with screen context on each command
- [ ] Phase 1: project registry + real Claude Agent SDK runs + git branch per task
- [ ] Phase 2: Nextoris auto-answers Claude's questions from project context
- [ ] Phase 3: dev-server management, live preview, click-to-select element
- [ ] Phase 4: wake word, spoken replies, polish

## Layout

- `src/components/NextorisApp.tsx`: app shell and state
- `src/components/Thread.tsx`: chat items (messages, progress, questions, results)
- `src/lib/mockAgent.ts`: fake agent run; replaced by the real one in Phase 1
- `src/lib/types.ts`: shared types (Project, Task, ChatItem)
- `src/components/AgentBall.tsx`, `AgentDock.tsx`, `src/lib/useAgentSession.ts`: the agent ball and tab sharing
- `src/lib/useBallExtension.ts` + `extension/`: the on-page ball drawn by the Chrome extension
