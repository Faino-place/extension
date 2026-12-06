import test from 'node:test';
import assert from 'node:assert/strict';
import {createProcessingJobs} from '../src/lib/v2/jobs.js';
import {createContinuationController} from '../src/lib/v2/continuation.js';
const clone = value => value === undefined ? value : structuredClone(value);
const event = () => ({listeners: [], addListener(fn) { this.listeners.push(fn); }, emit(...args) { for (const fn of this.listeners) fn(...args); }});
const deferred = () => { let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve}; };
const drain = async () => {for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve));};
function environment() {
  const library = {id: 'L', generation: 'G', revision: 4};
  let draft = {id: 'D', projectId: 'P', generation: 'G', revision: 3, token: 'draft-token', parentId: 'A', target: {url: 'https://example.test/source'}, quote: 'Unfinished text'};
  const session = {}, results = [], tabs = new Map([[7, {id: 7, windowId: 10, url: 'https://example.test/source', active: true}]]);
  const chrome = {storage: {session: {
    async get(key) {return key === null ? clone(session) : {[key]: clone(session[key])};},
    async set(values) {Object.assign(session, clone(values));},
    async remove(keys) {for (const key of Array.isArray(keys) ? keys : [keys]) delete session[key];},
  }}, tabs: {onUpdated: event(), onRemoved: event(), async get(id) {if (!tabs.has(id)) throw new Error('No tab'); return clone(tabs.get(id));}}, windows: {onRemoved: event()}};
  const options = {async readLibrary() {return clone(library);}, async readDraft(windowId) {assert.equal(windowId, 10); return clone(draft);}, async onResult(value) {results.push(value);}};
  return {chrome, library, session, tabs, results, options, get draft() {return draft;}, set draft(value) {draft = value;}, controller: createProcessingJobs(chrome, options)};
}
const input = run => ({kind: 'image_ocr', windowId: 10, tabId: 7, sourceUrl: 'https://example.test/source', draftId: 'D', run});
const candidate = () => ({text: 'Actual OCR output', language: 'en', modelId: 'local-test-model', image: new Blob(['crop-bytes'], {type: 'image/png'})});

test('a registered job fixes source and observation time while session storage excludes processing payloads', async () => {
  const env = environment(), gate = deferred(); let execution;
  const job = await env.controller.start(input(context => {execution = context; return gate.promise;}));
  assert.equal(job.state, 'running'); assert.equal(job.libraryId, 'L'); assert.equal(job.generation, 'G'); assert.equal(job.baseRevision, 4); assert.equal(job.draftId, 'D');
  assert.equal(execution.jobId, job.id); assert.equal(execution.sourceUrl, 'https://example.test/source'); assert.equal(execution.observedAt, job.observedAt); assert.ok(execution.signal instanceof AbortSignal);
  assert.equal((await env.controller.get(10))[0].id, job.id); assert.equal(JSON.stringify(env.session).includes('Actual OCR output'), false);
  gate.resolve(candidate()); await drain();
  const snapshot = (await env.controller.get(10))[0]; assert.equal(snapshot.state, 'succeeded'); assert.equal(snapshot.resultCode, 'OK');
  assert.equal(JSON.stringify(env.session).includes('crop-bytes'), false); assert.equal(JSON.stringify(snapshot).includes('Actual OCR output'), false);
});

test('a current candidate is delivered for review and retrieved only through an ownership check', async () => {
  const env = environment(); const job = await env.controller.start(input(async () => candidate())); await drain();
  assert.equal(env.results.length, 1); assert.equal(env.results[0].job.id, job.id); assert.equal(env.results[0].candidate.text, 'Actual OCR output');
  const value = await env.controller.takeCandidate({windowId: 10, jobId: job.id}); assert.equal(value.text, 'Actual OCR output'); assert.ok(value.image instanceof Blob);
  value.text = 'User edit'; assert.equal((await env.controller.takeCandidate({windowId: 10, jobId: job.id})).text, 'Actual OCR output');
  assert.equal(env.draft.quote, 'Unfinished text');
});

