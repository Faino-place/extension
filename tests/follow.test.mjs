import test from 'node:test';
import assert from 'node:assert/strict';
import { createFollowController, documentIdentity, FOLLOW_PREFERENCE_KEY } from '../src/lib/follow.js';

const clone = value => value === undefined ? value : structuredClone(value);
const event = () => ({ listeners: [], addListener(fn) { this.listeners.push(fn); }, removeListener(fn) { this.listeners = this.listeners.filter(item => item !== fn); }, emit(...args) { for (const fn of this.listeners) fn(...args); } });
const drain = async () => { for (let i = 0; i < 15; i++) await new Promise(resolve => setImmediate(resolve)); };
function environment({ savedPreference, legacyPreference, captureTabContext } = {}) {
  const session = {}, local = {}, injections = [], tabs = new Map();
  if (typeof savedPreference === 'boolean') local[FOLLOW_PREFERENCE_KEY] = savedPreference;
  if (typeof legacyPreference === 'boolean') session['follow.enabled'] = legacyPreference;
  let granted = false;
  tabs.set(1, { id: 1, windowId: 10, active: true, status: 'complete', url: 'https://source.test/paper', title: 'Actual source paper' });
  const chrome = {
    runtime: { id: 'extension-id', onConnect: event() },
    permissions: { onAdded: event(), onRemoved: event(), async contains() { return granted; } },
    storage: {
      session: { async get(key) { return { [key]: clone(session[key]) }; }, async set(value) { Object.assign(session, clone(value)); }, async remove(key) { delete session[key]; } },
      local: { async get() { return clone(local); }, async set(value) { assert.deepEqual(Object.keys(value), [FOLLOW_PREFERENCE_KEY], 'Only an explicit follow choice may write local storage'); Object.assign(local, clone(value)); } },
    },
    tabs: {
      onUpdated: event(), onActivated: event(), onCreated: event(), onRemoved: event(),
      async query({ active, windowId }) { return [...tabs.values()].filter(tab => tab.windowId === windowId && (!active || tab.active)).map(clone); },
      async sendMessage() {},
    },
    scripting: { async executeScript(input) {
      injections.push({ name: input.func.name, tabId: input.target.tabId });
      const tab = tabs.get(input.target.tabId);
      if (input.func.name !== 'capture') return [{ result: undefined }];
      return [{ result: { mode: 'page', target: { url: tab.url, title: tab.title, ...(tab.citationLabel ? { citationLabel: tab.citationLabel } : {}) }, source: null, quote: '', warnings: [] } }];
    } },
  };
  function capture() {}
  const controller = createFollowController(chrome, capture, { captureTabContext });
  const connect = (windowId = 10, sender = { id: 'extension-id' }) => {
    const port = { name: 'research-trail-panel', sender, onMessage: event(), onDisconnect: event() };
    chrome.runtime.onConnect.emit(port); port.onMessage.emit({ windowId }); return port;
  };
  const activate = id => {
    const tab = tabs.get(id);
    for (const item of tabs.values()) if (item.windowId === tab.windowId) item.active = item.id === id;
    chrome.tabs.onActivated.emit({ tabId: id, windowId: tab.windowId });
  };
  const click = (sourceTabId, target, armed = true, quote = 'The source claim links evidence to this paper [1].', newTab = false) => {
    const tab = tabs.get(sourceTabId);
    return controller.click({ sourceUrl: documentIdentity(tab.url), source: { url: documentIdentity(tab.url), title: tab.title, quote, anchor: { exact: quote } }, targets: [target], armed, newTab }, { tab: clone(tab), url: tab.url });
  };
  return { controller, chrome, session, local, injections, tabs, connect, activate, click, grant(value = true) { granted = value; }, captures() { return injections.filter(item => item.name === 'capture'); } };
}
async function enabledEnvironment() {
  const env = environment(); env.grant(); env.connect(); await drain(); return env;
}

