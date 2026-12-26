# nextoris-server

The Rust backend that turns your comments into Claude Code runs on the
projects of this machine. How it works: [ARCHITECTURE.md](ARCHITECTURE.md).

## Set up on the home server (Linux)

```bash
# 1. tools
sudo apt install -y build-essential git          # C compiler is needed for TLS
curl https://sh.rustup.rs -sSf | sh              # Rust
npm install -g @anthropic-ai/claude-code         # or the native installer from claude.com/claude-code
claude                                           # once: sign in, then exit

# 2. projects
cd ~/Nextoris
cp .env.example .env                                     # set NEXTORIS_PROJECTS_JSON with your project paths

# 3. server
cd server
cp .env.example .env
openssl rand -hex 24                             # paste as NEXTORIS_TOKEN in .env
cargo build --release
./target/release/nextoris-server                 # → listening on http://0.0.0.0:8787
```

Check it: `curl http://<server-ip>:8787/api/health`.

## Connect the web app

Set `DATABASE_URL` in the repo root `.env` to persist tasks and chats in
PostgreSQL. The Rust server applies [the task history schema](migrations/001_task_history.sql)
and imports any existing JSON history once, without overwriting existing rows.
If the web app is started before the Rust server, apply the SQL migration first.
Screenshots remain in the configured data directory.

In the repo root `.env`:

```bash
NEXT_PUBLIC_NEXTORIS_API=http://<server-ip>:8787
NEXT_PUBLIC_NEXTORIS_TOKEN=<same token as server/.env>
```

Restart `npm run dev` (these values are baked in at build time). Add the web
app's address to `NEXTORIS_CORS_ORIGINS` in `server/.env` if you open it by IP,
e.g. `http://192.168.1.20:3000`. Restart the Rust server after changing
`NEXTORIS_PROJECTS_JSON`. Existing installations can still use
`NEXTORIS_PROJECTS` to point to a JSON registry file.

## Keep it running (systemd)

```ini
# /etc/systemd/system/nextoris.service
[Unit]
Description=Nextoris server
After=network-online.target

[Service]
User=<you>
WorkingDirectory=/home/<you>/Nextoris/server
ExecStart=/home/<you>/Nextoris/server/target/release/nextoris-server
Restart=on-failure
Environment=PATH=/home/<you>/.local/bin:/usr/local/bin:/usr/bin:/bin

[Install]
WantedBy=multi-user.target
```

`sudo systemctl enable --now nextoris` · logs: `journalctl -u nextoris -f`.
`PATH` must include where `claude` is installed (`which claude`).

## Plug in your APIs

Each slot works without an API. To use yours, set in `.env`:

| Slot | Switch | Needs |
|---|---|---|
| Reply (Nextoris's own words) | `NEXTORIS_REPLY_PROVIDER=http` | `REPLY_API_URL`, `REPLY_API_KEY` |
| Voice (speech in/out) | `NEXTORIS_VOICE_PROVIDER=http` | `VOICE_STT_URL`, `VOICE_TTS_URL`, `VOICE_API_KEY` |
| Prompt (comment → Claude prompt) | `NEXTORIS_PROMPT_PROVIDER=http` | `PROMPT_API_URL`, `PROMPT_API_KEY` |

The request/response shapes are in [ARCHITECTURE.md → Provider contracts](ARCHITECTURE.md#provider-contracts-http).
If your API looks different, only `src/providers/http.rs` needs adapting.

## Develop

```bash
cargo test                       # unit tests
cargo check --no-default-features   # without the HTTP adapters (no C compiler needed)
RUST_LOG=nextoris_server=debug cargo run
```

Before a project is used, commit or stash your own changes in it: Nextoris
refuses to start a task on a folder with uncommitted work, so it never mixes
your edits into its branch.
