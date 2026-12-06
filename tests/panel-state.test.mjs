import test from 'node:test';
import assert from 'node:assert/strict';
import {createPanelState, createPanelHub, PANEL_PORT} from '../src/lib/panel-state.js';

const event = () => { const listeners = []; return {listeners, addListener(fn) { listeners.push(fn); }, emit(...args) { for (const fn of [...listeners]) fn(...args); }}; };
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve)); };
const snapshot = (extra = {}) => ({draft: {draft: null, stale: false, pending: null}, preview: null, notice: null, library: {generation: 'g', revision: 1}, ...extra});

// A panel and a background joined by fake ports: what one side posts, the other side receives.
function environment({hidden = false} = {}) {
  const page = new EventTarget(), view = new EventTarget(), timers = {pending: [], intervals: [], setTimeout(fn) { this.pending.push(fn); return this.pending.length; }, clearTimeout() {}, setInterval(fn) { this.intervals.push(fn); }};
  page.visibilityState = hidden ? 'hidden' : 'visible';
  const background = {id: 'ext', onConnect: event()}, connections = [];
  const runtime = {connect({name}) {
    const panelSide = {onMessage: event(), onDisconnect: event(), posted: [], postMessage(message) { this.posted.push(message); backgroundSide.onMessage.emit(structuredClone(message)); }, disconnect() { this.closed = true; backgroundSide.onDisconnect.emit(); }};
    const backgroundSide = {name, sender: {id: 'ext'}, onMessage: event(), onDisconnect: event(), postMessage(message) { if (!panelSide.closed) panelSide.onMessage.emit(structuredClone(message)); }};
    connections.push({panelSide, backgroundSide}); background.onConnect.emit(backgroundSide); return panelSide;
  }};
  // The service worker stops: every port closes from the background's side, and a new worker starts empty.
  const restartWorker = () => { for (const {panelSide} of connections) if (!panelSide.closed) { panelSide.closed = true; panelSide.onDisconnect.emit(); } background.onConnect = event(); };
  return {page, view, timers, background, runtime, connections, restartWorker};
}

test('the panel opens one port, names its window and resolves read() with the first snapshot', async () => {
  const env = environment(), reads = [];
  createPanelHub(env.background, {read: async windowId => { reads.push(windowId); return snapshot({preview: {title: 'A'}}); }});
  const panel = createPanelState({runtime: env.runtime, windowId: 7, page: env.page, view: env.view, timers: env.timers});
  assert.equal(env.connections.length, 1);
  assert.equal(env.connections[0].backgroundSide.name, PANEL_PORT);
  assert.deepEqual(env.connections[0].panelSide.posted, [{windowId: 7}]);
  assert.deepEqual((await panel.read()).preview, {title: 'A'});
  assert.deepEqual(reads, [7]);
});

test('a listener gets every part first, then only the parts that changed; an unchanged snapshot is not sent again', async () => {
  const env = environment();
  let current = snapshot();
  const hub = createPanelHub(env.background, {read: async () => structuredClone(current)});
  const panel = createPanelState({runtime: env.runtime, windowId: 1, page: env.page, view: env.view, timers: env.timers});
  const calls = [];
  panel.subscribe((value, changed) => { calls.push([...changed].sort()); });
  await settle();
  assert.deepEqual(calls, [['draft', 'library', 'notice', 'preview']]);
  current = {...current, preview: {title: 'B'}, notice: {message: 'Saved', at: 2}};
  await hub.publish(1); await settle();
  assert.deepEqual(calls.at(-1), ['notice', 'preview']);
  await hub.publish(1); await hub.publish('*'); await settle();
  assert.equal(calls.length, 2, 'The same snapshot is not delivered twice.');
});