test('document identity ignores citation fragments but preserves actual query changes', () => {
  assert.equal(documentIdentity('https://example.org/paper?id=1#bib2'), 'https://example.org/paper?id=1');
  assert.notEqual(documentIdentity('https://example.org/paper?id=1'), documentIdentity('https://example.org/paper?id=2'));
  assert.equal(documentIdentity('javascript:alert(1)'), '');
  assert.equal(documentIdentity('https://user:secret@example.org/'), '');
});

test('follow intent defaults on but no permission means no reads or saved data', async () => {
  const env = environment(); env.connect();
  env.chrome.tabs.onUpdated.emit(1, { status: 'complete' }, clone(env.tabs.get(1)));
  env.chrome.tabs.onActivated.emit({ tabId: 1, windowId: 10 }); await drain();
  assert.deepEqual(await env.controller.status(), { enabled: true, granted: false });
  assert.equal(env.injections.length, 0); assert.deepEqual(env.session, {}); assert.deepEqual(env.local, {});
});

test('explicit enable requires site permission and active panel connection', async () => {
  const env = environment();
  await assert.rejects(env.controller.setEnabled(true), /允许/);
  env.grant(); await env.controller.setEnabled(true); await drain(); assert.equal(env.captures().length, 0);
  env.connect(); await drain();
  assert.equal(env.session['preview.10'].target.title, 'Actual source paper');
  assert.equal(env.session['preview.10'].source, null);
  assert.deepEqual(env.local, { [FOLLOW_PREFERENCE_KEY]: true });
});

test('granting permission starts a connected panel preview without an extra follow toggle or local write', async () => {
  const env = environment(); env.connect(); await drain();
  assert.equal(env.captures().length, 0);
  env.grant(); env.chrome.permissions.onAdded.emit({ origins: ['https://*/*', 'http://*/*'] }); await drain();
  assert.equal(env.session['preview.10'].target.title, 'Actual source paper');
  assert.deepEqual(env.local, {});
  assert.equal(env.session['follow.enabled'], undefined);
});

test('default permission grants do not read pages without a visible panel', async () => {
  const env = environment(); env.grant(); env.chrome.permissions.onAdded.emit({ origins: ['https://*/*'] }); await drain();
  assert.equal(env.injections.length, 0); assert.deepEqual(env.session, {}); assert.deepEqual(env.local, {});
});

test('explicit follow Off persists and remains off after permission changes or a fresh controller', async () => {
  const env = await enabledEnvironment(); await env.controller.setEnabled(false);
  assert.equal(env.local[FOLLOW_PREFERENCE_KEY], false);
  const captures = env.captures().length;
  env.grant(false); env.chrome.permissions.onRemoved.emit({ origins: ['https://*/*'] });
  env.grant(); env.chrome.permissions.onAdded.emit({ origins: ['https://*/*'] }); await drain();
  assert.equal(env.captures().length, captures); assert.equal(env.session['preview.10'], undefined);
  const restarted = environment({ savedPreference: false }); restarted.grant(); restarted.connect(); await drain();
  assert.equal((await restarted.controller.status()).enabled, false); assert.equal(restarted.injections.length, 0);
});

test('legacy session Off is respected while the persisted explicit choice takes precedence', async () => {
  const legacy = environment({ legacyPreference: false }); legacy.grant(); legacy.connect(); await drain();
  assert.equal((await legacy.controller.status()).enabled, false); assert.equal(legacy.injections.length, 0); assert.deepEqual(legacy.local, {});
  const explicit = environment({ savedPreference: true, legacyPreference: false }); explicit.grant(); explicit.connect(); await drain();
  assert.equal((await explicit.controller.status()).enabled, true); assert.equal(explicit.session['preview.10'].target.title, 'Actual source paper');
});

test('citation popup title changes and same-document hashes preserve current paper preview', async () => {
  const env = await enabledEnvironment(), original = clone(env.session['preview.10']), count = env.captures().length;
  await env.click(1, 'https://target.test/article', false);
  Object.assign(env.tabs.get(1), { url: 'https://source.test/paper#bib.1', title: 'Citation popup preview title' });
  env.chrome.tabs.onUpdated.emit(1, { url: env.tabs.get(1).url }, clone(env.tabs.get(1)));
  env.chrome.tabs.onUpdated.emit(1, { title: 'Citation popup preview title' }, clone(env.tabs.get(1))); await drain();
  assert.deepEqual(env.session['preview.10'], original); assert.equal(env.captures().length, count);
});

