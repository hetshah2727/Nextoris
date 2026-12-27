// Nextoris Ball: background router.
//
//   Nextoris tab (the brain: voice, agent, screen share)
//     └─ content.js "bridge" ── port "nextoris-app" ──► this worker
//                                                        │ show / hide / level
//   tab you're looking at ◄── content.js "ball" ◄────────┘
//                         ──► actions (mic, stop, open) ──► back to Nextoris
//
// The ball is drawn on whichever tab is active, except the Nextoris tab itself
// (it has its own in-app ball).

let appPort = null;
let appTabId = null;
let session = null; // last state from Nextoris, null when no session
let shownTab = null;
let hideTimer = null;
let sharedTabId = null; // the tab picked in the share dialog
let awaitShared = 0; // until when the next activated tab counts as the shared one
const pendingActions = new Map();

const injectable = (url) => /^(https?|file):/.test(url || "") && !url.startsWith("https://chromewebstore.google.com");

async function send(tabId, msg) {
  try {
    await chrome.tabs.sendMessage(tabId, msg);
    return true;
  } catch {
    return false;
  }
}

/** Message the ball in a tab, injecting it first if the page predates the extension. */
async function sendOrInject(tabId, msg) {
  if (await send(tabId, msg)) return;
  try {
    await inject(tabId);
    await send(tabId, msg);
  } catch {
    /* restricted page (chrome://, web store…): no ball there */
  }
}

/** (Re)load the content script in a tab, replacing a copy orphaned by an extension reload. */
async function inject(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, func: () => delete globalThis.__nextorisBall });
  await chrome.scripting.executeScript({ target: { tabId }, files: ["ball-css.js", "content.js"] });
}

// Right after install (or update), connect any Nextoris tab that's already
// open, so the app sees the extension without being reloaded.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  for (const tab of tabs) {
    try {
      const [probe] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => document.documentElement.hasAttribute("data-nextoris-app"),
      });
      // every page gets the content script: Nextoris tabs connect, others get their tag
      if (probe?.result !== undefined) await inject(tab.id);
    } catch {
      /* tab not scriptable */
    }
  }
});

async function sync() {
  let target = null;
  if (session) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && tab.id !== appTabId && injectable(tab.url)) target = tab.id;
  }
  if (shownTab != null && shownTab !== target) send(shownTab, { type: "hide" });
  shownTab = target;
  if (target != null) await sendOrInject(target, { type: "show", session });
}

function reportSharedTab(tabId) {
  if (tabId == null || !appPort) return;
  chrome.tabs.get(tabId, (tab) => {
    if (chrome.runtime.lastError || !tab || tab.id !== sharedTabId) return;
    appPort?.postMessage({ type: "sharedTabInfo", tabId: tab.id, title: tab.title || "", url: tab.url || "" });
  });
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "nextoris-app") return;
  appPort = port;
  appTabId = port.sender?.tab?.id ?? null;
  clearTimeout(hideTimer);

  port.onMessage.addListener((msg) => {
    if (msg.type === "state") {
      const wasActive = !!session;
      session = msg.session?.active ? msg.session : null;
      if (session && !wasActive) void noteSharedTab().then(() => reportSharedTab(sharedTabId));
      if (!session) sharedTabId = null;
      sync();
    } else if (msg.type === "actionResult") {
      const target = pendingActions.get(msg.requestId);
      if (target && target.port === port) {
        pendingActions.delete(msg.requestId);
        send(target.tabId, { type: "actionResult", requestId: msg.requestId, ok: msg.ok === true });
      }
    } else if (msg.type === "focusShared") {
      focusTab(sharedTabId);
    } else if (msg.type === "sharedTab") {
      // Nextoris read the picked tab's tag: now we know exactly which tab it is
      sharedTabId = msg.tabId;
      awaitShared = 0;
      if (msg.focus) focusTab(msg.tabId);
      reportSharedTab(msg.tabId);
    } else if (msg.type === "level" && shownTab != null) {
      send(shownTab, { type: "level", v: msg.v });
    }
  });
  port.onDisconnect.addListener(() => {
    if (appPort !== port) return;
    appPort = null;
    pendingActions.clear();
    // Nextoris closed or reloaded; a short grace period hides a mere reconnect
    hideTimer = setTimeout(() => {
      session = null;
      sync();
    }, 1500);
  });
  port.postMessage({ type: "resync" });
  reportSharedTab(sharedTabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "whoami") {
    sendResponse({ tabId: sender.tab?.id ?? null });
    return;
  }
  if (msg.type === "ready" && sender.tab?.id === shownTab && session) {
    // the shown tab navigated: draw the ball on the new page
    send(shownTab, { type: "show", session });
  } else if (msg.type === "action") {
    if (sender.tab?.id !== shownTab) return;
    if (msg.action === "open" && appTabId != null) {
      chrome.tabs.get(appTabId, (tab) => {
        if (chrome.runtime.lastError || !tab) return;
        chrome.tabs.update(tab.id, { active: true });
        chrome.windows.update(tab.windowId, { focused: true });
      });
    } else {
      if (msg.requestId && typeof msg.requestId === "string" && appPort) {
        pendingActions.set(msg.requestId, { tabId: sender.tab.id, port: appPort });
      }
      appPort?.postMessage({ type: "action", action: msg.action, requestId: msg.requestId });
    }
  }
  // "beat" messages only keep this worker awake while the ball is on screen
});

// Chrome switches to the picked tab as the share starts, usually just before
// Nextoris reports the session: so the active tab then (or the next one
// activated within a few seconds) is the shared tab.
async function noteSharedTab() {
  if (sharedTabId != null) return; // already known from the tab's tag
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab && tab.id !== appTabId) sharedTabId = tab.id;
  else awaitShared = Date.now() + 4000;
}

function focusTab(tabId) {
  if (tabId == null) return;
  chrome.tabs.get(tabId, (tab) => {
    if (chrome.runtime.lastError || !tab) return;
    chrome.tabs.update(tab.id, { active: true });
    chrome.windows.update(tab.windowId, { focused: true });
  });
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  if (Date.now() < awaitShared && tabId !== appTabId) {
    sharedTabId = tabId;
    awaitShared = 0;
    reportSharedTab(tabId);
  }
  sync();
});
chrome.windows.onFocusChanged.addListener((id) => id !== chrome.windows.WINDOW_ID_NONE && sync());
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (tabId === sharedTabId && (info.url || info.status === "complete")) reportSharedTab(tabId);
  if (info.status === "complete" && session) sync();
});
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === shownTab) shownTab = null;
  if (tabId === sharedTabId) sharedTabId = null;
});

// Clicking the toolbar icon jumps to Nextoris.
chrome.action.onClicked.addListener(() => {
  if (appTabId == null) return;
  chrome.tabs.get(appTabId, (tab) => {
    if (chrome.runtime.lastError || !tab) return;
    chrome.tabs.update(tab.id, { active: true });
    chrome.windows.update(tab.windowId, { focused: true });
  });
});
