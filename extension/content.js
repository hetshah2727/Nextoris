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
    const ORB = 76;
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
    // the Nextoris mark: two looping arrows + dot (same as LogoGlyph in src/components/Logo.tsx)
    const LOGO = (size) =>
      `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true"><g><mask id="nx-ext-notch-_r_0_-0" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="white"></rect><path d="M0.9 0L-0.6 -1.4L-0.6 1.4Z" fill="black"><animateMotion path="M13.70 20.14C13.49 20.42 13.27 20.68 13.04 20.92C12.82 21.17 12.58 21.40 12.34 21.61C12.10 21.83 11.86 22.03 11.61 22.21C11.37 22.39 11.11 22.55 10.86 22.70C10.61 22.84 10.36 22.97 10.11 23.07C9.86 23.18 9.60 23.27 9.36 23.33C9.11 23.40 8.86 23.45 8.62 23.47C8.38 23.50 8.15 23.50 7.92 23.49C7.69 23.48 7.47 23.44 7.25 23.39C7.04 23.34 6.83 23.27 6.63 23.18C6.44 23.08 6.25 22.97 6.07 22.85C5.90 22.72 5.73 22.57 5.58 22.41C5.43 22.25 5.29 22.07 5.16 21.88C5.03 21.68 4.92 21.47 4.82 21.25C4.72 21.03 4.63 20.79 4.56 20.54C4.49 20.29 4.43 20.03 4.39 19.76C4.35 19.49 4.32 19.21 4.31 18.92C4.30 18.63 4.31 18.34 4.33 18.03C4.35 17.73 4.39 17.42 4.45 17.11C4.50 16.80 4.57 16.48 4.66 16.17C4.74 15.85 4.84 15.54 4.96 15.22C5.07 14.91 5.21 14.59 5.35 14.28C5.49 13.97 5.65 13.67 5.83 13.37C6.00 13.07 6.18 12.78 6.38 12.49C6.58 12.21 6.79 11.94 7.00 11.68C7.22 11.42 7.45 11.17 7.69 10.93C7.92 10.70 8.17 10.48 8.42 10.27C8.67 10.07 8.93 9.88 9.19 9.71C9.44 9.54 9.71 9.39 9.97 9.26C10.24 9.13 10.51 9.01 10.77 8.92C11.04 8.83 11.30 8.76 11.56 8.72C11.82 8.67 12.08 8.64 12.33 8.64C12.58 8.64 12.83 8.66 13.06 8.70C13.30 8.75 13.53 8.81 13.74 8.90C13.96 8.99 14.17 9.10 14.36 9.23C14.55 9.36 14.74 9.51 14.90 9.68C15.07 9.85 15.22 10.05 15.36 10.25C15.49 10.46 15.61 10.69 15.71 10.93C15.82 11.18 15.90 11.44 15.97 11.71C16.04 11.98 16.09 12.27 16.12 12.56C16.15 12.86 16.17 13.17 16.16 13.48C16.16 13.79 16.14 14.12 16.10 14.44C16.06 14.77 16.00 15.10 15.93 15.43C15.85 15.76 15.76 16.10 15.65 16.43C15.55 16.76 15.42 17.09 15.29 17.42C15.15 17.74 15.00 18.06 14.83 18.37C14.67 18.69 14.49 18.99 14.30 19.29C14.11 19.58 13.91 19.87 13.70 20.14Z" rotate="auto" dur="3.2s" repeatCount="indefinite" calcMode="linear" keyPoints="0;1;1" keyTimes="0;0.72;1"></animateMotion></path></mask><path d="M13.70 20.14C13.49 20.42 13.27 20.68 13.04 20.92C12.82 21.17 12.58 21.40 12.34 21.61C12.10 21.83 11.86 22.03 11.61 22.21C11.37 22.39 11.11 22.55 10.86 22.70C10.61 22.84 10.36 22.97 10.11 23.07C9.86 23.18 9.60 23.27 9.36 23.33C9.11 23.40 8.86 23.45 8.62 23.47C8.38 23.50 8.15 23.50 7.92 23.49C7.69 23.48 7.47 23.44 7.25 23.39C7.04 23.34 6.83 23.27 6.63 23.18C6.44 23.08 6.25 22.97 6.07 22.85C5.90 22.72 5.73 22.57 5.58 22.41C5.43 22.25 5.29 22.07 5.16 21.88C5.03 21.68 4.92 21.47 4.82 21.25C4.72 21.03 4.63 20.79 4.56 20.54C4.49 20.29 4.43 20.03 4.39 19.76C4.35 19.49 4.32 19.21 4.31 18.92C4.30 18.63 4.31 18.34 4.33 18.03C4.35 17.73 4.39 17.42 4.45 17.11C4.50 16.80 4.57 16.48 4.66 16.17C4.74 15.85 4.84 15.54 4.96 15.22C5.07 14.91 5.21 14.59 5.35 14.28C5.49 13.97 5.65 13.67 5.83 13.37C6.00 13.07 6.18 12.78 6.38 12.49C6.58 12.21 6.79 11.94 7.00 11.68C7.22 11.42 7.45 11.17 7.69 10.93C7.92 10.70 8.17 10.48 8.42 10.27C8.67 10.07 8.93 9.88 9.19 9.71C9.44 9.54 9.71 9.39 9.97 9.26C10.24 9.13 10.51 9.01 10.77 8.92C11.04 8.83 11.30 8.76 11.56 8.72C11.82 8.67 12.08 8.64 12.33 8.64C12.58 8.64 12.83 8.66 13.06 8.70C13.30 8.75 13.53 8.81 13.74 8.90C13.96 8.99 14.17 9.10 14.36 9.23C14.55 9.36 14.74 9.51 14.90 9.68C15.07 9.85 15.22 10.05 15.36 10.25C15.49 10.46 15.61 10.69 15.71 10.93C15.82 11.18 15.90 11.44 15.97 11.71C16.04 11.98 16.09 12.27 16.12 12.56C16.15 12.86 16.17 13.17 16.16 13.48C16.16 13.79 16.14 14.12 16.10 14.44C16.06 14.77 16.00 15.10 15.93 15.43C15.85 15.76 15.76 16.10 15.65 16.43C15.55 16.76 15.42 17.09 15.29 17.42C15.15 17.74 15.00 18.06 14.83 18.37C14.67 18.69 14.49 18.99 14.30 19.29C14.11 19.58 13.91 19.87 13.70 20.14Z" pathLength="100" stroke="currentColor" stroke-width="2.52" stroke-dasharray="97 3" mask="url(#nx-ext-notch-_r_0_-0)"><animate attributeName="stroke-dashoffset" values="0;-100;-100" keyTimes="0;0.72;1" dur="3.2s" repeatCount="indefinite"></animate></path><path d="M-2.6 -3.1L-0.5 0L-1.4 3.6" stroke="currentColor" stroke-width="2.3184" stroke-linejoin="miter"><animateMotion path="M13.70 20.14C13.49 20.42 13.27 20.68 13.04 20.92C12.82 21.17 12.58 21.40 12.34 21.61C12.10 21.83 11.86 22.03 11.61 22.21C11.37 22.39 11.11 22.55 10.86 22.70C10.61 22.84 10.36 22.97 10.11 23.07C9.86 23.18 9.60 23.27 9.36 23.33C9.11 23.40 8.86 23.45 8.62 23.47C8.38 23.50 8.15 23.50 7.92 23.49C7.69 23.48 7.47 23.44 7.25 23.39C7.04 23.34 6.83 23.27 6.63 23.18C6.44 23.08 6.25 22.97 6.07 22.85C5.90 22.72 5.73 22.57 5.58 22.41C5.43 22.25 5.29 22.07 5.16 21.88C5.03 21.68 4.92 21.47 4.82 21.25C4.72 21.03 4.63 20.79 4.56 20.54C4.49 20.29 4.43 20.03 4.39 19.76C4.35 19.49 4.32 19.21 4.31 18.92C4.30 18.63 4.31 18.34 4.33 18.03C4.35 17.73 4.39 17.42 4.45 17.11C4.50 16.80 4.57 16.48 4.66 16.17C4.74 15.85 4.84 15.54 4.96 15.22C5.07 14.91 5.21 14.59 5.35 14.28C5.49 13.97 5.65 13.67 5.83 13.37C6.00 13.07 6.18 12.78 6.38 12.49C6.58 12.21 6.79 11.94 7.00 11.68C7.22 11.42 7.45 11.17 7.69 10.93C7.92 10.70 8.17 10.48 8.42 10.27C8.67 10.07 8.93 9.88 9.19 9.71C9.44 9.54 9.71 9.39 9.97 9.26C10.24 9.13 10.51 9.01 10.77 8.92C11.04 8.83 11.30 8.76 11.56 8.72C11.82 8.67 12.08 8.64 12.33 8.64C12.58 8.64 12.83 8.66 13.06 8.70C13.30 8.75 13.53 8.81 13.74 8.90C13.96 8.99 14.17 9.10 14.36 9.23C14.55 9.36 14.74 9.51 14.90 9.68C15.07 9.85 15.22 10.05 15.36 10.25C15.49 10.46 15.61 10.69 15.71 10.93C15.82 11.18 15.90 11.44 15.97 11.71C16.04 11.98 16.09 12.27 16.12 12.56C16.15 12.86 16.17 13.17 16.16 13.48C16.16 13.79 16.14 14.12 16.10 14.44C16.06 14.77 16.00 15.10 15.93 15.43C15.85 15.76 15.76 16.10 15.65 16.43C15.55 16.76 15.42 17.09 15.29 17.42C15.15 17.74 15.00 18.06 14.83 18.37C14.67 18.69 14.49 18.99 14.30 19.29C14.11 19.58 13.91 19.87 13.70 20.14Z" rotate="auto" dur="3.2s" repeatCount="indefinite" calcMode="linear" keyPoints="0.97;1;0;0.97;0.97" keyTimes="0;0.0216;0.0217;0.72;1"></animateMotion></path></g><g><mask id="nx-ext-notch-_r_0_-1" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="white"></rect><path d="M0.9 0L-0.6 -1.4L-0.6 1.4Z" fill="black"><animateMotion path="M21.10 20.11C20.87 20.41 20.63 20.71 20.38 20.98C20.12 21.26 19.85 21.52 19.57 21.76C19.28 21.99 18.99 22.21 18.68 22.40C18.38 22.59 18.07 22.76 17.76 22.90C17.45 23.04 17.13 23.15 16.83 23.23C16.52 23.32 16.21 23.38 15.92 23.42C15.64 23.45 15.35 23.46 15.09 23.46C14.84 23.45 14.59 23.42 14.37 23.37C14.15 23.33 13.96 23.26 13.79 23.19C13.62 23.11 13.47 23.02 13.36 22.93C13.24 22.83 13.15 22.72 13.09 22.60C13.03 22.49 12.99 22.36 12.98 22.23C12.97 22.10 12.98 21.96 13.01 21.81C13.04 21.67 13.09 21.51 13.15 21.34C13.21 21.18 13.29 21.00 13.37 20.81C13.45 20.62 13.55 20.42 13.64 20.21C13.74 19.99 13.84 19.76 13.94 19.51C14.03 19.26 14.13 18.99 14.23 18.70C14.32 18.42 14.42 18.12 14.51 17.80C14.60 17.48 14.68 17.14 14.77 16.79C14.85 16.44 14.93 16.07 15.02 15.70C15.10 15.33 15.19 14.95 15.28 14.57C15.36 14.18 15.45 13.79 15.55 13.42C15.66 13.04 15.76 12.66 15.88 12.31C16.00 11.95 16.12 11.60 16.27 11.28C16.41 10.95 16.56 10.65 16.73 10.37C16.89 10.10 17.07 9.85 17.27 9.63C17.46 9.41 17.67 9.23 17.88 9.08C18.09 8.93 18.32 8.81 18.55 8.72C18.78 8.64 19.03 8.59 19.26 8.57C19.50 8.55 19.75 8.56 19.99 8.60C20.22 8.64 20.46 8.70 20.69 8.79C20.92 8.87 21.14 8.99 21.35 9.11C21.56 9.23 21.76 9.38 21.94 9.53C22.12 9.68 22.29 9.85 22.44 10.02C22.59 10.19 22.73 10.37 22.84 10.56C22.96 10.74 23.06 10.93 23.15 11.13C23.24 11.32 23.30 11.52 23.36 11.73C23.41 11.93 23.45 12.14 23.48 12.35C23.51 12.57 23.52 12.79 23.52 13.02C23.52 13.25 23.51 13.49 23.49 13.74C23.46 13.98 23.43 14.24 23.38 14.51C23.34 14.78 23.28 15.06 23.21 15.35C23.14 15.64 23.06 15.94 22.97 16.25C22.87 16.56 22.77 16.88 22.64 17.20C22.52 17.52 22.38 17.85 22.23 18.18C22.07 18.51 21.90 18.84 21.72 19.16C21.53 19.48 21.32 19.80 21.10 20.11Z" rotate="auto" dur="3.2s" repeatCount="indefinite" calcMode="linear" keyPoints="0;1;1" keyTimes="0;0.72;1"></animateMotion></path></mask><path d="M21.10 20.11C20.87 20.41 20.63 20.71 20.38 20.98C20.12 21.26 19.85 21.52 19.57 21.76C19.28 21.99 18.99 22.21 18.68 22.40C18.38 22.59 18.07 22.76 17.76 22.90C17.45 23.04 17.13 23.15 16.83 23.23C16.52 23.32 16.21 23.38 15.92 23.42C15.64 23.45 15.35 23.46 15.09 23.46C14.84 23.45 14.59 23.42 14.37 23.37C14.15 23.33 13.96 23.26 13.79 23.19C13.62 23.11 13.47 23.02 13.36 22.93C13.24 22.83 13.15 22.72 13.09 22.60C13.03 22.49 12.99 22.36 12.98 22.23C12.97 22.10 12.98 21.96 13.01 21.81C13.04 21.67 13.09 21.51 13.15 21.34C13.21 21.18 13.29 21.00 13.37 20.81C13.45 20.62 13.55 20.42 13.64 20.21C13.74 19.99 13.84 19.76 13.94 19.51C14.03 19.26 14.13 18.99 14.23 18.70C14.32 18.42 14.42 18.12 14.51 17.80C14.60 17.48 14.68 17.14 14.77 16.79C14.85 16.44 14.93 16.07 15.02 15.70C15.10 15.33 15.19 14.95 15.28 14.57C15.36 14.18 15.45 13.79 15.55 13.42C15.66 13.04 15.76 12.66 15.88 12.31C16.00 11.95 16.12 11.60 16.27 11.28C16.41 10.95 16.56 10.65 16.73 10.37C16.89 10.10 17.07 9.85 17.27 9.63C17.46 9.41 17.67 9.23 17.88 9.08C18.09 8.93 18.32 8.81 18.55 8.72C18.78 8.64 19.03 8.59 19.26 8.57C19.50 8.55 19.75 8.56 19.99 8.60C20.22 8.64 20.46 8.70 20.69 8.79C20.92 8.87 21.14 8.99 21.35 9.11C21.56 9.23 21.76 9.38 21.94 9.53C22.12 9.68 22.29 9.85 22.44 10.02C22.59 10.19 22.73 10.37 22.84 10.56C22.96 10.74 23.06 10.93 23.15 11.13C23.24 11.32 23.30 11.52 23.36 11.73C23.41 11.93 23.45 12.14 23.48 12.35C23.51 12.57 23.52 12.79 23.52 13.02C23.52 13.25 23.51 13.49 23.49 13.74C23.46 13.98 23.43 14.24 23.38 14.51C23.34 14.78 23.28 15.06 23.21 15.35C23.14 15.64 23.06 15.94 22.97 16.25C22.87 16.56 22.77 16.88 22.64 17.20C22.52 17.52 22.38 17.85 22.23 18.18C22.07 18.51 21.90 18.84 21.72 19.16C21.53 19.48 21.32 19.80 21.10 20.11Z" pathLength="100" stroke="currentColor" stroke-width="2.52" stroke-dasharray="97.1 2.9000000000000057" mask="url(#nx-ext-notch-_r_0_-1)"><animate attributeName="stroke-dashoffset" values="0;-100;-100" keyTimes="0;0.72;1" dur="3.2s" repeatCount="indefinite"></animate></path><path d="M-2.6 -3.1L-0.5 0L-1.4 3.6" stroke="currentColor" stroke-width="2.3184" stroke-linejoin="miter"><animateMotion path="M21.10 20.11C20.87 20.41 20.63 20.71 20.38 20.98C20.12 21.26 19.85 21.52 19.57 21.76C19.28 21.99 18.99 22.21 18.68 22.40C18.38 22.59 18.07 22.76 17.76 22.90C17.45 23.04 17.13 23.15 16.83 23.23C16.52 23.32 16.21 23.38 15.92 23.42C15.64 23.45 15.35 23.46 15.09 23.46C14.84 23.45 14.59 23.42 14.37 23.37C14.15 23.33 13.96 23.26 13.79 23.19C13.62 23.11 13.47 23.02 13.36 22.93C13.24 22.83 13.15 22.72 13.09 22.60C13.03 22.49 12.99 22.36 12.98 22.23C12.97 22.10 12.98 21.96 13.01 21.81C13.04 21.67 13.09 21.51 13.15 21.34C13.21 21.18 13.29 21.00 13.37 20.81C13.45 20.62 13.55 20.42 13.64 20.21C13.74 19.99 13.84 19.76 13.94 19.51C14.03 19.26 14.13 18.99 14.23 18.70C14.32 18.42 14.42 18.12 14.51 17.80C14.60 17.48 14.68 17.14 14.77 16.79C14.85 16.44 14.93 16.07 15.02 15.70C15.10 15.33 15.19 14.95 15.28 14.57C15.36 14.18 15.45 13.79 15.55 13.42C15.66 13.04 15.76 12.66 15.88 12.31C16.00 11.95 16.12 11.60 16.27 11.28C16.41 10.95 16.56 10.65 16.73 10.37C16.89 10.10 17.07 9.85 17.27 9.63C17.46 9.41 17.67 9.23 17.88 9.08C18.09 8.93 18.32 8.81 18.55 8.72C18.78 8.64 19.03 8.59 19.26 8.57C19.50 8.55 19.75 8.56 19.99 8.60C20.22 8.64 20.46 8.70 20.69 8.79C20.92 8.87 21.14 8.99 21.35 9.11C21.56 9.23 21.76 9.38 21.94 9.53C22.12 9.68 22.29 9.85 22.44 10.02C22.59 10.19 22.73 10.37 22.84 10.56C22.96 10.74 23.06 10.93 23.15 11.13C23.24 11.32 23.30 11.52 23.36 11.73C23.41 11.93 23.45 12.14 23.48 12.35C23.51 12.57 23.52 12.79 23.52 13.02C23.52 13.25 23.51 13.49 23.49 13.74C23.46 13.98 23.43 14.24 23.38 14.51C23.34 14.78 23.28 15.06 23.21 15.35C23.14 15.64 23.06 15.94 22.97 16.25C22.87 16.56 22.77 16.88 22.64 17.20C22.52 17.52 22.38 17.85 22.23 18.18C22.07 18.51 21.90 18.84 21.72 19.16C21.53 19.48 21.32 19.80 21.10 20.11Z" rotate="auto" dur="3.2s" repeatCount="indefinite" calcMode="linear" keyPoints="0.971;1;0;0.971;0.971" keyTimes="0;0.0209;0.0210;0.72;1"></animateMotion></path></g><circle cx="24.14" cy="23.16" r="1.44" fill="currentColor"></circle></svg>`;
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

    chrome.storage?.local.get("nxCorner").then((r) => {
      if (r?.nxCorner) corner = r.nxCorner;
      if (els) place(cornerPos());
    }).catch(() => {});

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === "show") show(msg.session);
      else if (msg.type === "hide") hide();
      else if (msg.type === "level") els?.orb.style.setProperty("--lvl", Number(msg.v).toFixed(3));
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
            <button type="button" class="nx-orb" aria-label="Talk to Nextoris">
              <span class="nx-orb-glow"></span>
              <span class="x-waves"></span>
              <span class="nx-orb-body"><span class="nx-orb-blob"><span class="nx-field"></span></span><span class="nx-orb-face"></span></span>
              <span class="nx-orb-ring"></span>
              <span class="nx-orb-burst" aria-hidden="true">${Array.from(
                { length: 12 },
                (_, i) => `<span style="--a:${i * 30}deg;--c:${["#aac2aa", "#bce6fa", "#f3bd77", "#c4f041"][i % 4]}"></span>`,
              ).join("")}</span>
            </button>
            <div class="nx-orb-panel">
              <div class="x-head"><span class="nx-live-dot"></span><span class="x-title"></span></div>
              <div class="x-share">
                <span class="nx-mark x-tile" style="--field-blur:4px"><span class="nx-field"></span>${LOGO(44)}</span>
                <span class="x-meta"><span class="x-sub">Sharing</span><span class="x-label"></span></span>
              </div>
              <div class="x-acts">
                <button type="button" class="nx-orb-act" data-act="mic"></button>
                <button type="button" class="nx-orb-act" data-act="open" title="Open Nextoris">${ICON.open}</button>
                <button type="button" class="nx-orb-act is-stop" data-act="stop" title="Stop sharing">${ICON.x}</button>
              </div>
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
      };
      dock.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => act(b.dataset.act)));
      wireDrag();
      document.documentElement.appendChild(host);
      place(cornerPos());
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
        els.shell.className = els.shell.className.replace(/\bis-[\w-]+/g, "").trim() + ` is-${state}`;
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
        act("mic");
      });
    }
  }
})();