test('matched citation opens a background tab without changing preview until activation', async () => {
  const env = await enabledEnvironment(), original = clone(env.session['preview.10']);
  await env.click(1, 'https://target.test/article', true);
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://target.test/article', title: 'Actual destination title' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); await drain();
  assert.deepEqual(env.session['preview.10'], original);
  env.activate(2); await drain();
  const preview = env.session['preview.10'];
  assert.equal(preview.target.title, 'Actual destination title'); assert.equal(preview.source.url, 'https://source.test/paper');
  assert.match(preview.quote, /source claim/); assert.equal(preview.automatic, true); assert.deepEqual(env.local, {});
});

test('independently opened new paper becomes a new branch with no inferred previous source', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://target.test/article');
  env.tabs.set(3, { id: 3, windowId: 10, active: false, status: 'complete', url: 'https://independent.test/new', title: 'Independent paper' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(3))); env.activate(3); await drain();
  const preview = env.session['preview.10'];
  assert.equal(preview.target.title, 'Independent paper'); assert.equal(preview.source, null); assert.equal(preview.quote, '');
});

test('opener alone cannot assign a source to an unrelated destination', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://target.test/article');
  env.tabs.set(4, { id: 4, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://unrelated.test/new', title: 'Unrelated new paper' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(4))); env.activate(4); await drain();
  assert.equal(env.session['preview.10'].source, null);
});

test('an opener tab gives the page an origin for its parent step, never a citation source', async () => {
  const env = await enabledEnvironment(); env.chrome.tabs.get = async id => clone(env.tabs.get(id));
  env.tabs.set(4, { id: 4, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://unrelated.test/new', title: 'Opened from the article' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(4))); env.activate(4); await drain();
  const preview = env.session['preview.10'];
  assert.equal(preview.source, null);
  assert.equal(preview.origin.url, env.tabs.get(1).url);
});

test('actual same-tab citation navigation uses fresh target title and source context', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://target.test/article');
  Object.assign(env.tabs.get(1), { url: 'https://target.test/article', status: 'loading' });
  env.chrome.tabs.onUpdated.emit(1, { status: 'loading', url: env.tabs.get(1).url }, clone(env.tabs.get(1)));
  Object.assign(env.tabs.get(1), { title: 'New document actual title', status: 'complete' });
  env.chrome.tabs.onUpdated.emit(1, { status: 'complete' }, clone(env.tabs.get(1))); await drain();
  assert.equal(env.session['preview.10'].target.title, 'New document actual title');
  assert.equal(env.session['preview.10'].source.url, 'https://source.test/paper');
});

test('redirect within one navigation preserves an explicitly matched citation', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://doi.org/10.1234/example');
  Object.assign(env.tabs.get(1), { url: 'https://doi.org/10.1234/example', status: 'loading' });
  env.chrome.tabs.onUpdated.emit(1, { status: 'loading', url: env.tabs.get(1).url }, clone(env.tabs.get(1)));
  Object.assign(env.tabs.get(1), { url: 'https://publisher.test/actual-article', title: 'Publisher actual paper' });
  env.chrome.tabs.onUpdated.emit(1, { url: env.tabs.get(1).url }, clone(env.tabs.get(1)));
  env.tabs.get(1).status = 'complete'; env.chrome.tabs.onUpdated.emit(1, { status: 'complete' }, clone(env.tabs.get(1))); await drain();
  assert.equal(env.session['preview.10'].target.title, 'Publisher actual paper');
  assert.equal(env.session['preview.10'].source.url, 'https://source.test/paper');
});

test('a separate navigation after an aborted citation drops stale source binding', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://target.test/article');
  Object.assign(env.tabs.get(1), { url: 'https://target.test/article', status: 'loading' });
  env.chrome.tabs.onUpdated.emit(1, { status: 'loading', url: env.tabs.get(1).url }, clone(env.tabs.get(1)));
  Object.assign(env.tabs.get(1), { url: 'https://independent.test/typed', title: 'Independent typed document', status: 'loading' });
  env.chrome.tabs.onUpdated.emit(1, { status: 'loading', url: env.tabs.get(1).url }, clone(env.tabs.get(1)));
  env.tabs.get(1).status = 'complete'; env.chrome.tabs.onUpdated.emit(1, { status: 'complete' }, clone(env.tabs.get(1))); await drain();
  assert.equal(env.session['preview.10'].source, null);
});

