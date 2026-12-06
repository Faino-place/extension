import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceNavigation} from '../src/lib/reference-navigation.js';

const clone = value => value === undefined ? value : structuredClone(value);
const bibliography = [{pageNumber: 8, text: 'References\nAzzopardi, L., Dubiel, M., Halvey, M., & Dalton, J. (2018). Conceptualizing agent-human interactions during the conversational search process. Proceedings of CHIIR.'}];
function setup({mode = 'native', permission = true, query = '', pdfURL = 'https://papers.test/paper.pdf', readPages, capture} = {}) {
  const tabs = new Map([[1, {id: 1, windowId: 10, active: true, url: mode === 'dom' ? 'https://papers.test/doi/epdf/example' : pdfURL}]]);
  const session = {}, writes = [], injected = [], requests = [], updates = [], closed = [], reloads = [];
  let next = 1, documentId = 'original-document';
  const activate = id => { for (const tab of tabs.values()) tab.active = tab.id === id; };
  const observed = {url: tabs.get(1).url, title: 'Source article', query, mode, pdfURLs: [pdfURL], pages: [], position: {windowX: 0, windowY: 17, containerTop: 1250, containerLeft: 2}};
  const api = {
    storage: {session: {async get(key) { return {[key]: clone(session[key])}; }, async set(value) { writes.push(clone(value)); Object.assign(session, clone(value)); }, async remove(key) { delete session[key]; }}, local: {async set() { throw new Error('Must not save research data.'); }}},
    permissions: {async contains({origins}) { requests.push(origins[0]); return typeof permission === 'function' ? permission(origins[0]) : permission; }},
    tabs: {
      async query({windowId, active}) { return clone([...tabs.values()].filter(tab => tab.windowId === windowId && (!active || tab.active))); },
      async get(id) { if (!tabs.has(id)) throw new Error('Tab not found'); return clone(tabs.get(id)); },
      async create(value) { const tab = {id: ++next, ...value}; tabs.set(tab.id, tab); if (value.active) activate(tab.id); return clone(tab); },
      async update(id, value) { if (!tabs.has(id)) throw new Error('Tab not found'); updates.push({id, ...value}); Object.assign(tabs.get(id), value); if (value.active) activate(id); return clone(tabs.get(id)); },
      async remove(id) { closed.push(id); tabs.delete(id); }, async reload(id) { reloads.push(id); },
    },
    scripting: {async executeScript(input) {
      injected.push({name: input.func.name, target: clone(input.target), args: clone(input.args)});
      if (input.target.documentIds && input.target.documentIds[0] !== documentId) throw new Error('No document with this ID');
      if (input.func.name === 'inspectReferenceDocument') return [{documentId, frameId: 0, result: clone(observed)}];
      if (input.func.name === 'loadReferenceText') return [{result: {pages: clone(observed.pages), numPages: 9, scannedFrom: 1}}];
      if (input.func.name === 'moveReferenceDocument') return [{result: true}];
      return [{result: observed.url}];
    }},
  };
  let reads = 0;
  const controller = createReferenceNavigation(api, {readReferencePages: async url => { reads++; requests.push(url); return readPages ? readPages(url) : {pages: bibliography, numPages: 9, scannedFrom: 7}; }, captureTabContext: capture});
  return {api, controller, tabs, session, writes, injected, requests, updates, closed, reloads, observed, activate, get reads() { return reads; }, reloadOriginal() { documentId = 'new-document'; }};
}

test('native PDF with no available selection asks for citation text without downloading or saving', async () => {
  const e = setup(); const result = await e.controller.start({windowId: 10});
  assert.equal(result.status, 'needs-query'); assert.equal(e.reads, 0); assert.deepEqual(result.candidates, []);
  assert.equal(e.tabs.size, 1); assert.ok(e.writes.every(value => Object.keys(value)[0] === 'referenceNav.10'));
});

test('explicit citation matches actual bibliography and waits for an explicit jump', async () => {
  const e = setup({capture: async () => ({target: {title: 'Source article'}, quote: '', source: null})});
  const state = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  assert.equal(state.status, 'candidates'); assert.equal(state.candidates.length, 1); assert.equal(state.candidates[0].pageNumber, 8);
  assert.equal(state.sourceCapture.quote, ''); assert.equal(e.tabs.size, 1); assert.equal(e.updates.length, 0);
  assert.equal(state.numPages, 9); assert.equal((await e.controller.get(10)).query, 'Azzopardi et al. (2018)');
});

