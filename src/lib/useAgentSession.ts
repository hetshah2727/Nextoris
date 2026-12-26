"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/*
  Agent session = a shared browser tab + the floating agent ball.

  Flow (one click on "Speak"):
    1. getDisplayMedia() opens the browser's share picker on the Tab pane.
    2. With the Nextoris Ball extension, Chrome jumps to the picked tab and the
       extension draws the ball on it: free-floating, no window.
    3. Without it, the ball stays inside Nextoris. Its "Float" button can pop
       it into a Picture-in-Picture window on request. We never open that
       window automatically: opened during the share picker, real Chrome can
       leave it blank, and it is a framed box rather than a free ball.
*/

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    documentPictureInPicture?: { requestWindow(opts?: { width?: number; height?: number }): Promise<Window>; window: Window | null };
  }
}

export type SessionPhase = "off" | "connecting" | "on" | "leaving";

const PIP_SIZE = { width: 380, height: 168 };

/** Copies the app's styles into the PiP document so the ball looks identical. */
function preparePip(win: Window): HTMLElement {
  const doc = win.document;
  const base = doc.createElement("base");
  base.href = location.origin + "/";
  doc.head.appendChild(base);
  for (const sheet of [...document.styleSheets]) {
    try {
      const style = doc.createElement("style");
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join("\n");
      doc.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = doc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        doc.head.appendChild(link);
      }
    }
  }
  doc.documentElement.className = document.documentElement.className;
  doc.title = "Nextoris";
  doc.body.className = "nx-pip";
  doc.body.style.background = "#f0f0f0";
  const root = doc.createElement("div");
  root.className = "nx-pip-root";
  doc.body.appendChild(root);
  return root;
}

export function useAgentSession(opts: { onReady?: () => void; onError?: (msg: string) => void } = {}) {
  const [phase, setPhase] = useState<SessionPhase>("off");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [tabLabel, setTabLabel] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  /** the shared tab's id, read from the tag the extension puts on every tab */
  const [sharedTab, setSharedTab] = useState<{ id: number; picked: number } | null>(null);
  const [pip, setPip] = useState<{ win: Window; root: HTMLElement } | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const pipRef = useRef<Window | null>(null);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  const attachPip = useCallback((win: Window) => {
    const root = preparePip(win);
    pipRef.current = win;
    setPip({ win, root });
    // closing the PiP window docks the ball back into the app
    win.addEventListener("pagehide", () => {
      if (pipRef.current === win) pipRef.current = null;
      setPip((p) => (p?.win === win ? null : p));
    });
  }, []);

  const closePip = useCallback(() => {
    pipRef.current?.close();
    pipRef.current = null;
    setPip(null);
  }, []);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
    setSharedTab(null);
    setPageUrl("");
    setPhase((p) => (p === "off" ? p : "leaving"));
    setTimeout(() => {
      closePip();
      setPhase("off");
    }, 280);
  }, [closePip]);

  /** Must be called directly from a click handler. Focus jumps to the tab you pick. */
  const start = useCallback(() => {
    if (phase !== "off") return;
    const md = navigator.mediaDevices as any;
    if (!md?.getDisplayMedia) {
      optsRef.current.onError?.(window.isSecureContext
        ? "Screen sharing isn't available in this browser. Use an up-to-date Chrome or Edge browser."
        : "Screen sharing needs HTTPS. Open https://desktop-kskqesf.tailfb65c6.ts.net/nextoris/ and try again.");
      return;
    }
    const controller = "CaptureController" in window ? new (window as any).CaptureController() : undefined;

    // 1) share picker, opened on the Tab pane, never offering this tab itself
    const sharing: Promise<MediaStream> = md.getDisplayMedia({
      video: { displaySurface: "browser", frameRate: 15 },
      audio: false,
      preferCurrentTab: false,
      selfBrowserSurface: "exclude",
      surfaceSwitching: "include",
      ...(controller ? { controller } : {}),
    });
    setPhase("connecting");

    (async () => {
      try {
        const s = await sharing;
        // Picking a tab takes you straight to it. (Must run in the same task the
        // share resolved in, so nothing is awaited before this call.)
        try {
          controller?.setFocusBehavior("focus-captured-surface");
        } catch {
          /* only valid for tab/window captures */
        }
        const track = s.getVideoTracks()[0];
        track.addEventListener("ended", () => stop());
        const readHandle = (picked: boolean) => {
          const h = (track as any).getCaptureHandle?.()?.handle as string | undefined;
          const id = h?.startsWith("nextoris-tab:") ? Number(h.slice(13)) : NaN;
          setSharedTab(Number.isFinite(id) ? { id, picked: picked ? Date.now() : 0 } : null);
        };
        readHandle(true);
        // "Share this tab instead" in Chrome's bar switches the shared tab
        track.addEventListener("capturehandlechange", () => readHandle(false));
        streamRef.current = s;
        setStream(s);
        // Chromium labels tabs with an internal id; show something readable instead
        const surface = (track.getSettings() as { displaySurface?: string }).displaySurface;
        const readable = track.label && !track.label.startsWith("web-contents-media-stream") ? track.label : "";
        setTabLabel(readable || (surface === "window" ? "Shared window" : surface === "monitor" ? "Entire screen" : "Browser tab"));
        setPhase("on");
        optsRef.current.onReady?.();
      } catch {
        // picker cancelled or denied
        setPhase("off");
      }
    })();
  }, [phase, stop]);

  /** Pop the ball out into an always-on-top window (needs a click). */
  const float = useCallback(async () => {
    if (pipRef.current || !window.documentPictureInPicture) return false;
    try {
      attachPip(await window.documentPictureInPicture.requestWindow(PIP_SIZE));
      return true;
    } catch {
      return false;
    }
  }, [attachPip]);

  /** Current frame of the shared tab as a JPEG data URL (for screen context). */
  const captureFrame = useCallback(async (): Promise<string | undefined> => {
    const s = streamRef.current;
    if (!s) return undefined;
    const v = document.createElement("video");
    v.muted = true;
    v.srcObject = s;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        v.play(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("Shared tab frame timed out")), 1500);
        }),
      ]);
      if (!v.videoWidth || !v.videoHeight) return undefined;
      const w = 640;
      const h = Math.round((w * v.videoHeight) / Math.max(1, v.videoWidth)) || 360;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")!.drawImage(v, 0, 0, w, h);
      return c.toDataURL("image/jpeg", 0.72);
    } catch {
      return undefined;
    } finally {
      clearTimeout(timeout);
      v.pause();
      v.srcObject = null;
    }
  }, []);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      pipRef.current?.close();
    },
    [],
  );

  return {
    phase,
    stream,
    tabLabel,
    pageUrl,
    sharedTab,
    setTabLabel,
    setPageUrl,
    pip,
    canFloat: typeof window !== "undefined" && !!window.documentPictureInPicture,
    start,
    stop,
    float,
    dock: closePip,
    captureFrame,
  };
}