test('automatic previews never touch explicit draft records or saved library', async () => {
  const env = environment(); env.session['draft.10'] = { id: 'explicit-pending', target: { title: 'My draft' } };
  env.local['readingTrail.v1'] = { saved: 'untouched' }; const before = clone(env.local);
  env.grant(); env.connect(); await drain();
  assert.deepEqual(env.session['draft.10'], { id: 'explicit-pending', target: { title: 'My draft' } });
  assert.deepEqual(env.local, before); assert.ok(env.session['preview.10']);
});

test('turning following off or disconnecting its last panel clears temporary preview', async () => {
  const env = await enabledEnvironment(); await env.controller.setEnabled(false);
  assert.equal(env.session['preview.10'], undefined); assert.equal((await env.controller.status()).enabled, false);
  const env2 = environment(); env2.grant(); const port = env2.connect(); await env2.controller.setEnabled(true); await drain();
  port.onDisconnect.emit(); await drain(); assert.equal(env2.session['preview.10'], undefined);
});

test('permission revocation removes stale preview and stops following the denied document', async () => {
  const env = await enabledEnvironment(), count = env.captures().length;
  env.grant(false); env.chrome.permissions.onRemoved.emit({ origins: ['https://source.test/*'] }); await drain();
  assert.equal(env.session['preview.10'], undefined); assert.equal(env.captures().length, count);
});

test('untrusted source URL and cross-window messages cannot inject citation lineage', async () => {
  const env = await enabledEnvironment();
  assert.equal(await env.controller.click({ sourceUrl: 'https://forged.test', source: { url: 'https://forged.test', quote: 'Fake claim' }, targets: ['https://target.test'], armed: true }, { tab: clone(env.tabs.get(1)), url: env.tabs.get(1).url }), false);
  assert.equal(await env.controller.click({}, { tab: { ...env.tabs.get(1), windowId: 99 } }), false);
});

test('matched clicked author-year is retained while actual page metadata takes precedence', async () => {
  for (const metadataLabel of ['', 'Lee et al., 2022']) {
    const env = await enabledEnvironment(), tab = clone(env.tabs.get(1));
    await env.controller.click({
      sourceUrl: tab.url, source: { url: tab.url, title: tab.title, quote: 'User-initiated behaviors differ from system-initiated behaviors (Lee, 2021).' },
      target: { citationLabel: 'Lee, 2021' }, targets: ['https://target.test/paper'], armed: true,
    }, { tab, url: tab.url });
    env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://target.test/paper', title: 'The actual target title', citationLabel: metadataLabel });
    env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2); await drain();
    assert.equal(env.session['preview.10'].target.title, 'The actual target title');
    assert.equal(env.session['preview.10'].target.citationLabel, metadataLabel || 'Lee, 2021');
  }
});

test('expired click context cannot become the source of a later visit', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://target.test/article');
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 120001;
    env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://target.test/article', title: 'Later visit' });
    env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2); await drain();
    assert.equal(env.session['preview.10'].source, null);
  } finally { Date.now = realNow; }
});

