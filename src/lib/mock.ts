import type { Project, Task } from "./types";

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

/** Tasks per day for the activity grid (35 days, oldest first). */
export const mockActivity: number[] = [
  0, 1, 3, 2, 0, 0, 1, 4, 5, 2, 3, 1, 0, 0, 2, 6, 4, 3, 5, 1, 0, 3, 2, 5, 7, 4, 1, 0, 2, 3, 1, 0, 0, 0, 0,
];
