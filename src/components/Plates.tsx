"use client";

import { useEffect, useRef, useState } from "react";

// The five colour blocks behind the glass window.
// • drift: each block slowly floats and turns on its own loop (CSS)
// • shuffle: every few seconds the colours flow one step around the blocks
// • mouse: blocks lean toward the cursor, swell and brighten as it nears
const COLORS = ["#bce6fa", "#c4f041", "#fa8e66", "#f3bd77", "#aac2aa"]; // clockwise: sky, lime, coral, apricot, sage
// slot order around the ring (clockwise): top-left, top-mid, top-right, bottom-right, bottom-left
const RING = [0, 1, 2, 4, 3];
const SHUFFLE_MS = 7000;
const REACH = 520; // px: how far the cursor's pull is felt
const PULL = 26; // px: max lean toward the cursor

export function Plates() {
  const [shift, setShift] = useState(0);
  const slots = useRef<(HTMLSpanElement | null)[]>([]);

  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // colours rotate one step clockwise
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setShift((s) => (s + 1) % COLORS.length), SHUFFLE_MS);
    return () => clearInterval(id);
  }, [reduced]);

  // magnetic response to the mouse, written straight to CSS variables
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let x = -1e4;
    let y = -1e4;
    const apply = () => {
      raf = 0;
      for (const el of slots.current) {
        if (!el) continue;
        const r = el.getBoundingClientRect();
        // nearest point of the block, so a big block reacts as soon as you're close to its edge
        const nx = Math.max(r.left, Math.min(x, r.right));
        const ny = Math.max(r.top, Math.min(y, r.bottom));
        const dist = Math.hypot(x - nx, y - ny);
        const k = Math.max(0, 1 - dist / REACH) ** 2;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d = Math.hypot(x - cx, y - cy) || 1;
        el.style.setProperty("--mx", `${(((x - cx) / d) * PULL * k).toFixed(1)}px`);
        el.style.setProperty("--my", `${(((y - cy) / d) * PULL * k).toFixed(1)}px`);
        el.style.setProperty("--mk", k.toFixed(3));
      }
    };
    const onMove = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      x = y = -1e4;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [reduced]);

  return (
    <div className="nx-plates" aria-hidden="true">
      <div className="nx-plates-soft">
        {[0, 1, 2, 3, 4].map((i) => {
          const pos = RING.indexOf(i);
          const color = COLORS[(pos - shift + COLORS.length * 10) % COLORS.length];
          return (
            <span
              key={i}
              ref={(el) => {
                slots.current[i] = el;
              }}
              className="nx-plate-slot"
            >
              <span className="nx-plate" style={{ backgroundColor: color }} />
            </span>
          );
        })}
      </div>
      <div className="nx-noise" />
    </div>
  );
}