test('an intermediate about:blank activation cannot erase source citation context', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://target.test/article');
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'loading', url: 'about:blank', pendingUrl: 'https://target.test/article', title: '' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2); await drain();
  assert.equal(env.session['preview.10'], undefined);
  Object.assign(env.tabs.get(2), { url: 'https://target.test/article', status: 'complete', title: 'Actual new-tab paper' });
  env.chrome.tabs.onUpdated.emit(2, { status: 'complete', url: env.tabs.get(2).url }, clone(env.tabs.get(2))); await drain();
  assert.equal(env.session['preview.10'].source.url, 'https://source.test/paper');
  assert.match(env.session['preview.10'].quote, /source claim/);
});

test('fresh explicit new-tab intent binds a URL-less opener tab across a hidden DOI redirect', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://doi.org/10.1234/example', true, undefined, true);
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2); await drain();
  Object.assign(env.tabs.get(2), { url: 'https://publisher.test/actual', title: 'Actual publisher article', status: 'loading' });
  env.chrome.tabs.onUpdated.emit(2, { status: 'loading', url: env.tabs.get(2).url }, clone(env.tabs.get(2)));
  env.tabs.get(2).status = 'complete'; env.chrome.tabs.onUpdated.emit(2, { status: 'complete' }, clone(env.tabs.get(2))); await drain();
  assert.equal(env.session['preview.10'].source.url, 'https://source.test/paper');
  assert.equal(env.session['preview.10'].target.title, 'Actual publisher article');
  assert.deepEqual(env.local, {});
});

test('new-tab creation before the click permission check resolves still binds only that trusted intent', async () => {
  const env = await enabledEnvironment();
  let release;
  env.chrome.permissions.contains = () => new Promise(resolve => { release = resolve; });
  const click = env.click(1, 'https://doi.org/10.1234/example', true, undefined, true); await drain();
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'loading' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2)));
  env.chrome.permissions.contains = async () => true; release(true); await click;
  Object.assign(env.tabs.get(2), { url: 'https://publisher.test/actual', title: 'Redirected article', status: 'complete' });
  env.activate(2); env.chrome.tabs.onUpdated.emit(2, { url: env.tabs.get(2).url, status: 'complete' }, clone(env.tabs.get(2))); await drain();
  assert.equal(env.session['preview.10'].source.url, 'https://source.test/paper');
});

test('URL-less opener tabs without explicit new-tab intent or with expired intent get no source', async () => {
  for (const scenario of ['no-intent', 'expired', 'no-opener']) {
    const env = await enabledEnvironment(); await env.click(1, 'https://doi.org/10.1234/example', true, undefined, scenario !== 'no-intent');
    const realNow = Date.now;
    try {
      if (scenario === 'expired') Date.now = () => realNow() + 2001;
      env.tabs.set(2, { id: 2, windowId: 10, ...(scenario !== 'no-opener' ? { openerTabId: 1 } : {}), active: false, status: 'loading' });
      env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2)));
      Object.assign(env.tabs.get(2), { url: 'https://publisher.test/actual', title: 'Article', status: 'complete' });
      env.activate(2); env.chrome.tabs.onUpdated.emit(2, { url: env.tabs.get(2).url, status: 'complete' }, clone(env.tabs.get(2))); await drain();
      assert.equal(env.session['preview.10'].source, null, scenario);
    } finally { Date.now = realNow; }
  }
});

test('explicit new-tab intent cannot bind a known unrelated destination or a second blank tab', async () => {
  const unrelated = await enabledEnvironment(); await unrelated.click(1, 'https://doi.org/10.1234/example', true, undefined, true);
  unrelated.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://unrelated.test/typed', title: 'Unrelated' });
  unrelated.chrome.tabs.onCreated.emit(clone(unrelated.tabs.get(2))); unrelated.activate(2); await drain();
  assert.equal(unrelated.session['preview.10'].source, null);
  const repeated = await enabledEnvironment(); await repeated.click(1, 'https://doi.org/10.1234/example', true, undefined, true);
  for (const id of [2, 3]) { repeated.tabs.set(id, { id, windowId: 10, openerTabId: 1, active: false, status: 'loading' }); repeated.chrome.tabs.onCreated.emit(clone(repeated.tabs.get(id))); }
  Object.assign(repeated.tabs.get(3), { url: 'https://other.test/later', title: 'Second tab', status: 'complete' });
  repeated.activate(3); repeated.chrome.tabs.onUpdated.emit(3, { url: repeated.tabs.get(3).url, status: 'complete' }, clone(repeated.tabs.get(3))); await drain();
  assert.equal(repeated.session['preview.10'].source, null);
});

