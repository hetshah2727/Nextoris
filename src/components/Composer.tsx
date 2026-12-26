"use client";

import { ArrowUp, Mic, Square } from "lucide-react";
import clsx from "clsx";
import { useState } from "react";
import type { Project } from "@/lib/types";
import { ProjectPicker } from "./ProjectPicker";

interface Props {
  projects: Project[];
  projectId: string;
  onProject: (id: string) => void;
  onSend: (text: string) => void;
  voice: { supported: boolean; listening: boolean; interim: string; start: () => void; stop: () => void };
  disabled?: boolean;
}

export function Composer({ projects, projectId, onProject, onSend, voice, disabled }: Props) {
  const [text, setText] = useState("");

  const submit = () => {
    const t = text.trim();
    if (!t || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className={clsx("nx-ask mx-auto w-full max-w-[760px]", voice.listening && "is-live")}>
      <span className="nx-ask-glow" aria-hidden="true" />
      <div className="nx-ask-body p-2">
        <textarea
          value={voice.listening ? voice.interim : text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          placeholder={voice.listening ? "Listening…" : "Ask Nextoris to change something…"}
          className="block max-h-40 min-h-11 w-full resize-none bg-transparent px-3 py-2.5 text-body text-label outline-none placeholder:text-label-3"
        />
        <div className="flex items-center gap-2 px-1 pb-0.5">
          <ProjectPicker projects={projects} projectId={projectId} onProject={onProject} label="Project for message" />

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              title={voice.supported ? (voice.listening ? "Stop" : "Speak") : "Voice needs Chrome or Edge"}
              disabled={!voice.supported}
              onClick={voice.listening ? voice.stop : voice.start}
              className={clsx(
                "relative grid size-[34px] place-items-center rounded-full transition-colors duration-150 disabled:opacity-40",
                voice.listening ? "bg-lime text-button-ink" : "bg-surface-3 text-label hover:bg-hover",
              )}
            >
              {voice.listening && <span className="nx-pulse-ring" aria-hidden="true" />}
              {voice.listening ? <Square size={12} fill="currentColor" /> : <Mic size={16} strokeWidth={1.714} />}
            </button>
            <button
              type="button"
              title="Send"
              onClick={submit}
              disabled={!text.trim() || disabled}
              className="grid size-[34px] place-items-center rounded-full bg-button-ink text-white transition-colors duration-150 hover:bg-[#2a2a2a] disabled:bg-hover disabled:text-label-3"
            >
              <ArrowUp size={16} strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
      <span className="nx-ask-ring-glow" aria-hidden="true" />
      <span className="nx-ask-ring" aria-hidden="true" />
    </div>
  );
}
