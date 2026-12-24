"use client";

import { FlaskConical, Globe, RotateCw, Terminal, X } from "lucide-react";
import type { Project } from "@/lib/types";

export function PreviewPanel({ project, onClose }: { project: Project; onClose: () => void }) {
  const url = project.previewUrl ?? (project.type === "frontend" ? "http://localhost:3001" : "http://localhost:4000");

  return (
    <section className="nx-rise flex w-[42%] min-w-[360px] shrink-0 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface-2">
      <header className="flex h-[66px] shrink-0 items-center gap-2 px-5">
        <span className="h-3.5 w-1 rounded-full" style={{ background: project.color }} />
        <span className="text-note font-medium text-label">{project.name}</span>
        <span className="inline-flex h-[22px] items-center rounded-full bg-surface-3 px-2.5 text-micro font-medium text-label-2">{project.type}</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" title="Reload" className="grid size-[34px] place-items-center rounded-lg transition-colors duration-150 hover:bg-hover">
            <RotateCw size={15} strokeWidth={1.714} />
          </button>
          <button type="button" title="Close preview" onClick={onClose} className="grid size-[34px] place-items-center rounded-lg transition-colors duration-150 hover:bg-hover">
            <X size={16} strokeWidth={1.714} />
          </button>
        </div>
      </header>

      {project.type === "frontend" ? (
        <div className="flex flex-1 flex-col px-5 pb-5">
          <div className="mb-3 flex h-[34px] items-center gap-2 rounded-full border border-hairline bg-surface px-3 font-mono text-micro text-label-3">
            <Globe size={13} /> {url}
          </div>
          {project.previewUrl ? (
            <iframe src={project.previewUrl} title={`${project.name} preview`} className="flex-1 rounded-2xl border border-hairline bg-surface" />
          ) : (
            <div className="grid flex-1 place-items-center rounded-2xl border border-dashed border-gray-6 bg-surface text-center text-note text-label-3">
              <div>
                <Globe className="mx-auto mb-2" size={20} strokeWidth={1.714} />
                Live preview appears here once the dev server
                <br />
                for this project is connected.
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="nx-scroll flex-1 space-y-3 overflow-y-auto px-5 pb-5">
          <div className="nx-card">
            <div className="mb-2 flex items-center gap-2 text-note font-medium text-label">
              <FlaskConical size={15} strokeWidth={1.714} /> Tests
            </div>
            <div className="text-micro text-label-3">Run after each task. Results show here.</div>
          </div>
          <div className="nx-card">
            <div className="mb-2 text-note font-medium text-label">Sample request</div>
            <pre className="overflow-x-auto rounded-xl bg-surface-2 p-2.5 font-mono text-[12px] text-label-2">GET {url}/health{"\n"}→ 200 {"{"} &quot;ok&quot;: true {"}"}</pre>
          </div>
          <div className="rounded-2xl border border-black/10 bg-button-ink p-4 text-white">
            <div className="mb-2 flex items-center gap-2 text-note font-medium">
              <Terminal size={15} strokeWidth={1.714} /> Server logs
            </div>
            <pre className="font-mono text-[12px] text-white/60">waiting for server…</pre>
          </div>
        </div>
      )}
    </section>
  );
}