test('native reference navigation keeps original untouched, reuses and reloads its own reference tab, then returns', async () => {
  const e = setup(); const state = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  const first = await e.controller.jump({windowId: 10, candidateId: state.candidates[0].id});
  assert.equal(first.status, 'viewing'); assert.equal(e.tabs.get(first.referenceTabId).url, 'https://papers.test/paper.pdf#page=8');
  assert.equal(e.tabs.get(1).url, 'https://papers.test/paper.pdf'); assert.equal(e.tabs.size, 2);
  await e.controller.jump({windowId: 10, candidateId: state.candidates[0].id}); assert.equal(e.tabs.size, 2); assert.deepEqual(e.reloads, [first.referenceTabId]);
  const returned = await e.controller.back(10); assert.equal(returned.status, 'candidates'); assert.equal(e.tabs.get(1).active, true);
  assert.deepEqual(e.closed, [first.referenceTabId]); assert.ok(e.updates.filter(value => value.id === 1).every(value => !value.url));
});

test('DOM PDF viewer jumps and restores exact original offsets in the original document', async () => {
  const e = setup({mode: 'dom', query: 'Azzopardi et al. (2018)'}), state = await e.controller.start({windowId: 10});
  await e.controller.jump({windowId: 10, candidateId: state.candidates[0].id}); await e.controller.back(10);
  const moves = e.injected.filter(value => value.name === 'moveReferenceDocument');
  assert.deepEqual(moves[0].args, [{type: 'jump', pageNumber: 8}]);
  assert.deepEqual(moves[1].args, [{type: 'restore', position: {windowX: 0, windowY: 17, containerTop: 1250, containerLeft: 2}}]);
  assert.deepEqual(moves[1].target, {tabId: 1, documentIds: ['original-document']}); assert.equal(e.tabs.size, 1);
});

test('site permission refusal does not read or create temporary navigation state', async () => {
  const e = setup({permission: false}); await assert.rejects(e.controller.start({windowId: 10, query: '[1]'}), /Allow access/);
  assert.equal(e.reads, 0); assert.equal(e.injected.length, 0); assert.deepEqual(e.writes, []);
});

test('ungranted cross-origin download is never fetched but permitted DOM references can still be read', async () => {
  const e = setup({mode: 'dom', pdfURL: 'https://downloads.test/paper.pdf', permission: origin => origin === 'https://papers.test/*'});
  e.observed.pages = bibliography;
  const result = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'}); assert.equal(result.status, 'candidates'); assert.match(result.warning, /download was unavailable/); assert.equal(e.reads, 0);
  assert.ok(e.injected.some(value => value.name === 'loadReferenceText'));
});

test('native PDF has no DOM fallback when its observed download origin is ungranted', async () => {
  const e = setup({permission: origin => origin === 'https://papers.test/*'}); e.observed.pdfURLs = ['https://downloads.test/paper.pdf'];
  const result = await e.controller.start({windowId: 10, query: '[1]'});
  assert.equal(result.status, 'error'); assert.match(result.error, /download site/); assert.equal(e.reads, 0);
  assert.equal(e.injected.some(value => value.name === 'loadReferenceText'), false);
});

test('failed download can fall back only to readable loaded DOM pages', async () => {
  const e = setup({mode: 'dom', readPages: async () => { throw new Error('Publisher denied PDF download'); }});
  e.observed.pages = bibliography;
  const result = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  assert.equal(result.status, 'candidates'); assert.match(result.warning, /only loaded/);
});

test('a changed active tab while PDF parsing is pending cannot receive a stale result', async () => {
  let resolve; const e = setup({readPages: () => new Promise(done => { resolve = done; })});
  const waiting = e.controller.start({windowId: 10, query: '[1]'});
  while (!resolve) await new Promise(done => setImmediate(done));
  e.tabs.set(5, {id: 5, windowId: 10, url: 'https://unrelated.test/article', active: true}); e.activate(5);
  resolve({pages: bibliography}); await assert.rejects(waiting, /active page changed/);
  assert.equal((await e.controller.get(10)).status, 'searching'); assert.equal(e.tabs.size, 2);
});

