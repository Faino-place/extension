import test from 'node:test';
import assert from 'node:assert/strict';
import {createContinuationController, restoreSavedPosition, timedURL} from '../src/lib/v2/continuation.js';
import vm from 'node:vm';

const clone = value => value === undefined ? value : structuredClone(value);
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise, resolve}; };
const common = {libraryId: 'L', revision: 1, createdAt: '2026-10-18T09:00:00.000Z', recordOrigin: 'user_confirmed'};
function fixture() {
  return {id: 'L', generation: 'G', revision: 1, schemaVersion: 2,
    projects: [{...common, id: 'P', name: 'Explore', context: {goal: '', question: ''}}],
    resources: ['A', 'B', 'C'].map(id => ({...common, id: `R${id}`, kind: 'webpage', metadata: {}})),
    sources: ['A', 'B', 'C'].map(id => ({...common, id: `S${id}`, resourceId: `R${id}`, url: `https://example.test/${id.toLowerCase()}`, format: 'html'})),
    entries: ['A', 'B', 'C'].map(id => ({...common, id, projectId: 'P', resourceId: `R${id}`, sourceId: `S${id}`, captureIds: [], shortTitle: id, context: null, reason: '', questionState: 'open', followUpState: id === 'B' ? 'later' : 'none', topicIds: [], excerpts: []})),
    captures: [], anchors: [], relations: [], topics: [], commits: []};
}
function environment() {
  let library = fixture(), nextTabId = 100, failOpen = false, failCommit = false, failWorkWrite = false, granted = true;
  let beforeCreate = async () => {}, beforeCommit = async () => {}, beforeRead = async () => {};
  const session = {'draft.10': {originEntryId: 'A', projectId: 'P', source: 'original', input: 'unfinished'}}, tabs = new Map(), opened = [], resumed = [], focuses = [], locatorCalls = [];
  const chrome = {
    storage: {session: {
      async get(key) { return key === null ? clone(session) : {[key]: clone(session[key])}; },
      async set(values) { if (failWorkWrite && Object.keys(values).some(key => key.startsWith('wend.work.'))) throw Object.assign(new Error('session full'), {code: 'SESSION_FULL'}); Object.assign(session, clone(values)); },
      async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete session[key]; },
    }},
    permissions: {async contains() { return granted; }, async request() { throw new Error('Controller must not request permission'); }},
    tabs: {
      async query() { return [...tabs.values()].map(tab => granted ? clone(tab) : {id: tab.id, windowId: tab.windowId}); },
      async get(tabId) { if (!tabs.has(tabId)) throw new Error('No tab'); const tab = clone(tabs.get(tabId)); if (!granted) delete tab.url; return tab; },
      async create(input) { await beforeCreate(input); if (failOpen) throw Object.assign(new Error('open blocked'), {code: 'OPEN_BLOCKED'}); const tab = {id: nextTabId++, windowId: input.windowId, url: input.url, active: input.active}; tabs.set(tab.id, tab); opened.push(clone(tab)); return clone(tab); },
      async update(tabId, input) { if (failOpen) throw new Error('activation blocked'); if (!tabs.has(tabId)) throw new Error('No tab'); Object.assign(tabs.get(tabId), input); return clone(tabs.get(tabId)); },
    },
    windows: {async update(windowId, input) { focuses.push({windowId, ...input}); return {id: windowId, ...input}; }},
    scripting: {async executeScript(input) { locatorCalls.push(input); return [{result: {status: 'matched'}}]; }},
  };
  const options = {
    async readLibrary() { await beforeRead(); return clone(library); },
    async resumeEntry(request) {
      await beforeCommit(request); resumed.push(clone(request));
      if (failCommit) throw Object.assign(new Error('commit unavailable'), {code: 'COMMIT_FAILED'});
      assert.equal(request.generation, library.generation);
      const entry = library.entries.find(item => item.id === request.entryId);
      if (!entry || entry.revision !== request.expectedRevision || entry.followUpState !== 'later') throw Object.assign(new Error('target changed'), {code: 'STALE_TARGET'});
      entry.followUpState = 'resumed'; entry.revision = ++library.revision;
      return {library: clone(library), receipt: {operationId: request.operationId}};
    },
  };
  return {chrome, options, session, tabs, opened, resumed, focuses, locatorCalls, get library() { return library; }, set library(value) { library = value; },
    controller: createContinuationController(chrome, options),
    set failOpen(value) { failOpen = value; }, set failCommit(value) { failCommit = value; }, set failWorkWrite(value) { failWorkWrite = value; },
    set granted(value) { granted = value; }, set beforeCreate(value) { beforeCreate = value; }, set beforeCommit(value) { beforeCommit = value; }, set beforeRead(value) { beforeRead = value; }};
}

