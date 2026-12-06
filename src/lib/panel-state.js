// Panel state: the one channel between a window's side panel and the background (D-20261119-74).
// Each panel holds exactly one chrome.runtime port. Whenever anything the panel shows for its window changes, the
// background pushes the complete snapshot for that window again. After a service worker restart, or after the panel
// was hidden, the panel connects again and gets a fresh snapshot. Library data is not in the snapshot, only its
// version; the panel reads the library again when the version changes.
//
// Snapshot (one window): {draft:{draft, stale, pending}, recoverable, preview, follow:{enabled, granted},
//   reference, work:{continuationEntryId}, projectId, notice, error, library:{generation, revision}}
//
// Panel side   createPanelState({runtime, windowId, page, view, timers}) -> {read, subscribe}
//   read() -> Promise<snapshot>              the latest snapshot; waits for the first one
//   subscribe(listener) -> unsubscribe       listener(snapshot, changed): changed is the Set of top-level parts that
//                                            differ from the snapshot delivered before (all parts for a new listener).
//                                            Deliveries run one at a time and an async listener is awaited, so a
//                                            burst of snapshots arrives as the latest one only.
//   page (document) gives visibilityState and 'visibilitychange'; view (window) gives 'pagehide'.
// Background   createPanelHub(runtime, {read}) -> {publish}
//   read(windowId) -> snapshot; publish(windowId|'*') sends it again to that window's panels (an unchanged snapshot
//   is not sent twice; sends for one window run one at a time).
export const PANEL_PORT = 'research-trail-panel';

const differences = (before, after) => {
  const changed = new Set();
  for (const key of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) if (JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key])) changed.add(key);
  return changed;
};

export function createPanelState({runtime, windowId, page = globalThis.document, view = globalThis, timers = globalThis, retry = 600, keepAlive = 25000}) {
  let port = null, leaving = false, retryTimer, latest = null, delivered = null, delivering = false;
  const listeners = new Set(), newcomers = new Set(), waiting = [];
  const hidden = () => page?.visibilityState === 'hidden';
  function connect() {
    if (port || leaving || hidden()) return;
    const current = runtime.connect({name: PANEL_PORT}); port = current;
    current.onMessage.addListener(message => { if (port === current && message?.type === 'panel-snapshot' && message.snapshot) receive(message.snapshot); });
    current.onDisconnect.addListener(() => {
      if (port !== current) return;
      port = null;
      if (!leaving && !hidden()) retryTimer = timers.setTimeout(connect, retry);
    });
    current.postMessage({windowId});
  }
  function disconnect() { timers.clearTimeout(retryTimer); const current = port; port = null; try { current?.disconnect(); } catch {} }
  function receive(snapshot) { latest = snapshot; for (const resolve of waiting.splice(0)) resolve(snapshot); deliver(); }
  async function deliver() {
    if (delivering) return;
    delivering = true;
    while (latest && (latest !== delivered || newcomers.size)) {
      const next = latest, fresh = next !== delivered, changed = differences(delivered, next), first = new Set(newcomers);
      delivered = next; newcomers.clear();
      for (const listener of [...listeners]) {
        if (!fresh && !first.has(listener)) continue;
        try { await listener(next, first.has(listener) ? new Set(Object.keys(next)) : changed); } catch {}
      }
    }
    delivering = false;
  }
  page?.addEventListener?.('visibilitychange', () => { if (hidden()) disconnect(); else connect(); });
  view?.addEventListener?.('pagehide', () => { leaving = true; disconnect(); });
  // The background lets an idle port go after about five minutes; the panel says it is still here.
  timers.setInterval(() => { if (hidden()) return; try { port?.postMessage({windowId}); } catch {} }, keepAlive);
  connect();
  return {
    read: () => latest ? Promise.resolve(latest) : new Promise(resolve => waiting.push(resolve)),
    subscribe(listener) { listeners.add(listener); newcomers.add(listener); deliver(); return () => { listeners.delete(listener); newcomers.delete(listener); }; },
  };
}

export function createPanelHub(runtime, {read}) {
  const ports = new Map(), running = new Set(), dirty = new Set();
  async function send(windowId) {
    const targets = [...ports].filter(([, value]) => value.windowId === windowId);
    if (!targets.length) return;
    let snapshot;
    try { snapshot = await read(windowId); } catch { return; }
    const text = JSON.stringify(snapshot);
    for (const [port, value] of targets) {
      if (!ports.has(port) || value.sent === text) continue;
      try { port.postMessage({type: 'panel-snapshot', snapshot}); value.sent = text; } catch { ports.delete(port); }
    }
  }
  async function publish(windowId) {
    if (windowId === '*') { await Promise.all([...new Set([...ports.values()].map(value => value.windowId))].map(publish)); return; }
    dirty.add(windowId);
    if (running.has(windowId)) return;
    running.add(windowId);
    while (dirty.has(windowId)) { dirty.delete(windowId); await send(windowId); }
    running.delete(windowId);
  }
  runtime.onConnect?.addListener(port => {
    // Only the native side panel connects; a port from inside a tab is never a panel.
    if (port.name !== PANEL_PORT || (port.sender?.id && port.sender.id !== runtime.id) || port.sender?.tab) return;
    port.onMessage.addListener(message => {
      if (!Number.isInteger(message?.windowId) || ports.has(port)) return;
      ports.set(port, {windowId: message.windowId, sent: ''});
      publish(message.windowId);
    });
    port.onDisconnect.addListener(() => ports.delete(port));
  });
  return {publish};
}
