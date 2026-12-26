import "server-only";

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import { Pool } from "pg";
import type { ChatItem, Project, Task } from "./types";
import { verifyLive } from "./verifyLive";

const jobState = globalThis as typeof globalThis & { __nextorisJobs?: Map<string, ChildProcessWithoutNullStreams> };
const jobs = jobState.__nextorisJobs ??= new Map<string, ChildProcessWithoutNullStreams>();
let pool: Pool | undefined;

export function database(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing.");
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 5_000 });
  return pool;
}

export function configuredProjects(): Project[] {
  const value = JSON.parse(process.env.NEXTORIS_PROJECTS_JSON || "[]") as Project[];
  if (!Array.isArray(value)) throw new Error("NEXTORIS_PROJECTS_JSON must be an array.");
  return value;
}

export async function saveTask(task: Task) {
  await database().query("INSERT INTO tasks (id, payload) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload", [task.id, task]);
}

export async function saveItem(taskId: string, item: ChatItem) {
  await database().query("INSERT INTO chat_items (task_id, id, payload) VALUES ($1, $2, $3) ON CONFLICT (task_id, id) DO UPDATE SET payload = EXCLUDED.payload", [taskId, item.id, item]);
}

export function projectBusy(projectId: string): boolean {
  return [...jobs.keys()].some((id) => id.startsWith(`${projectId}:`));
}

export function cancelJob(taskId: string): boolean {
  const entry = [...jobs.entries()].find(([id]) => id.endsWith(`:${taskId}`));
  if (!entry) return false;
  entry[1].kill();
  return true;
}

export function runCodex(task: Task, project: Project, prompt: string, screenshot?: string, requestText = task.prompt): void {
  const args = ["exec", "--ignore-user-config", "--disable", "apps", "--disable", "unified_exec", "--json", "--approve-for-me", "--skip-git-repo-check", "--cd", project.path!, "-"];
  let imageDir: string | undefined;
  if (screenshot) {
    const match = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(screenshot);
    if (match) {
      const bytes = Buffer.from(match[2], "base64");
      if (bytes.length <= 5_000_000) {
        imageDir = mkdtempSync(/* turbopackIgnore: true */ path.join(tmpdir(), "nextoris-shot-"));
        const imagePath = path.join(imageDir, `shared-tab.${match[1] === "jpeg" ? "jpg" : "png"}`);
        writeFileSync(/* turbopackIgnore: true */ imagePath, bytes);
        args.splice(-1, 0, "--image", imagePath);
      }
    }
  }
  const child = spawn(/* turbopackIgnore: true */ process.env.NEXTORIS_CODEX_BIN || "codex", args, {
    cwd: project.path, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, ...(process.env.NEXTORIS_CODEX_HOME ? { CODEX_HOME: process.env.NEXTORIS_CODEX_HOME } : {}) },
  });
  jobs.set(`${project.id}:${task.id}`, child);
  let launchError = "";
  const completion = new Promise<number | null>((resolve) => {
    child.once("error", (error) => { launchError = error.message; resolve(null); });
    child.once("close", resolve);
  });
  child.stdin.on("error", () => {});
  child.stdin.end(prompt);
  void (async () => {
    let lastMessage = "";
    let errorTail = "";
    child.stderr.on("data", (chunk: Buffer) => { errorTail = (errorTail + chunk.toString()).slice(-1500); });
    for await (const line of readline.createInterface({ input: child.stdout })) {
      let event: { type?: string; item?: { type?: string; text?: string; command?: string }; message?: string };
      try { event = JSON.parse(line); } catch { continue; }
      if (event.type === "item.completed" && event.item?.type === "agent_message" && event.item.text) lastMessage = event.item.text;
      if (event.type === "item.started" && event.item?.type === "command_execution" && event.item.command) {
        await saveItem(task.id, { kind: "progress", id: randomUUID(), text: `Codex: ${event.item.command.slice(0, 180)}`, done: false });
      }
    }
    const code = await completion;
    const verification = code === 0 ? await verifyLive(project, requestText, lastMessage) : { verified: false, reason: "Codex did not complete successfully." };
    await saveItem(task.id, { kind: "progress", id: randomUUID(), text: `Live verification: ${verification.reason}`, done: verification.verified });
    const done = code === 0 && verification.verified;
    task.status = done ? "done" : code === 0 ? "needs-you" : "failed";
    if (errorTail) console.error("Codex diagnostics", task.id, errorTail);
    task.summary = (done ? `Done. ${verification.reason}` : code === 0
      ? `Codex finished, but the live result needs review. ${verification.reason}`
      : `Codex could not complete the task. ${launchError || lastMessage || `Process exited with code ${code}.`} Check the server log for diagnostics.`).slice(0, 1200);
    await saveTask(task);
    await saveItem(task.id, { kind: "nextoris", id: randomUUID(), text: task.summary });
  })().catch(async (error) => {
    task.status = "failed";
    task.summary = error instanceof Error ? error.message : String(error);
    await saveTask(task).catch(console.error);
  }).finally(() => {
    jobs.delete(`${project.id}:${task.id}`);
    if (imageDir) rmSync(/* turbopackIgnore: true */ imageDir, { recursive: true, force: true });
  });
}
