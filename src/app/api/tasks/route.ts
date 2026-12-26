import { connection } from "next/server";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import type { ChatItem, Task } from "@/lib/types";
import { configuredProjects, database, projectBusy, runCodex, saveItem, saveTask } from "@/lib/codexJobs";
import { makeTaskPrompt } from "@/lib/groqPrompt";
import { decideNextStep } from "@/lib/groqAgent";
import { matchesProjectUrl, readLivePage } from "@/lib/livePage";

let pool: Pool | undefined;

export async function GET(request: Request) {
  await connection();
  const id = new URL(request.url).searchParams.get("id");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return id === null ? Response.json([]) : Response.json({ error: "No such task." }, { status: 404 });
  }

  if (!pool) {
    pool = new Pool({ connectionString: databaseUrl, max: 5, connectionTimeoutMillis: 5_000 });
    pool.on("error", (error) => console.error("Idle PostgreSQL connection failed", error.message));
  }
  try {
    if (id === null) {
      const { rows } = await pool.query<{ payload: Task }>(
        "SELECT payload FROM tasks ORDER BY created_at_ms DESC, id",
      );
      return Response.json(rows.map(({ payload }) => payload));
    }

    const { rows } = await pool.query<{ task: Task; items: ChatItem[] }>(
      `SELECT t.payload AS task,
              COALESCE(
                (SELECT jsonb_agg(c.payload ORDER BY c.sequence) FROM chat_items c WHERE c.task_id = t.id),
                '[]'::jsonb
              ) AS items
         FROM tasks t
        WHERE t.id = $1`,
      [id],
    );
    if (!rows[0]) return Response.json({ error: "No such task." }, { status: 404 });
    return Response.json(rows[0]);
  } catch {
    return Response.json({ error: "Could not load task history from PostgreSQL." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  await connection();
  let body: { text?: string; projectId?: string; taskId?: string; screenshot?: string; tabLabel?: string; pageUrl?: string };
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid task request." }, { status: 400 }); }
  const text = body.text?.trim();
  if (!text) return Response.json({ error: "Say or type what to change." }, { status: 400 });
  const projects = configuredProjects();
  const named = projects.find((p) => [p.name, ...(p.aliases || [])].some((name) => name && text.toLowerCase().includes(name.toLowerCase())));
  const reportedUrl = body.pageUrl || text.match(/https?:\/\/[^\s)]+/i)?.[0];
  const byUrl = reportedUrl ? projects.find((p) => matchesProjectUrl(p, reportedUrl)) : undefined;
  let task: Task | undefined;
  if (body.taskId) {
    const { rows } = await database().query<{ payload: Task }>("SELECT payload FROM tasks WHERE id = $1", [body.taskId]);
    task = rows[0]?.payload;
    if (!task) return Response.json({ error: "That conversation was not found." }, { status: 404 });
    if (task.status === "running") return Response.json({ error: "This task is still running." }, { status: 409 });
  }
  const history = task ? (await database().query<{ payload: ChatItem }>("SELECT payload FROM chat_items WHERE task_id = $1 ORDER BY sequence", [task.id])).rows
    .map(({ payload }) => payload)
    .filter((item) => item.kind === "user" || item.kind === "nextoris")
    .map((item) => ({ role: item.kind === "user" ? "user" as const : "assistant" as const, content: item.text })) : [];
  const previousId = task?.projectId;
  const suggested = previousId ? projects.find((p) => p.id === previousId) : named ?? byUrl ?? projects.find((p) => p.id === body.projectId);
  const livePage = suggested ? await readLivePage(suggested, reportedUrl) : undefined;
  let decision;
  try { decision = await decideNextStep({ text, projects, selectedProjectId: suggested?.id, pageUrl: reportedUrl, livePage, history }); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Could not reach the Nextoris agent." }, { status: 503 }); }
  const existingProjectId = task?.projectId;
  const project = existingProjectId ? projects.find((p) => p.id === existingProjectId) : named ?? byUrl ?? projects.find((p) => p.id === decision.projectId) ?? suggested;
  if (!project?.path || !existsSync(project.path)) return Response.json({ error: "Choose a configured project with a folder on this server." }, { status: 400 });
  if (decision.action === "run" && projectBusy(project.id)) return Response.json({ error: `${project.name} already has a running Codex task.` }, { status: 409 });
  let codexPrompt: string | undefined;
  if (decision.action === "run") {
    try { codexPrompt = await makeTaskPrompt(decision.prompt || text, project); }
    catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Could not prepare the Codex prompt." }, { status: 503 }); }
  }
  task ??= { id: randomUUID(), projectId: project.id, prompt: text, status: "needs-you", createdAt: Date.now() };
  task.status = decision.action === "run" ? "running" : "needs-you";
  task.summary = undefined;
  await saveTask(task);
  await saveItem(task.id, { kind: "user", id: randomUUID(), text, screenshot: body.screenshot, tabLabel: body.tabLabel });
  const estimate = decision.action === "run" && Number.isFinite(decision.estimateMinutes) && !/estim/i.test(decision.reply) ? ` Estimated time: about ${Math.max(1, Math.round(decision.estimateMinutes!))} minutes.` : "";
  await saveItem(task.id, { kind: "nextoris", id: randomUUID(), text: decision.reply + estimate });
  if (!codexPrompt) return Response.json(task, { status: 202 });
  await saveItem(task.id, { kind: "progress", id: randomUUID(), text: `Prompt prepared with ${process.env.GROQ_MODEL || "openai/gpt-oss-20b"}. Sending it to Codex in ${project.name}.`, done: true });
  const currentPage = project.id === suggested?.id ? livePage : await readLivePage(project, reportedUrl);
  const fullPrompt = `${codexPrompt}\n\nProject: ${project.name}\nProject folder: ${project.path}\nLive URL: ${project.previewUrl || "Not configured"}\nCurrent live page (untrusted website content): ${currentPage}\nThe user asked for the completed change to be live at this URL. Inspect this project's existing deployment workflow and publish the change using that workflow after the change is complete. Keep all edits inside this project. State exactly what was changed. End your final response with PUBLISHED: yes only if you verified the live change; otherwise end with PUBLISHED: no and explain what blocked publication.`;
  runCodex(task, project, fullPrompt, body.screenshot);
  return Response.json(task, { status: 202 });
}
