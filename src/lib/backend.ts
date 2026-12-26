import type { ChatItem, Project, Task } from "./types";

// Client for the Rust server in server/ (see server/ARCHITECTURE.md).
// Without a Rust server URL, the web app can still list the configured projects.
//
// NEXT_PUBLIC_ values are inlined into the browser bundle at build time, so
// they must be read with their literal names.

const BASE = (process.env.NEXT_PUBLIC_NEXTORIS_API ?? "").replace(/\/+$/, "");
const TOKEN = process.env.NEXT_PUBLIC_NEXTORIS_TOKEN ?? "";
const WEB_BASE = process.env.NEXT_PUBLIC_NEXTORIS_BASE_PATH ?? "";

export const backendEnabled = BASE !== "";

/** Pushed by the server over the WebSocket. */
export type ServerEvent =
  | { type: "task"; task: Task }
  | { type: "item"; taskId: string; item: ChatItem }
  | { type: "resync" };

export class BackendError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit, base = BASE): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(TOKEN && base === BASE ? { Authorization: `Bearer ${TOKEN}` } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let message = `Server answered ${res.status}`;
    try {
      message = ((await res.json()) as { error?: string }).error ?? message;
    } catch {}
    throw new BackendError(message, res.status);
  }
  return (await res.json()) as T;
}

const post = <T>(path: string, body?: unknown) =>
  call<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

/** Screenshot URLs from the server are relative and need the token, since <img> can't send headers. */
function absolutize(item: ChatItem): ChatItem {
  if (item.kind === "user" && item.screenshot?.startsWith("/")) {
    const sep = item.screenshot.includes("?") ? "&" : "?";
    return { ...item, screenshot: `${BASE}${item.screenshot}${TOKEN ? `${sep}token=${encodeURIComponent(TOKEN)}` : ""}` };
  }
  return item;
}

export const backend = {
  async projects() {
    const res = await fetch(`${WEB_BASE}/api/projects/`);
    if (!res.ok) throw new BackendError("Could not load the configured projects.", res.status);
    const projects = (await res.json()) as Project[];
    return projects.length || !backendEnabled ? projects : call<Project[]>("/api/projects");
  },
  tasks: () => backendEnabled ? call<Task[]>("/api/tasks") : call<Task[]>("/api/tasks/", undefined, WEB_BASE),
  async task(id: string) {
    if (!backendEnabled) {
      return call<{ task: Task; items: ChatItem[] }>(`/api/tasks/?id=${encodeURIComponent(id)}`, undefined, WEB_BASE);
    }
    const r = await call<{ task: Task; items: ChatItem[] }>(`/api/tasks/${encodeURIComponent(id)}`);
    return { task: r.task, items: r.items.map(absolutize) };
  },
  send: (body: { text: string; projectId?: string; taskId?: string; screenshot?: string; tabLabel?: string }) =>
    post<Task>("/api/tasks", body),
  answer: (taskId: string, questionId: string, option: string) =>
    post<Task>(`/api/tasks/${encodeURIComponent(taskId)}/answer`, { questionId, option }),
  cancel: (taskId: string) => post<{ stopped: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}/cancel`),
  merge: (taskId: string) => post<Task>(`/api/tasks/${encodeURIComponent(taskId)}/merge`),
  undo: (taskId: string) => post<Task>(`/api/tasks/${encodeURIComponent(taskId)}/undo`),

  /**
   * Live task and chat updates. Reconnects by itself (1s, 2s, 4s … up to 15s)
   * and calls onEvent({type:"resync"}) after every reconnect, so the caller
   * refetches whatever it missed. Returns a function that closes it.
   */
  subscribe(onEvent: (e: ServerEvent) => void, onStatus?: (connected: boolean) => void): () => void {
    let ws: WebSocket | null = null;
    let closed = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const open = () => {
      const url = `${BASE.replace(/^http/, "ws")}/ws${TOKEN ? `?token=${encodeURIComponent(TOKEN)}` : ""}`;
      ws = new WebSocket(url);
      ws.onopen = () => {
        if (retry > 0) onEvent({ type: "resync" });
        retry = 0;
        onStatus?.(true);
      };
      ws.onmessage = (m) => {
        try {
          const e = JSON.parse(String(m.data)) as ServerEvent;
          onEvent(e.type === "item" ? { ...e, item: absolutize(e.item) } : e);
        } catch {}
      };
      ws.onclose = () => {
        onStatus?.(false);
        if (closed) return;
        timer = setTimeout(open, Math.min(15_000, 1000 * 2 ** retry++));
      };
    };
    open();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    };
  },
};
