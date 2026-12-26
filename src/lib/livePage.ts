import "server-only";
import type { Project } from "./types";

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

/** A small, untrusted snapshot of the configured live page for task context. */
export async function readLivePage(project: Project, reportedUrl?: string): Promise<string> {
  const url = reportedUrl && matchesProjectUrl(project, reportedUrl) ? reportedUrl : project.previewUrl;
  if (!url || !matchesProjectUrl(project, url)) return "No configured live URL.";
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000), headers: { Accept: "text/html" }, cache: "no-store", redirect: "manual" });
    if (!response.body) return `${url}: HTTP ${response.status}`;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < 65_536) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const html = new TextDecoder().decode(Buffer.concat(chunks).subarray(0, 65_536));
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() || "Untitled";
    const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2_000);
    return `Fetched ${url}: HTTP ${response.status}; title: ${title}; visible page text: ${visible}`;
  } catch (error) {
    return `Could not fetch ${url}: ${error instanceof Error ? error.message : String(error)}`;
  }
}
