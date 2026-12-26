"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { startSpeechCapture } from "./captureSpeech";

const noopSubscribe = () => () => {};
const SILENCE_MS = 5_000;
const MAX_TURN_MS = 2 * 60_000;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Recognition = any;

/** Tap-to-talk dictation: collects complete sentences until a pause or a second tap. */
export function useVoice(onFinal: (text: string, audio?: Promise<Blob | undefined>) => void, onError?: (message: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recRef = useRef<Recognition | null>(null);
  const finishRef = useRef<() => void>(() => {});
  const cancelRef = useRef<() => void>(() => {});
  const finalRef = useRef(onFinal);
  const errorRef = useRef(onError);
  useEffect(() => { finalRef.current = onFinal; errorRef.current = onError; }, [onFinal, onError]);

  const supported = useSyncExternalStore(
    noopSubscribe,
    () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window,
    () => false,
  );

  const stop = useCallback(() => finishRef.current(), []);
  const cancel = useCallback(() => cancelRef.current(), []);
  const start = useCallback(() => {
    if (typeof window === "undefined" || recRef.current) return;
    const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Ctor) return;
    let stopped = false;
    const audio = startSpeechCapture();
    let carried = "";
    let partial = "";
    let partialIndex = -1;
    const finals = new Map<number, string>();
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;
    const transcript = () => [carried, ...[...finals].sort(([a], [b]) => a - b).map(([, text]) => text), partial]
      .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    const finish = (discard = false) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(quiet);
      clearTimeout(limit);
      clearTimeout(restart);
      const text = transcript();
      try { recRef.current?.abort(); } catch { /* already stopped */ }
      recRef.current = null;
      setListening(false);
      setInterim("");
      if (discard) void audio.then((capture) => capture?.cancel());
      else if (text) finalRef.current(text, audio.then((capture) => capture?.finish()));
      else void audio.then((capture) => capture?.cancel());
    };
    finishRef.current = () => finish();
    cancelRef.current = () => finish(true);
    const begin = () => {
      if (stopped) return;
      const rec: Recognition = new Ctor();
      recRef.current = rec;
      rec.lang = "en-IN";
      rec.interimResults = true;
      rec.continuous = true;
      rec.onresult = (event: any) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text: string = event.results[i][0].transcript.trim();
          if (event.results[i].isFinal) {
            finals.set(i, text);
            if (partialIndex === i) { partial = ""; partialIndex = -1; }
          } else {
            partial = text;
            partialIndex = i;
          }
        }
        setInterim(transcript());
        clearTimeout(quiet);
        if (transcript()) quiet = setTimeout(finish, SILENCE_MS);
      };
      rec.onend = () => {
        if (stopped) return;
        carried = transcript();
        finals.clear();
        partial = "";
        partialIndex = -1;
        restart = setTimeout(begin, 250);
      };
      rec.onerror = (event: { error?: string }) => {
        if (event.error === "no-speech" || event.error === "aborted") return;
        errorRef.current?.(event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Allow microphone access for Nextoris in Chrome's site settings and try again."
          : event.error === "audio-capture"
            ? "Chrome couldn't access a microphone. Check your input device and try again."
            : "Speech recognition stopped. Check your connection and try again.");
        finish();
      };
      try { rec.start(); }
      catch {
        errorRef.current?.("Chrome couldn't start speech recognition. Check microphone permission and try again.");
        finish();
      }
    };
    const limit = setTimeout(finish, MAX_TURN_MS);
    begin();
    if (!stopped) setListening(true);
  }, []);

  useEffect(() => () => {
    try { recRef.current?.abort(); } catch { /* already stopped */ }
  }, []);

  return { supported, listening, interim, start, stop, cancel };
}
