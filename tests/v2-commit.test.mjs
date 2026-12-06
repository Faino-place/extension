import test from 'node:test';
import assert from 'node:assert/strict';
// In-memory IndexedDB (dev dependency, tests only) injected through createStore({ indexedDB }).
import { indexedDB, IDBObjectStore } from 'fake-indexeddb';


async function run(fn) {
  return (async () => {
    let coordinatorModule;
    try { coordinatorModule = await import('../src/lib/v2/commit.js'); } catch { return { available: false }; }
    const { createStore } = await import('../src/lib/v2/store.js');
    const { createLibrary, emptyMetadata } = await import('../src/lib/v2/contract.js');
    const name = crypto.randomUUID();
    const store = createStore({ indexedDB, name });
    const initial = createLibrary();
    const common = id => ({ id, libraryId: initial.id, revision: 0, createdAt: null, recordOrigin: 'user_confirmed' });
    const project = { ...common('project-1'), name: 'Explore', context: { goal: '', question: '' } };
    const coordinator = coordinatorModule.createCommitCoordinator(store);
    await store.activate(initial);
    try { return { available: true, ...(await fn({ store, initial, common, project, coordinator, createStore, name, emptyMetadata })) }; }
    finally { store.close(); }
  })();
}

test('a durable request replay returns one receipt after a coordinator restart', async () => {
  const result = await run(async ({ store, initial, project, coordinator, createStore, name }) => {
    const request = await coordinator.prepare(initial, { operationId: 'create-once', operation: 'create-project', proposal: { project } });
    const mutate = library => { library.projects.push(structuredClone(project)); return { resultRefs: [{ type: 'projects', id: project.id }] }; };
    const first = await coordinator.commit(request, mutate);
    store.close();
    const reopened = createStore({ indexedDB, name });
    const { createCommitCoordinator } = await import('../src/lib/v2/commit.js');
    const second = await createCommitCoordinator(reopened).commit(request, () => { throw new Error('must not execute replay'); });
    reopened.close();
    return { first: first.committedRevision, replayed: second.replayed, count: second.library.projects.length, receipts: second.library.commits.length, current: second.currentRevision, formalTime: first.library.projects[0].createdAt, recordRevision: first.library.projects[0].revision };
  });
  assert.equal(result.available, true, 'the durable commit coordinator must be available');
  assert.equal(result.first, 1);
  assert.equal(result.replayed, true);
  assert.equal(result.count, 1);
  assert.equal(result.receipts, 1);
  assert.equal(result.current, 1);
  assert.match(result.formalTime, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(result.recordRevision, 1);
});

test('changed content with the same operation ID is rejected without another mutation', async () => {
  const result = await run(async ({ store, initial, project, coordinator }) => {
    const options = { operationId: 'collision', operation: 'create-project', proposal: { project } };
    const first = await coordinator.prepare(initial, options);
    await coordinator.commit(first, library => { library.projects.push(project); });
    const changed = await coordinator.prepare(initial, { ...options, proposal: { project: { ...project, name: 'Changed' } } });
    let code;
    try { await coordinator.commit(changed, library => { library.projects.push({ ...project, id: 'project-2' }); }); } catch (error) { code = error.code; }
    const current = await store.read();
    return { code, revision: current.revision, names: current.projects.map(p => p.name) };
  });
  assert.deepEqual(result, { available: true, code: 'OPERATION_CONFLICT', revision: 1, names: ['Explore'] });
});

test('record preconditions reject stale edits while unrelated library revisions can advance', async () => {
  const result = await run(async ({ store, initial, project, common, coordinator }) => {
    const first = await coordinator.prepare(initial, { operationId: 'p1', operation: 'create-project', proposal: { project } });
    await coordinator.commit(first, library => { library.projects.push(project); });
    const one = await store.read();
    const edit = await coordinator.prepare(one, { operationId: 'edit', operation: 'update-project', proposal: { name: 'Updated' }, preconditions: [{ targetRef: { type: 'projects', id: project.id }, expectedRevision: 1, expectedState: null }] });
    const secondProject = { ...common('project-2'), name: 'Other', context: { goal: '', question: '' } };
    await coordinator.commit(await coordinator.prepare(one, { operationId: 'p2', operation: 'create-project', proposal: { project: secondProject } }), library => { library.projects.push(secondProject); });
    const updated = await coordinator.commit(edit, library => { library.projects[0].name = 'Updated'; });
    let stale;
    const staleRequest = await coordinator.prepare(one, { ...edit, operationId: 'stale-edit' });
    try { await coordinator.commit(staleRequest, library => { library.projects[0].name = 'Stale'; }); } catch (error) { stale = error.code; }
    const latest = await store.read();
    return { committed: updated.committedRevision, stale, revision: latest.revision, names: latest.projects.map(p => p.name), revisions: latest.projects.map(p => p.revision) };
  });
  assert.deepEqual(result, { available: true, committed: 3, stale: 'STALE_PRECONDITION', revision: 3, names: ['Updated', 'Other'], revisions: [3, 2] });
});

test('clear or restore generation invalidates an unchanged old request at an equal revision', async () => {
  const result = await run(async ({ store, initial, project, coordinator }) => {
    const request = await coordinator.prepare(initial, { operationId: 'old', operation: 'create-project', proposal: { project } });
    await store.activate({ ...initial, generation: crypto.randomUUID() }, { expectedGeneration: initial.generation });
    let code;
    try { await coordinator.commit(request, library => { library.projects.push(project); }); } catch (error) { code = error.code; }
    const library = await store.read();
    return { code, count: library.projects.length, revision: library.revision };
  });
  assert.deepEqual(result, { available: true, code: 'STALE_GENERATION', count: 0, revision: 0 });
});

test('replaying a deleted result reports current existence and never recreates it', async () => {
  const result = await run(async ({ store, initial, project, coordinator }) => {
    const request = await coordinator.prepare(initial, { operationId: 'create', operation: 'create-project', proposal: { project } });
    await coordinator.commit(request, library => { library.projects.push(project); return { resultRefs: [{ type: 'projects', id: project.id }] }; });
    const current = await store.read();
    await coordinator.commit(await coordinator.prepare(current, { operationId: 'remove', operation: 'update-project', proposal: { remove: true }, preconditions: [{ targetRef: { type: 'projects', id: project.id }, expectedRevision: 1, expectedState: null }] }), library => { library.projects = []; });
    const replay = await coordinator.commit(request, () => { throw new Error('must not recreate'); });
    return { count: replay.library.projects.length, revision: replay.currentRevision, committed: replay.committedRevision, refs: replay.resultRefs, existence: replay.resultExistence };
  });
  assert.deepEqual(result, { available: true, count: 0, revision: 2, committed: 1, refs: [{ type: 'projects', id: 'project-1' }], existence: [{ type: 'projects', id: 'project-1', exists: false }] });
});

test('entry creation and resume write minimal transitions without copying source text into receipts', async () => {
  const result = await run(async ({ store, initial, common, project, coordinator, emptyMetadata }) => {
    const metadata = emptyMetadata(); metadata.title = { selectedId: 'title', values: [{ id: 'title', value: 'Source', origin: { kind: 'user', actorId: initial.localActorId } }] };
    const resource = { ...common('resource'), kind: 'article', metadata, summary: null };
    const entry = { ...common('entry'), projectId: project.id, resourceId: resource.id, sourceId: null, captureIds: [], shortTitle: null, context: null, reason: 'private body', questionState: 'open', followUpState: 'later', topicIds: [], excerpts: [] };
    const created = await coordinator.commit(await coordinator.prepare(initial, { operationId: 'save', operation: 'defer-entry', proposal: { project, resource, entry } }), library => { library.projects.push(project); library.resources.push(resource); library.entries.push(entry); });
    const resumed = await coordinator.commit(await coordinator.prepare(created.library, { operationId: 'resume', operation: 'resume-entry', proposal: { entryId: entry.id }, preconditions: [{ targetRef: { type: 'entries', id: entry.id }, expectedRevision: 1, expectedState: { followUpState: 'later' } }] }), library => { library.entries[0].followUpState = 'resumed'; });
    return { initial: created.receipt.transitions.filter(item => item.targetRef.type === 'entries'), resumed: resumed.receipt.transitions, bodyLeaked: JSON.stringify(resumed.library.commits).includes('private body'), changedCount: resumed.receipt.changes.length };
  });
  assert.equal(result.available, true);
  assert.deepEqual(result.initial, [{ targetRef: { type: 'entries', id: 'entry' }, field: 'followUpState', from: null, to: 'later' }, { targetRef: { type: 'entries', id: 'entry' }, field: 'questionState', from: null, to: 'open' }]);
  assert.deepEqual(result.resumed, [{ targetRef: { type: 'entries', id: 'entry' }, field: 'followUpState', from: 'later', to: 'resumed' }]);
  assert.equal(result.bodyLeaked, false);
  assert.equal(result.changedCount, 1);
});

test('a changed request cannot bypass its hash and async mutations cannot escape the transaction', async () => {
  const result = await run(async ({ store, initial, project, coordinator }) => {
    const prepared = await coordinator.prepare(initial, { operationId: 'hash', operation: 'create-project', proposal: { project } });
    const changed = structuredClone(prepared); changed.proposal.project.name = 'Tampered';
    const codes = [];
    try { await coordinator.commit(changed, library => { library.projects.push(changed.proposal.project); }); } catch (error) { codes.push(error.code); }
    try { await coordinator.commit(prepared, async library => { library.projects.push(project); }); } catch (error) { codes.push(error.code); }
    return { codes, revision: (await store.read()).revision };
  });
  assert.deepEqual(result, { available: true, codes: ['REQUEST_HASH_MISMATCH', 'ASYNC_TRANSACTION'], revision: 0 });
});

test('an optional intent fingerprint survives in a receipt without retaining incoming prose', async () => {
  const result = await run(async ({ initial, project, coordinator }) => {
    const intentHash = 'a'.repeat(64);
    const request = await coordinator.prepare(initial, { operationId: 'intent', operation: 'create-project', intentHash, proposal: { project } });
    const result = await coordinator.commit(request, library => { library.projects.push(project); });
    return { requestIntent: request.intentHash, receiptIntent: result.receipt.intentHash, containsProposal: Object.hasOwn(result.receipt, 'proposal') };
  });
  assert.deepEqual(result, { available: true, requestIntent: 'a'.repeat(64), receiptIntent: 'a'.repeat(64), containsProposal: false });
});

test('a committed retry reads its receipt without issuing another durable write', async () => {
  const result = await run(async ({ initial, project, coordinator }) => {
    const request = await coordinator.prepare(initial, { operationId: 'read-only-replay', operation: 'create-project', proposal: { project } });
    await coordinator.commit(request, library => { library.projects.push(project); });
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function() { throw new Error('A replay must not rewrite durable data'); };
    try { const replay = await coordinator.commit(request, () => { throw new Error('Replay executed'); }); return { replayed: replay.replayed, revision: replay.currentRevision }; }
    finally { IDBObjectStore.prototype.put = originalPut; }
  });
  assert.deepEqual(result, { available: true, replayed: true, revision: 1 });
});

test('accepted metadata, retained Captures, Anchors and Source addresses cannot be silently overwritten', async () => {
  const result = await run(async ({ store, initial, common, coordinator, emptyMetadata }) => {
    const { hashValue } = await import('../src/lib/v2/contract.js');
    const time = '2026-10-18T10:00:00.000Z';
    const fixed = id => ({ ...common(id), createdAt: time });
    const metadata = emptyMetadata(); metadata.title = { selectedId: 'title', values: [{ id: 'title', value: 'Original', origin: { kind: 'user', actorId: initial.localActorId } }] };
    initial.resources.push({ ...fixed('resource'), kind: 'article', metadata, summary: null });
    initial.sources.push({ ...fixed('source'), resourceId: 'resource', url: 'https://example.org/original', format: 'html' });
    initial.captures.push({ ...fixed('capture'), sourceId: 'source', inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'selection', version: '1' }, processedAt: time, coverage: [{ component: 'text', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'text/plain', body: 'Original retained quote', hash: await hashValue('Original retained quote') }, errorCode: null });
    initial.anchors.push({ ...fixed('anchor'), sourceId: 'source', captureId: 'capture', selector: { type: 'text_quote', exact: 'Original retained quote', prefix: '', suffix: '' }, fallbackSelectors: [], match: { state: 'unverified', method: null, checkedAt: null } });
    initial.generation = crypto.randomUUID(); await store.activate(initial);
    const codes = [];
    for (const [type, id, patch] of [['resources', 'resource', { metadata: { ...metadata, title: { selectedId: 'title', values: [{ ...metadata.title.values[0], value: 'Rewritten' }] } } }], ['captures', 'capture', { processedAt: '2026-10-18T11:00:00.000Z' }], ['anchors', 'anchor', { fallbackSelectors: [{ type: 'fragment', value: '#changed' }] }], ['sources', 'source', { url: 'https://example.org/changed' }]]) {
      const current = await store.read();
      const request = await coordinator.prepare(current, { operationId: `edit-${type}`, operation: 'update-resource', proposal: { id, patch }, preconditions: [{ targetRef: { type, id }, expectedRevision: 0, expectedState: null }] });
      try { await coordinator.commit(request, library => { Object.assign(library[type].find(record => record.id === id), patch); }); codes.push('accepted'); } catch (error) { codes.push(error.code); }
    }
    return { codes, revision: (await store.read()).revision };
  });
  assert.deepEqual(result, { available: true, codes: ['IMMUTABLE_METADATA', 'IMMUTABLE_EVIDENCE', 'IMMUTABLE_EVIDENCE', 'IMMUTABLE_SOURCE'], revision: 0 });
});

test('a failure at every record and binary write boundary rolls back records, revision and receipt together', async () => {
  const result = await run(async ({ store, initial, common, project, coordinator, emptyMetadata }) => {
    const { hashValue } = await import('../src/lib/v2/contract.js');
    const time = '2026-10-18T10:00:00.000Z';
    const metadata = emptyMetadata(); metadata.title = { selectedId: 'title', values: [{ id: 'title', value: 'Material', origin: { kind: 'user', actorId: initial.localActorId } }] };
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const blobHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');
    const body = { image: { blobId: 'crop', hash: blobHash, mediaType: 'image/png', width: 1, height: 1, byteSize: 4 }, screenshot: { width: 2, height: 2, devicePixelRatio: 1, url: 'https://example.org/source', capturedAt: time }, selection: { x: 0, y: 0, width: 1, height: 1 } };
    const capture = { ...common('capture'), sourceId: 'source', inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'screenshot', version: '1' }, processedAt: time, coverage: [{ component: 'image', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'application/json', body, hash: await hashValue(body) }, errorCode: null };
    const anchor = { ...common('anchor'), sourceId: 'source', captureId: capture.id, selector: { type: 'image_region', x: 0, y: 0, width: 1, height: 1 }, fallbackSelectors: [], match: { state: 'unverified', method: null, checkedAt: null } };
    const entry = { ...common('entry-1'), projectId: project.id, resourceId: 'resource', sourceId: 'source', captureIds: [capture.id], shortTitle: null, context: null, reason: '', questionState: 'open', followUpState: 'none', topicIds: ['topic'], excerpts: [] };
    const records = { projects: [project], resources: [{ ...common('resource'), kind: 'article', metadata, summary: null }], sources: [{ ...common('source'), resourceId: 'resource', url: 'https://example.org/source', format: 'html' }], captures: [capture], anchors: [anchor], entries: [entry, { ...entry, id: 'entry-2' }], relations: [{ ...common('relation'), projectId: project.id, fromEntryId: entry.id, toEntryId: 'entry-2', type: 'unspecified', role: 'primary', triggerAnchorIds: [anchor.id], targetAnchorIds: [], note: '', state: 'active' }], topics: [{ ...common('topic'), name: 'Example', aliases: [] }] };
    const failures = [];
    for (const targetStore of ['_meta', 'projects', 'resources', 'sources', 'captures', 'anchors', 'entries', 'relations', 'topics', 'commits', 'blobs']) {
      const request = await coordinator.prepare(initial, { operationId: `fault-${targetStore}`, operation: 'save-entry', proposal: { records }, blobs: [{ id: 'crop', blob: new Blob([bytes], { type: 'image/png' }) }] });
      const originalPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(value, ...args) { if (this.name === targetStore) throw new DOMException(`Interruption at ${targetStore}`, 'QuotaExceededError'); return originalPut.call(this, value, ...args); };
      let rejected = false;
      try { await coordinator.commit(request, library => { for (const [type, values] of Object.entries(records)) library[type].push(...structuredClone(values)); return { resultRefs: [{ type: 'entries', id: entry.id }] }; }); } catch { rejected = true; }
      finally { IDBObjectStore.prototype.put = originalPut; }
      const current = await store.read();
      failures.push({ store: targetStore, rejected, revision: current.revision, records: Object.keys(records).reduce((count, type) => count + current[type].length, 0), receipt: await store.getReceipt(request.operationId), blob: await store.getBlob('crop') });
    }
    return { failures };
  });
  assert.equal(result.available, true);
  for (const fault of result.failures) assert.deepEqual(fault, { store: fault.store, rejected: true, revision: 0, records: 0, receipt: null, blob: null });
});
