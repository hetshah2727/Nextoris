import type { ChatItem, Project } from "./types";

// Simulates a Nextoris run so the UI can be built before the real agent
// exists. It emits the same kinds of events the real one will.

export interface MockRunHandlers {
  push: (item: ChatItem) => void;
  update: (id: string, patch: Partial<ChatItem>) => void;
  finish: (summary: string) => void;
  needsUser: () => void;
}

let seq = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${seq++}`;

/** Returns a cancel function. */
export function runMockTask(prompt: string, project: Project, h: MockRunHandlers): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));

  const p1 = uid("p");
  const p2 = uid("p");
  const p3 = uid("p");
  const askUser = /\b(page|feature|new|redesign)\b/i.test(prompt);

  at(300, () => h.push({ kind: "nextoris", id: uid("n"), text: `On it. Opening ${project.name} and starting a Claude session.` }));
  at(900, () => h.push({ kind: "progress", id: p1, text: "Reading project structure", done: false }));
  at(2000, () => {
    h.update(p1, { done: true });
    h.push({ kind: "progress", id: p2, text: project.type === "frontend" ? "Found src/components/Button.tsx" : "Found src/routes/orders.ts", done: true });
  });
  at(2800, () =>
    h.push({
      kind: "question",
      id: uid("q"),
      question: "Claude asked: which colour token should be used?",
      options: ["brand-500 from theme", "Hard-coded #22C55E", "Create a new token"],
      answeredBy: "nextoris",
      answer: "brand-500 from theme",
      reason: "The project already defines its palette in the theme file.",
    }),
  );

  if (askUser) {
    at(3800, () => {
      h.push({
        kind: "question",
        id: uid("q"),
        question: "Claude asked: should the new section be visible to logged-out visitors?",
        options: ["Yes, everyone", "Only logged-in users", "Behind a feature flag"],
      });
      h.needsUser();
    });
    return () => timers.forEach(clearTimeout);
  }

  at(3800, () => h.push({ kind: "progress", id: p3, text: "Applying changes", done: false }));
  at(5200, () => {
    h.update(p3, { done: true });
    const summary = `Done: "${prompt}"`;
    h.push({
      kind: "result",
      id: uid("r"),
      projectId: project.id,
      branch: `nextoris/${Date.now().toString(36)}`,
      files: project.type === "frontend" ? ["src/components/Button.tsx", "src/styles/theme.css"] : ["src/routes/orders.ts", "tests/orders.test.ts"],
      summary,
    });
    h.finish(summary);
  });

  return () => timers.forEach(clearTimeout);
}

/** Continues a run after the user answers a question. */
export function resumeMockTask(prompt: string, project: Project, h: MockRunHandlers): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const id = uid("p");
  timers.push(setTimeout(() => h.push({ kind: "progress", id, text: "Applying changes", done: false }), 400));
  timers.push(
    setTimeout(() => {
      h.update(id, { done: true });
      const summary = `Done: "${prompt}"`;
      h.push({ kind: "result", id: uid("r"), projectId: project.id, branch: `nextoris/${Date.now().toString(36)}`, files: ["src/app/page.tsx"], summary });
      h.finish(summary);
    }, 1800),
  );
  return () => timers.forEach(clearTimeout);
}

export { uid };
