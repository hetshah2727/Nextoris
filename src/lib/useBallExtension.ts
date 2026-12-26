"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/*
  Link to the "Nextoris Ball" Chrome extension (see /extension).

  A web page can't draw outside its own tab, so with the extension installed
  the agent ball is drawn by the extension directly on top of whatever tab
  you're looking at: no window, no box. This tab stays the brain (voice,
  agent, screen share) and streams the ball's state to it.

  Messages go through window.postMessage to the extension's bridge script.
*/

export type BallAction = "mic" | "stop";

export interface BallSnapshot {
  active: boolean;
  state: string;
  transcript: string;
  tabLabel: string;
  listening: boolean;
  /** replaces "Tap to talk" when the wake phrase is being listened for */
  idleLabel?: string;
}

const APP = "nextoris-app";
const EXT = "nextoris-ext";

export function useBallExtension(onAction: (a: BallAction) => void, onTabInfo?: (title: string, url: string) => void) {
  const [present, setPresent] = useState(false);
  // bumped when the extension restarts and asks for the current state again
  const [resync, setResync] = useState(0);
  const cb = useRef(onAction);
  const infoCb = useRef(onTabInfo);
  useEffect(() => {
    cb.current = onAction;
    infoCb.current = onTabInfo;
  });

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window || e.data?.source !== EXT) return;
      const d = e.data as { type: string; action?: BallAction };
      if (d.type === "hello") setPresent(true);
      else if (d.type === "resync") {
        setPresent(true);
        setResync((n) => n + 1);
      } else if (d.type === "action" && (d.action === "mic" || d.action === "stop")) cb.current(d.action);
      else if (d.type === "sharedTabInfo") {
        const title = (e.data as { title?: string }).title;
        const url = (e.data as { url?: string }).url || "";
        if (title || url) infoCb.current?.(title || "Browser tab", url);
      }
    };
    window.addEventListener("message", onMsg);
    window.postMessage({ source: APP, type: "ping" }, location.origin);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const post = useCallback((msg: Record<string, unknown>) => {
    window.postMessage({ source: APP, ...msg }, location.origin);
  }, []);

  const lastLevel = useRef(0);
  const sendLevel = useCallback(
    (v: number) => {
      // ~20 updates a second is plenty for the CSS transitions to smooth over
      const now = performance.now();
      if (now - lastLevel.current < 45 && v > 0) return;
      lastLevel.current = now;
      post({ type: "level", v });
    },
    [post],
  );

  const sendState = useCallback((s: BallSnapshot) => post({ type: "state", session: s }), [post]);
  /** bring the shared tab to the front (only the extension can switch tabs) */
  const focusShared = useCallback(() => post({ type: "focusShared" }), [post]);

  /** tell the extension which tab is shared; focus = switch to it now */
  const setSharedTab = useCallback((tabId: number, focus: boolean) => post({ type: "sharedTab", tabId, focus }), [post]);

  return { present, resync, sendState, sendLevel, focusShared, setSharedTab };
}
