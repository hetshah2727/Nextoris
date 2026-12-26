"use client";

import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import type { Project } from "@/lib/types";

interface Props {
  projects: Project[];
  projectId: string;
  onProject: (id: string) => void;
  label: string;
  align?: "start" | "end";
}

export function ProjectPicker({ projects, projectId, onProject, label, align = "start" }: Props) {
  const selected = projects.find((project) => project.id === projectId);

  return (
    <Select.Root value={selected?.id ?? ""} onValueChange={onProject} disabled={projects.length === 0}>
      <Select.Trigger
        aria-label={label}
        className="group inline-flex min-h-8 max-w-40 cursor-pointer items-center gap-2 rounded-full px-2.5 text-note text-label-2 transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-label-3 data-[state=open]:bg-surface-3 disabled:cursor-default disabled:text-label-3"
      >
        {selected && <span aria-hidden="true" className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: selected.color }} />}
        <span className="min-w-0 truncate"><Select.Value placeholder="No projects" /></span>
        <Select.Icon asChild>
          <ChevronDown aria-hidden="true" size={14} className="shrink-0 text-label-3 group-data-[state=open]:rotate-180" />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Content
          position="popper"
          align={align}
          sideOffset={6}
          collisionPadding={10}
          className="z-50 max-h-(--radix-select-content-available-height) min-w-40 max-w-[calc(100vw-20px)] overflow-hidden rounded-xl border border-hairline bg-surface text-note text-label shadow-[0_8px_24px_rgba(0,0,0,0.10)]"
        >
          <Select.ScrollUpButton className="grid h-6 place-items-center text-label-3"><ChevronUp size={14} /></Select.ScrollUpButton>
          <Select.Viewport className="p-1">
            {projects.map((project) => (
              <Select.Item
                key={project.id}
                value={project.id}
                className="grid min-h-9 cursor-pointer grid-cols-[4px_minmax(0,1fr)_14px] items-center gap-2.5 rounded-lg px-2.5 py-1.5 outline-none data-[state=checked]:bg-lime-light data-highlighted:bg-surface-3 data-highlighted:outline-1 data-highlighted:-outline-offset-1 data-highlighted:outline-hairline-2 data-[state=checked]:data-highlighted:bg-lime-light"
              >
                <span aria-hidden="true" className="h-3.5 rounded-full" style={{ background: project.color }} />
                <span className="wrap-anywhere"><Select.ItemText>{project.name}</Select.ItemText></span>
                <span className="grid place-items-center">
                  <Select.ItemIndicator><Check aria-hidden="true" size={14} /></Select.ItemIndicator>
                </span>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="grid h-6 place-items-center text-label-3"><ChevronDown size={14} /></Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