test('overlay handoff preserves existing citation lineage but reads nothing until a new panel connects', async () => {
  const env = environment(); env.grant(); const oldPanel = env.connect(); await drain();
  await env.click(1, 'https://doi.org/10.1234/example', true, undefined, true);
  const captures = env.captures().length;
  oldPanel.onDisconnect.emit(); await drain();
  assert.equal(await env.controller.getPreview(10), null);
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'loading' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2);
  Object.assign(env.tabs.get(2), { url: 'https://publisher.test/actual', title: 'New overlay paper', status: 'complete' });
  env.chrome.tabs.onUpdated.emit(2, { url: env.tabs.get(2).url, status: 'complete' }, clone(env.tabs.get(2))); await drain();
  assert.equal(env.captures().length, captures); assert.equal(env.session['preview.10'], undefined);
  env.connect(); await drain();
  assert.equal(env.session['preview.10'].source.url, 'https://source.test/paper');
  assert.equal(env.session['preview.10'].target.title, 'New overlay paper');
});

test('explicit overlay close clears lineage immediately instead of using handoff grace', async () => {
  const env = await enabledEnvironment(); await env.click(1, 'https://doi.org/10.1234/example', true, undefined, true);
  await env.controller.closeWindow(10);
  assert.equal(await env.controller.getPreview(10), null);
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://doi.org/10.1234/example', title: 'Later paper' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2); await drain();
  env.connect(); await drain();
  assert.equal(env.session['preview.10'].source, null);
});

test('an abandoned overlay handoff expires without reading new pages or retaining citation lineage', async () => {
  const env = environment(); env.grant(); const port = env.connect(); await drain();
  await env.click(1, 'https://target.test/article', true, undefined, true);
  const captures = env.captures().length; port.onDisconnect.emit(); await drain();
  await new Promise(resolve => setTimeout(resolve, 2100));
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: 'https://target.test/article', title: 'Later article' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2); await drain();
  assert.equal(env.captures().length, captures);
  env.connect(); await drain();
  assert.equal(env.session['preview.10'].source, null);
});

test('a bound target survives a slow overlay load without background reads, while explicit close cancels it', async () => {
  for (const explicitlyClose of [false, true]) {
    const env = environment(); env.grant(); const port = env.connect(); await drain();
    await env.click(1, 'https://doi.org/10.1234/slow', true, undefined, true);
    port.onDisconnect.emit(); await drain();
    env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'loading' });
    env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2);
    Object.assign(env.tabs.get(2), { url: 'https://publisher.test/slow', title: 'Slow article' });
    env.chrome.tabs.onUpdated.emit(2, { status: 'loading', url: env.tabs.get(2).url }, clone(env.tabs.get(2))); await drain();
    const captures = env.captures().length;
    if (explicitlyClose) await env.controller.closeWindow(10);
    await new Promise(resolve => setTimeout(resolve, 2100));
    env.tabs.get(2).status = 'complete'; env.chrome.tabs.onUpdated.emit(2, { status: 'complete' }, clone(env.tabs.get(2))); await drain();
    assert.equal(env.captures().length, captures);
    env.connect(); await drain();
    assert.equal(env.session['preview.10'].source?.url || null, explicitlyClose ? null : 'https://source.test/paper');
  }
});


test('ports from inside a tab are never accepted as the panel', async () => {
  const env = environment(); env.grant();
  const framed = { id: 'extension-id', tab: { id: 1, windowId: 10 }, frameId: 3 };
  env.connect(10, framed); env.connect(10, { ...framed, frameId: 0 }); await drain();
  assert.equal(env.captures().length, 0); assert.deepEqual(env.session, {});
});

