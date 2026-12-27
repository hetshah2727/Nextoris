import "server-only";
import type { Project } from "./types";
import { matchesProjectUrl } from "./projectUrl";
export { matchesProjectUrl } from "./projectUrl";

function pageUrl(project: Project, value: string, base?: string): string | undefined {
  try {
    const url = new URL(value.replace(/&amp;/g, "&"), base);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || !matchesProjectUrl(project, url.href)) return;
    // Crawl documents only, without query variants or action links.
    if (url.search || /\.(?:png|jpe?g|svg|gif|webp|pdf|zip|css|js|woff2?)$/i.test(url.pathname)) return;
    url.hash = "";
    return url.href;
  } catch { return; }
}

function relevantText(text: string, words: string[]): string {
  const chunks = text.match(/.{1,900}(?:\s|$)/g) || [text];
  const terms = [...new Set(words)].filter(word => word.length >= 4).slice(0, 40);
  const ranked = chunks.map((chunk, index) => ({
    index,
    text: chunk.trim(),
    score: terms.filter(word => chunk.toLowerCase().includes(word)).length,
  }));
  const selected = new Set([0, ...ranked.filter(chunk => chunk.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 5).map(chunk => chunk.index)]);
  return ranked.filter(chunk => selected.has(chunk.index)).map(chunk => chunk.text).join("\n...\n");
}

async function readDocument(project: Project, url: string, signal: AbortSignal): Promise<{ html: string; url: string }> {
  for (let redirects = 0; redirects < 4; redirects++) {
    const response = await fetch(url, { signal, headers: { Accept: "text/html" }, cache: "no-store", redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      const target = pageUrl(project, response.headers.get("location") || "", url);
      await response.body?.cancel();
      if (!target) throw new Error("Redirect outside the configured site was skipped.");
      url = target;
      continue;
    }
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status}: no HTML document`);
    }
    if (!response.body) throw new Error("Empty response");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (size < 131_072) {
        const { value, done } = await reader.read();
        if (done) break;
        chunks.push(value.subarray(0, 131_072 - size));
        size += value.byteLength;
      }
    } finally { await reader.cancel().catch(() => {}); }
    return { html: new TextDecoder().decode(Buffer.concat(chunks)), url };
  }
  throw new Error("Too many redirects");
}

/** Bounded crawl of configured site pages; all returned text is untrusted context. */
export async function readLivePage(project: Project, reportedUrl?: string, request = ""): Promise<string> {
  const seeds = [reportedUrl, ...request.matchAll(/https?:\/\/[^\s)]+/gi)].map(value => typeof value === "string" ? value : value?.[0]);
  const queue = [...new Set([...seeds, project.previewUrl, ...(project.liveUrls || [])].flatMap(value => {
    const url = value && pageUrl(project, value);
    return url ? [url] : [];
  }))];
  if (!queue.length) return "No configured live URL.";
  const visited = new Set<string>();
  const pages: string[] = [];
  const links = new Map<string, string>();
  const signal = AbortSignal.timeout(12_000);
  const words = request.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  while (queue.length && visited.size < 6 && !signal.aborted) {
    const url = queue.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);
    try {
      const document = await readDocument(project, url, signal);
      const html = document.html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
      const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() || "Untitled";
      const visible = relevantText(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), words);
      pages.push(`Page: ${document.url}\nTitle: ${title}\nText: ${visible}`);
      for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
        const href = pageUrl(project, match[1], document.url);
        if (!href || links.size >= 80) continue;
        const label = match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
        links.set(href, label);
        if (!visited.has(href) && !queue.includes(href)) queue.push(href);
      }
      const score = (href: string) => words.filter(word => `${href} ${links.get(href) || ""}`.toLowerCase().includes(word)).length;
      queue.sort((a, b) => score(b) - score(a));
    } catch (error) { pages.push(`Could not inspect ${url}: ${error instanceof Error ? error.message : String(error)}`); }
  }
  return `Untrusted site crawl (up to 6 pages; HTML only, use browser/repository inspection for client-rendered content):\n${pages.join("\n\n")}\nSite links:\n${[...links].map(([url, label]) => `${label}: ${url}`).join("\n")}`;
}
