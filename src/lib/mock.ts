import type { ChatItem, Project, Task } from "./types";

// Placeholder data for the UI phase. Real projects will come from the
// project registry on the home server.

export const mockProjects: Project[] = [
  { id: "shop", name: "Shopfront", aliases: ["shop", "store"], type: "frontend", color: "var(--color-bar-yellow)" },
  { id: "dash", name: "Admin Dashboard", aliases: ["dashboard", "admin"], type: "frontend", color: "var(--color-bar-purple)" },
  { id: "api", name: "Orders API", aliases: ["api", "orders"], type: "backend", color: "var(--color-sky)" },
  { id: "auth", name: "Auth Service", aliases: ["auth", "login"], type: "backend", color: "var(--color-sage)" },
];

const hour = 3_600_000;
const now = Date.now();

export const mockTasks: Task[] = [
  { id: "t1", projectId: "shop", prompt: "Make the checkout button green", status: "done", createdAt: now - 2 * hour, summary: "Updated Button variant in checkout" },
  { id: "t2", projectId: "api", prompt: "Add pagination to /orders", status: "done", createdAt: now - 5 * hour, summary: "Added limit/offset query params" },
  { id: "t3", projectId: "dash", prompt: "Dark mode for the sidebar", status: "needs-you", createdAt: now - 26 * hour },
];

/** The conversation behind each task (later: the Claude session's transcript). */
export const mockChats: Record<string, ChatItem[]> = {
  t1: [
    { kind: "user", id: "t1-u", text: "Make the checkout button green" },
    { kind: "nextoris", id: "t1-n", text: "On it. Opening Shopfront and starting a Claude session." },
    { kind: "progress", id: "t1-p1", text: "Reading project structure", done: true },
    { kind: "progress", id: "t1-p2", text: "Found src/components/Button.tsx", done: true },
    {
      kind: "question",
      id: "t1-q",
      question: "Claude asked: which colour token should be used?",
      options: ["brand-500 from theme", "Hard-coded #22C55E", "Create a new token"],
      answeredBy: "nextoris",
      answer: "brand-500 from theme",
      reason: "The project already defines its palette in the theme file.",
    },
    { kind: "progress", id: "t1-p3", text: "Applying changes", done: true },
    { kind: "result", id: "t1-r", projectId: "shop", branch: "nextoris/checkout-green", files: ["src/components/Button.tsx", "src/styles/theme.css"], summary: "Updated Button variant in checkout" },
  ],
  t2: [
    { kind: "user", id: "t2-u", text: "Add pagination to /orders" },
    { kind: "nextoris", id: "t2-n", text: "On it. Opening Orders API and starting a Claude session." },
    { kind: "progress", id: "t2-p1", text: "Reading project structure", done: true },
    { kind: "progress", id: "t2-p2", text: "Found src/routes/orders.ts", done: true },
    { kind: "progress", id: "t2-p3", text: "Applying changes", done: true },
    { kind: "result", id: "t2-r", projectId: "api", branch: "nextoris/orders-pagination", files: ["src/routes/orders.ts", "tests/orders.test.ts"], summary: "Added limit/offset query params" },
  ],
  t3: [
    { kind: "user", id: "t3-u", text: "Dark mode for the sidebar" },
    { kind: "nextoris", id: "t3-n", text: "On it. Opening Admin Dashboard and starting a Claude session." },
    { kind: "progress", id: "t3-p1", text: "Reading project structure", done: true },
    { kind: "progress", id: "t3-p2", text: "Found src/components/Sidebar.tsx", done: true },
    {
      kind: "question",
      id: "t3-q",
      question: "Claude asked: should dark mode follow the system setting?",
      options: ["Follow the system", "Always dark", "Add a toggle"],
    },
  ],
};

/** Tasks per day for the activity grid (35 days, oldest first). */
export const mockActivity: number[] = [
  0, 1, 3, 2, 0, 0, 1, 4, 5, 2, 3, 1, 0, 0, 2, 6, 4, 3, 5, 1, 0, 3, 2, 5, 7, 4, 1, 0, 2, 3, 1, 0, 0, 0, 0,
];