test('cancel aborts execution and rejects its late payload without producing a candidate', async () => {
  const env = environment(), gate = deferred(); let signal;
  const job = await env.controller.start(input(context => {signal = context.signal; return gate.promise;}));
  assert.equal((await env.controller.cancel({windowId: 10, jobId: job.id})).state, 'cancelled'); assert.equal(signal.aborted, true);
  gate.resolve(candidate()); await drain();
  assert.equal(env.results.length, 0); assert.equal((await env.controller.get(10))[0].resultCode, 'CANCELLED'); assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: job.id}), null);
});

test('navigation invalidates a running job even when its runner ignores the abort signal', async () => {
  const env = environment(), gate = deferred(); const job = await env.controller.start(input(() => gate.promise));
  env.tabs.get(7).url = 'https://example.test/another#/route'; env.chrome.tabs.onUpdated.emit(7, {url: 'https://example.test/another#/route'}, clone(env.tabs.get(7)));
  gate.resolve(candidate()); await drain(); assert.equal(env.results.length, 0); assert.equal((await env.controller.get(10))[0].resultCode, 'PAGE_CHANGED'); assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: job.id}), null);
});

test('a reload of the same address cancels automatic insertion because its document changed', async () => {
  const env = environment(), gate = deferred(); await env.controller.start(input(() => gate.promise));
  env.chrome.tabs.onUpdated.emit(7, {status: 'loading'}, clone(env.tabs.get(7))); gate.resolve(candidate()); await drain();
  assert.equal((await env.controller.get(10))[0].resultCode, 'PAGE_CHANGED'); assert.equal(env.results.length, 0);
});

test('a replacement draft and generation changes reject late results; the reader editing the same draft does not', async () => {
  for (const mutation of ['replace', 'restore']) {
    const env = environment(), gate = deferred(); await env.controller.start(input(() => gate.promise));
    if (mutation === 'replace') env.draft = {...env.draft, id: 'different-draft'};
    if (mutation === 'restore') env.library.generation = 'restored';
    gate.resolve(candidate()); await drain();
    assert.equal(env.results.length, 0); assert.equal((await env.controller.get(10))[0].state, 'cancelled');
    assert.equal((await env.controller.get(10))[0].resultCode, mutation === 'restore' ? 'STALE_LIBRARY' : 'STALE_DRAFT');
  }
  // Results are offered as choices and never overwrite the form, so typing in the same draft keeps them.
  const env = environment(), gate = deferred(); await env.controller.start(input(() => gate.promise));
  env.draft.quote = 'User revised the original draft'; env.draft.token = 'new-token';
  gate.resolve(candidate()); await drain();
  assert.equal(env.results.length, 1); assert.equal((await env.controller.get(10))[0].state, 'succeeded');
});

test('a finished candidate stays available while the reader edits the same draft, and not for another draft', async () => {
  const env = environment(); const job = await env.controller.start(input(async () => candidate())); await drain();
  env.draft.revision++; env.draft.quote = 'New user text';
  assert.equal((await env.controller.takeCandidate({windowId: 10, jobId: job.id, forSave: true})).text, 'Actual OCR output');
  const other = environment(); const second = await other.controller.start(input(async () => candidate())); await drain();
  other.draft = {...other.draft, id: 'different-draft'};
  assert.equal(await other.controller.takeCandidate({windowId: 10, jobId: second.id, forSave: true}), null);
});

test('an unrelated formal revision does not discard a candidate belonging to the unchanged draft and generation', async () => {
  const env = environment(), gate = deferred(); const job = await env.controller.start(input(() => gate.promise));
  env.library.revision++; gate.resolve(candidate()); await drain();
  assert.equal((await env.controller.get(10))[0].state, 'succeeded'); assert.equal((await env.controller.takeCandidate({windowId: 10, jobId: job.id})).text, 'Actual OCR output');
});

test('a new job of the same kind for the same draft supersedes the previous token', async () => {
  const env = environment(), old = deferred(); const first = await env.controller.start(input(() => old.promise));
  const second = await env.controller.start(input(async () => ({text: 'Second crop'}))); old.resolve(candidate()); await drain();
  assert.equal(env.results.length, 1); assert.equal(env.results[0].job.id, second.id);
  assert.equal((await env.controller.get(10)).find(job => job.id === first.id).resultCode, 'SUPERSEDED');
});