test('a burst of changes reaches a slow listener as the latest snapshot, in order', async () => {
  const env = environment();
  let revision = 1;
  const hub = createPanelHub(env.background, {read: async () => snapshot({library: {generation: 'g', revision}})});
  const panel = createPanelState({runtime: env.runtime, windowId: 1, page: env.page, view: env.view, timers: env.timers});
  const seen = [];
  panel.subscribe(async value => { seen.push(value.library.revision); await new Promise(resolve => setTimeout(resolve, 5)); });
  await settle();
  for (revision = 2; revision <= 5; revision++) await hub.publish(1);
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(seen[0], 1); assert.equal(seen.at(-1), 5);
  assert.ok(seen.length < 5, 'Intermediate snapshots are skipped while the listener is busy.');
  assert.deepEqual([...seen].sort((a, b) => a - b), seen);
});

test('after a service worker restart the panel connects again and gets a fresh snapshot', async () => {
  const env = environment();
  createPanelHub(env.background, {read: async () => snapshot({preview: {title: 'before'}})});
  const panel = createPanelState({runtime: env.runtime, windowId: 3, page: env.page, view: env.view, timers: env.timers});
  const previews = [];
  panel.subscribe(value => { previews.push(value.preview.title); });
  await settle();
  env.restartWorker();
  createPanelHub(env.background, {read: async () => snapshot({preview: {title: 'after'}})});
  assert.equal(env.timers.pending.length, 1, 'The panel waits a moment before it connects again.');
  env.timers.pending.shift()();
  await settle();
  assert.equal(env.connections.length, 2);
  assert.deepEqual(previews, ['before', 'after']);
  assert.equal((await panel.read()).preview.title, 'after');
});

test('a hidden panel lets its port go and connects again when shown; leaving the page does not reconnect', async () => {
  const env = environment();
  createPanelHub(env.background, {read: async () => snapshot()});
  createPanelState({runtime: env.runtime, windowId: 4, page: env.page, view: env.view, timers: env.timers});
  env.page.visibilityState = 'hidden'; env.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(env.connections[0].panelSide.closed, true);
  env.timers.intervals[0]();
  assert.deepEqual(env.connections[0].panelSide.posted, [{windowId: 4}], 'A hidden panel sends no keep-alive.');
  env.page.visibilityState = 'visible'; env.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(env.connections.length, 2);
  env.view.dispatchEvent(new Event('pagehide'));
  assert.equal(env.connections[1].panelSide.closed, true);
  assert.equal(env.timers.pending.length, 0);
  env.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(env.connections.length, 2, 'A panel that is closing does not open a new port.');
});

test('the hub sends only to the panels of the window that changed and ignores ports that are not the side panel', async () => {
  const env = environment();
  const hub = createPanelHub(env.background, {read: async windowId => snapshot({projectId: `p${windowId}`, at: Date.now()})});
  const first = createPanelState({runtime: env.runtime, windowId: 1, page: env.page, view: env.view, timers: env.timers});
  const second = createPanelState({runtime: env.runtime, windowId: 2, page: env.page, view: env.view, timers: env.timers});
  assert.equal((await first.read()).projectId, 'p1'); assert.equal((await second.read()).projectId, 'p2');
  const counts = {1: 0, 2: 0};
  first.subscribe(() => { counts[1]++; }); second.subscribe(() => { counts[2]++; });
  await settle();
  await new Promise(resolve => setTimeout(resolve, 2));
  await hub.publish(1); await settle();
  assert.deepEqual(counts, {1: 2, 2: 1});
  const tabPort = {name: PANEL_PORT, sender: {id: 'ext', tab: {id: 9}}, onMessage: event(), onDisconnect: event(), posted: [], postMessage(message) { this.posted.push(message); }};
  env.background.onConnect.emit(tabPort); tabPort.onMessage.emit({windowId: 1});
  await hub.publish(1); await settle();
  assert.deepEqual(tabPort.posted, []);
});

test('a panel that starts hidden connects only when it is shown', async () => {
  const env = environment({hidden: true});
  createPanelHub(env.background, {read: async () => snapshot()});
  const panel = createPanelState({runtime: env.runtime, windowId: 5, page: env.page, view: env.view, timers: env.timers});
  assert.equal(env.connections.length, 0);
  env.page.visibilityState = 'visible'; env.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal((await panel.read()).library.revision, 1);
});