async function starting(env) { await env.controller.afterSave({windowId: 10, entryId: 'A', deferred: false}); }

test('viewing a saved card does not move continuation; a deferred save preserves its origin and unfinished drafts', async () => {
  const env = environment(); await starting(env);
  await env.controller.select({windowId: 10, entryId: 'C'});
  assert.equal((await env.controller.get(10)).continuationEntryId, 'A');
  await env.controller.afterSave({windowId: 10, entryId: 'B', deferred: true});
  const state = await env.controller.get(10);
  assert.equal(state.selectedEntryId, 'B'); assert.equal(state.continuationEntryId, 'A');
  assert.deepEqual(env.session['draft.10'], {originEntryId: 'A', projectId: 'P', source: 'original', input: 'unfinished'});
  assert.equal(env.resumed.length, 0);
});

test('continue opens the saved source, then resumes later and moves both pointers without claiming reading', async () => {
  const env = environment(); await starting(env);
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10, requestId: 'continue-B'});
  assert.equal(result.ok, true); assert.equal(result.browser.status, 'opened'); assert.equal(result.commit.status, 'succeeded'); assert.equal(result.locator.status, 'not_requested');
  assert.equal(env.opened[0].url, 'https://example.test/b'); assert.equal(env.library.entries[1].followUpState, 'resumed');
  assert.equal(env.resumed[0].expectedRevision, 1); assert.equal(env.resumed[0].generation, 'G');
  const state = await env.controller.get(10);
  assert.equal(state.selectedEntryId, 'B'); assert.equal(state.continuationEntryId, 'B'); assert.equal(state.tabBindings[0].tabId, 100);
  assert.equal(env.library.captures.length, 0); assert.deepEqual(env.session['draft.10'].originEntryId, 'A');
});

test('continue reuses a verified accessible source tab in another window and focuses its window', async () => {
  const env = environment(); env.tabs.set(7, {id: 7, windowId: 20, active: false, url: 'https://example.test/b'});
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.browser.status, 'reused'); assert.equal(result.browser.tabId, 7); assert.equal(env.tabs.get(7).active, true);
  assert.deepEqual(env.focuses, [{windowId: 20, focused: true}]); assert.equal(env.opened.length, 0);
});

test('browser failure leaves formal state and continuation unchanged', async () => {
  const env = environment(); await starting(env); env.failOpen = true;
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, false); assert.equal(result.browser.status, 'failed'); assert.equal(result.commit.status, 'not_attempted');
  assert.equal(env.library.entries[1].followUpState, 'later'); assert.equal((await env.controller.get(10)).continuationEntryId, 'A');
});

test('commit failure retains actual opened binding and the identical retry reuses it and its operation ID', async () => {
  const env = environment(); await starting(env); env.failCommit = true;
  const first = await env.controller.continueFrom({entryId: 'B', windowId: 10, requestId: 'stable-retry'});
  assert.equal(first.ok, false); assert.equal(first.browser.status, 'opened'); assert.equal(first.commit.status, 'failed');
  assert.equal((await env.controller.get(10)).continuationEntryId, 'A'); assert.equal(env.session['wend.work.10'].tabBindings[0].tabId, 100);
  env.failCommit = false;
  const second = await env.controller.continueFrom({entryId: 'B', windowId: 10, requestId: 'stable-retry'});
  assert.equal(second.ok, true); assert.equal(second.browser.status, 'reused'); assert.equal(env.opened.length, 1);
  assert.equal(env.resumed[0].operationId, env.resumed[1].operationId);
});

test('restarting the controller in the same browser session retains recoverable bindings', async () => {
  const env = environment(); env.failCommit = true;
  await env.controller.continueFrom({entryId: 'B', windowId: 10, requestId: 'retry-worker'});
  env.failCommit = false;
  const controller = createContinuationController(env.chrome, env.options);
  const result = await controller.continueFrom({entryId: 'B', windowId: 10, requestId: 'retry-worker'});
  assert.equal(result.browser.status, 'reused'); assert.equal(env.opened.length, 1);
});

test('inaccessible URL metadata opens source without claiming the existing tab is closed or requesting permissions', async () => {
  const env = environment(); env.tabs.set(7, {id: 7, windowId: 20, url: 'https://example.test/b'}); env.granted = false;
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, true); assert.equal(result.browser.status, 'opened'); assert.equal(result.browser.verification, 'unavailable'); assert.equal(env.tabs.size, 2);
});

