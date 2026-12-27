"use client";

import { Check, GitBranch, Loader2, Sparkles, Undo2 } from "lucide-react";
import clsx from "clsx";
import { useEffect, useRef } from "react";
import type { ChatItem, Project } from "@/lib/types";
import type { FeedbackRecords, ResponseRating } from "@/lib/responseLearning";
import { Logo } from "./Logo";

interface Props {
  items: ChatItem[];
  projects: Project[];
  onAnswer: (questionId: string, option: string) => void;
  onReview: () => void;
  onMerge?: () => void;
  onUndo?: () => void;
  /** Once merged or undone, the result card shows that instead of the buttons. */
  outcome?: "merged" | "undone";
  feedback: FeedbackRecords;
  onFeedback: (item: Extract<ChatItem, { kind: "nextoris" }>, rating: ResponseRating) => void;
}

function NxAvatar() {
  return (
    <Logo size={32} />
  );
}

export function Thread({ items, projects, onAnswer, onReview, onMerge, onUndo, outcome, feedback, onFeedback }: Props) {
  const end = useRef<HTMLDivElement>(null);
  // braces matter: scrollIntoView returns a Promise in newer browsers, and an
  // effect must not return anything except a cleanup function
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [items]);

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 pb-6">
      {items.map((it) => {
        switch (it.kind) {
          case "user":
            return (
              <div key={it.id} className="nx-rise flex flex-col items-end gap-1.5">
                {it.screenshot && (
                  <figure className="w-[220px] overflow-hidden rounded-xl border border-hairline bg-surface">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.screenshot} alt="Shared tab when you asked" className="aspect-video w-full object-cover object-top" />
                    <figcaption className="flex items-center gap-1.5 px-2.5 py-1.5 text-micro text-label-3">
                      <span className="size-1.5 rounded-full bg-brand-red" />
                      <span className="truncate">Screen context · {it.tabLabel}</span>
                    </figcaption>
                  </figure>
                )}
                <div className="max-w-[80%] rounded-2xl rounded-tr-md bg-button-ink px-4 py-2.5 text-body text-white">{it.text}</div>
              </div>
            );
          case "nextoris":
            return (
              <div key={it.id} className="nx-rise flex gap-3">
                <NxAvatar />
                <div className="max-w-[80%] rounded-2xl rounded-tl-md border border-hairline bg-surface px-4 py-2.5 text-body text-label">
                  <div>{it.text}</div>
                  {it.responseStyle && <div className="mt-2 flex items-center gap-2 text-micro text-label-3" aria-label="Rate this reply">
                    <span>Helpful?</span>
                    {(["helpful", "unhelpful"] as const).map((rating) => <button key={rating} type="button"
                      aria-pressed={feedback[it.id]?.rating === rating} onClick={() => onFeedback(it, rating)}
                      className={clsx("rounded-md px-2 py-1", feedback[it.id]?.rating === rating ? "bg-lime text-label" : "bg-surface-3 hover:bg-hover")}>
                      {rating === "helpful" ? "Yes" : "No"}
                    </button>)}
                  </div>}
                </div>
              </div>
            );
          case "progress":
            return (
              <div key={it.id} className="nx-rise ml-11 flex items-center gap-2 text-note text-label-3">
                {it.done ? <Check size={14} className="text-label" /> : <Loader2 size={14} className="animate-spin" />}
                <span className={clsx(it.done && "text-label-2")}>{it.text}</span>
              </div>
            );
          case "question": {
            const auto = it.answeredBy === "nextoris";
            const open = !it.answeredBy;
            return (
              <div key={it.id} className="nx-rise ml-11">
                <div className={clsx("nx-card !p-4", open && "!border-apricot")}>
                  <span
                    className={clsx(
                      "mb-2 inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-micro font-medium",
                      auto ? "bg-lime-light text-label-2" : open ? "bg-tag-orange text-tag-orange-ink" : "bg-surface-3 text-label-2",
                    )}
                  >
                    {auto && <Sparkles size={12} />}
                    {auto ? "Answered by Nextoris" : open ? "Needs your answer" : "You answered"}
                  </span>
                  <p className="mb-3 text-body font-medium text-label">{it.question}</p>
                  <div className="flex flex-wrap gap-2">
                    {it.options.map((o) => (
                      <button
                        key={o}
                        type="button"
                        disabled={!open}
                        onClick={() => onAnswer(it.id, o)}
                        className={clsx(
                          "h-8 rounded-full px-3.5 text-note font-medium transition-colors duration-150",
                          it.answer === o ? "bg-button-ink text-white" : "bg-surface-3 text-label-2",
                          open && "hover:bg-hover hover:text-foreground",
                          !open && it.answer !== o && "opacity-45",
                        )}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                  {it.reason && <p className="mt-3 text-micro text-label-3">Why: {it.reason}</p>}
                </div>
              </div>
            );
          }
          case "result": {
            const p = projects.find((x) => x.id === it.projectId);
            return (
              <div key={it.id} className="nx-rise ml-11 nx-card !p-4">
                <div className="mb-1 flex items-center gap-2">
                  <span className="grid size-[22px] place-items-center rounded-full bg-lime">
                    <Check size={13} strokeWidth={2.4} />
                  </span>
                  <span className="text-body font-semibold text-label">{it.summary}</span>
                </div>
                <div className="mb-3 flex items-center gap-1.5 text-micro text-label-3">
                  <GitBranch size={12} /> <span className="font-mono">{it.branch}</span> · {p?.name}
                </div>
                <ul className="mb-4 space-y-1 font-mono text-[12.5px] text-label-2">
                  {it.files.map((f) => (
                    <li key={f} className="rounded-lg bg-surface-2 px-2.5 py-1">
                      <span className="text-tag-orange-ink">M</span> {f}
                    </li>
                  ))}
                </ul>
                {outcome ? (
                  <p className="text-note text-label-3">{outcome === "merged" ? "Merged." : "Undone: these changes were thrown away."}</p>
                ) : (
                  <div className="flex gap-2">
                    <button type="button" onClick={onReview} className="nx-btn-lime">
                      Review
                    </button>
                    <button type="button" onClick={onMerge} className="nx-btn-outline">
                      Merge
                    </button>
                    <button type="button" onClick={onUndo} className="nx-btn-outline">
                      <Undo2 size={14} /> Undo
                    </button>
                  </div>
                )}
              </div>
            );
          }
        }
      })}
      <div ref={end} />
    </div>
  );
}
