"use client";

import { ChevronDown, MessageCircle } from "lucide-react";
import clsx from "clsx";
import { useId } from "react";
import type { Project, Task } from "@/lib/types";
import { StatusPill } from "./StatusPill";

/* ───────── Speak card ───────── */

/** Lime ellipse "start" mark with a play triangle (34×40 box). */
export function StartBlob({ size = 34 }: { size?: number }) {
  return (
    <span className="relative -mr-1.5 shrink-0" style={{ width: size, height: size }}>
      <svg className="absolute left-0 top-[-9.6%] h-[119.1%] w-full overflow-visible" viewBox="0 0 34.06 40.5" fill="none" aria-hidden="true">
        {/* rotation lives in CSS (.nx-blob) so hover can animate it around the centre */}
        <ellipse className="nx-blob" cx="17" cy="20.25" rx="15.13" ry="21.68" fill="var(--color-lime)" />
        <path d="M14.56 16.54 20.39 20.29 14.56 24.04Z" fill="var(--color-button-ink)" stroke="var(--color-button-ink)" strokeWidth="1.17" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** Grainy lime glow in the card corner (noise-displaced shape at 20%). */
function GrainGlow() {
  const id = useId().replace(/:/g, "");
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
      <svg className="absolute -top-px -right-[75px] h-[273px] w-[290px] max-w-none" viewBox="0 0 400 377" preserveAspectRatio="none" overflow="visible" fill="none" aria-hidden="true">
        <g opacity="0.2" filter={`url(#${id})`}>
          <path d="M334 196c4 72-58 128-132 128-70 0-124-26-124-78 0-34 150 14 186-8C150 214 30 70 70 56c120 30 258 44 264 140Z" fill="#DFF760" />
        </g>
        <defs>
          <filter id={id} x="0" y="0" width="400" height="377" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.999" numOctaves="3" seed="7" />
            <feDisplacementMap in="SourceGraphic" scale="104" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
    </div>
  );
}

export function SpeakCard({
  projects,
  projectId,
  onProject,
  onSpeak,
  listening,
}: {
  projects: Project[];
  projectId: string;
  onProject: (id: string) => void;
  onSpeak: () => void;
  listening: boolean;
}) {
  return (
    <div className="nx-card flex h-[220px] flex-col justify-between">
      <GrainGlow />
      <div className="relative flex items-center justify-between">
        <span className="text-note text-label-2">Talk to Nextoris</span>
        <label className="nx-text-btn relative flex cursor-pointer items-center gap-1 text-note">
          <select value={projectId} onChange={(e) => onProject(e.target.value)} aria-label="Project" className="max-w-[160px] cursor-pointer appearance-none truncate bg-transparent pr-4 text-right outline-none">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} strokeWidth={1.714} className="pointer-events-none absolute right-0" />
        </label>
      </div>
      <button type="button" onClick={onSpeak} title={listening ? "Stop" : "Speak"} className={clsx("nx-start", listening && "is-live")}>
        <StartBlob />
        <span className="relative z-[2] text-title-3 font-semibold text-label tracking-display">{listening ? "Listening…" : "Speak"}</span>
      </button>
    </div>
  );
}

/* ───────── Activity card ───────── */

function dotColor(n: number) {
  if (n >= 5) return "var(--color-ink)";
  if (n >= 3) return "var(--color-gray-11)";
  if (n >= 1) return "var(--color-gray-8)";
  return "var(--color-gray-4)";
}

export function ActivityCard({ activity }: { activity: number[] }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const perDay = (d: number) => activity[(d - 1) % activity.length] ?? 0;
  const total = Array.from({ length: today }, (_, i) => perDay(i + 1)).reduce((a, b) => a + b, 0);

  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  return (
    <div className="nx-card flex h-[220px] flex-col justify-between">
      <p className="text-note text-label-2">Tasks this month</p>
      <div className="flex items-end justify-between gap-4">
        <div>
          <span className="block text-display font-semibold text-label tracking-display">{total}</span>
          <span className="block text-body font-medium text-label">tasks</span>
        </div>
        <table className="border-separate border-spacing-[2px]" aria-label="Tasks per day">
          <thead>
            <tr>
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <th key={i} className="p-0 pb-0.5 text-center text-[10px] leading-[13px] font-normal text-label-3">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                {Array.from({ length: 7 }, (_, ci) => {
                  const d = r[ci];
                  if (!d) return <td key={ci} className="size-[22px] p-0" />;
                  const future = d > today;
                  return (
                    <td
                      key={ci}
                      title={future ? `${d}` : `${d}: ${perDay(d)} tasks`}
                      className={clsx("size-[22px] rounded-full p-0", future && "border border-dashed border-gray-6")}
                      style={future ? undefined : { background: dotColor(perDay(d)) }}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ───────── Recent tasks (date-grouped list) ───────── */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function hhmm(ts: number) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Tasks grouped by day: big date on the left, that day's tasks on the right. */
export function TaskTimeline({ tasks, projects, onChat }: { tasks: Task[]; projects: Project[]; onChat?: (t: Task) => void }) {
  const todayKey = new Date().toDateString();
  const groups = new Map<string, Task[]>();
  for (const t of [...tasks].sort((a, b) => b.createdAt - a.createdAt)) {
    const k = new Date(t.createdAt).toDateString();
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }

  return (
    <div className="flex flex-col">
      {[...groups.entries()].map(([key, list], gi) => {
        const d = new Date(key);
        return (
          <div key={key} className={clsx("flex gap-3", gi > 0 ? "nx-dashed-sep py-3" : "pb-3")}>
            <div className="flex w-[137px] shrink-0 items-start gap-3">
              <span className="w-11 text-display font-semibold text-label tracking-display">{d.getDate()}</span>
              <span className="pt-[3px] text-micro">
                <span className="block font-medium text-label">{MONTHS[d.getMonth()]}</span>
                <span className="block text-label-3">{key === todayKey ? "Today" : WEEKDAYS[d.getDay()]}</span>
              </span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {list.map((t) => {
                const p = projects.find((x) => x.id === t.projectId);
                return (
                  <div key={t.id} className="nx-tint -mx-1.5 flex min-w-0 items-center gap-3 rounded-lg px-1.5 py-0.5">
                    <span className="h-[37px] w-1 shrink-0 rounded-full" style={{ background: p?.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-note font-medium text-label">{t.prompt}</span>
                      <span className="block truncate text-micro text-label-3">
                        {p?.name} · {hhmm(t.createdAt)}
                        {t.summary && ` · ${t.summary}`}
                      </span>
                    </span>
                    <StatusPill status={t.status} />
                    {onChat && (
                      <button type="button" onClick={() => onChat(t)} className="nx-chat-btn" aria-label={`Open chat: ${t.prompt}`} title="Open chat">
                        <MessageCircle size={15} strokeWidth={2} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function RecentTasks({ tasks, projects, onChat }: { tasks: Task[]; projects: Project[]; onChat?: (t: Task) => void }) {
  return (
    <div className="nx-card flex flex-col gap-5">
      <p className="text-note text-label-2">Recent tasks</p>
      {tasks.length === 0 && <p className="text-note text-label-3">Nothing yet. Say something to get started.</p>}
      <TaskTimeline tasks={[...tasks].sort((a, b) => b.createdAt - a.createdAt).slice(0, 8)} projects={projects} onChat={onChat} />
    </div>
  );
}