test('removing the tab or its window aborts jobs and releases memory candidates', async () => {
  for (const removeWindow of [false, true]) {
    const env = environment(), gate = deferred(); let signal;
    const job = await env.controller.start(input(context => {signal = context.signal; return gate.promise;}));
    if (removeWindow) env.chrome.windows.onRemoved.emit(10); else env.chrome.tabs.onRemoved.emit(7);
    await drain(); assert.equal(signal.aborted, true); gate.resolve(candidate()); await drain(); assert.equal(env.results.length, 0);
    assert.equal((await env.controller.get(10))[0].resultCode, removeWindow ? 'WINDOW_CLOSED' : 'TAB_CLOSED'); assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: job.id}), null);
  }
});

test('a fresh worker reports unfinished stored jobs as interrupted and never reconstructs their payload', async () => {
  const env = environment(), gate = deferred(); const job = await env.controller.start(input(() => gate.promise));
  const restarted = createProcessingJobs(env.chrome, env.options); const snapshot = (await restarted.get(10))[0];
  assert.equal(snapshot.state, 'failed'); assert.equal(snapshot.resultCode, 'INTERRUPTED'); assert.equal(await restarted.takeCandidate({windowId: 10, jobId: job.id}), null);
});

test('empty OCR and empty captions report different actual outcomes without implying that the source has no content', async () => {
  const env = environment(); const ocr = await env.controller.start(input(async () => ({text: '   '}))); await drain();
  const captions = await env.controller.start({...input(async () => ({segments: []})), kind: 'existing_captions'}); await drain();
  const jobs = await env.controller.get(10);
  assert.equal(jobs.find(job => job.id === ocr.id).resultCode, 'NO_TEXT'); assert.equal(jobs.find(job => job.id === captions.id).resultCode, 'NO_CAPTIONS'); assert.equal(env.results.length, 0);
  assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: captions.id}), null);
});

test('an unavailable adapter records its reason and produces no invented content', async () => {
  const env = environment(); const job = await env.controller.start(input(async () => {throw Object.assign(new Error('No local OCR engine has been selected'), {code: 'ENGINE_UNAVAILABLE'});})); await drain();
  assert.equal((await env.controller.get(10))[0].state, 'failed'); assert.equal((await env.controller.get(10))[0].resultCode, 'ENGINE_UNAVAILABLE'); assert.equal(env.results.length, 0); assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: job.id}), null);
});

test('start rejects a mismatched source, absent draft, and inaccessible metadata before executing', async () => {
  for (const reason of ['source', 'draft', 'access']) {
    const env = environment(); let ran = false;
    if (reason === 'source') env.tabs.get(7).url = 'https://example.test/source?other=1';
    if (reason === 'draft') env.draft = null;
    if (reason === 'access') delete env.tabs.get(7).url;
    await assert.rejects(env.controller.start(input(async () => {ran = true; return candidate();})), error => ['PAGE_CHANGED', 'DRAFT_NOT_FOUND', 'PAGE_ACCESS_UNAVAILABLE'].includes(error.code));
    assert.equal(ran, false);
  }
});

test('unknown job kinds and credential-bearing source URLs cannot start a processing task', async () => {
  const env = environment();
  await assert.rejects(env.controller.start({...input(async () => candidate()), kind: 'paid-speech'}), error => error.code === 'INVALID_JOB');
  await assert.rejects(env.controller.start({...input(async () => candidate()), sourceUrl: 'https://user:secret@example.test/source'}), error => error.code === 'INVALID_JOB');
});


test('an empty OCR output can retain its actual crop for review without claiming recognized text', async () => {
  const env = environment(); const job = await env.controller.start(input(async () => ({text: '', image: new Blob(['actual crop'], {type: 'image/png'})}))); await drain();
  assert.equal((await env.controller.get(10))[0].resultCode, 'NO_TEXT'); assert.equal((await env.controller.get(10))[0].state, 'succeeded');
  const value = await env.controller.takeCandidate({windowId: 10, jobId: job.id}); assert.equal(value.text, ''); assert.equal(await value.image.text(), 'actual crop');
  function containsBlob(value) {return value instanceof Blob || (value && typeof value === 'object' && Object.values(value).some(containsBlob));}
  assert.equal(containsBlob(env.session), false);
});