test('newer search supersedes a slow earlier result', async () => {
  let resolve, call = 0; const e = setup({readPages: async () => ++call === 1 ? new Promise(done => { resolve = done; }) : {pages: bibliography}});
  const old = e.controller.start({windowId: 10, query: '[999]'});
  while (!resolve) await new Promise(done => setImmediate(done));
  const next = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  resolve({pages: bibliography}); await assert.rejects(old, /replaced/); assert.equal((await e.controller.get(10)).id, next.id);
});

test('reloaded or closed original is not recreated or falsely restored', async () => {
  for (const change of ['reload', 'close']) {
    const e = setup(), state = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
    await e.controller.jump({windowId: 10, candidateId: state.candidates[0].id});
    if (change === 'reload') e.reloadOriginal(); else e.tabs.delete(1);
    await assert.rejects(e.controller.back(10), /document|closed|changed/i); assert.deepEqual(e.closed, []);
  }
});

test('a user-navigated reference tab is never closed by Back or dismissal', async () => {
  const e = setup(), state = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  const viewing = await e.controller.jump({windowId: 10, candidateId: state.candidates[0].id});
  e.tabs.get(viewing.referenceTabId).url = 'https://other.test/important';
  await e.controller.back(10); assert.deepEqual(e.closed, []); assert.ok(e.tabs.has(viewing.referenceTabId));
  await e.controller.dismiss(10); assert.equal(await e.controller.get(10), null); assert.deepEqual(e.closed, []);
});

test('invalid candidate and stale sender are rejected without navigation', async () => {
  const e = setup(); await assert.rejects(e.controller.start({windowId: 10, query: '[1]'}, {tab: {id: 8, windowId: 10}}), /active page changed/);
  await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  await assert.rejects(e.controller.jump({windowId: 10, candidateId: 'invented'}), /Choose an available/); assert.equal(e.tabs.size, 1);
});

test('nested native PDF frame retries the permitted wrapper and never captures the private viewer frame', async () => {
  const frames = [], e = setup({capture: async (tab, options) => { frames.push(options.frameId); return {target: {url: tab.url}, quote: ''}; }});
  const original = e.api.scripting.executeScript;
  e.api.scripting.executeScript = async input => {
    if (input.target.frameIds?.[0] === 99) throw new Error('Cannot access a chrome-extension:// viewer frame');
    return original(input);
  };
  const state = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)', frameId: 99, frameUrl: 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html'});
  assert.equal(state.status, 'candidates'); assert.equal(state.frameId, 0); assert.equal(state.frameURL, e.tabs.get(1).url); assert.deepEqual(frames, [0]);
  await e.controller.jump({windowId: 10, candidateId: state.candidates[0].id});
  assert.ok(e.injected.filter(value => value.target.documentIds).every(value => value.target.documentIds[0] === 'original-document'));
});

test('missing PDF URL in DOM viewer uses bounded lazy DOM adapter and keeps supplied snapshot', async () => {
  const e = setup({mode: 'dom'}); e.observed.pdfURLs = []; e.observed.pages = bibliography;
  const result = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  assert.equal(result.status, 'candidates'); assert.equal(e.reads, 0);
  const scan = e.injected.find(value => value.name === 'loadReferenceText'); assert.deepEqual(scan.args[0].position, e.observed.position);
  assert.match(result.warning, /last 15/);
});

test('repeated Find while viewing references keeps the first original paragraph until Back', async () => {
  const e = setup({mode: 'dom'}), first = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  await e.controller.jump({windowId: 10, candidateId: first.candidates[0].id});
  e.observed.position.containerTop = 9800;
  const second = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  assert.equal(second.position.containerTop, 1250); assert.equal(second.returnPending, true);
  await e.controller.jump({windowId: 10, candidateId: second.candidates[0].id}); await e.controller.back(10);
  assert.equal(e.injected.filter(value => value.name === 'moveReferenceDocument').at(-1).args[0].position.containerTop, 1250);
  e.observed.position.containerTop = 2200;
  const third = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  assert.equal(third.position.containerTop, 2200, 'A completed Back releases the first return point.');
});

