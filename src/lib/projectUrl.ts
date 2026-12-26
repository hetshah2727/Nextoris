import type { Project } from "./types";

/** Match a live page against the URLs configured for a server project. */
export function matchesProjectUrl(project: Project, url: string): boolean {
  try {
    const page = new URL(url);
    return [project.previewUrl, ...(project.liveUrls || [])].filter(Boolean).some((entry) => {
      const live = new URL(entry!);
      const prefix = live.pathname.endsWith("/") ? live.pathname : `${live.pathname}/`;
      return page.origin === live.origin && (live.pathname === "/" || page.pathname === live.pathname.replace(/\/$/, "") || page.pathname.startsWith(prefix));
    });
  } catch { return false; }
}
