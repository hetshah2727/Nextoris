"use client";

import { useEffect, useRef } from "react";

// The colour blocks behind the glass window, always in play:
// • orbit: the blocks travel around the frame anticlockwise (top runs left,
//   left runs down, bottom runs right, right runs up), so they keep shuffling
// • breathe: each block swells diagonally in toward the centre and back, on
//   its own phase, so neighbours overlap and their colours mix under the blur
// • wobble: a slow tilt and scale per block, so nothing moves in lockstep
// • recolour: every few seconds each block fades to the next colour
// • mouse: blocks lean toward the cursor and swell as it nears
const COLORS = ["#c4f041", "#fa8e66", "#f3bd77", "#aac2aa", "#bce6fa", "#dff760", "#fb8a60", "#a9dcf7"];
const N = 8;
const LAP_MS = 46_000; // one trip around the frame
const BREATH_MS = 11_000; // one swell in and back out
const RECOLOR_MS = 8_000;
const REACH = 520; // px: how far the cursor's pull is felt
const PULL = 26; // px: max lean toward the cursor

export function Plates() {
  const root = useRef<HTMLDivElement>(null);
  const els = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const lean = Array.from({ length: N }, () => ({ x: 0, y: 0, k: 0 }));
    const shown = Array<number>(N).fill(-1);
    let px = -1e4;
    let py = -1e4;
    let raf = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const box = root.current;
      if (!box) return;
      const W = box.clientWidth;
      const H = box.clientHeight;
      const origin = box.getBoundingClientRect();
      const bw = W * 0.46;
      const bh = H * 0.66;
      // the blocks' top-left corners ride a rectangle that hangs a little past
      // the edges, so the frame is always fully covered (overflow is clipped)
      const ox = W * 0.07;
      const oy = H * 0.1;
      const pw = W - bw + 2 * ox;
      const ph = H - bh + 2 * oy;
      const P = 2 * (pw + ph);
      const t = reduced ? 0 : now - start;
      const travelled = (t / LAP_MS) * P;
      const step = Math.floor(t / RECOLOR_MS);

      for (let i = 0; i < N; i++) {
        const el = els.current[i];
        if (!el) continue;

        // position on the loop, anticlockwise from the top-right
        const s = (((travelled + (i * P) / N) % P) + P) % P;
        let x: number, y: number;
        if (s < pw) [x, y] = [pw - s, 0];
        else if (s < pw + ph) [x, y] = [0, s - pw];
        else if (s < 2 * pw + ph) [x, y] = [s - pw - ph, ph];
        else [x, y] = [pw, ph - (s - 2 * pw - ph)];
        x -= ox;
        y -= oy;

        // diagonal swell toward the centre (and back), each block on its own phase
        const phase = t / BREATH_MS + i / N;
        const b = reduced ? 0 : ((1 - Math.cos(phase * 2 * Math.PI)) / 2) * 0.08;
        const cx = x + bw / 2;
        const cy = y + bh / 2;
        x += (W / 2 - cx) * b;
        y += (H / 2 - cy) * b;

        // magnetic lean toward the cursor, eased so it glides
        const left = origin.left + x;
        const top = origin.top + y;
        const nx = Math.max(left, Math.min(px, left + bw));
        const ny = Math.max(top, Math.min(py, top + bh));
        const k = Math.max(0, 1 - Math.hypot(px - nx, py - ny) / REACH) ** 2;
        const mx = left + bw / 2;
        const my = top + bh / 2;
        const d = Math.hypot(px - mx, py - my) || 1;
        const l = lean[i];
        l.x += (((px - mx) / d) * PULL * k - l.x) * 0.06;
        l.y += (((py - my) / d) * PULL * k - l.y) * 0.06;
        l.k += (k - l.k) * 0.06;

        const rot = reduced ? 0 : 4 * Math.sin((t / 13_000) * 2 * Math.PI + i * 1.3);
        const sc = (reduced ? 1 : 1 + 0.06 * Math.sin((t / 9_000) * 2 * Math.PI + i * 1.7)) * (1 + l.k * 0.04);

        el.style.width = `${bw}px`;
        el.style.height = `${bh}px`;
        el.style.transform = `translate(${(x + l.x).toFixed(1)}px, ${(y + l.y).toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
        el.style.filter = `brightness(${(1 + l.k * 0.08).toFixed(3)})`;

        const c = (i + step) % COLORS.length;
        if (shown[i] !== c) {
          shown[i] = c;
          el.style.backgroundColor = COLORS[c];
        }
      }
    };

    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
    };
    const onLeave = () => {
      px = py = -1e4;
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div className="nx-plates" aria-hidden="true">
      <div ref={root} className="nx-plates-soft">
        {Array.from({ length: N }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              els.current[i] = el;
            }}
            className="nx-plate"
          />
        ))}
      </div>
      <div className="nx-noise" />
    </div>
  );
}
