"use client";

import { ArrowUpRight, Check, Mic, MicOff, PictureInPicture2, Minimize2, Puzzle, X } from "lucide-react";
import clsx from "clsx";
import { useEffect, useRef, useState, type Ref } from "react";
import { LogoGlyph } from "./Logo";
import { BallConversation, type BallConversationProps } from "./BallConversation";

export type OrbState = "connecting" | "idle" | "listening" | "thinking" | "done" | "needs-you";

const LABELS: Record<OrbState, string> = {
  connecting: "Pick a tab to share…",
  idle: "Tap to talk",
  listening: "Listening…",
  thinking: "Working on it…",
  done: "Done",
  "needs-you": "Needs your answer",
};

/** Letters blur-rise in one by one (same timings as the app's ask label). */
function StaggerText({ text }: { text: string }) {
  return (
    <span key={text} className="nx-stagger" aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={i} aria-hidden="true" style={{ "--i": i } as React.CSSProperties}>
          {ch}
        </span>
      ))}
    </span>
  );
}

function Face({ state }: { state: OrbState }) {
  switch (state) {
    case "connecting":
      return (
        <svg className="nx-orb-dash" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
          <circle cx="20" cy="20" r="16" fill="none" stroke="var(--color-button-ink)" strokeWidth="2" strokeDasharray="4 6" strokeLinecap="round" />
        </svg>
      );
    case "listening":
      return (
        <span className="nx-orb-bars" aria-hidden="true">
          {[0.55, 0.85, 1, 0.8, 0.5].map((m, i) => (
            <span key={i} style={{ "--m": m, animationDelay: `${i * 90}ms` } as React.CSSProperties} />
          ))}
        </span>
      );
    case "thinking":
      return (
        <span className="nx-orb-orbit" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      );
    case "done":
      return (
        <span className="nx-orb-pop" aria-hidden="true">
          <Check size={28} strokeWidth={2.6} />
        </span>
      );
    case "needs-you":
      return (
        <span className="nx-orb-pop nx-orb-q" aria-hidden="true">
          ?
        </span>
      );
    default:
      return (
        <span className="text-button-ink" aria-hidden="true">
          <LogoGlyph size={40} />
        </span>
      );
  }
}

/** Live thumbnail of the shared tab. */
function TabThumb({ stream }: { stream: MediaStream | null }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (v.current) v.current.srcObject = stream;
  }, [stream]);
  return (
    <span className="nx-orb-thumb">
      {stream ? <video ref={v} autoPlay muted playsInline /> : <span className="nx-orb-thumb-empty" />}
    </span>
  );
}

export interface AgentBallProps extends BallConversationProps {
  state: OrbState;
  transcript: string;
  stream: MediaStream | null;
  tabLabel: string;
  listening: boolean;
  /** replaces "Tap to talk" (e.g. while listening for "Hey Nextoris") */
  idleLabel?: string;
  floating: boolean;
  canFloat: boolean;
  /** panel opens to this side of the ball (in-app only) */
  side: "left" | "right";
  orbRef: Ref<HTMLButtonElement>;
  onOrbPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onOrbClick: () => boolean;
  onMic: () => void;
  onFloat: () => void;
  onDock: () => void;
  onStop: () => void;
  /** shown when the extension isn't installed: opens the install steps */
  onInstall?: () => void;
  /** jumps to the shared tab (needs the extension) */
  onGoToTab?: () => void;
}

export function AgentBall({ orbRef, ...p }: AgentBallProps) {
  const [chatOpen, setChatOpen] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const showBubble = !p.floating && !!p.transcript;
  return (
    <div className={clsx("nx-orb-shell", `is-${p.state}`, chatOpen && "is-chat-open", panelOpen && "is-panel-open", p.floating && "is-floating", p.side === "left" && "panel-left")}>
      {showBubble && (
        <div className="nx-orb-bubble" key={p.state}>
          {p.transcript}
        </div>
      )}
      <div className="nx-orb-row">
        <button
          ref={orbRef}
          type="button"
          className="nx-orb"
          aria-label={panelOpen ? "Close Nextoris conversation" : "Open Nextoris conversation"}
          aria-expanded={panelOpen}
          onPointerDown={p.onOrbPointerDown}
          onClick={() => { if (p.onOrbClick()) setPanelOpen((open) => !open); }}
        >
          <span className="nx-orb-glow" />
          {p.state === "listening" && (
            <>
              <span className="nx-orb-wave" />
              <span className="nx-orb-wave" style={{ animationDelay: "0.95s" }} />
            </>
          )}
          <span className="nx-orb-body">
            <span className="nx-orb-blob">
              <span className="nx-field" />
            </span>
            <span className="nx-orb-face">
              <Face state={p.state} />
            </span>
          </span>
          <span className="nx-orb-ring" />
          <span className="nx-orb-burst" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} style={{ "--a": `${i * 30}deg` } as React.CSSProperties} />
            ))}
          </span>
        </button>

        <div className="nx-orb-panel">
          <div className="flex items-center gap-2">
            <span className={clsx("nx-live-dot", p.state === "connecting" && "is-waiting")} />
            <span className="text-note font-medium text-black">
              <StaggerText text={p.state === "idle" && p.idleLabel ? p.idleLabel : LABELS[p.state]} />
            </span>
          </div>
          {p.floating && p.transcript && <p className="nx-ball-live">{p.transcript}</p>}
          {p.onGoToTab && p.stream ? (
            <button type="button" onClick={p.onGoToTab} className="nx-orb-share is-link" title="Go to the shared tab">
              <TabThumb stream={p.stream} />
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-micro text-label-3">Sharing · go to tab</span>
                <span className="flex items-center gap-1 text-micro font-medium text-label-2">
                  <span className="truncate">{p.tabLabel}</span>
                  <ArrowUpRight size={12} className="nx-orb-share-arrow shrink-0" />
                </span>
              </span>
            </button>
          ) : (
            <div className="nx-orb-share">
              <TabThumb stream={p.stream} />
              <span className="min-w-0 flex-1">
                <span className="block text-micro text-label-3">{p.stream ? "Sharing" : "Waiting for a tab"}</span>
                <span className="block truncate text-micro font-medium text-label-2">{p.stream ? p.tabLabel : "Choose one in the picker"}</span>
              </span>
            </div>
          )}
          <div className="flex gap-1.5">
            <button type="button" className="nx-ball-chat-toggle" aria-expanded={chatOpen} onClick={() => setChatOpen((open) => !open)}>
              {chatOpen ? "Hide conversation" : "Show conversation"}
            </button>
            <button type="button" className="nx-orb-act" onClick={p.onMic} disabled={!p.stream} title={p.listening ? "Stop listening" : "Talk"}>
              {p.listening ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
            {p.floating ? (
              <button type="button" className="nx-orb-act" onClick={p.onDock} title="Back into Nextoris">
                <Minimize2 size={15} />
              </button>
            ) : (
              p.canFloat && (
                <button type="button" className="nx-orb-act" onClick={p.onFloat} title="Float over every tab">
                  <PictureInPicture2 size={15} />
                </button>
              )
            )}
            <button type="button" className="nx-orb-act is-stop" onClick={p.onStop} title="Stop sharing">
              <X size={15} />
            </button>
          </div>
          {chatOpen && <BallConversation key={p.taskId ?? "new"} {...p} />}
          {p.onInstall && !p.floating && (
            <button type="button" className="nx-orb-install" onClick={p.onInstall}>
              <Puzzle size={14} /> Install extension to float it
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
