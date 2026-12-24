"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

// Thin wrapper around the browser's SpeechRecognition API.
// Works in Chrome/Edge on localhost or HTTPS (e.g. via `tailscale serve`).

/* eslint-disable @typescript-eslint/no-explicit-any */
type Recognition = any;

export function useVoice(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef(onFinal);

  useEffect(() => {
    finalRef.current = onFinal;
  }, [onFinal]);

  // false on the server, real value in the browser (avoids hydration mismatch)
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window,
    () => false,
  );

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (typeof window === "undefined") return;
    const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Ctor) return;
    const rec: Recognition = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e: any) => {
      let text = "";
      let isFinal = false;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) isFinal = true;
      }
      if (isFinal) {
        setInterim("");
        finalRef.current(text.trim());
      } else {
        setInterim(text);
      }
    };
    rec.onend = () => {
      setListening(false);
      setInterim("");
    };
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }, []);

  useEffect(() => () => recRef.current?.abort?.(), []);

  return { supported, listening, interim, start, stop };
}