test('query parameters and application hash routes prevent false tab reuse', async () => {
  for (const [saved, actual] of [
    ['https://example.test/b?id=1', 'https://example.test/b?id=2'],
    ['https://example.test/b#/first', 'https://example.test/b#/second'],
    ['https://example.test/b#one', 'https://example.test/b#two'],
  ]) {
    const env = environment(); env.library.sources[1].url = saved; env.tabs.set(7, {id: 7, windowId: 10, url: actual});
    const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
    assert.equal(result.browser.status, 'opened'); assert.equal(env.opened[0].url, saved);
  }
});

test('recognized PDF page and pure text locators allow the same source tab to be reused', async () => {
  for (const [format, saved, actual] of [
    ['pdf', 'https://example.test/paper.pdf#page=3', 'https://example.test/paper.pdf#page=8'],
    ['html', 'https://example.test/b', 'https://example.test/b#:~:text=Saved'],
  ]) {
    const env = environment(); Object.assign(env.library.sources[1], {url: saved, format}); env.tabs.set(7, {id: 7, windowId: 10, url: actual});
    const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
    assert.equal(result.browser.status, 'reused');
  }
});

test('a bibliographic-only entry explains why it cannot open and never substitutes DOI', async () => {
  const env = environment(); await starting(env); env.library.entries[1].sourceId = null;
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, false); assert.equal(result.errorCode, 'NO_SOURCE'); assert.match(result.message, /地址|source|address/i);
  assert.equal(env.opened.length, 0); assert.equal(env.resumed.length, 0); assert.equal((await env.controller.get(10)).continuationEntryId, 'A');
});

test('a binding navigated to another source is never blindly activated', async () => {
  const env = environment(); await env.controller.continueFrom({entryId: 'B', windowId: 10});
  env.tabs.get(100).url = 'https://unrelated.test/';
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.browser.status, 'opened'); assert.equal(env.opened.length, 2);
});

test('a later action supersedes an earlier open result and prevents its commit or pointer update', async () => {
  const env = environment(); await starting(env); const gate = deferred();
  env.beforeCreate = async input => { if (input.url.endsWith('/b')) await gate.promise; };
  const first = env.controller.continueFrom({entryId: 'B', windowId: 10});
  while (env.session['wend.work.10']?.resumeAction?.entryId !== 'B') await new Promise(resolve => setImmediate(resolve));
  const second = await env.controller.continueFrom({entryId: 'C', windowId: 10}); gate.resolve(); const stale = await first;
  assert.equal(second.ok, true); assert.equal(stale.status, 'superseded'); assert.equal(env.resumed.length, 0);
  assert.equal((await env.controller.get(10)).continuationEntryId, 'C'); assert.equal(env.library.entries[1].followUpState, 'later');
});

test('generation changes during browser open prevent stale commits and work pointers', async () => {
  const env = environment(); await starting(env); env.beforeCreate = async () => { env.library.generation = 'restored'; };
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, false); assert.equal(result.errorCode, 'STALE_LIBRARY'); assert.equal(env.resumed.length, 0);
  assert.notEqual((await env.controller.get(10)).continuationEntryId, 'B');
});

test('target edits during opening reject the old request but unrelated edits do not', async () => {
  const target = environment(); await starting(target); target.beforeCreate = async () => { target.library.entries[1].reason = 'edited'; target.library.entries[1].revision = ++target.library.revision; };
  const failed = await target.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(failed.ok, false); assert.equal(failed.errorCode, 'STALE_TARGET'); assert.equal(target.resumed.length, 0); assert.equal((await target.controller.get(10)).continuationEntryId, 'A');
  const other = environment(); other.beforeCreate = async () => { other.library.entries[0].revision = ++other.library.revision; };
  assert.equal((await other.controller.continueFrom({entryId: 'B', windowId: 10})).ok, true);
});

test('deleted formal targets and expired browser-session bindings are invalidated', async () => {
  const env = environment(); await env.controller.continueFrom({entryId: 'B', windowId: 10});
  env.session['wend.work.10'].browserSessionId = 'previous-browser';
  env.session['wend.work.10'].tabBindings[0].browserSessionId = 'previous-browser';
  const expired = await env.controller.get(10); assert.equal(expired.tabBindings.length, 0); assert.equal(expired.resumeAction, null);
  env.library.entries = env.library.entries.filter(entry => entry.id !== 'B'); await env.controller.invalidate();
  const state = await env.controller.get(10); assert.equal(state.selectedEntryId, null); assert.equal(state.continuationEntryId, null); assert.equal(state.tabBindings.length, 0);
});

