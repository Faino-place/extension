import test from 'node:test';
import assert from 'node:assert/strict';
// In-memory IndexedDB (dev dependency, tests only) injected through createStore({ indexedDB }).
import { indexedDB, IDBObjectStore } from 'fake-indexeddb';

async function imageFixture(existingLibrary) {
  const { createLibrary, emptyMetadata, hashValue } = await import('../src/lib/v2/contract.js');
  const library = existingLibrary || createLibrary(); const time = '2026-10-18T10:00:00.000Z';
  const common = id => ({ id, libraryId: library.id, revision: 0, createdAt: time, recordOrigin: 'user_confirmed' });
  const bytes = [0, 255, 17];
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))].map(n => n.toString(16).padStart(2, '0')).join('');
  library.resources.push({ ...common('resource'), kind: 'image', metadata: emptyMetadata(), summary: null });
  library.sources.push({ ...common('source'), resourceId: 'resource', url: 'https://example.org/image', format: 'html' });
  const body = { image: { blobId: 'image-1', hash: digest, mediaType: 'image/png', width: 1, height: 1, byteSize: bytes.length }, screenshot: { width: 2, height: 2, devicePixelRatio: 1, url: 'https://example.org/image', capturedAt: time }, selection: { x: 0, y: 0, width: 1, height: 1 } };
  library.captures.push({ ...common('capture'), sourceId: 'source', inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'screenshot', version: '1' }, processedAt: time, coverage: [{ component: 'image', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'application/json', body, hash: await hashValue(body) }, errorCode: null });
  return { library, blobs: [{ id: 'image-1', mediaType: 'image/png', bytes }] };
}
globalThis.imageFixture = imageFixture;
const inNode = fn => fn();


test('IndexedDB persists activation and binary backup across reopened connections', async () => {
  const actual = await inNode(async () => {
    let module;
    try { module = await import('../src/lib/v2/store.js'); } catch { return { available: false }; }
    const { createLibrary } = await import('../src/lib/v2/contract.js');
    const name = crypto.randomUUID();
    const first = module.createStore({ indexedDB, name });
    const empty = await first.read();
    const { library, blobs } = await globalThis.imageFixture();
    await first.activate(library, { blobs });
    first.close();
    const second = module.createStore({ indexedDB, name });
    const restored = await second.read();
    const blob = await second.getBlob('image-1');
    const backup = await second.exportBackup();
    second.close();
    return { available: true, empty, sameScope: restored.id === library.id && restored.generation === library.generation, bytes: [...new Uint8Array(await blob.arrayBuffer())], backup: { id: backup.blobs[0].id, mediaType: backup.blobs[0].blob.type, bytes: [...new Uint8Array(await backup.blobs[0].blob.arrayBuffer())] } };
  });
  assert.equal(actual.available, true, 'the v2 durable store must be available');
  assert.equal(actual.empty, null);
  assert.equal(actual.sameScope, true);
  assert.deepEqual(actual.bytes, [0, 255, 17]);
  assert.deepEqual(actual.backup, { id: 'image-1', mediaType: 'image/png', bytes: [0, 255, 17] });
});

test('activation rejects a stale generation and revision without replacing active data', async () => {
  const actual = await inNode(async () => {
    const { createStore } = await import('../src/lib/v2/store.js');
    const { createLibrary } = await import('../src/lib/v2/contract.js');
    const store = createStore({ indexedDB, name: crypto.randomUUID() });
    const library = createLibrary();
    await store.activate(library);
    const replacement = { ...library, generation: crypto.randomUUID() };
    const codes = [];
    for (const options of [{ expectedGeneration: 'stale' }, { expectedRevision: 1 }, {}]) {
      try { await store.activate(options.expectedGeneration || options.expectedRevision ? replacement : library, options); codes.push('accepted'); }
      catch (error) { codes.push(error.code); }
    }
    const current = await store.read(); store.close();
    return { codes, same: current.generation === library.generation };
  });
  assert.deepEqual(actual, { codes: ['STALE_GENERATION', 'STALE_REVISION', 'GENERATION_REQUIRED'], same: true });
});

