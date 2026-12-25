import clsx from "clsx";
import { useId } from "react";

// The Nextoris mark, measured from the logo artwork (32×32 grid = the colour disc):
// two linked italic loops, each running clockwise down into a small gap at its
// lower right where it ends in an arrowhead, plus the dot. Each path starts just
// after its gap and ends at the arrow tip.
const LOOPS = [
  { d: "M13.70 20.14C13.49 20.42 13.27 20.68 13.04 20.92C12.82 21.17 12.58 21.40 12.34 21.61C12.10 21.83 11.86 22.03 11.61 22.21C11.37 22.39 11.11 22.55 10.86 22.70C10.61 22.84 10.36 22.97 10.11 23.07C9.86 23.18 9.60 23.27 9.36 23.33C9.11 23.40 8.86 23.45 8.62 23.47C8.38 23.50 8.15 23.50 7.92 23.49C7.69 23.48 7.47 23.44 7.25 23.39C7.04 23.34 6.83 23.27 6.63 23.18C6.44 23.08 6.25 22.97 6.07 22.85C5.90 22.72 5.73 22.57 5.58 22.41C5.43 22.25 5.29 22.07 5.16 21.88C5.03 21.68 4.92 21.47 4.82 21.25C4.72 21.03 4.63 20.79 4.56 20.54C4.49 20.29 4.43 20.03 4.39 19.76C4.35 19.49 4.32 19.21 4.31 18.92C4.30 18.63 4.31 18.34 4.33 18.03C4.35 17.73 4.39 17.42 4.45 17.11C4.50 16.80 4.57 16.48 4.66 16.17C4.74 15.85 4.84 15.54 4.96 15.22C5.07 14.91 5.21 14.59 5.35 14.28C5.49 13.97 5.65 13.67 5.83 13.37C6.00 13.07 6.18 12.78 6.38 12.49C6.58 12.21 6.79 11.94 7.00 11.68C7.22 11.42 7.45 11.17 7.69 10.93C7.92 10.70 8.17 10.48 8.42 10.27C8.67 10.07 8.93 9.88 9.19 9.71C9.44 9.54 9.71 9.39 9.97 9.26C10.24 9.13 10.51 9.01 10.77 8.92C11.04 8.83 11.30 8.76 11.56 8.72C11.82 8.67 12.08 8.64 12.33 8.64C12.58 8.64 12.83 8.66 13.06 8.70C13.30 8.75 13.53 8.81 13.74 8.90C13.96 8.99 14.17 9.10 14.36 9.23C14.55 9.36 14.74 9.51 14.90 9.68C15.07 9.85 15.22 10.05 15.36 10.25C15.49 10.46 15.61 10.69 15.71 10.93C15.82 11.18 15.90 11.44 15.97 11.71C16.04 11.98 16.09 12.27 16.12 12.56C16.15 12.86 16.17 13.17 16.16 13.48C16.16 13.79 16.14 14.12 16.10 14.44C16.06 14.77 16.00 15.10 15.93 15.43C15.85 15.76 15.76 16.10 15.65 16.43C15.55 16.76 15.42 17.09 15.29 17.42C15.15 17.74 15.00 18.06 14.83 18.37C14.67 18.69 14.49 18.99 14.30 19.29C14.11 19.58 13.91 19.87 13.70 20.14Z", drawn: 97.0 },
  { d: "M21.10 20.11C20.87 20.41 20.63 20.71 20.38 20.98C20.12 21.26 19.85 21.52 19.57 21.76C19.28 21.99 18.99 22.21 18.68 22.40C18.38 22.59 18.07 22.76 17.76 22.90C17.45 23.04 17.13 23.15 16.83 23.23C16.52 23.32 16.21 23.38 15.92 23.42C15.64 23.45 15.35 23.46 15.09 23.46C14.84 23.45 14.59 23.42 14.37 23.37C14.15 23.33 13.96 23.26 13.79 23.19C13.62 23.11 13.47 23.02 13.36 22.93C13.24 22.83 13.15 22.72 13.09 22.60C13.03 22.49 12.99 22.36 12.98 22.23C12.97 22.10 12.98 21.96 13.01 21.81C13.04 21.67 13.09 21.51 13.15 21.34C13.21 21.18 13.29 21.00 13.37 20.81C13.45 20.62 13.55 20.42 13.64 20.21C13.74 19.99 13.84 19.76 13.94 19.51C14.03 19.26 14.13 18.99 14.23 18.70C14.32 18.42 14.42 18.12 14.51 17.80C14.60 17.48 14.68 17.14 14.77 16.79C14.85 16.44 14.93 16.07 15.02 15.70C15.10 15.33 15.19 14.95 15.28 14.57C15.36 14.18 15.45 13.79 15.55 13.42C15.66 13.04 15.76 12.66 15.88 12.31C16.00 11.95 16.12 11.60 16.27 11.28C16.41 10.95 16.56 10.65 16.73 10.37C16.89 10.10 17.07 9.85 17.27 9.63C17.46 9.41 17.67 9.23 17.88 9.08C18.09 8.93 18.32 8.81 18.55 8.72C18.78 8.64 19.03 8.59 19.26 8.57C19.50 8.55 19.75 8.56 19.99 8.60C20.22 8.64 20.46 8.70 20.69 8.79C20.92 8.87 21.14 8.99 21.35 9.11C21.56 9.23 21.76 9.38 21.94 9.53C22.12 9.68 22.29 9.85 22.44 10.02C22.59 10.19 22.73 10.37 22.84 10.56C22.96 10.74 23.06 10.93 23.15 11.13C23.24 11.32 23.30 11.52 23.36 11.73C23.41 11.93 23.45 12.14 23.48 12.35C23.51 12.57 23.52 12.79 23.52 13.02C23.52 13.25 23.51 13.49 23.49 13.74C23.46 13.98 23.43 14.24 23.38 14.51C23.34 14.78 23.28 15.06 23.21 15.35C23.14 15.64 23.06 15.94 22.97 16.25C22.87 16.56 22.77 16.88 22.64 17.20C22.52 17.52 22.38 17.85 22.23 18.18C22.07 18.51 21.90 18.84 21.72 19.16C21.53 19.48 21.32 19.80 21.10 20.11Z", drawn: 97.1 },
];
const STROKE = 2.52;
/** share of each cycle spent running a lap; the rest rests in the logo's own pose */
const LAP = 0.72;

