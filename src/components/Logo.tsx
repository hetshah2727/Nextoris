import clsx from "clsx";

/** The cursive "n." from the Nextoris logo, traced to vector (32×32 grid). */
export function LogoGlyph({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <g transform="translate(0.3 0.6)">
        <path
          d="M6.8 12.8C7.6 10.2 9.4 8.3 11.1 8.5C12.8 8.7 12.5 11 12 13L9 21.2C8.5 23.2 10.8 23.5 11.6 21.4C13.2 17.2 14.2 8.4 18.6 8.4C21.7 8.4 22.6 10.2 22.1 13C21.7 15.4 20.9 18.2 21 20.4C21.1 22.4 23.1 22.6 24.2 21.4"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="26.2" cy="17.7" r="1.45" fill="currentColor" />
      </g>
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
      <LogoGlyph size={size} />
    </span>
  );
}
