"use client";

import { useEffect, useRef, useState } from "react";
import { matchWake } from "./wakeWord";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Listens in the background for "Hey Nextoris" while `enabled`.
 *
 * One continuous recognizer does both jobs, so nothing you say right after
 * the wake phrase is lost to a restart:
 *   wake mode    → waiting for the phrase
 *   command mode → the phrase was heard; the next finished sentence is the
 *                  command ("Hey Nextoris, make it green" works in one breath).
 *                  Silence for a few seconds drops back to wake mode.
 *
 * Chrome ends continuous recognition every minute or so; it is restarted
 * automatically, backing off if it keeps failing straight away.
 */
export function useWakeWord(opts: {
  enabled: boolean;
  onWake: () => void;
  onCommand: (text: string) => void;
}) {
  const [active, setActive] = useState(false); // heard the phrase, capturing the command
  const [interim, setInterim] = useState("");
  const cb = useRef(opts);
  useEffect(() => {
    cb.current = opts;
  });

  const { enabled } = opts;
  useEffect(() => {
    if (!enabled) return;
    const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Ctor) return;

    let stopped = false;
    let rec: any = null;
    let mode: "wake" | "command" = "wake";
    let wakeResult = -1; // index of the result the phrase was heard in
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;
    let startedAt = 0;
    let backoff = 250;

    const toWake = () => {
      mode = "wake";
      wakeResult = -1;
      clearTimeout(quiet);
      setActive(false);
      setInterim("");
    };
    const armQuiet = () => {
      clearTimeout(quiet);
      quiet = setTimeout(toWake, 7000);
    };
    const finish = (text: string) => {
      toWake();
      cb.current.onCommand(text);
    };

    const begin = () => {
      if (stopped) return;
      rec = new Ctor();
      rec.lang = "en-US";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e: any) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const text: string = e.results[i][0].transcript;
          const final: boolean = e.results[i].isFinal;
          if (mode === "wake") {
            const m = matchWake(text);
            if (!m) continue;
            mode = "command";
            wakeResult = i;
            setActive(true);
            cb.current.onWake();
            armQuiet();
            if (final && m.command) finish(m.command);
            else setInterim(m.command);
          } else {
            // the result that held the phrase still contains it: keep only what follows
            const said = i === wakeResult ? (matchWake(text)?.command ?? text) : text.trim();
            if (final) {
              if (said) finish(said);
            } else {
              setInterim(said);
              armQuiet();
            }
          }
        }
      };
      rec.onerror = (e: any) => {
        if (e?.error === "not-allowed" || e?.error === "service-not-allowed") stopped = true;
      };
      rec.onend = () => {
        if (stopped) return;
        // ended almost immediately → something is wrong (offline, busy mic): slow down
        backoff = Date.now() - startedAt < 1500 ? Math.min(backoff * 2, 15000) : 250;
        restart = setTimeout(begin, backoff);
      };
      startedAt = Date.now();
      try {
        rec.start();
      } catch {
        restart = setTimeout(begin, (backoff = Math.min(backoff * 2, 15000)));
      }
    };
    // a moment's pause lets a just-stopped recognizer release the mic
    restart = setTimeout(begin, 300);

    return () => {
      stopped = true;
      clearTimeout(quiet);
      clearTimeout(restart);
      try {
        rec?.abort();
      } catch {
        /* already gone */
      }
      setActive(false);
      setInterim("");
    };
  }, [enabled]);

  return { active, interim };
}
