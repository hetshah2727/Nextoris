"use client";

import { Check, Copy, Download, X } from "lucide-react";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";

/**
 * Walks through installing the "Nextoris Ball" extension. A page can't install
 * an extension or open chrome:// links itself, so: download the zip from this
 * server, then load it unpacked. The extension announces itself the moment it
 * loads, so the last step ticks over to "Connected" without a reload.
 */
export function InstallExtension({ connected, onClose }: { connected: boolean; onClose: () => void }) {
  const isEdge = typeof navigator !== "undefined" && navigator.userAgent.includes("Edg/");
  const extUrl = isEdge ? "edge://extensions" : "chrome://extensions";
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(extUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: the address is shown, type it in */
    }
  };

  const steps: { title: string; body: React.ReactNode; done?: boolean }[] = [
    {
      title: "Download the extension",
      done: downloaded,
      body: (
        <a href={`${process.env.NEXT_PUBLIC_NEXTORIS_BASE_PATH ?? ""}/api/extension/`} download onClick={() => setDownloaded(true)} className="nx-btn-lime mt-2 w-fit">
          <Download size={15} /> nextoris-ball.zip
        </a>
      ),
    },
    {
      title: "Unzip it somewhere it can stay",
      body: (
        <>
          For example <span className="nx-kbd">Documents\nextoris-ball</span>. Chrome runs it from that folder, so don&apos;t delete it.
        </>
      ),
    },
    {
      title: `Open ${isEdge ? "Edge" : "Chrome"}'s extensions page`,
      body: (
        <span className="mt-1 flex flex-wrap items-center gap-2">
          Paste this into the address bar:
          <button type="button" onClick={copy} className="nx-btn-outline !h-7 !gap-1.5 !px-2.5 font-mono text-micro">
            {copied ? "Copied" : extUrl} {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </span>
      ),
    },
    {
      title: "Turn on Developer mode",
      body: <>The switch is in the top-right corner of that page.</>,
    },
    {
      title: "Click “Load unpacked”",
      body: (
        <>
          Pick the unzipped <span className="nx-kbd">nextoris-ball</span> folder (the one with <span className="nx-kbd">manifest.json</span> inside).
        </>
      ),
    },
  ];

  return (
    <div className="nx-modal-backdrop" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="nx-install-title" className="nx-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="nx-coach-close !right-4 !top-4 !text-label-3" aria-label="Close">
          <X size={16} />
        </button>

        <div className="flex items-center gap-3">
          <Logo size={40} mode={connected ? "idle" : "listening"} />
          <div>
            <h2 id="nx-install-title" className="text-body font-semibold text-label">
              Get the floating ball
            </h2>
            <p className="text-note text-label-3">Free-floating over the tab you share. One-time setup, about a minute.</p>
          </div>
        </div>

        <ol className="mt-5 flex flex-col">
          {steps.map((s, i) => (
            <li key={s.title} className="nx-step" style={{ "--i": i } as React.CSSProperties}>
              <span className={clsx("nx-step-num", (s.done || connected) && "is-done")}>
                {s.done || connected ? <Check size={13} strokeWidth={2.6} /> : i + 1}
              </span>
              <div className="min-w-0 pb-4">
                <div className="text-note font-medium text-label">{s.title}</div>
                <div className="text-note text-label-3">{s.body}</div>
              </div>
            </li>
          ))}
        </ol>

        <div className={clsx("nx-install-status", connected && "is-connected")} aria-live="polite">
          {connected ? (
            <>
              <span className="nx-step-num is-done">
                <Check size={13} strokeWidth={2.6} />
              </span>
              <span className="flex-1">
                <b className="font-medium text-label">Connected.</b> Tap Speak, pick a tab, and the ball floats on it.
              </span>
              <button type="button" onClick={onClose} className="nx-btn-lime !h-8">
                Done
              </button>
            </>
          ) : (
            <>
              <span className="nx-live-dot is-waiting" />
              <span className="flex-1">Waiting for the extension… this turns green by itself once it&apos;s loaded.</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