test('source ownership is checked before browser navigation', async () => {
  const env = environment(); env.library.sources[1].resourceId = 'RC';
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, false); assert.equal(result.errorCode, 'INVALID_SOURCE'); assert.equal(env.opened.length, 0);
});

test('position restoration is separate from formal resume and never overwrites historical anchor matches', async () => {
  const env = environment(); const anchor = {...common, id: 'AB', sourceId: 'SB', captureId: null, selector: {type: 'text_quote', exact: 'Saved words', prefix: '', suffix: ''}, fallbackSelectors: [], match: {state: 'unverified', method: null, checkedAt: null}};
  env.library.anchors.push(anchor); env.library.entries[1].excerpts.push({text: 'Saved words', role: 'resource', anchorId: 'AB', origin: {kind: 'user', actorId: 'U'}});
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, true); assert.equal(result.locator.status, 'matched'); assert.equal(env.locatorCalls[0].target.tabId, 100);
  assert.deepEqual(env.library.anchors[0].match, {state: 'unverified', method: null, checkedAt: null}); assert.equal(env.library.captures.length, 0);
});

test('a post-commit target change blocks work pointers even when formal resume succeeded', async () => {
  const env = environment(); await starting(env); let changed = false;
  env.beforeRead = async () => { if (!changed && env.library.entries[1].followUpState === 'resumed') { changed = true; env.library.entries[1].revision = ++env.library.revision; env.library.entries[1].reason = 'newer edit'; } };
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, false); assert.equal(result.commit.status, 'succeeded'); assert.equal(result.errorCode, 'STALE_TARGET'); assert.equal((await env.controller.get(10)).continuationEntryId, 'A');
});


test('repeated clicks on one pending target share one browser action and one formal resume', async () => {
  const env = environment(); const gate = deferred(); env.beforeCreate = () => gate.promise;
  const first = env.controller.continueFrom({entryId: 'B', windowId: 10});
  const second = env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(first, second); gate.resolve();
  await first; assert.equal(env.opened.length, 1); assert.equal(env.resumed.length, 1);
});

test('a save supersedes an old pending attempt and a new explicit continue can start immediately', async () => {
  const env = environment(); const gate = deferred(); let blocked = true;
  env.beforeCreate = async () => { if (blocked) { blocked = false; await gate.promise; } };
  const first = env.controller.continueFrom({entryId: 'B', windowId: 10});
  while (env.session['wend.work.10']?.resumeAction?.entryId !== 'B') await new Promise(resolve => setImmediate(resolve));
  await env.controller.afterSave({windowId: 10, entryId: 'A'});
  const second = env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.notEqual(first, second); gate.resolve();
  const [oldResult, newResult] = await Promise.all([first, second]);
  assert.equal(oldResult.status, 'superseded'); assert.equal(newResult.ok, true); assert.equal(env.resumed.length, 1);
});

test('formal success remains visible when temporary pointer storage fails and retry repairs pointers', async () => {
  const env = environment(); await starting(env);
  env.beforeCommit = async () => { env.failWorkWrite = true; };
  const first = await env.controller.continueFrom({entryId: 'B', windowId: 10, requestId: 'pointer-recovery'});
  assert.equal(first.ok, false); assert.equal(first.commit.status, 'succeeded'); assert.equal(first.browser.status, 'opened'); assert.equal(env.library.entries[1].followUpState, 'resumed');
  env.failWorkWrite = false; env.beforeCommit = async () => {};
  const second = await env.controller.continueFrom({entryId: 'B', windowId: 10, requestId: 'pointer-recovery'});
  assert.equal(second.ok, true); assert.equal((await env.controller.get(10)).continuationEntryId, 'B'); assert.equal(env.opened.length, 1); assert.equal(env.resumed.length, 1);
});

test('recognized source position is requested on a reused PDF without claiming a verified locator match', async () => {
  const env = environment(); Object.assign(env.library.sources[1], {url: 'https://example.test/paper.pdf#page=3', format: 'pdf'});
  env.tabs.set(7, {id: 7, windowId: 10, url: 'https://example.test/paper.pdf#page=8'});
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.browser.status, 'reused'); assert.equal(env.tabs.get(7).url, 'https://example.test/paper.pdf#page=3'); assert.equal(result.locator.status, 'browser_requested');
});