test('an aborted multi-store write retains the previous header, records and blobs', async () => {
  const actual = await inNode(async () => {
    const { createStore, prepareEvidence } = await import('../src/lib/v2/store.js');
    const { createLibrary } = await import('../src/lib/v2/contract.js');
    const name = crypto.randomUUID();
    const store = createStore({ indexedDB, name });
    const library = createLibrary(); await store.activate(library);
    const fixture = await globalThis.imageFixture(structuredClone(library));
    const preparedEvidence = await prepareEvidence(fixture.library);
    // Inject a real IndexedDB request failure after _meta has already been queued.
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, ...rest) {
      if (this.name === 'blobs' && value.id === 'image-1') throw new DOMException('Injected quota exhaustion', 'QuotaExceededError');
      return originalPut.call(this, value, ...rest);
    };
    const preparedBlobs = await store.prepareBlobs(fixture.blobs);
    let failed = false;
    try { await store.transact(() => { fixture.library.revision = 99; return { library: fixture.library, blobs: preparedBlobs }; }, { preparedEvidence }); }
    catch { failed = true; }
    finally { IDBObjectStore.prototype.put = originalPut; }
    const current = await store.read(); const blob = await store.getBlob('image-1'); store.close();
    return { failed, revision: current.revision, blob };
  });
  assert.deepEqual(actual, { failed: true, revision: 0, blob: null });
});

test('async transaction callbacks abort instead of committing partially prepared work', async () => {
  const actual = await inNode(async () => {
    const { createStore } = await import('../src/lib/v2/store.js');
    const { createLibrary } = await import('../src/lib/v2/contract.js');
    const store = createStore({ indexedDB, name: crypto.randomUUID() }); await store.activate(createLibrary());
    let code;
    try { await store.transact(async ({ library }) => { library.revision = 10; return { library }; }); } catch (error) { code = error.code; }
    const current = await store.read(); store.close();
    return { code, revision: current.revision };
  });
  assert.deepEqual(actual, { code: 'ASYNC_TRANSACTION', revision: 0 });
});

test('activation verifies retained image bytes and rejects missing binary evidence', async () => {
  const actual = await inNode(async () => {
    const { createStore } = await import('../src/lib/v2/store.js');
    const { createLibrary, emptyMetadata, hashValue } = await import('../src/lib/v2/contract.js');
    const library = createLibrary(); const time = '2026-10-18T10:00:00.000Z';
    const common = id => ({ id, libraryId: library.id, revision: 0, createdAt: time, recordOrigin: 'user_confirmed' });
    const bytes = [137, 80, 78, 71];
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))].map(n => n.toString(16).padStart(2, '0')).join('');
    library.resources.push({ ...common('resource'), kind: 'image', metadata: emptyMetadata(), summary: null });
    library.sources.push({ ...common('source'), resourceId: 'resource', url: 'https://example.org/image', format: 'html' });
    const body = { image: { blobId: 'crop', hash: digest, mediaType: 'image/png', width: 1, height: 1, byteSize: 4 }, screenshot: { width: 2, height: 2, devicePixelRatio: 1, url: 'https://example.org/image', capturedAt: time }, selection: { x: 0, y: 0, width: 1, height: 1 } };
    library.captures.push({ ...common('capture'), sourceId: 'source', inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'screenshot', version: '1' }, processedAt: time, coverage: [{ component: 'image', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'application/json', body, hash: await hashValue(body) }, errorCode: null });
    const codes = [];
    for (const blobs of [[], [{ id: 'crop', mediaType: 'image/png', bytes: [0, 0, 0, 0] }], [{ id: 'crop', mediaType: 'image/png', bytes }]]) {
      const store = createStore({ indexedDB, name: crypto.randomUUID() });
      try { await store.activate(library, { blobs }); codes.push('accepted'); } catch (error) { codes.push(error.code); }
      store.close();
    }
    return codes;
  });
  assert.deepEqual(actual, ['MISSING_BLOB', 'BLOB_HASH_MISMATCH', 'accepted']);
});

test('activation rejects a Capture body whose declared hash describes different content', async () => {
  const actual = await inNode(async () => {
    const { createStore } = await import('../src/lib/v2/store.js');
    const { createLibrary, emptyMetadata } = await import('../src/lib/v2/contract.js');
    const library = createLibrary(); const time = '2026-10-18T10:00:00.000Z';
    const common = id => ({ id, libraryId: library.id, revision: 0, createdAt: time, recordOrigin: 'user_confirmed' });
    library.resources.push({ ...common('resource'), kind: 'article', metadata: emptyMetadata(), summary: null });
    library.sources.push({ ...common('source'), resourceId: 'resource', url: 'https://example.org/article', format: 'html' });
    library.captures.push({ ...common('capture'), sourceId: 'source', inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'selection', version: '1' }, processedAt: time, coverage: [{ component: 'text', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'text/plain', body: 'Actual retained text', hash: '0'.repeat(64) }, errorCode: null });
    const store = createStore({ indexedDB, name: crypto.randomUUID() }); let code;
    try { await store.activate(library); } catch (error) { code = error.code; }
    const current = await store.read(); store.close();
    return { code, current };
  });
  assert.deepEqual(actual, { code: 'CONTENT_HASH_MISMATCH', current: null });
});

