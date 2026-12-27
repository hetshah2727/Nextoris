export type ProjectType = "frontend" | "backend";

export interface Project {
  id: string;
  name: string;
  /** Spoken names Nextoris should recognise ("the shop one", "api"). */
  aliases: string[];
  type: ProjectType;
  /** Absolute path on the home server. Filled in from config later. */
  path?: string;
  /** Dev server URL shown in the preview panel (frontends). */
  previewUrl?: string;
  /** Additional live addresses for this same project, such as its Tailnet route. */
  liveUrls?: string[];
  /** Accent used for the project dot in lists. */
  color: string;
}

export type TaskStatus = "running" | "needs-you" | "done" | "failed";

export interface Task {
  id: string;
  projectId: string;
  prompt: string;
  status: TaskStatus;
  createdAt: number;
  summary?: string;
  /** Server only: the git branch holding this task's changes. */
  branch?: string;
  /** Server only: set once the result was merged or undone. */
  outcome?: "merged" | "undone";
}

export type ChatItem =
  | {
      kind: "user";
      id: string;
      text: string;
      /** frame of the shared tab at the moment of asking (JPEG data URL) */
      screenshot?: string;
      tabLabel?: string;
    }
  | { kind: "nextoris"; id: string; text: string; responseStyle?: import("./responseLearning").ResponseStyle }
  | { kind: "progress"; id: string; text: string; done: boolean }
  | {
      kind: "question";
      id: string;
      question: string;
      options: string[];
      /** Set once answered. "nextoris" = answered automatically from context. */
      answeredBy?: "nextoris" | "user";
      answer?: string;
      reason?: string;
    }
  | {
      kind: "result";
      id: string;
      projectId: string;
      branch: string;
      files: string[];
      summary: string;
    };

export type View = "home" | "projects" | "tasks" | "settings";
