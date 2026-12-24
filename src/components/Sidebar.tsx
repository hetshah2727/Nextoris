"use client";

import { Bell, Blocks, House, MonitorPlay, Search, Settings, SquareCheck } from "lucide-react";
import clsx from "clsx";
import type { View } from "@/lib/types";
import { Logo, type LogoMode } from "./Logo";

const items: { view: View; label: string; Icon: typeof House }[] = [
  { view: "home", label: "Home", Icon: House },
  { view: "projects", label: "Projects", Icon: Blocks },
  { view: "tasks", label: "Tasks", Icon: SquareCheck },
  { view: "settings", label: "Settings", Icon: Settings },
];

interface Props {
  view: View;
  onView: (v: View) => void;
  previewOpen: boolean;
  onTogglePreview: () => void;
  initials: string;
  /** the logo's colours speed up while Nextoris listens or works */
  logoMode?: LogoMode;
}

const ICON = { size: 16, strokeWidth: 1.714 };

export function Sidebar({ view, onView, previewOpen, onTogglePreview, initials, logoMode }: Props) {
  return (
    <aside className="relative z-40 flex w-12 shrink-0 flex-col px-[7px]">
      <div className="mt-[18px] mb-[26px] flex justify-center text-label">
        <Logo size={32} mode={logoMode} />
      </div>

      <button type="button" aria-label="Search" className="nx-side-btn nx-tip-host is-search">
        <Search {...ICON} />
        <span className="nx-tip">Search ⌘K</span>
      </button>

      <nav className="mt-4 flex flex-col gap-1">
        {items.map(({ view: v, label, Icon }) => (
          <button
            key={v}
            type="button"
            aria-label={label}
            aria-current={view === v ? "page" : undefined}
            onClick={() => onView(v)}
            className={clsx("nx-side-btn nx-tip-host", view === v && "is-active")}
          >
            <Icon {...ICON} />
            <span className="nx-tip">{label}</span>
          </button>
        ))}
        <button
          type="button"
          aria-label="Preview"
          aria-pressed={previewOpen}
          onClick={onTogglePreview}
          className={clsx("nx-side-btn nx-tip-host", previewOpen && "is-active")}
        >
          <MonitorPlay {...ICON} />
          <span className="nx-tip">{previewOpen ? "Hide preview" : "Preview"}</span>
        </button>
      </nav>

      <div className="mt-auto mb-3 flex flex-col gap-2">
        <button type="button" aria-label="Notifications" className="nx-side-btn nx-tip-host">
          <Bell {...ICON} />
          <span className="nx-tip">Notifications</span>
        </button>
        <button type="button" aria-label="Account" className="nx-side-btn nx-tip-host">
          <span className="grid size-6 place-items-center rounded-full bg-lime text-[10px] leading-[15px] font-medium">{initials}</span>
          <span className="nx-tip">Account</span>
        </button>
      </div>
    </aside>
  );
}
