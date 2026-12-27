// Nextoris Ball: content script. Runs in two modes:
//   • on the Nextoris app (html[data-nextoris-app]): a bridge between the page
//     and the extension's background worker;
//   • on every other page: draws the agent ball, free-floating over the page,
//     inside a closed shadow root so the page's CSS can't touch it.
(() => {
  if (globalThis.__nextorisBall) return;
  globalThis.__nextorisBall = true;

  const APP = "nextoris-app";
  const EXT = "nextoris-ext";

  if (document.documentElement.hasAttribute("data-nextoris-app")) bridge();
  else ball();

  /* ─────────────── bridge (Nextoris tab) ─────────────── */
  function bridge() {
    const toPage = (msg) => window.postMessage({ source: EXT, ...msg }, location.origin);
    let port = null;
    const connect = () => {
      try {
        port = chrome.runtime.connect({ name: APP });
      } catch {
        return; // extension reloaded: this script is orphaned
      }
      port.onMessage.addListener(toPage);
      port.onDisconnect.addListener(() => {
        port = null;
        setTimeout(connect, 400); // worker restarted: reconnect, app re-sends state
      });
    };
    connect();
    window.addEventListener("message", (e) => {
      if (e.source !== window || e.data?.source !== APP) return;
      if (e.data.type === "ping") return toPage({ type: "hello" });
      port?.postMessage(e.data);
    });
    toPage({ type: "hello" });
    // keep the worker awake during long quiet stretches
    setInterval(() => port?.postMessage({ type: "beat" }), 20000);
  }

  /* ─────────────── ball (any other page) ─────────────── */
  function ball() {
    const ORB = 40;
    const MARGIN = 28;
    const LABELS = {
      connecting: "Pick a tab to share…",
      idle: "Tap to talk",
      listening: "Listening…",
      thinking: "Working on it…",
      done: "Done",
      "needs-you": "Needs your answer",
    };
    const svg = (body, size = 15, sw = 2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
    const ICON = {
      mic: svg('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>'),
      micOff: svg('<line x1="2" x2="22" y1="2" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" x2="12" y1="19" y2="22"/>'),
      open: svg('<path d="M7 7h10v10"/><path d="M7 17 17 7"/>'),
      x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
      check: svg('<path d="M20 6 9 17l-5-5"/>', 28, 2.6),
    };
    // Use the same mark as the app icon in both the floating ball and its panel.
    const LOGO = (size) => `<img src="${chrome.runtime.getURL("logo.svg")}" width="${size}" height="${size}" alt="" draggable="false">`;
    const FACE = {
      connecting:
        '<svg class="nx-orb-dash" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="var(--color-button-ink)" stroke-width="2" stroke-dasharray="4 6" stroke-linecap="round"/></svg>',
      listening: `<span class="nx-orb-bars" aria-hidden="true">${[0.55, 0.85, 1, 0.8, 0.5]
        .map((m, i) => `<span style="--m:${m};animation-delay:${i * 90}ms"></span>`)
        .join("")}</span>`,
      thinking: '<span class="nx-orb-orbit" aria-hidden="true"><span></span><span></span><span></span></span>',
      done: `<span class="nx-orb-pop" aria-hidden="true">${ICON.check}</span>`,
      "needs-you": '<span class="nx-orb-pop nx-orb-q" aria-hidden="true">?</span>',
      idle: `<span aria-hidden="true">${LOGO(40)}</span>`,
    };
    // panel layout (the app uses Tailwind utilities for these)
    const EXTRA_CSS = `
      :host { all: initial; }
      .nx-orb-dock, .nx-orb-dock * { box-sizing: border-box; }
      .nx-orb-dock { pointer-events: auto; font-family: "Nextoris Inter Tight", ui-sans-serif, system-ui, "Segoe UI", sans-serif; letter-spacing: .012em; -webkit-font-smoothing: antialiased; }
      button { font: inherit; border: 0; margin: 0; padding: 0; cursor: pointer; }
      .nx-orb { background: none; }
      .x-head { display: flex; align-items: center; gap: 8px; }
      .x-title { font-size: 14px; line-height: 18px; font-weight: 500; color: #000; }
      .x-share { display: flex; align-items: center; gap: 10px; }
      .x-tile { width: 44px; height: 44px; }
      .x-meta { min-width: 0; flex: 1; }
      .x-sub, .x-label { display: block; font-size: 12px; line-height: 16px; }
      .x-sub { color: #6e6e6e; }
      .x-label { color: #3d3d3d; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .x-acts { display: flex; gap: 6px; }
    `;

    let host = null;
    let els = null;
    let cur = null; // session currently drawn
    let corner = { right: true, bottom: true };
    let pos = null;
    let beat = 0;
    let chatOpen = true;
    let panelOpen = false;
    let renderedItems = "";
    let renderedTaskId;
    let pendingRequest = null;
    let pendingTimer;

    chrome.storage?.local.get("nxCorner").then((r) => {
      if (r?.nxCorner) corner = r.nxCorner;
      if (els) place(cornerPos());
    }).catch(() => {});

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === "show") show(msg.session);
      else if (msg.type === "hide") hide();
      else if (msg.type === "level") els?.orb.style.setProperty("--lvl", Number(msg.v).toFixed(3));
      else if (msg.type === "actionResult" && msg.requestId === pendingRequest?.id) {
        if (msg.ok && pendingRequest.type === "send" && els?.draft.value === pendingRequest.text) els.draft.value = "";
        if (els) els.error.textContent = msg.ok ? "" : "Could not send. Try again; your message is still here.";
        clearTimeout(pendingTimer);
        pendingRequest = null;
        updateComposer();
      }
    });
    chrome.runtime.sendMessage({ type: "ready" }).catch(() => {});

    // Capture Handle: when this tab is shared, Nextoris reads this tag and
    // tells the extension exactly which tab was picked.
    chrome.runtime
      .sendMessage({ type: "whoami" })
      .then((r) => {
        if (r?.tabId == null || window.top !== window) return;
        navigator.mediaDevices?.setCaptureHandleConfig?.({
          handle: `nextoris-tab:${r.tabId}`,
          exposeOrigin: false,
          permittedOrigins: ["*"],
        });
      })
      .catch(() => {});

    const act = (action) => chrome.runtime.sendMessage({ type: "action", action }).catch(() => {});
    const cornerPos = () => ({
      x: corner.right ? innerWidth - MARGIN - ORB : MARGIN,
      y: corner.bottom ? innerHeight - MARGIN - ORB : MARGIN,
    });

    function build() {
      // @property can't be declared inside a shadow root: register the ring angle on the page
      if (!document.getElementById("nextoris-ball-prop")) {
        const p = document.createElement("style");
        p.id = "nextoris-ball-prop";
        p.textContent = "@property --nx-angle { syntax: '<angle>'; inherits: true; initial-value: 0deg; }";
        (document.head || document.documentElement).appendChild(p);
      }
      // the app's typeface (Inter Tight, OFL), under a private name so it can't clash with the page
      if (!globalThis.__nxFont) {
        globalThis.__nxFont = true;
        try {
          const face = new FontFace("Nextoris Inter Tight", `url(${chrome.runtime.getURL("fonts/inter-tight-latin.woff2")}) format("woff2")`, { weight: "100 900" });
          document.fonts.add(face);
          face.load().catch(() => {});
        } catch {
          /* falls back to the system font */
        }
      }
      host = document.createElement("nextoris-ball");
      host.style.cssText = "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
      const shadow = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = (globalThis.NX_BALL_CSS || "") + EXTRA_CSS;
      shadow.appendChild(style);

      const dock = document.createElement("div");
      dock.className = "nx-orb-dock";
      dock.innerHTML = `
        <div class="nx-orb-shell">
          <div class="nx-orb-row">
            <button type="button" class="nx-orb" aria-label="Open Nextoris conversation" aria-expanded="false">
              <span class="nx-orb-glow"></span>
              <span class="x-waves"></span>
              <span class="nx-orb-body"><span class="nx-orb-blob"><span class="nx-field"></span></span><span class="nx-orb-face"></span></span>
              <span class="nx-orb-ring"></span>
              <span class="nx-orb-burst" aria-hidden="true">${Array.from(
                { length: 12 },
                (_, i) => `<span style="--a:${i * 30}deg"></span>`,
              ).join("")}</span>
            </button>
            <div class="nx-orb-panel">
              <div class="x-head"><span class="nx-live-dot"></span><span class="x-title"></span></div>
              <div class="x-share">
                <span class="nx-mark x-tile">${LOGO(44)}</span>
                <span class="x-meta"><span class="x-sub">Sharing</span><span class="x-label"></span></span>
              </div>
              <div class="x-acts">
                <button type="button" class="nx-ball-chat-toggle" data-chat-toggle aria-expanded="true">Hide conversation</button>
                <button type="button" class="nx-orb-act" data-act="mic"></button>
                <button type="button" class="nx-orb-act" data-act="open" title="Open Nextoris">${ICON.open}</button>
                <button type="button" class="nx-orb-act is-stop" data-act="stop" title="Stop sharing">${ICON.x}</button>
              </div>
              <section class="nx-ball-chat" aria-label="Task conversation">
                <p class="nx-ball-chat-title"></p>
                <div class="nx-ball-chat-log" role="log" aria-label="Task messages" aria-live="polite"></div>
                <p class="nx-ball-chat-error" role="alert"></p>
                <form class="nx-ball-chat-compose">
                  <textarea aria-label="Message Nextoris" placeholder="Reply to this task…" rows="2"></textarea>
                  <button type="submit">Send</button>
                </form>
              </section>
            </div>
          </div>
        </div>`;
      shadow.appendChild(dock);
      const q = (s) => dock.querySelector(s);
      els = {
        dock,
        shell: q(".nx-orb-shell"),
        orb: q(".nx-orb"),
        waves: q(".x-waves"),
        face: q(".nx-orb-face"),
        dot: q(".nx-live-dot"),
        title: q(".x-title"),
        label: q(".x-label"),
        mic: q('[data-act="mic"]'),
        bubble: null,
        chat: q(".nx-ball-chat"),
        chatTitle: q(".nx-ball-chat-title"),
        chatLog: q(".nx-ball-chat-log"),
        chatToggle: q("[data-chat-toggle]"),
        form: q(".nx-ball-chat-compose"),
        draft: q("textarea"),
        send: q('[type="submit"]'),
        error: q(".nx-ball-chat-error"),
      };
      renderedItems = "";
      renderedTaskId = undefined;
      els.chatToggle.addEventListener("click", () => {
        chatOpen = !chatOpen;
        updateChatVisibility();
      });
      els.form.addEventListener("submit", (e) => { e.preventDefault(); submitMessage(); });
      els.draft.addEventListener("input", updateComposer);
      els.draft.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitMessage(); }
      });
      dock.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => act(b.dataset.act)));
      wireDrag();
      document.documentElement.appendChild(host);
      place(cornerPos());
      updateChatVisibility();
      addEventListener("resize", onResize);
    }

    function place(p) {
      pos = p;
      els.dock.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
      const left = p.x + ORB / 2 > innerWidth / 2;
      const top = p.y + ORB / 2 < innerHeight / 2;
      els.dock.classList.toggle("at-top", top);
      els.shell.classList.toggle("panel-left", left);
    }
    const onResize = () => els && place(cornerPos());

    function updateChatVisibility() {
      els.shell.classList.toggle("is-chat-open", chatOpen);
      els.shell.classList.toggle("is-panel-open", panelOpen);
      els.orb.setAttribute("aria-expanded", String(panelOpen));
      els.orb.setAttribute("aria-label", panelOpen ? "Close Nextoris conversation" : "Open Nextoris conversation");
      els.chat.hidden = !chatOpen;
      els.chatToggle.textContent = chatOpen ? "Hide conversation" : "Show conversation";
      els.chatToggle.setAttribute("aria-expanded", String(chatOpen));
    }

    function updateComposer() {
      if (!els) return;
      els.draft.disabled = !!pendingRequest;
      els.send.disabled = !!pendingRequest || !!cur?.busy || !els.draft.value.trim();
      els.send.textContent = pendingRequest ? "Sending…" : "Send";
      els.draft.placeholder = cur?.busy ? "Task is running…" : "Reply to this task…";
      els.chatLog.querySelectorAll("[data-answer]").forEach((button) => { button.disabled = !!pendingRequest; });
    }

    function requestAction(action) {
      if (pendingRequest) return;
      const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      pendingRequest = { id, type: action.type, text: action.text };
      els.error.textContent = "";
      updateComposer();
      const failed = () => {
        if (pendingRequest?.id !== id) return;
        pendingRequest = null;
        if (els) els.error.textContent = "No confirmation received. Check the conversation before retrying.";
        updateComposer();
      };
      chrome.runtime.sendMessage({ type: "action", action, requestId: id }).catch(failed);
      pendingTimer = setTimeout(failed, 60000);
    }

    function submitMessage() {
      const text = els.draft.value.trim();
      if (!text || pendingRequest || cur?.busy) return;
      requestAction({ type: "send", text, taskId: cur?.taskId ?? null });
    }

    function renderConversation(s) {
      const changedTask = renderedTaskId !== s.taskId;
      const signature = JSON.stringify(s.items || []);
      els.chatTitle.textContent = s.taskTitle || "Task conversation";
      if (signature !== renderedItems || changedTask) {
        const log = els.chatLog;
        const follow = changedTask || log.scrollHeight - log.scrollTop - log.clientHeight < 48;
        const previousScroll = log.scrollTop;
        if (changedTask) {
          els.draft.value = "";
          els.error.textContent = "";
        }
        const fragment = document.createDocumentFragment();
        const addText = (parent, tag, text, className) => {
          const node = document.createElement(tag);
          if (className) node.className = className;
          node.textContent = text || "";
          parent.appendChild(node);
          return node;
        };
        if (!s.items?.length) addText(fragment, "p", "Your task conversation will appear here.", "nx-ball-chat-empty");
        for (const item of s.items || []) {
          const row = document.createElement("article");
          row.className = `nx-ball-message is-${item.kind}`;
          row.dataset.itemId = item.id;
          addText(row, "span", item.kind === "user" ? "You" : item.kind === "progress" ? item.done ? "Activity · done" : "Activity · working" : "Nextoris", "nx-ball-message-role");
          if (item.kind === "user" && item.screenshot && /^(https?:|data:image\/)/.test(item.screenshot)) {
            const image = document.createElement("img");
            image.className = "nx-ball-chat-image";
            image.src = item.screenshot;
            image.alt = `Shared tab: ${item.tabLabel || "Screen context"}`;
            image.addEventListener("load", () => { if (follow) log.scrollTop = log.scrollHeight; }, { once: true });
            row.appendChild(image);
          }
          addText(row, "p", item.kind === "question" ? item.question : item.kind === "result" ? item.summary : item.text);
          if (item.kind === "question") {
            const options = document.createElement("div");
            options.className = "nx-ball-chat-options";
            for (const option of item.options) {
              const button = addText(options, "button", option);
              button.type = "button";
              button.disabled = !!item.answeredBy;
              if (!item.answeredBy) {
                button.dataset.answer = item.id;
                button.addEventListener("click", () => requestAction({ type: "answer", taskId: s.taskId, questionId: item.id, option }));
              }
            }
            row.appendChild(options);
            if (item.answer) addText(row, "p", `Answered by ${item.answeredBy === "nextoris" ? "Nextoris" : "you"}: ${item.answer}`);
            if (item.reason) addText(row, "p", item.reason);
          }
          if (item.kind === "result") {
            addText(row, "p", item.branch);
            const files = document.createElement("ul");
            for (const file of item.files) addText(files, "li", file);
            row.appendChild(files);
          }
          fragment.appendChild(row);
        }
        log.replaceChildren(fragment);
        log.scrollTop = follow ? log.scrollHeight : previousScroll;
        renderedItems = signature;
        renderedTaskId = s.taskId;
      }
      updateComposer();
    }

    function stagger(text) {
      return [...text]
        .map((ch, i) => `<span aria-hidden="true" style="--i:${i}">${ch === "<" ? "&lt;" : ch === "&" ? "&amp;" : ch}</span>`)
        .join("");
    }

    function show(s) {
      if (!host || !host.isConnected) {
        host = null;
        cur = null;
        build();
      }
      clearTimeout(els.leaveTimer);
      els.dock.classList.remove("nx-orb-leave");
      const prev = cur || {};
      cur = s;
      const state = LABELS[s.state] ? s.state : "idle";

      const label = state === "idle" && s.idleLabel ? s.idleLabel : LABELS[state];
      if (label !== prev.label) {
        els.title.className = "x-title nx-stagger";
        els.title.setAttribute("aria-label", label);
        els.title.innerHTML = stagger(label);
      }
      cur.label = label;
      if (prev.state !== state) {
        Object.keys(LABELS).forEach((name) => els.shell.classList.remove(`is-${name}`));
        els.shell.classList.add(`is-${state}`);
        els.face.innerHTML = FACE[state];
        els.waves.innerHTML =
          state === "listening" ? '<span class="nx-orb-wave"></span><span class="nx-orb-wave" style="animation-delay:.95s"></span>' : "";
        els.dot.classList.toggle("is-waiting", state === "connecting");
        if (state !== "listening") els.orb.style.setProperty("--lvl", "0");
      }
      els.label.textContent = s.tabLabel || "Browser tab";
      els.mic.innerHTML = s.listening ? ICON.micOff : ICON.mic;
      els.mic.title = s.listening ? "Stop listening" : "Talk";
      els.orb.setAttribute("aria-label", s.listening ? "Stop listening" : "Talk to Nextoris");
      renderConversation(s);

      // transcript bubble above the ball; re-animates when the state changes
      const text = s.transcript || "";
      if (!text) {
        els.bubble?.remove();
        els.bubble = null;
      } else if (!els.bubble || prev.state !== state) {
        els.bubble?.remove();
        els.bubble = document.createElement("div");
        els.bubble.className = "nx-orb-bubble";
        els.bubble.textContent = text;
        els.shell.prepend(els.bubble);
      } else if (els.bubble.textContent !== text) {
        els.bubble.textContent = text;
      }

      clearInterval(beat);
      beat = setInterval(() => chrome.runtime.sendMessage({ type: "beat" }).catch(() => {}), 20000);
    }

    function hide() {
      clearInterval(beat);
      panelOpen = false;
      clearTimeout(pendingTimer);
      pendingRequest = null;
      if (!els || !host) return;
      els.dock.classList.add("nx-orb-leave");
      els.leaveTimer = setTimeout(() => {
        host?.remove();
        removeEventListener("resize", onResize);
        host = null;
        els = null;
        cur = null;
      }, 280);
    }

    function wireDrag() {
      let d = null;
      let suppress = false;
      els.orb.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        d = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false };
        els.orb.setPointerCapture(e.pointerId);
      });
      els.orb.addEventListener("pointermove", (e) => {
        if (!d) return;
        const dx = e.clientX - d.sx;
        const dy = e.clientY - d.sy;
        if (!d.moved && Math.hypot(dx, dy) < 5) return;
        if (!d.moved) els.dock.classList.add("is-dragging");
        d.moved = true;
        place({ x: d.ox + dx, y: d.oy + dy });
      });
      const end = (e) => {
        if (!d) return;
        const moved = d.moved;
        d = null;
        if (!moved) return;
        suppress = true;
        els.dock.classList.remove("is-dragging");
        // snap to the nearest corner with the springy settle, and remember it
        corner = { right: e.clientX > innerWidth / 2, bottom: e.clientY > innerHeight / 2 };
        chrome.storage?.local.set({ nxCorner: corner }).catch(() => {});
        place(cornerPos());
      };
      els.orb.addEventListener("pointerup", end);
      els.orb.addEventListener("pointercancel", end);
      els.orb.addEventListener("click", () => {
        if (suppress) {
          suppress = false;
          return;
        }
        panelOpen = !panelOpen;
        updateChatVisibility();
      });
    }
  }
})();
