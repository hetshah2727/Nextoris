"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatItem } from "@/lib/types";

export interface BallConversationProps {
  taskId: string | null;
  taskTitle: string;
  items: ChatItem[];
  busy: boolean;
  onSend: (text: string) => Promise<boolean>;
  onAnswer: (questionId: string, option: string) => Promise<boolean>;
}

export function BallConversation(p: BallConversationProps) {
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [p.items]);
  const submit = async () => {
    const text = draft.trim();
    if (!text || pending || p.busy) return;
    setPending(true);
    setError("");
    try {
      if (await p.onSend(text)) setDraft("");
      else setError("Could not send. Your message is saved here; try again.");
    } catch { setError("Could not send. Your message is saved here; try again."); }
    finally { setPending(false); }
  };
  return (
    <section className="nx-ball-chat" aria-label="Task conversation">
      <p className="nx-ball-chat-title">{p.taskTitle}</p>
      <div ref={log} className="nx-ball-chat-log" role="log" aria-label="Task messages" aria-live="polite"
        onScroll={() => {
          const el = log.current;
          if (el) follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}>
        {!p.items.length && <p className="nx-ball-chat-empty">Your task conversation will appear here.</p>}
        {p.items.map((item) => (
          <article key={item.id} className={`nx-ball-message is-${item.kind}`}>
            <span className="nx-ball-message-role">{item.kind === "user" ? "You" : item.kind === "progress" ? item.done ? "Activity · done" : "Activity · working" : "Nextoris"}</span>
            {item.kind === "user" && item.screenshot && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="nx-ball-chat-image" src={item.screenshot} alt={`Shared tab: ${item.tabLabel || "Screen context"}`} />
            )}
            <p>{item.kind === "question" ? item.question : item.kind === "result" ? item.summary : item.text}</p>
            {item.kind === "question" && <>
              <div className="nx-ball-chat-options">{item.options.map((option) => (
                <button key={option} type="button" disabled={!!item.answeredBy || pending} onClick={async () => {
                  setPending(true);
                  setError("");
                  try { if (!await p.onAnswer(item.id, option)) setError("Could not send your answer. Try again."); }
                  catch { setError("Could not send your answer. Try again."); }
                  finally { setPending(false); }
                }}>{option}</button>
              ))}</div>
              {item.answer && <p>Answered by {item.answeredBy === "nextoris" ? "Nextoris" : "you"}: {item.answer}</p>}
              {item.reason && <p>{item.reason}</p>}
            </>}
            {item.kind === "result" && <>
              <p>{item.branch}</p>
              <ul>{item.files.map((file) => <li key={file}>{file}</li>)}</ul>
            </>}
          </article>
        ))}
      </div>
      {error && <p className="nx-ball-chat-error" role="alert">{error}</p>}
      <form className="nx-ball-chat-compose" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <textarea aria-label="Message Nextoris" placeholder={p.busy ? "Task is running…" : "Reply to this task…"} rows={2}
          value={draft} disabled={pending} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
          }} />
        <button type="submit" disabled={pending || p.busy || !draft.trim()}>{pending ? "Sending…" : "Send"}</button>
      </form>
    </section>
  );
}
