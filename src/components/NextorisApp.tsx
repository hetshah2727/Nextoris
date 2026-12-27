"use client";

import { ArrowLeft, Check, Mic, MonitorUp, Plus, Puzzle, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { backend, backendEnabled, type ServerEvent } from "@/lib/backend";
import type { ChatItem, Project, Task, View } from "@/lib/types";
import { useAgentSession } from "@/lib/useAgentSession";
import { useVoice } from "@/lib/useVoice";
import type { OrbState } from "./AgentBall";
import { AgentDock } from "./AgentDock";
import { useBallExtension } from "@/lib/useBallExtension";
import { InstallExtension } from "./InstallExtension";
import { useWakeWord } from "@/lib/useWakeWord";
import { matchWake, playWakeChime } from "@/lib/wakeWord";
import { isTaskCompletion } from "@/lib/taskConfirmation";
import { matchesProjectUrl } from "@/lib/projectUrl";
import { Composer } from "./Composer";
import { ActivityCard, RecentTasks, SpeakCard, TaskTimeline } from "./HomeCards";
import { PreviewPanel } from "./PreviewPanel";
import { Sidebar } from "./Sidebar";
import { Thread } from "./Thread";
import { Toast, type ToastData } from "./Toast";
import { chooseResponseStyle, type FeedbackRecords, type ResponseRating } from "@/lib/responseLearning";

const USER_NAME = process.env.NEXT_PUBLIC_NEXTORIS_USER_NAME || "there";
const EMPTY_CHAT: ChatItem[] = [];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
}

/** Greeting with a per-word slide-up reveal inside a mask. */
function Greeting({ text }: { text: string }) {
  return (
    <h1 className="text-center text-display font-semibold text-label tracking-display">
      {text.split(" ").map((w, i) => (
        <span key={i}>
          <span className="nx-mask">
            <span className="nx-word" style={{ animationDelay: `${250 + i * 70}ms` }}>
              {w}
            </span>
          </span>{" "}
        </span>
      ))}
    </h1>
  );
}

/** Picks a project if the message names one ("on the shop…"). */
function detectProject(text: string, projects: Project[]): Project | undefined {
  const t = text.toLowerCase();
  return projects.find((p) => [p.name, ...p.aliases].some((a) => t.includes(a.toLowerCase())));
}

/** Waveform-style bars for project posters (deterministic per id). */
function Bars({ seed }: { seed: string }) {
  const n = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    // fills whatever room the type tag leaves; extra bars are clipped, never the tag
    <span className="flex min-w-0 flex-1 items-center gap-[2px] overflow-hidden">
      {Array.from({ length: 64 }, (_, i) => (
        <span key={i} className="w-1 shrink-0 bg-gray-11" style={{ height: [5, 12, 14, 8, 9, 4][(i * 7 + n) % 6] }} />
      ))}
    </span>
  );
}

/** Shown while the server's project list loads, or if it is empty. */
const NO_PROJECT: Project = { id: "", name: "No project", aliases: [], type: "frontend", color: "var(--color-gray-8)" };