async function lookupEnvironment() {
  const env = await enabledEnvironment();
  const lookupTitle = 'Agent–human interactions: during search';
  const lookupURL = `https://scholar.google.com/scholar_lookup?title=${encodeURIComponent(lookupTitle)}`;
  await env.controller.click({ sourceUrl: 'https://source.test/paper', source: { url: 'https://source.test/paper', title: 'Actual source paper', quote: 'The source claim links evidence to this paper [1].' }, targets: [lookupURL], target: { citationLabel: 'Azzopardi et al. (2018)' }, armed: true }, { tab: clone(env.tabs.get(1)), url: 'https://source.test/paper' });
  env.tabs.set(2, { id: 2, windowId: 10, openerTabId: 1, active: false, status: 'complete', url: lookupURL, title: 'Google Scholar' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2))); env.activate(2); await drain();
  return { ...env, lookupURL, lookupTitle };
}
async function clickLookupResult(env, title) {
  await env.controller.click({ sourceUrl: env.tabs.get(2).url, lookupResultTitle: title, targets: ['https://publisher.test/paper'], newTab: true, armed: true }, { tab: clone(env.tabs.get(2)), url: env.tabs.get(2).url });
  env.tabs.set(3, { id: 3, windowId: 10, openerTabId: 2, active: false, status: 'complete', url: 'https://publisher.test/paper', title: 'Actual publisher paper' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(3))); env.activate(3); await drain();
  return env.session['preview.10'];
}

test('Scholar lookup stays a search page while exact normalized result title carries original citation onward', async () => {
  const env = await lookupEnvironment();
  assert.equal(env.session['preview.10'].target.title, 'Google Scholar');
  assert.equal(env.session['preview.10'].target.citationLabel, undefined);
  assert.equal(env.session['preview.10'].source, null); assert.equal(env.session['preview.10'].quote, '');
  const preview = await clickLookupResult(env, 'AGENT-human interactions during search');
  assert.equal(preview.source.url, 'https://source.test/paper'); assert.match(preview.quote, /source claim/);
  assert.equal(preview.target.citationLabel, 'Azzopardi et al. (2018)'); assert.deepEqual(env.local, {});
});

test('Scholar context rejects other result titles, changed searches, expiry, and explicit panel close', async () => {
  for (const scenario of ['other-title', 'changed-search', 'expired', 'closed']) {
    const env = await lookupEnvironment();
    if (scenario === 'changed-search') {
      env.tabs.get(2).url = 'https://scholar.google.com/scholar?q=other';
      env.chrome.tabs.onUpdated.emit(2, { url: env.tabs.get(2).url }, clone(env.tabs.get(2))); await drain();
    }
    if (scenario === 'closed') { await env.controller.closeWindow(10); env.connect(); await drain(); }
    const realNow = Date.now;
    try {
      if (scenario === 'expired') { const instant = realNow(); Date.now = () => instant + 120001; }
      const preview = await clickLookupResult(env, scenario === 'other-title' ? `${env.lookupTitle} and additional results` : env.lookupTitle);
      assert.equal(preview.source, null, scenario); assert.equal(preview.quote, '', scenario); assert.equal(preview.target.citationLabel, undefined, scenario);
    } finally { Date.now = realNow; }
  }
});

test('a lookup redirected to a general Scholar search fails closed without inherited authors or context', async () => {
  const env = await enabledEnvironment(), lookup = 'https://scholar.google.com/scholar_lookup?title=Original+title';
  await env.click(1, lookup);
  Object.assign(env.tabs.get(1), { url: lookup, status: 'loading' }); env.chrome.tabs.onUpdated.emit(1, { status: 'loading', url: lookup }, clone(env.tabs.get(1)));
  Object.assign(env.tabs.get(1), { url: 'https://scholar.google.com/scholar?q=Original+title', title: 'Google Scholar' }); env.chrome.tabs.onUpdated.emit(1, { url: env.tabs.get(1).url }, clone(env.tabs.get(1)));
  env.tabs.get(1).status = 'complete'; env.chrome.tabs.onUpdated.emit(1, { status: 'complete' }, clone(env.tabs.get(1))); await drain();
  assert.equal(env.session['preview.10'].source, null); assert.equal(env.session['preview.10'].target.citationLabel, undefined);
});