test('position restoration failure does not roll back an already successful browser action and formal resume', async () => {
  const env = environment(); env.library.anchors.push({...common, id: 'AB', sourceId: 'SB', selector: {type: 'fragment', value: '#section'}});
  env.library.entries[1].excerpts.push({role: 'resource', anchorId: 'AB', text: 'saved'});
  env.chrome.scripting.executeScript = async () => { throw new Error('page inaccessible'); };
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, true); assert.equal(result.locator.status, 'unavailable'); assert.equal(env.library.entries[1].followUpState, 'resumed'); assert.equal((await env.controller.get(10)).continuationEntryId, 'B');
});

test('temporary pointers stay within one project while bindings can retain entries in other projects', async () => {
  const env = environment(); await starting(env); env.library.projects.push({...common, id: 'P2', name: 'Other'}); env.library.entries[2].projectId = 'P2';
  const state = await env.controller.select({windowId: 10, entryId: 'C'});
  assert.equal(state.projectId, 'P2'); assert.equal(state.selectedEntryId, 'C'); assert.equal(state.continuationEntryId, null);
  assert.equal(env.session['draft.10'].projectId, 'P'); assert.equal(env.session['draft.10'].originEntryId, 'A');
});

function relocateInPage(selector, document, path = 'https://example.test/b') {
  return vm.runInNewContext(`(${restoreSavedPosition.toString()})(${JSON.stringify({url: 'https://example.test/b', format: 'html', selector})})`,
    {document, location: {href: path}, URL, NodeFilter: {SHOW_TEXT: 4, FILTER_REJECT: 2, FILTER_ACCEPT: 1}, Node: {ELEMENT_NODE: 1}, Element: class Element {}});
}

test('the actual relocation function refuses a different application route and reports missing fragments', () => {
  let moved = false;
  const document = {getElementById() { return {scrollIntoView() { moved = true; }}; }, getElementsByName() { return []; }};
  assert.equal(relocateInPage({type: 'fragment', value: '#section'}, document, 'https://example.test/b#/other').status, 'unavailable'); assert.equal(moved, false);
  assert.equal(relocateInPage({type: 'fragment', value: '#section'}, document).status, 'matched'); assert.equal(moved, true);
  assert.equal(relocateInPage({type: 'fragment', value: '#section'}, {getElementById() { return null; }, getElementsByName() { return []; }}).status, 'missing');
});

test('the actual quote relocation reports ambiguity and uses saved prefix to locate one occurrence', () => {
  let moved = false;
  const element = {nodeType: 1, scrollIntoView() { moved = true; }};
  const nodes = [{textContent: 'first same words and second ', parentElement: element}, {textContent: 'same words', parentElement: element}];
  const document = {body: {}, createTreeWalker() { let index = 0; return {nextNode() { return nodes[index++] || null; }}; }, createRange() { return {commonAncestorContainer: element, setStart() {}, setEnd() {}}; }};
  assert.equal(relocateInPage({type: 'text_quote', exact: 'same words', prefix: '', suffix: ''}, document).status, 'ambiguous'); assert.equal(moved, false);
  assert.equal(relocateInPage({type: 'text_quote', exact: 'same words', prefix: 'second ', suffix: ''}, document).status, 'matched'); assert.equal(moved, true);
});

test('a video address carries a saved start time where the site reads one, and nothing elsewhere', () => {
  assert.equal(timedURL('https://www.youtube.com/watch?v=abc123&list=L', 75.9), 'https://www.youtube.com/watch?v=abc123&list=L&t=75s');
  assert.equal(timedURL('https://www.youtube.com/watch?v=abc123&t=10s', 42), 'https://www.youtube.com/watch?v=abc123&t=42s');
  assert.equal(timedURL('https://youtu.be/abc123', 3), 'https://youtu.be/abc123?t=3s');
  assert.equal(timedURL('https://www.bilibili.com/video/BV1xx411c7mD/', 61.2), 'https://www.bilibili.com/video/BV1xx411c7mD/?t=61');
  assert.equal(timedURL('https://vimeo.com/76979871', 30), 'https://vimeo.com/76979871#t=30s');
  assert.equal(timedURL('https://example.test/talk.webm', 12.4), 'https://example.test/talk.webm#t=12');
  assert.equal(timedURL('https://example.test/talk.webm#t=5', 12), 'https://example.test/talk.webm#t=12');
  assert.equal(timedURL('https://example.test/watch-page', 12), null, 'an ordinary page with a player opens its plain address');
  assert.equal(timedURL('https://www.youtube.com/feed/subscriptions', 12), null);
  assert.equal(timedURL('ftp://example.test/talk.webm', 12), null); assert.equal(timedURL('https://example.test/talk.webm', -1), null);
});

