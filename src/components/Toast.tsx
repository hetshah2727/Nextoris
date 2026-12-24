"use client";

import { X } from "lucide-react";
import { Logo } from "./Logo";

export interface ToastData {
  /** light = notification card, dark = coach card (needs attention) */
  variant?: "light" | "dark";
  eyebrow?: string;
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
}

export function Toast({ toast, onClose }: { toast: ToastData; onClose: () => void }) {
  if (toast.variant === "dark") {
    return (
      <div className="nx-toast" style={{ width: 332 }} role="status">
        <div className="nx-coach flex flex-col gap-7">
          <button type="button" aria-label="Dismiss" onClick={onClose} className="nx-coach-close">
            <X size={14} strokeWidth={2} />
          </button>
          <div className="flex flex-col gap-2 pr-5">
            {toast.eyebrow && <p className="text-micro font-medium opacity-60">{toast.eyebrow}</p>}
            <div className="flex flex-col gap-1">
              <p className="text-body font-medium leading-[normal]">{toast.title}</p>
              <p className="text-note opacity-80">{toast.body}</p>
            </div>
          </div>
          {toast.action && (
            <div className="flex justify-end">
              <button type="button" onClick={toast.action.onClick} className="nx-coach-next">
                {toast.action.label}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="nx-toast" role="status">
      <div className="nx-toast-card">
        <div className="flex items-start gap-3">
          <span className="mt-[5px] flex-none text-black">
            <Logo size={28} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="line-clamp-2 text-note font-medium text-black">{toast.title}</p>
            <p className="line-clamp-2 py-px text-micro text-label-2">{toast.body}</p>
          </div>
          <button type="button" aria-label="Dismiss" onClick={onClose} className="mt-0.5 text-label-3 transition-colors hover:text-black">
            <X size={14} />
          </button>
        </div>
        {toast.action && (
          <div className="flex gap-2">
            <button type="button" onClick={toast.action.onClick} className="nx-toast-btn">
              {toast.action.label}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