test('a blocked old jump cannot navigate or overwrite a newer Find', async () => {
  const e = setup(), first = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  const original = e.api.scripting.executeScript; let release;
  e.api.scripting.executeScript = input => input.target.documentIds && !input.args && !release ? new Promise(resolve => { release = () => original(input).then(resolve); }) : original(input);
  const oldJump = e.controller.jump({windowId: 10, candidateId: first.candidates[0].id});
  const rejected = assert.rejects(oldJump, /replaced/);
  while (!release) await new Promise(done => setImmediate(done));
  const nextFind = e.controller.start({windowId: 10, query: '[999]'}); release();
  await rejected; const next = await nextFind;
  assert.equal(next.status, 'not-found'); assert.equal((await e.controller.get(10)).id, next.id); assert.equal(e.tabs.size, 1);
});

test('a blocked old Back cannot overwrite a newer Find or prematurely close its reused reference tab', async () => {
  const e = setup(), first = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  const viewing = await e.controller.jump({windowId: 10, candidateId: first.candidates[0].id});
  const original = e.api.scripting.executeScript; let release;
  e.api.scripting.executeScript = input => input.target.documentIds && !input.args && !release ? new Promise(resolve => { release = () => original(input).then(resolve); }) : original(input);
  const oldBack = e.controller.back(10), rejected = assert.rejects(oldBack, /replaced/);
  while (!release) await new Promise(done => setImmediate(done));
  const nextFind = e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'}); release();
  await rejected; const next = await nextFind;
  assert.equal((await e.controller.get(10)).id, next.id); assert.equal(next.referenceTabId, viewing.referenceTabId); assert.deepEqual(e.closed, []);
});

test('already-started old storage commit cannot arrive after the newer search commit', async () => {
  const e = setup(), original = e.api.storage.session.set; let release, held = false;
  e.api.storage.session.set = value => !held ? new Promise(resolve => { held = true; release = () => original(value).then(resolve); }) : original(value);
  const old = e.controller.start({windowId: 10, query: '[999]'}), rejected = assert.rejects(old, /replaced/);
  while (!release) await new Promise(done => setImmediate(done));
  const nextFind = e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'}); release();
  await rejected; const next = await nextFind;
  assert.equal((await e.controller.get(10)).id, next.id); assert.equal(next.status, 'candidates');
});

test('failed search on another article retains the owned old reference tab until explicit dismissal', async () => {
  let fail = false; const e = setup({readPages: async () => { if (fail) throw new Error('PDF unavailable'); return {pages: bibliography}; }});
  const first = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'}), viewing = await e.controller.jump({windowId: 10, candidateId: first.candidates[0].id});
  e.tabs.set(5, {id: 5, windowId: 10, url: 'https://papers.test/another.pdf', active: true}); e.activate(5);
  e.observed.url = 'https://papers.test/another.pdf'; e.observed.pdfURLs = [e.observed.url]; fail = true;
  const next = await e.controller.start({windowId: 10, query: '[1]'});
  assert.equal(next.status, 'error'); assert.equal(next.cleanupReference.referenceTabId, viewing.referenceTabId); assert.deepEqual(e.closed, []);
  await e.controller.dismiss(10); assert.deepEqual(e.closed, [viewing.referenceTabId]);
});

test('permission revoked during failed download prevents a later DOM scan', async () => {
  let granted = true; const e = setup({mode: 'dom', permission: () => granted, readPages: async () => { granted = false; throw new Error('Download denied'); }});
  const result = await e.controller.start({windowId: 10, query: '[1]'});
  assert.equal(result.status, 'error'); assert.match(result.error, /access is no longer/); assert.equal(e.injected.some(value => value.name === 'loadReferenceText'), false);
});

test('session navigation remains usable after a service worker restart', async () => {
  const e = setup(), first = await e.controller.start({windowId: 10, query: 'Azzopardi et al. (2018)'});
  const resumed = createReferenceNavigation(e.api);
  await resumed.jump({windowId: 10, candidateId: first.candidates[0].id});
  const result = await resumed.back(10); assert.equal(result.status, 'candidates'); assert.equal(e.tabs.size, 1);
});
