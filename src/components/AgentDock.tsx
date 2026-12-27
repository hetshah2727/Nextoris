"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMicLevel } from "@/lib/useMicLevel";
import { AgentBall, type OrbState } from "./AgentBall";
import type { BallConversationProps } from "./BallConversation";

// In-app the ball is the whole footprint; panel and bubble are overlays.
const ORB = 40;
const SHELL_W = ORB;
const MARGIN = 28;

interface Props extends BallConversationProps {
  phase: "connecting" | "on" | "leaving";
  state: OrbState;
  transcript: string;
  stream: MediaStream | null;
  tabLabel: string;
  listening: boolean;
  idleLabel?: string;
  pip: { win: Window; root: HTMLElement } | null;
  canFloat: boolean;
  /** extra listener for the mic level (forwards it to the extension's ball) */
  onLevel?: (level: number) => void;
  onMic: () => void;
  onFloat: () => void;
  onDock: () => void;
  onStop: () => void;
  onInstall?: () => void;
  onGoToTab?: () => void;
}

type Pos = { x: number; y: number };

function corner(right: boolean, bottom: boolean): Pos {
  return {
    x: right ? window.innerWidth - MARGIN - SHELL_W : MARGIN,
    y: bottom ? window.innerHeight - MARGIN - ORB : MARGIN,
  };
}

export function AgentDock(p: Props) {
  const orbRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<Pos>(() => corner(true, true));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  // voice-reactive: write loudness into a CSS variable, no re-render per frame
  useMicLevel(
    p.listening,
    (lvl) => {
      orbRef.current?.style.setProperty("--lvl", lvl.toFixed(3));
      p.onLevel?.(lvl);
    },
  );

  // keep the docked ball in its corner when the window resizes
  useEffect(() => {
    const onResize = () =>
      setPos((cur) => corner(cur.x + SHELL_W / 2 > window.innerWidth / 2, cur.y + ORB / 2 > window.innerHeight / 2));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (p.pip || e.button !== 0) return;
      drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        const dx = ev.clientX - d.sx;
        const dy = ev.clientY - d.sy;
        if (!d.moved && Math.hypot(dx, dy) < 5) return;
        if (!d.moved) setDragging(true);
        d.moved = true;
        setPos({ x: d.ox + dx, y: d.oy + dy });
      };
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        const d = drag.current;
        drag.current = null;
        if (d?.moved) {
          suppressClick.current = true;
          setDragging(false);
          // snap to the nearest corner with a springy settle
          setPos(corner(ev.clientX > window.innerWidth / 2, ev.clientY > window.innerHeight / 2));
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [p.pip, pos],
  );

  const onOrbClick = useCallback(() => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return false;
    }
    return true;
  }, []);

  const ball = (floating: boolean) => (
    <AgentBall
      state={p.state}
      transcript={p.transcript}
      taskId={p.taskId}
      taskTitle={p.taskTitle}
      items={p.items}
      busy={p.busy}
      onSend={p.onSend}
      onAnswer={p.onAnswer}
      stream={p.stream}
      tabLabel={p.tabLabel}
      listening={p.listening}
      idleLabel={p.idleLabel}
      floating={floating}
      canFloat={p.canFloat}
      side={pos.x + SHELL_W / 2 > (typeof window === "undefined" ? 0 : window.innerWidth / 2) ? "left" : "right"}
      orbRef={orbRef}
      onOrbPointerDown={floating ? undefined : onPointerDown}
      onOrbClick={onOrbClick}
      onMic={p.onMic}
      onFloat={p.onFloat}
      onDock={p.onDock}
      onStop={p.onStop}
      onInstall={p.onInstall}
      onGoToTab={p.onGoToTab}
    />
  );

  if (p.pip) {
    return createPortal(<div className={p.phase === "leaving" ? "nx-orb-leave" : undefined}>{ball(true)}</div>, p.pip.root);
  }

  const atTop = pos.y + ORB / 2 < window.innerHeight / 2;
  return (
    <div
      className={`nx-orb-dock${atTop ? " at-top" : ""}${dragging ? " is-dragging" : ""}${p.phase === "leaving" ? " nx-orb-leave" : ""}`}
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
    >
      {ball(false)}
    </div>
  );
}