function captionStep(env, url) {
  env.library.sources[1].url = url;
  env.library.captures.push({...common, id: 'CB', sourceId: 'SB', content: {kind: 'captured_fragment', mediaType: 'application/json', body: {segments: [{startSeconds: 75.4, endSeconds: 78, text: 'spoken words'}]}}});
  env.library.anchors.push({...common, id: 'AB', sourceId: 'SB', captureId: 'CB', selector: {type: 'text_quote', exact: 'spoken words', prefix: '', suffix: ''}, fallbackSelectors: [{type: 'media_time', startSeconds: 75.4, endSeconds: 78}], match: {state: 'unverified', method: null, checkedAt: null}});
  env.library.entries[1].excerpts.push({text: 'spoken words', role: 'resource', anchorId: 'AB', origin: {kind: 'capture', captureId: 'CB'}});
}

test('continuing from a caption step opens the video at its saved time and seeks the player, not the quoted words', async () => {
  const env = environment(); captionStep(env, 'https://www.youtube.com/watch?v=abc123');
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, true); assert.equal(env.opened[0].url, 'https://www.youtube.com/watch?v=abc123&t=75s');
  assert.deepEqual(env.locatorCalls[0].args[0].selector, {type: 'media_time', startSeconds: 75.4, endSeconds: 78});
  assert.equal(result.locator.status, 'matched'); assert.ok((await env.controller.get(10)).tabBindings[0].verifiedAt, 'the timed tab is recognised as the source');
  assert.deepEqual(env.library.anchors[0].match, {state: 'unverified', method: null, checkedAt: null});
});

test('a caption step on an ordinary page opens the plain address and moves the player in the page', async () => {
  const env = environment(); captionStep(env, 'https://example.test/lecture');
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(env.opened[0].url, 'https://example.test/lecture'); assert.equal(env.locatorCalls[0].args[0].selector.type, 'media_time'); assert.equal(result.locator.status, 'matched');
});

test('the timed address falls back to the plain address when it cannot be opened', async () => {
  const env = environment(); captionStep(env, 'https://www.youtube.com/watch?v=abc123');
  env.beforeCreate = async input => { if (input.url.includes('t=')) throw new Error('blocked'); };
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.ok, true); assert.equal(env.opened[0].url, 'https://www.youtube.com/watch?v=abc123');
});

test('an open video tab at another time is reused; without page access it is sent to the saved time by address', async () => {
  const env = environment(); captionStep(env, 'https://www.youtube.com/watch?v=abc123');
  env.tabs.set(7, {id: 7, windowId: 10, url: 'https://www.youtube.com/watch?v=abc123&t=300s'});
  env.chrome.permissions.contains = async request => !request.origins;
  const result = await env.controller.continueFrom({entryId: 'B', windowId: 10});
  assert.equal(result.browser.status, 'reused'); assert.equal(env.opened.length, 0);
  assert.equal(env.tabs.get(7).url, 'https://www.youtube.com/watch?v=abc123&t=75s'); assert.equal(result.locator.status, 'browser_requested');
});

test('the actual media relocation seeks the main player and accepts a start time in the address', () => {
  const player = {tagName: 'VIDEO', duration: 600, currentTime: 0, getBoundingClientRect: () => ({width: 1280, height: 720})};
  const preview = {tagName: 'VIDEO', duration: 30, currentTime: 0, getBoundingClientRect: () => ({width: 160, height: 90})};
  const run = (nodes, href, url = href) => vm.runInNewContext(`(${restoreSavedPosition.toString()})(${JSON.stringify({url, format: 'html', selector: {type: 'media_time', startSeconds: 75.4, endSeconds: 78}})})`, {document: {querySelectorAll: () => nodes}, location: {href}, URL});
  assert.equal(run([player, preview], 'https://www.youtube.com/watch?v=abc123&t=75s', 'https://www.youtube.com/watch?v=abc123').status, 'matched'); assert.equal(player.currentTime, 75.4); assert.equal(preview.currentTime, 0);
  assert.equal(run([player, {...player}], 'https://example.test/b').status, 'ambiguous');
  assert.equal(run([], 'https://example.test/b').status, 'missing');
  assert.equal(run([{...player, duration: 20}], 'https://example.test/b').status, 'missing');
});