test('restore rejects orphan binary entries without retaining hidden bytes or replacing the active library', async () => {
  const actual = await inNode(async () => {
    const { createStore } = await import('../src/lib/v2/store.js');
    const { library, blobs } = await globalThis.imageFixture();
    const store = createStore({ indexedDB, name: crypto.randomUUID() }); await store.activate(library, { blobs });
    const backup = await store.exportBackup();
    backup.library.generation = crypto.randomUUID();
    backup.blobs.push({ id: 'unreferenced-secret', mediaType: 'image/png', bytes: [83, 69, 67, 82, 69, 84] });
    let code;
    try { await store.activate(backup.library, { blobs: backup.blobs, expectedGeneration: library.generation }); } catch (error) { code = error.code; }
    const current = await store.read();
    const after = await store.exportBackup();
    const hidden = await store.getBlob('unreferenced-secret'); store.close();
    return { code, unchangedGeneration: current.generation === library.generation, blobIds: after.blobs.map(item => item.id), hidden };
  });
  assert.deepEqual(actual, { code: 'ORPHAN_BLOB', unchangedGeneration: true, blobIds: ['image-1'], hidden: null });
});

test('image purge removes its binary in the same transaction and rolls both back if binary deletion fails', async () => {
  const actual = await inNode(async () => {
    const { createStore } = await import('../src/lib/v2/store.js');
    const { createCommitCoordinator } = await import('../src/lib/v2/commit.js');
    const { library, blobs } = await globalThis.imageFixture();
    const store = createStore({ indexedDB, name: crypto.randomUUID() }); await store.activate(library, { blobs });
    const coordinator = createCommitCoordinator(store);
    const preconditions = ['resources', 'sources', 'captures'].flatMap(type => library[type].map(record => ({ targetRef: { type, id: record.id }, expectedRevision: record.revision, expectedState: null })));
    const request = await coordinator.prepare(library, { operationId: 'purge-image', operation: 'purge-resource', proposal: { resourceId: 'resource' }, preconditions });
    const purge = next => { next.resources = []; next.sources = []; next.captures = []; };
    const originalDelete = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function(...args) { if (this.name === 'blobs') throw new DOMException('Interrupted image purge', 'QuotaExceededError'); return originalDelete.apply(this, args); };
    let failed = false;
    try { await coordinator.commit(request, purge); } catch { failed = true; }
    finally { IDBObjectStore.prototype.delete = originalDelete; }
    const interrupted = await store.read();
    const retained = await store.getBlob('image-1');
    const interruptedReceipt = await store.getReceipt(request.operationId);
    const finished = await coordinator.commit(request, purge);
    const removed = await store.getBlob('image-1');
    const backup = await store.exportBackup(); store.close();
    return { failed, interruptedRevision: interrupted.revision, interruptedCaptures: interrupted.captures.length, retainedBytes: [...new Uint8Array(await retained.arrayBuffer())], interruptedReceipt, revision: finished.currentRevision, captures: finished.library.captures.length, removed, exportedBlobs: backup.blobs.length };
  });
  assert.deepEqual(actual, { failed: true, interruptedRevision: 0, interruptedCaptures: 1, retainedBytes: [0, 255, 17], interruptedReceipt: null, revision: 1, captures: 0, removed: null, exportedBlobs: 0 });
});

test('formal library and receipt reads do not load unrelated binary records', async () => {
  const actual = await inNode(async () => {
    const { createStore } = await import('../src/lib/v2/store.js');
    const { library, blobs } = await globalThis.imageFixture();
    const store = createStore({ indexedDB, name: crypto.randomUUID() }); await store.activate(library, { blobs });
    const originalGetAll = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function(...args) { if (this.name === 'blobs') throw new Error('A formal read loaded all image Blobs'); return originalGetAll.apply(this, args); };
    try {
      const read = await store.read(); const receipt = await store.getReceipt('missing'); const image = await store.getBlob('image-1');
      return { resourceCount: read.resources.length, receipt, bytes: [...new Uint8Array(await image.arrayBuffer())] };
    } finally { IDBObjectStore.prototype.getAll = originalGetAll; store.close(); }
  });
  assert.deepEqual(actual, { resourceCount: 1, receipt: null, bytes: [0, 255, 17] });
});