test('a draft with another saved source cannot receive output from the current page', async () => {
  const env = environment(); env.draft.target.url = 'https://example.test/different'; let ran = false;
  await assert.rejects(env.controller.start(input(async () => {ran = true; return candidate();})), error => error.code === 'DRAFT_SOURCE_MISMATCH'); assert.equal(ran, false);
});

test('a restarted worker reports a finished but memory-only candidate as expired', async () => {
  const env = environment(); const job = await env.controller.start(input(async () => candidate())); await drain();
  const restarted = createProcessingJobs(env.chrome, env.options);
  assert.equal((await restarted.get(10))[0].resultCode, 'CANDIDATE_EXPIRED'); assert.equal(await restarted.takeCandidate({windowId: 10, jobId: job.id}), null);
});

test('concurrent first use of continuation and processing shares one browser-session marker', async () => {
  const env = environment(), gate = deferred();
  const continuation = createContinuationController(env.chrome, {readLibrary: env.options.readLibrary, async resumeEntry() {throw new Error('No formal write expected');}});
  const [work, job] = await Promise.all([continuation.get(10), env.controller.start(input(() => gate.promise))]);
  assert.equal(work.browserSessionId, job.browserSessionId); assert.equal(env.session['wend.browserSessionId'], job.browserSessionId);
  await env.controller.cancel({windowId: 10, jobId: job.id}); gate.resolve(candidate()); await drain();
});


test('invalidate aborts pending execution, drops all candidates and metadata, and rejects late output', async () => {
  const env = environment(), gate = deferred();
  const completed = await env.controller.start(input(async () => candidate())); await drain();
  const pending = await env.controller.start({...input(context => {env.signal = context.signal; return gate.promise;}), kind: 'existing_captions'});
  assert.ok(await env.controller.takeCandidate({windowId: 10, jobId: completed.id})); const deliveredBefore = env.results.length;
  await env.controller.invalidate(); assert.equal(env.signal.aborted, true); assert.equal(Object.keys(env.session).some(key => key.startsWith('wend.processingJobs.')), false);
  gate.resolve({segments: [{startSeconds: 0, endSeconds: 1, text: 'Late caption'}]}); await drain();
  assert.deepEqual(await env.controller.get(10), []); assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: pending.id}), null);
  assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: completed.id}), null); assert.equal(env.results.length, deliveredBefore);
  assert.equal(Object.keys(env.session).some(key => key.startsWith('wend.processingJobs.')), false);
});

test('metadata disappearing before completion aborts the stale run and releases its inaccessible result', async () => {
  const env = environment(), gate = deferred(); let signal;
  const job = await env.controller.start(input(context => {signal = context.signal; return gate.promise;}));
  delete env.session['wend.processingJobs.10']; gate.resolve(candidate()); await drain();
  assert.equal(signal.aborted, true); assert.equal(env.results.length, 0); assert.equal(await env.controller.takeCandidate({windowId: 10, jobId: job.id}), null);
});

test('a pending start cannot register itself after invalidation has superseded its lifecycle', async () => {
  const env = environment(), gate = deferred(); let readDraftEntered = false;
  const controller = createProcessingJobs(env.chrome, {...env.options, async readDraft() {readDraftEntered = true; await gate.promise; return clone(env.draft);}});
  const starting = controller.start(input(async () => candidate()));
  while (!readDraftEntered) await new Promise(resolve => setImmediate(resolve));
  const invalidating = controller.invalidate(); gate.resolve();
  await assert.rejects(starting, error => error.code === 'JOB_INVALIDATED'); await invalidating;
  assert.deepEqual(await controller.get(10), []); assert.equal(env.results.length, 0);
});

test('nested draft writeContext generation is checked even when its direct generation appears current', async () => {
  const env = environment(); env.draft.writeContext = {generation: 'before-restore', baseRevision: 3}; let ran = false;
  await assert.rejects(env.controller.start(input(async () => {ran = true; return candidate();})), error => error.code === 'STALE_LIBRARY'); assert.equal(ran, false);
});
