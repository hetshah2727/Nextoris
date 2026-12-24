"use client";

import { useEffect, useRef } from "react";

// Measures loudness on the audio thread. Unlike requestAnimationFrame, this
// keeps running while the Nextoris tab is in the background, which is where
// it sits while the ball floats over the tab you're working in.
const WORKLET = `
class NxLevel extends AudioWorkletProcessor {
  constructor() { super(); this.acc = 0; this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) this.acc += ch[i] * ch[i];
      this.n += ch.length;
      if (this.n >= 2048) { this.port.postMessage(Math.sqrt(this.acc / this.n)); this.acc = 0; this.n = 0; }
    }
    return true;
  }
}
registerProcessor("nx-level", NxLevel);
`;

/** Streams the microphone loudness (0–1, smoothed) to `onLevel` while `active`. */
export function useMicLevel(active: boolean, onLevel: (level: number) => void) {
  const cb = useRef(onLevel);
  useEffect(() => {
    cb.current = onLevel;
  });

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        ctx = new AudioContext();
        const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        if (stopped) return;
        const node = new AudioWorkletNode(ctx, "nx-level");
        const mute = ctx.createGain();
        mute.gain.value = 0;
        ctx.createMediaStreamSource(stream).connect(node).connect(mute).connect(ctx.destination);
        let smooth = 0;
        node.port.onmessage = (e: MessageEvent<number>) => {
          const level = Math.min(1, e.data * 4.5);
          smooth = smooth * 0.6 + level * 0.4;
          cb.current(smooth);
        };
        if (ctx.state === "suspended") await ctx.resume().catch(() => {});
      } catch {
        /* mic blocked: the ball still animates, just not to your voice */
      }
    })();

    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      cb.current(0);
    };
  }, [active]);
}