export default function NextorisApp() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [view, setView] = useState<View>("home");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  // one conversation per task; the thread shows the open task's chat
  const [chats, setChats] = useState<Record<string, ChatItem[]>>({});
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [sharedTaskId, setSharedTaskId] = useState<string | null>(null);
  const items = (activeTaskId && chats[activeTaskId]) || [];
  const [previewOpen, setPreviewOpen] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [feedback, setFeedback] = useState<FeedbackRecords>({});

  useEffect(() => {
    const timer = setTimeout(() => { try {
      const saved = JSON.parse(localStorage.getItem("nextoris-response-feedback-v1") || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        setFeedback(Object.fromEntries(Object.entries(saved).filter(([, value]) => {
          if (!value || typeof value !== "object") return false;
          const entry = value as Record<string, unknown>;
          return typeof entry.projectId === "string" && (entry.style === "concise" || entry.style === "explanatory") && (entry.rating === "helpful" || entry.rating === "unhelpful");
        })) as FeedbackRecords);
      }
    } catch { /* Learning is optional if browser storage is unavailable. */ } }, 0);
    return () => clearTimeout(timer);
  }, []);

  const rateReply = (item: Extract<ChatItem, { kind: "nextoris" }>, rating: ResponseRating) => {
    if (!activeTask || !item.responseStyle) return;
    const updated = { ...feedback, [item.id]: { projectId: activeTask.projectId, style: item.responseStyle, rating } };
    setFeedback(updated);
    try { localStorage.setItem("nextoris-response-feedback-v1", JSON.stringify(updated)); }
    catch { setToast({ variant: "dark", title: "Feedback not saved", body: "Browser storage is unavailable. This rating will only last until you refresh.", action: { label: "OK", onClick: () => setToast(null) } }); }
  };

  const [flash, setFlash] = useState<"done" | "needs-you" | null>(null);
  const [lastCommand, setLastCommand] = useState("");
  const [sharedAgentReply, setSharedAgentReply] = useState("");
  const [conversationUntil, setConversationUntil] = useState(0);

  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ballPresentRef = useRef(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const speechSequence = useRef(0);
  const speechTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const speechStartTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopSpeech = useCallback(() => {
    speechSequence.current++;
    clearTimeout(speechTimer.current);
    clearTimeout(speechStartTimer.current);
    try { window.speechSynthesis?.cancel(); } catch { /* voice output unavailable */ }
    setSpeaking(false);
  }, []);
  const speakReply = useCallback((text: string) => {
    if (!text.trim() || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    stopSpeech();
    const sequence = speechSequence.current;
    const spoken = text.replace(/\s+/g, " ").slice(0, 500);
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = "en-US";
    utterance.rate = 1;
    const finished = () => {
      if (speechSequence.current !== sequence) return;
      clearTimeout(speechTimer.current);
      setSpeaking(false);
    };
    utterance.onend = finished;
    utterance.onerror = finished;
    setSpeaking(true);
    speechTimer.current = setTimeout(finished, Math.min(30_000, Math.max(6_000, spoken.length * 90)));
    // Give React time to stop recognition so Nextoris does not hear its own reply.
    speechStartTimer.current = setTimeout(() => {
      if (speechSequence.current !== sequence) return;
      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      } catch { finished(); }
    }, 120);
  }, [stopSpeech]);

  // Shared tab + floating agent ball. Wake-word listening starts as soon as a tab is picked.
  const session = useAgentSession({
    onReady: () => {
      speakReply("Hello! I'm ready. Say Hey Nextoris when you need me.");
      if (!ballPresentRef.current)
        setToast({
          variant: "dark",
          title: "Ball stays in Nextoris",
          body: "Install the Nextoris Ball extension to float it freely over the tab you share.",
          action: { label: "Install extension", onClick: () => (setInstallOpen(true), setToast(null)) },
        });
    },
    onError: (msg) => setToast({ variant: "dark", title: "Can't share a tab", body: msg, action: { label: "OK", onClick: () => setToast(null) } }),
  });

  const project = projects.find((p) => p.id === projectId) ?? projects[0] ?? NO_PROJECT;
  const activeTask = activeTaskId ? tasks.find((t) => t.id === activeTaskId) : undefined;
  // with the server, several projects can work at once: only the open chat's task blocks the composer
  const working = tasks.some((t) => t.status === "running");
  const composerBusy = activeTask?.status === "running";

  const showError = (title: string, e: unknown) =>
    setToast({ variant: "dark", title, body: e instanceof Error ? e.message : String(e), action: { label: "OK", onClick: () => setToast(null) } });

  // ── server mode: load, then follow live events ──
  const tasksRef = useRef(tasks);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);
  const notifyRef = useRef<(t: Task) => void>(() => {});
  const activeRef = useRef(activeTaskId);
  useEffect(() => {
    activeRef.current = activeTaskId;
  }, [activeTaskId]);

  useEffect(() => {
    const load = async () => {
      try {
        const ps = await backend.projects();
        setProjects(ps);
        setProjectId((id) => (ps.some((p) => p.id === id) ? id : (ps[0]?.id ?? "")));
        setTasks(await backend.tasks());
        const open = activeRef.current;
        if (open) {
          const { items } = await backend.task(open);
          setChats((c) => ({ ...c, [open]: items }));
        }
      } catch (e) {
        showError("Can't reach the Nextoris server", e);
      }
    };
    void load();

    const onEvent = (e: ServerEvent) => {
      if (e.type === "resync") return void load();
      if (e.type === "item") {
        setChats((c) => {
          const xs = c[e.taskId] ?? [];
          const i = xs.findIndex((x) => x.id === e.item.id);
          return { ...c, [e.taskId]: i < 0 ? [...xs, e.item] : xs.map((x, j) => (j === i ? e.item : x)) };
        });
        return;
      }
      const t = e.task;
      const prev = tasksRef.current.find((x) => x.id === t.id);
      setTasks((ts) => (ts.some((x) => x.id === t.id) ? ts.map((x) => (x.id === t.id ? t : x)) : [t, ...ts]));
      if (prev?.status === "running" && t.status !== "running") notifyRef.current(t);
    };
    if (backendEnabled) return backend.subscribe(onEvent);
  }, []);

  const send = useCallback(
    async (text: string, conversationTaskId: string | null = activeTaskId, browserTranscript?: string) => {
      if (!backendEnabled) {
        showError("Nextoris server is offline", new Error("Connect the backend to start a project task."));
        return false;
      }
      // a message inside an open task's chat continues that task, unless it names another project
      const open = conversationTaskId ? tasks.find((t) => t.id === conversationTaskId) : undefined;
      if (conversationTaskId && !open) return false;
      const completing = isTaskCompletion(text);
      const named = completing ? undefined : detectProject(text, projects);
      const bySharedUrl = !completing && session.pageUrl ? projects.find((p) => matchesProjectUrl(p, session.pageUrl)) : undefined;
      const cont = open && (!named || named.id === open.projectId) && (!bySharedUrl || bySharedUrl.id === open.projectId) ? open : undefined;
      const target = named ?? bySharedUrl ?? (cont ? projects.find((p) => p.id === cont.projectId) : undefined) ?? project;
      if (!target?.id) {
        showError("Choose a project", new Error("Select a configured project before starting a task."));
        return false;
      }
      if (cont?.status === "running") {
        if (session.phase === "on") speakReply(`I'm still working on ${target.name}. I'll tell you when it's done.`);
        else setToast({ variant: "dark", title: "Task is running", body: `Nextoris is still working on ${target.name}.`, action: { label: "OK", onClick: () => setToast(null) } });
        return false;
      }
      if (target.id !== projectId) setProjectId(target.id);
      setView("home");
      setLastCommand(text);
      setSharedAgentReply("");
      setFlash(null);
      if (session.phase === "on") setConversationUntil(Date.now() + 2 * 60_000);
      if (session.phase === "on") speakReply("Okay, let me check that.");
      // while a tab is shared, attach what it shows right now as context
      const screenshot = session.phase === "on" ? await session.captureFrame() : undefined;
      try {
        const t = await backend.send({
          text,
          projectId: target.id,
          taskId: cont?.id,
          screenshot,
          tabLabel: screenshot ? session.tabLabel : undefined,
          pageUrl: session.pageUrl || undefined,
          browserTranscript,
          responseStyle: chooseResponseStyle(feedback, target.id),
        });
        setProjectId(t.projectId);
        setTasks((ts) => (ts.some((x) => x.id === t.id) ? ts.map((x) => (x.id === t.id ? t : x)) : [t, ...ts]));
        setActiveTaskId(t.id);
        setSharedTaskId(t.id);
        try {
          const { items: updatedItems } = await backend.task(t.id);
          setChats((chats) => ({ ...chats, [t.id]: updatedItems }));
          const reply = [...updatedItems].reverse().find((item) => item.kind === "nextoris");
          if (reply?.kind === "nextoris") {
            setSharedAgentReply(reply.text);
            if (session.phase === "on") speakReply(reply.text);
          }
        } catch {
          if (session.phase === "on") speakReply("Your request was sent. I'm working on it.");
        }
        return true;
      } catch (e) {
        showError("Couldn't start that", e);
        if (session.phase === "on") speakReply("I couldn't start that. Open Nextoris for details.");
        return false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, project, projectId, tasks, activeTaskId, feedback, session.phase, session.tabLabel, session.pageUrl, session.captureFrame, speakReply],
  );

  const sendVoice = useCallback(async (browserText: string, audio?: Promise<Blob | undefined>) => {
    setTranscribing(true);
    let text = browserText;
    if (audio) {
      try {
        const blob = await Promise.race([audio, new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 2500))]);
        if (blob && blob.size > 1000 && blob.size < 25_000_000) {
          const form = new FormData();
          form.append("audio", blob, "speech.webm");
          const base = process.env.NEXT_PUBLIC_NEXTORIS_BASE_PATH || "";
          const response = await fetch(`${base}/api/transcribe/`, { method: "POST", body: form, signal: AbortSignal.timeout(3_000) });
          if (response.ok) {
            const result = await response.json() as { text?: string };
            const improved = result.text?.trim() || "";
            const command = matchWake(improved)?.command || improved;
            if (command.length >= Math.max(2, browserText.length * 0.45)) text = command;
          }
        }
      } catch { /* Chrome's transcript remains available if recording or Groq fails. */ }
    }
    try { await send(text, activeTaskId ?? (session.phase === "on" ? sharedTaskId : null), browserText); } finally { setTranscribing(false); }
  }, [send, activeTaskId, session.phase, sharedTaskId]);

  const answer = async (questionId: string, option: string, taskId = activeTaskId) => {
    if (!taskId) return false;
    setToast(null);
    setFlash(null);
    try {
      await backend.answer(taskId, questionId, option);
      const { items } = await backend.task(taskId);
      setChats((c) => ({ ...c, [taskId]: items }));
      return true;
    } catch (e) {
      showError("Couldn't send the answer", e);
      return false;
    }
  };

  const newChat = () => {
    setActiveTaskId(null);
    setView("home");
  };

  // Merge / Undo on the result card, Stop in the header
  const review = (action: "merge" | "undo") => {
    if (!activeTaskId) return;
    backend[action](activeTaskId)
      .then((t) => setTasks((ts) => ts.map((x) => (x.id === t.id ? t : x))))
      .catch((e) => showError(action === "merge" ? "Couldn't merge" : "Couldn't undo", e));
  };
  const stopTask = () => {
    if (activeTaskId) backend.cancel(activeTaskId).catch((e) => showError("Couldn't stop it", e));
  };

  // where a chat was opened from, so "back" returns there (Tasks page or Home)
  const [chatFrom, setChatFrom] = useState<View>("home");
  const openChat = (t: Task) => {
    setChatFrom(view);
    setActiveTaskId(t.id);
    setSharedTaskId(t.id);
    setProjectId(t.projectId);
    setView("home");
    backend
      .task(t.id)
      .then(({ items }) => setChats((c) => ({ ...c, [t.id]: items })))
      .catch((e) => showError("Couldn't load that chat", e));
  };
  const openChatRef = useRef(openChat);
  useEffect(() => {
    openChatRef.current = openChat;
  });

  // toast + ball flash when a server task stops running
  const notifyFinished = (t: Task) => {
    const p = projects.find((x) => x.id === t.projectId);
    clearTimeout(flashTimer.current);
    if (t.status === "done") {
      if (session.phase === "on") speakReply(`${p?.name ?? "The project"} is done. The changes are live.`);
      setFlash("done");
      flashTimer.current = setTimeout(() => setFlash(null), 2400);
      setToast({
        variant: "light",
        title: "Task finished",
        body: `${p?.name ?? "Project"}: ${t.summary ?? t.prompt}`,
        action: { label: "Open", onClick: () => (openChatRef.current(t), setToast(null)) },
      });
    } else if (t.status === "needs-you") {
      if (session.phase === "on") speakReply("I need one more detail from you. Open Nextoris to see the question.");
      setFlash("needs-you");
      setToast({
        variant: "dark",
        eyebrow: p?.name,
        title: "Nextoris needs you",
        body: "Claude asked something only you can answer. Pick an option in the chat.",
        action: { label: "Open", onClick: () => (openChatRef.current(t), setToast(null)) },
      });
    } else if (t.status === "failed") {
      if (session.phase === "on") speakReply("The task stopped before I could verify the change. Open Nextoris for details.");
      setToast({
        variant: "dark",
        eyebrow: p?.name,
        title: "Task stopped",
        body: t.summary ?? t.prompt,
        action: { label: "Open", onClick: () => (openChatRef.current(t), setToast(null)) },
      });
    }
  };
  useEffect(() => {
    notifyRef.current = notifyFinished;
  });
  // leave the open chat; the task keeps running and its chat is kept
  const closeChat = (to: View = chatFrom) => {
    setActiveTaskId(null);
    setChatFrom("home");
    setView(to);
  };
  // any sidebar destination leaves the chat, including Home itself
  const navigate = (v: View) => (activeTaskId ? closeChat(v) : setView(v));

  const voice = useVoice(sendVoice, (message) => setToast({
    variant: "dark", title: "Microphone isn't listening", body: message,
    action: { label: "OK", onClick: () => setToast(null) },
  }));
  const [manualVoiceRequested, setManualVoiceRequested] = useState(false);
  const toggleVoice = () => {
    if (voice.listening) voice.stop();
    else {
      stopSpeech();
      setManualVoiceRequested((requested) => !requested);
    }
  };

  // "Speak": first tap opens the tab picker + agent ball; afterwards it toggles listening.
  const agentOn = session.phase !== "off";
  const stopAgent = () => {
    setManualVoiceRequested(false);
    voice.cancel();
    stopSpeech();
    session.stop();
  };
  // With the Nextoris Ball extension the ball floats freely on the shared tab.
  const ball = useBallExtension(
    (a) => {
      if (a === "stop") stopAgent();
      else if (a === "mic" && session.phase === "on") toggleVoice();
      else if (typeof a === "object") {
        if (session.phase !== "on") return Promise.resolve(false);
        if (a.type === "send") return send(a.text, a.taskId);
        return answer(a.questionId, a.option, a.taskId);
      }
    },
    (title, url) => { session.setTabLabel(title); session.setPageUrl(url); },
  );
  // the extension knows the picked tab by its tag: jump there (once per pick)
  const { present: extPresent, setSharedTab: tellSharedTab } = ball;
  useEffect(() => {
    if (extPresent && session.sharedTab) tellSharedTab(session.sharedTab.id, Date.now() - session.sharedTab.picked < 3000);
  }, [extPresent, session.sharedTab, tellSharedTab]);
  const onSpeak = () => (agentOn ? toggleVoice() : session.start());

  // "Hey Nextoris": background listening while a tab is shared (paused while
  // the mic is already taking a tapped command)
  const wakeEnabled = session.phase === "on" && voice.supported && !voice.listening && !manualVoiceRequested && !speaking && !transcribing;
  const wake = useWakeWord({
    enabled: wakeEnabled,
    conversationUntil,
    onWake: playWakeChime,
    onCommand: sendVoice,
    onError: (message) => setToast({ variant: "dark", title: "Microphone isn't listening", body: message, action: { label: "OK", onClick: () => setToast(null) } }),
  });
  const startManualVoice = voice.start;
  useEffect(() => {
    if (!manualVoiceRequested || session.phase !== "on") return;
    // Let the wake recognizer release the microphone before tap-to-talk starts.
    const timer = setTimeout(() => {
      startManualVoice();
      setManualVoiceRequested(false);
    }, 150);
    return () => clearTimeout(timer);
  }, [manualVoiceRequested, session.phase, startManualVoice]);
  const hearing = voice.listening || wake.active;

  const orbState: OrbState =
    session.phase === "connecting"
      ? "connecting"
      : hearing
        ? "listening"
        : working
          ? "thinking"
          : (flash ?? "idle");
  const orbTranscript = voice.listening ? voice.interim : wake.active ? wake.interim : speaking ? sharedAgentReply : working || flash ? lastCommand : "";
  const idleLabel = transcribing ? "Understanding your request…" : speaking ? "Nextoris is replying…" : wakeEnabled
    ? wake.error ? "Microphone unavailable — open Nextoris" : wake.listening ? "Say “Hey Nextoris”" : "Starting microphone…"
    : undefined;
  const { present: ballPresent, resync: ballResync, sendState: sendBallState } = ball;
  // Keep the shared task available even when the main app returns to Home.
  const ballTaskId = activeTaskId ?? sharedTaskId;
  const ballTask = tasks.find((t) => t.id === ballTaskId);
  const ballItems = (ballTaskId && chats[ballTaskId]) || EMPTY_CHAT;
  useEffect(() => {
    ballPresentRef.current = ballPresent;
  }, [ballPresent]);
  useEffect(() => {
    if (!ballPresent) return;
    sendBallState({
      active: session.phase === "on",
      state: orbState,
      transcript: orbTranscript,
      tabLabel: session.tabLabel,
      listening: hearing,
      idleLabel,
      taskId: ballTaskId,
      taskTitle: ballTask?.prompt ?? "Task conversation",
      items: ballItems,
      busy: ballTask?.status === "running",
    });
  }, [ballPresent, ballResync, sendBallState, session.phase, orbState, orbTranscript, session.tabLabel, hearing, idleLabel, ballTaskId, ballTask, ballItems]);

  const inChat = items.length > 0;
  const crumb = { home: "Home", projects: "Projects", tasks: "Tasks", settings: "Settings" }[view];

  return (
    <div className="nx-stage">
      <div className="nx-window">
        <div className="nx-canvas">
          <Sidebar
            view={view}
            onView={navigate}
            previewOpen={previewOpen}
            onTogglePreview={() => setPreviewOpen((v) => !v)}
            initials={USER_NAME === "there" ? "ME" : USER_NAME.slice(0, 2).toUpperCase()}
            logoMode={voice.listening ? "listening" : working ? "working" : "idle"}
          />

          <div className="flex min-w-0 flex-1 gap-2 py-2 pr-2">
            <main className="nx-appcard">
              <header className="flex h-[66px] shrink-0 items-center gap-2 px-8">
                {inChat && view === "home" ? (
                  <>
                    <button type="button" onClick={() => closeChat()} className="nx-back-btn" aria-label={`Back to ${chatFrom === "tasks" ? "Tasks" : "Home"}`} title="Back">
                      <ArrowLeft size={15} strokeWidth={2} />
                    </button>
                    <button type="button" onClick={() => closeChat(chatFrom)} className="text-note text-foreground hover:underline underline-offset-4">
                      {chatFrom === "tasks" ? "Tasks" : "Home"}
                    </button>
                  </>
                ) : (
                  <span className="text-note text-foreground">{crumb}</span>
                )}
                {inChat && view === "home" && (
                  <>
                    <span className="text-note text-label-3">/</span>
                    <span className="text-note text-label-3">{project.name}</span>
                  </>
                )}
                <div className="ml-auto flex items-center gap-2">
                  {backendEnabled && inChat && view === "home" && activeTask?.status === "running" && (
                    <button type="button" onClick={stopTask} className="nx-btn-outline" title="Stop Claude on this task">
                      <Square size={12} strokeWidth={2.4} /> Stop
                    </button>
                  )}
                  <button type="button" onClick={onSpeak} className="nx-btn-lime" title={agentOn ? "Talk to the agent" : "Share a tab and talk to Nextoris"}>
                    {agentOn ? <Mic size={14} strokeWidth={2} /> : <MonitorUp size={14} strokeWidth={2} />}
                    {!agentOn ? "Speak" : voice.listening ? "Stop" : "Speak"}
                  </button>
                  <button type="button" onClick={newChat} className="nx-btn-outline">
                    <Plus size={14} strokeWidth={2} /> New chat
                  </button>
                </div>
              </header>

              <div className="nx-scroll nx-fade-bottom min-h-0 flex-1 overflow-y-auto px-8 pb-8">
                {view === "home" &&
                  (inChat ? (
                    <Thread
                      items={items}
                      projects={projects}
                      onAnswer={answer}
                      onReview={() => setPreviewOpen(true)}
                      onMerge={() => review("merge")}
                      onUndo={() => review("undo")}
                      outcome={activeTask?.outcome}
                      feedback={feedback}
                      onFeedback={rateReply}
                    />
                  ) : (
                    <div className="mx-auto flex max-w-[1400px] flex-col gap-8">
                      <Greeting text={`${greeting()}, ${USER_NAME}`} />
                      <div className="grid gap-6 md:grid-cols-[301fr_356fr]">
                        <SpeakCard projects={projects} projectId={projectId} onProject={setProjectId} onSpeak={onSpeak} listening={voice.listening} />
                        <ActivityCard tasks={tasks} />
                      </div>
                      <RecentTasks tasks={tasks} projects={projects} onChat={openChat} />
                    </div>
                  ))}

                {view === "projects" && (
                  <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
                    <h2 className="text-title-3 font-semibold text-label tracking-display">Projects</h2>
                    <div className="grid gap-x-2 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
                      {projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => (setProjectId(p.id), setView("home"))}
                          className="nx-tint group flex flex-col gap-3 rounded-[20px] p-2 text-left"
                        >
                          <span className="@container flex aspect-video w-full flex-col justify-between rounded-xl border border-black/10 bg-button-ink px-[15px] pt-[9px] pb-[15px]">
                            <span className="line-clamp-3 text-[7.4cqw] leading-[1.2] text-white">{p.name}</span>
                            <span className="flex items-end gap-3">
                              <Bars seed={p.id} />
                              <span className="shrink-0 rounded-[3px] bg-gray-11 px-2 py-1 text-[10px] leading-3 font-medium text-white">{p.type}</span>
                            </span>
                          </span>
                          <span className="inline-flex h-[22px] w-fit items-center rounded-full px-2.5 text-micro font-medium text-black" style={{ background: p.color }}>
                            {p.aliases[0]}
                          </span>
                          <span className="truncate text-body font-semibold text-label-2">{p.name}</span>
                          <span className="-mt-2 truncate text-micro text-label-3">{p.path ?? "Path set on home server"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {view === "tasks" && (
                  <div className="mx-auto flex max-w-[1000px] flex-col gap-6">
                    <h2 className="text-title-3 font-semibold text-label tracking-display">Tasks</h2>
                    <div className="nx-card">
                      {tasks.length === 0 ? (
                        <p className="text-note text-label-3">No tasks yet.</p>
                      ) : (
                        <TaskTimeline tasks={tasks} projects={projects} onChat={openChat} />
                      )}
                    </div>
                  </div>
                )}

                {view === "settings" && (
                  <div className="mx-auto flex max-w-[760px] flex-col gap-6">
                    <h2 className="text-title-3 font-semibold text-label tracking-display">Settings</h2>
                    <div className="nx-card flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="text-body font-medium text-label">Floating agent ball</div>
                        <div className="text-note text-label-3">
                          {ball.present ? "Extension connected: the ball floats over the tab you share." : "Install the browser extension so the ball floats freely over the tab you share."}
                        </div>
                      </div>
                      {ball.present ? (
                        <span className="inline-flex h-[22px] items-center gap-1 rounded-full bg-tag-green px-2.5 text-micro font-medium text-tag-green-ink">
                          <Check size={12} strokeWidth={2.6} /> Connected
                        </span>
                      ) : (
                        <button type="button" onClick={() => setInstallOpen(true)} className="nx-btn-lime shrink-0">
                          <Puzzle size={15} /> Install extension
                        </button>
                      )}
                    </div>
                    <div className="nx-card flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="text-body font-medium text-label">Reply feedback</div>
                        <div className="text-note text-label-3">Ratings help Nextoris choose how much detail to include. They stay in this browser and are kept separate for each project.</div>
                      </div>
                      <button type="button" className="nx-btn-outline shrink-0" disabled={!Object.keys(feedback).length} onClick={() => {
                        try { localStorage.removeItem("nextoris-response-feedback-v1"); setFeedback({}); }
                        catch { setToast({ variant: "dark", title: "Couldn't clear feedback", body: "Browser storage is unavailable.", action: { label: "OK", onClick: () => setToast(null) } }); }
                      }}>Clear feedback</button>
                    </div>
                    <div className="nx-card text-note text-label-3">Project registry, Claude connection and voice settings come in the next phase.</div>
                  </div>
                )}
              </div>

              {view === "home" && (
                <div className="px-8 pt-1 pb-6">
                  <Composer projects={projects} projectId={projectId} onProject={setProjectId} onSend={send} voice={voice} disabled={composerBusy} />
                </div>
              )}
            </main>

            {previewOpen && <PreviewPanel project={project} onClose={() => setPreviewOpen(false)} />}
          </div>
        </div>

        {toast && <Toast key={toast.title + toast.body} toast={toast} onClose={() => setToast(null)} />}
      </div>

      {session.phase !== "off" && (
        <AgentDock
          phase={session.phase}
          state={orbState}
          transcript={orbTranscript}
          taskId={ballTaskId}
          taskTitle={ballTask?.prompt ?? "Task conversation"}
          items={ballItems}
          busy={ballTask?.status === "running"}
          onSend={(text) => send(text, ballTaskId)}
          onAnswer={(questionId, option) => answer(questionId, option, ballTaskId)}
          stream={session.stream}
          tabLabel={session.tabLabel}
          listening={hearing}
          idleLabel={idleLabel}
          pip={session.pip}
          canFloat={session.canFloat && !ball.present}
          onLevel={ball.present ? ball.sendLevel : undefined}
          onMic={() => session.phase === "on" && toggleVoice()}
          onFloat={() => void session.float()}
          onDock={session.dock}
          onStop={stopAgent}
          onInstall={ball.present ? undefined : () => setInstallOpen(true)}
          onGoToTab={ball.present ? ball.focusShared : undefined}
        />
      )}
      {installOpen && <InstallExtension connected={ball.present} onClose={() => setInstallOpen(false)} />}
    </div>
  );
}
