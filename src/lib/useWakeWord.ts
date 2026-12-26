"use client";

import { useEffect, useRef, useState } from "react";
import { matchWake } from "./wakeWord";
import { startSpeechCapture } from "./captureSpeech";

/* eslint-disable @typescript-eslint/no-explicit-any */
const SILENCE_MS = 5_000;
const FIRST_COMMAND_MS = 20_000;
const CONVERSATION_MS = 2 * 60_000;
const MAX_TURN_MS = 2 * 60_000;

/** Keeps the recognizer open through pauses and keeps a conversation open after the wake phrase. */
export function useWakeWord(opts: {
  enabled: boolean;
  onWake: () => void;
  onCommand: (text: string, audio?: Promise<Blob | undefined>) => void;
  onError?: (message: string) => void;
  conversationUntil?: number;
}) {
  const [active, setActive] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [interim, setInterim] = useState("");
  const callbacks = useRef(opts);
  const conversationUntil = useRef(0);
  useEffect(() => { callbacks.current = opts; });
  useEffect(() => {
    conversationUntil.current = Math.max(conversationUntil.current, opts.conversationUntil ?? 0);
  }, [opts.conversationUntil]);

  useEffect(() => {
    if (!opts.enabled) return;
    const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Ctor) return;

    let stopped = false;
    let rec: any;
    let mode: "wake" | "command" = Date.now() < conversationUntil.current ? "command" : "wake";
    let turnStarted = 0;
    let consumedThrough = -1;
    let resultCount = 0;
    let wakeResult = -1;
    let carried = "";
    let partial = "";
    let partialIndex = -1;
    const finals = new Map<number, string>();
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;
    let maxTurn: ReturnType<typeof setTimeout> | undefined;
    let startedAt = 0;
    let backoff = 250;
    let reportedError = false;
    let audio = startSpeechCapture();

    const transcript = () => [carried, ...[...finals].sort(([a], [b]) => a - b).map(([, text]) => text), partial]
      .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    const clearTurn = () => {
      clearTimeout(quiet);
      clearTimeout(maxTurn);
      carried = "";
      partial = "";
      partialIndex = -1;
      finals.clear();
      wakeResult = -1;
      turnStarted = 0;
      setActive(false);
      setInterim("");
    };
    const toWake = () => {
      clearTurn();
      mode = "wake";
      conversationUntil.current = 0;
    };
    const finish = () => {
      const text = transcript();
      consumedThrough = resultCount - 1;
      clearTurn();
      if (!text) return toWake();
      mode = "command";
      conversationUntil.current = Date.now() + CONVERSATION_MS;
      quiet = setTimeout(toWake, CONVERSATION_MS);
      const recording = audio.then((capture) => capture?.finish());
      audio = recording.then(() => stopped ? undefined : startSpeechCapture());
      callbacks.current.onCommand(text, recording);
    };
    const armQuiet = () => {
      clearTimeout(quiet);
      if (transcript()) quiet = setTimeout(finish, SILENCE_MS);
      else if (turnStarted) quiet = setTimeout(toWake, FIRST_COMMAND_MS);
    };
    const beginTurn = () => {
      if (turnStarted) return;
      turnStarted = Date.now();
      setActive(true);
      maxTurn = setTimeout(finish, MAX_TURN_MS);
    };
    const begin = () => {
      if (stopped) return;
      rec = new Ctor();
      rec.lang = "en-IN";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onstart = () => setListening(true);
      rec.onresult = (event: any) => {
        reportedError = false;
        setError(null);
        resultCount = event.results.length;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (i <= consumedThrough) continue;
          const raw: string = event.results[i][0].transcript;
          const final: boolean = event.results[i].isFinal;
          if (mode === "command" && !turnStarted && Date.now() >= conversationUntil.current) mode = "wake";
          if (mode === "wake") {
            const match = matchWake(raw);
            if (!match) continue;
            mode = "command";
            conversationUntil.current = Date.now() + CONVERSATION_MS;
            wakeResult = i;
            beginTurn();
            callbacks.current.onWake();
          } else {
            beginTurn();
          }
          const said = i === wakeResult ? (matchWake(raw)?.command ?? "") : raw.trim();
          if (final) {
            finals.set(i, said);
            if (partialIndex === i) { partial = ""; partialIndex = -1; }
          } else {
            partial = said;
            partialIndex = i;
          }
        }
        if (turnStarted) {
          setInterim(transcript());
          armQuiet();
        }
      };
      rec.onerror = (event: { error?: string }) => {
        const reason = event.error;
        if (reason === "not-allowed" || reason === "service-not-allowed" || reason === "audio-capture") {
          stopped = true;
          setListening(false);
          setError(reason);
          callbacks.current.onError?.(reason === "audio-capture"
            ? "Chrome couldn't access a microphone. Check your input device and try again."
            : "Allow microphone access for Nextoris in Chrome's site settings, then stop sharing and press Speak again.");
        } else if (reason === "network" && !reportedError) {
          reportedError = true;
          setError(reason);
          callbacks.current.onError?.("Chrome's speech recognition service is unreachable. Check your connection and try again.");
        }
      };
      rec.onend = () => {
        setListening(false);
        if (stopped) return;
        // Chrome periodically ends continuous recognition. Preserve this turn across restarts.
        carried = transcript();
        finals.clear();
        partial = "";
        partialIndex = -1;
        consumedThrough = -1;
        resultCount = 0;
        wakeResult = -1;
        backoff = Date.now() - startedAt < 1500 ? Math.min(backoff * 2, 15000) : 250;
        restart = setTimeout(begin, backoff);
      };
      startedAt = Date.now();
      try { rec.start(); }
      catch {
        setError("start-failed");
        if (!reportedError) {
          reportedError = true;
          callbacks.current.onError?.("Chrome couldn't start speech recognition. Check microphone permission and try again.");
        }
        restart = setTimeout(begin, (backoff = Math.min(backoff * 2, 15000)));
      }
    };
    restart = setTimeout(begin, 300);
    return () => {
      stopped = true;
      clearTimeout(quiet);
      clearTimeout(restart);
      clearTimeout(maxTurn);
      try { rec?.abort(); } catch { /* already stopped */ }
      void audio.then((capture) => capture?.cancel());
      setActive(false);
      setListening(false);
      setError(null);
      setInterim("");
    };
  }, [opts.enabled]);

  return { active, listening, error, interim };
}