test('a stale Scholar document cannot continue after its sender tab moved elsewhere', async () => {
  const env = await lookupEnvironment();
  env.tabs.get(2).url = 'https://scholar.google.com/scholar?q=unrelated';
  await env.controller.click({ sourceUrl: env.lookupURL, lookupResultTitle: env.lookupTitle, targets: ['https://publisher.test/paper'], armed: true }, { tab: clone(env.tabs.get(2)), url: env.lookupURL });
  env.tabs.set(3, { id: 3, windowId: 10, openerTabId: 2, active: false, status: 'complete', url: 'https://publisher.test/paper', title: 'Actual publisher paper' });
  env.chrome.tabs.onCreated.emit(clone(env.tabs.get(3))); env.activate(3); await drain();
  assert.equal(env.session['preview.10'].source, null); assert.equal(env.session['preview.10'].target.citationLabel, undefined);
});

test('PDF follow uses unified local capture only with a visible panel and preserves citation context without a PDF DOM observer', async () => {
  const reads=[];
  const env=environment({captureTabContext:async tab=>{reads.push(tab.url);return {mode:'page',target:{url:tab.url,title:tab.url.endsWith('.pdf')?'Actual PDF title':'Actual source title',keywords:['serendipity']},source:null,quote:'',warnings:[],...(tab.url.endsWith('.pdf')?{pdf:{textAvailable:true}}:{})};}});
  env.grant();env.chrome.tabs.onUpdated.emit(1,{status:'complete'},clone(env.tabs.get(1)));await drain();assert.equal(reads.length,0);
  const port=env.connect();await drain();
  await env.click(1,'https://target.test/paper.pdf',true,'Serendipity strategies explain this citation.');
  env.tabs.set(2,{id:2,windowId:10,openerTabId:1,active:false,status:'complete',url:'https://target.test/paper.pdf',title:'Filename.pdf'});env.chrome.tabs.onCreated.emit(clone(env.tabs.get(2)));env.activate(2);await drain();
  assert.equal(env.session['preview.10'].target.title,'Actual PDF title');assert.equal(env.session['preview.10'].quote,'Serendipity strategies explain this citation.');assert.deepEqual(env.session['preview.10'].target.keywords,['serendipity']);assert.equal(env.injections.some(item=>item.tabId===2),false);assert.deepEqual(env.local,{});
  port.onDisconnect.emit();await drain();const before=reads.length;env.chrome.tabs.onUpdated.emit(2,{status:'complete'},clone(env.tabs.get(2)));await drain();assert.equal(reads.length,before);assert.equal(env.session['preview.10'],undefined);
});

test('manual refresh rereads the active paper while auto-detect is off without enabling it or saving', async () => {
  const env=environment({savedPreference:false});env.grant();env.connect();await drain();
  const result=await env.controller.refreshCurrent(10);
  assert.equal(result?.target?.title,'Actual source paper');
  assert.equal((await env.controller.status()).enabled,false);
  assert.equal(env.captures().length,1);
  assert.deepEqual(env.local,{[FOLLOW_PREFERENCE_KEY]:false});
  env.tabs.get(1).title='Corrected page metadata';
  const refreshed=await env.controller.refreshCurrent(10);
  assert.equal(refreshed.target.title,'Corrected page metadata');
  assert.equal(env.captures().length,2);
});

test('manual refresh retains a citation trigger when rereading the same page', async () => {
  const env=await enabledEnvironment();
  env.session['preview.10']={...env.session['preview.10'],quote:'A remembered trigger',source:{url:'https://earlier.test/paper',title:'Earlier paper',quote:'A remembered trigger'}};
  env.tabs.get(1).title='Updated article title';
  const refreshed=await env.controller.refreshCurrent(10);
  assert.equal(refreshed?.target.title,'Updated article title');
  assert.equal(refreshed?.quote,'A remembered trigger');
  assert.equal(refreshed?.source.url,'https://earlier.test/paper');
});