/**
 * The Nextoris mark. The arrows keep running around their loops: each lap the
 * line travels once round its loop with the arrowhead riding its end, then
 * rests for a moment in exactly the logo's pose. `speed` is seconds per cycle.
 */
export function LogoGlyph({ size = 28, className, speed = 3.2 }: { size?: number; className?: string; speed?: number }) {
  const dur = `${speed}s`;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      {LOOPS.map(({ d, drawn }, i) => {
        const head = drawn / 100;
        // the arrow tip reaches the path's end (1) after this share of the lap, then wraps to 0
        const wrap = (1 - head) * LAP;
        const notch = `nx-notch-${uid}-${i}`;
        return (
          <g key={i}>
            {/* the V notch cut into the line where it starts again after the gap, travelling with it */}
            <mask id={notch} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
              <rect width="32" height="32" fill="white" />
              <path d="M0.9 0L-0.6 -1.4L-0.6 1.4Z" fill="black">
                <animateMotion path={d} rotate="auto" dur={dur} repeatCount="indefinite" calcMode="linear" keyPoints="0;1;1" keyTimes={`0;${LAP};1`} />
              </path>
            </mask>
            <path
              d={d}
              pathLength={100}
              stroke="currentColor"
              strokeWidth={STROKE}
              strokeDasharray={`${drawn} ${100 - drawn}`}
              mask={`url(#${notch})`}
            >
              <animate attributeName="stroke-dashoffset" values="0;-100;-100" keyTimes={`0;${LAP};1`} dur={dur} repeatCount="indefinite" />
            </path>
            {/* right-angle arrowhead whose outer corner is the tip */}
            <path d="M-2.6 -3.1L-0.5 0L-1.4 3.6" stroke="currentColor" strokeWidth={STROKE * 0.92} strokeLinejoin="miter">
              <animateMotion
                path={d}
                rotate="auto"
                dur={dur}
                repeatCount="indefinite"
                calcMode="linear"
                keyPoints={`${head};1;0;${head};${head}`}
                keyTimes={`0;${wrap.toFixed(4)};${(wrap + 0.0001).toFixed(4)};${LAP};1`}
              />
            </path>
          </g>
        );
      })}
      <circle cx="24.14" cy="23.16" r="1.44" fill="currentColor" />
    </svg>
  );
}

export type LogoMode = "idle" | "listening" | "working";

/**
 * The Nextoris mark: the "n." on a living colour orb. The colours drift slowly
 * at rest, swirl faster while Nextoris listens, and fastest while it works or
 * talks.
 */
export function Logo({ size = 28, mode = "idle", className }: { size?: number; mode?: LogoMode; className?: string }) {
  return (
    <span
      className={clsx("nx-mark", mode !== "idle" && `is-${mode}`, className)}
      style={{ width: size, height: size, "--field-blur": `${Math.max(2, size * 0.09)}px` } as React.CSSProperties}
      role="img"
      aria-label="Nextoris"
    >
      <span className="nx-field" />
      <LogoGlyph size={size} speed={mode === "working" ? 1.1 : mode === "listening" ? 1.8 : 3.2} />
    </span>
  );
}
