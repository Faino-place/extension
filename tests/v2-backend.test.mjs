import test from 'node:test';
import assert from 'node:assert/strict';
// In-memory IndexedDB (dev dependency, tests only) injected through createStore({ indexedDB }).
import { indexedDB, IDBObjectStore } from 'fake-indexeddb';


async function run(fn, { local: seeded = {} } = {}) {
  return (async () => {
    const { createBackend } = await import('../src/lib/v2/backend.js');
    const { createStore } = await import('../src/lib/v2/store.js');
    const { hashValue, COLLECTIONS } = await import('../src/lib/v2/contract.js');
    const local = structuredClone(seeded), session = {}, notices = [], invalidations = [];
    const area = data => ({
      async get(keys) { if (keys === null) return structuredClone(data); if (typeof keys === 'string') return Object.hasOwn(data, keys) ? { [keys]: structuredClone(data[keys]) } : {}; return Object.fromEntries((Array.isArray(keys) ? keys : Object.keys(keys)).filter(key => Object.hasOwn(data, key)).map(key => [key, structuredClone(data[key])])); },
      async set(value) { Object.assign(data, structuredClone(value)); },
      async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key]; },
    });
    const chrome = { storage: { local: area(local), session: area(session) }, runtime: { async sendMessage(value) { notices.push(structuredClone(value)); } } };
    const name = crypto.randomUUID(); const openSafety = () => createStore({ indexedDB, name: `${name}.safety` });
    const invalidateDrafts = event => { invalidations.push(event); };
    let store = createStore({ indexedDB, name }); let backend = createBackend(chrome, { store, openSafety, invalidateDrafts });
    await backend.read();
    const contextFor = async (operationId = crypto.randomUUID(), additions = {}) => {
      const current = await backend.read();
      return { operationId, generation: current.generation, baseRevision: current.revision, recordRevisions: Object.fromEntries(COLLECTIONS.filter(type => type !== 'commits').flatMap(type => current[type].map(record => [`${type}:${record.id}`, record.revision]))), ...additions };
    };
    const execute = async (operation, input, additions = {}) => backend.execute(operation, input, await contextFor(crypto.randomUUID(), additions));
    const createProject = async () => { const saved = await execute('create-project', { name: 'Exploration', question: 'Why?' }); return saved.resultRefs.find(ref => ref.type === 'projects').id; };
    const entryOf = result => result.library.entries.find(record => record.id === result.resultRefs.find(ref => ref.type === 'entries').id);
    const selected = (resource, field) => resource.metadata[field].values.find(value => value.id === resource.metadata[field].selectedId);
    const restart = async () => { store.close(); store = createStore({ indexedDB, name }); backend = createBackend(chrome, { store, openSafety, invalidateDrafts }); await backend.read(); return backend; };
    try { return await fn({ get backend() { return backend; }, get store() { return store; }, chrome, local, session, notices, invalidations, contextFor, execute, createProject, entryOf, selected, restart, hashValue }); }
    finally { store.close(); }
  })();
}

test('a bibliographic DOI save can gain its first access URL while all saved uses and identity remain valid', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf }) => {
    const projectId = await createProject();
    const first = await execute('save-entry', { projectId, target: { title: 'Printed work', doi: '10.1234/identity' } });
    const original = entryOf(first);
    const second = await execute('save-entry', { projectId, target: { title: 'Printed work', doi: '10.1234/identity', url: 'https://example.org/paper.pdf#page=3' } });
    const current = await backend.read();
    return { initialSource: original.sourceId, resources: current.resources.length, sources: current.sources.map(source => source.url), uses: current.entries.length, oneIdentity: current.entries.every(entry => entry.resourceId === original.resourceId), allOpenable: current.entries.every(entry => current.sources.some(source => source.id === entry.sourceId)), originalUseRetained: current.entries.some(entry => entry.id === original.id), revision: second.currentRevision };
  });
  assert.deepEqual(actual, { initialSource: null, resources: 1, sources: ['https://example.org/paper.pdf#page=3'], uses: 2, oneIdentity: true, allOpenable: true, originalUseRetained: true, revision: 3 });
});

test('saved captured metadata preserves its retained basis and a later correction appends user provenance', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf, selected }) => {
    const projectId = await createProject();
    const target = { title: 'Observed title', authors: ['Original Author'], year: '2025', doi: '10.1234/observed', url: 'https://example.org/observed' };
    const saved = await execute('save-entry', { projectId, target, evidence: { original: target, observedAt: '2026-10-18T10:00:00.000Z', method: { name: 'page-metadata', version: '1' } } });
    const entry = entryOf(saved); const resource = saved.library.resources.find(resource => resource.id === entry.resourceId);
    const captured = selected(resource, 'title'); const capture = saved.library.captures.find(capture => capture.id === captured.origin.captureId);
    await execute('update-resource', { resourceId: resource.id, patch: { metadata: { title: 'User corrected title' } } });
    const current = await backend.read(); const edited = current.resources.find(record => record.id === resource.id); const retained = current.captures.find(record => record.id === capture.id);
    return { capturedOrigin: captured.origin.kind, captureCount: current.captures.length, content: capture.content.body.metadata.title, coverage: capture.coverage, sourceMatches: capture.sourceId === entry.sourceId, newOrigin: selected(edited, 'title').origin.kind, selected: selected(edited, 'title').value, oldValueRetained: edited.metadata.title.values.some(value => value.id === captured.id && value.origin.kind === 'capture' && value.value === 'Observed title'), evidenceUnchanged: JSON.stringify(retained) === JSON.stringify(capture), receiptLeaksBody: JSON.stringify(current.commits).includes('Observed title') };
  });
  assert.deepEqual(actual, { capturedOrigin: 'capture', captureCount: 1, content: 'Observed title', coverage: [{ component: 'metadata', extent: 'partial' }], sourceMatches: true, newOrigin: 'user', selected: 'User corrected title', oldValueRetained: true, evidenceUnchanged: true, receiptLeaksBody: false });
});

test('a correction made before confirmation is user-authored while unchanged acquired fields remain capture-authored', async () => {
  const actual = await run(async ({ execute, createProject, entryOf, selected }) => {
    const projectId = await createProject(); const original = { title: 'Raw title', authors: ['Captured Author'], url: 'https://example.org/manual-correction' };
    const saved = await execute('save-entry', { projectId, target: { ...original, title: 'User final title' }, evidence: { original, observedAt: '2026-10-18T10:00:00.000Z', method: { name: 'page-metadata', version: '1' } } });
    const entry = entryOf(saved); const resource = saved.library.resources.find(record => record.id === entry.resourceId);
    return { titleOrigin: selected(resource, 'title').origin.kind, authorOrigin: selected(resource, 'authors').origin.kind, rawTitle: saved.library.captures[0].content.body.metadata.title };
  });
  assert.deepEqual(actual, { titleOrigin: 'user', authorOrigin: 'capture', rawTitle: 'Raw title' });
});

test('an identical save retries after backend recreation and after deletion without creating another use', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject(); const input = { projectId, target: { title: 'Retry material', url: 'https://example.org/retry' }, reason: 'Original intent' };
    const originalContext = await env.contextFor('stable-save');
    const first = await env.backend.execute('save-entry', input, originalContext); const entry = env.entryOf(first);
    await env.restart();
    const replay = await env.backend.execute('save-entry', structuredClone(input), structuredClone(originalContext));
    await env.execute('remove-entry', { entryId: entry.id });
    const afterRemoval = await env.backend.execute('save-entry', structuredClone(input), structuredClone(originalContext));
    return { firstRevision: first.committedRevision, replayed: replay.replayed, sameResults: JSON.stringify(first.resultRefs) === JSON.stringify(replay.resultRefs), afterRemovalReplayed: afterRemoval.replayed, count: afterRemoval.library.entries.length, materialRetained: afterRemoval.library.resources.length, currentRevision: afterRemoval.currentRevision, originalCommittedRevision: afterRemoval.committedRevision, saveReceipts: (await env.store.exportBackup()).library.commits.filter(receipt => receipt.operationId === 'stable-save').length };
  });
  assert.deepEqual(actual, { firstRevision: 2, replayed: true, sameResults: true, afterRemovalReplayed: true, count: 0, materialRetained: 1, currentRevision: 3, originalCommittedRevision: 2, saveReceipts: 1 });
});

test('changing saved content while reusing an operation ID is rejected by the application boundary', async () => {
  const actual = await run(async ({ backend, createProject, contextFor }) => {
    const projectId = await createProject(); const context = await contextFor('same-operation');
    const input = { projectId, target: { title: 'Original', url: 'https://example.org/original' } };
    await backend.execute('save-entry', input, context); let code;
    try { await backend.execute('save-entry', { ...input, target: { ...input.target, title: 'Changed' } }, context); } catch (error) { code = error.code; }
    const library = await backend.read();
    return { code, entries: library.entries.length, revision: library.revision, titles: library.resources.map(resource => resource.metadata.title.values.map(value => value.value)).flat() };
  });
  assert.deepEqual(actual, { code: 'OPERATION_CONFLICT', entries: 1, revision: 2, titles: ['Original'] });
});

test('purging an upstream resource removes its excerpt but preserves surviving unrelated exploration relations', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf, local }) => {
    const projectId = await createProject();
    const a = entryOf(await execute('save-entry', { projectId, target: { title: 'Private upstream A', url: 'https://example.org/a' } }));
    const b = entryOf(await execute('save-entry', { projectId, parentId: a.id, target: { title: 'B', url: 'https://example.org/b' }, source: { title: 'Private upstream A', url: 'https://example.org/a', quote: 'Sensitive upstream quotation', anchor: { exact: 'Sensitive upstream quotation', prefix: '', suffix: '', fragment: '#passage' } }, quote: 'Sensitive upstream quotation' }));
    const c = entryOf(await execute('save-entry', { projectId, parentId: b.id, target: { title: 'C', url: 'https://example.org/c' } }));
    local['readingTrail.v1'] = { privateText: 'Sensitive upstream quotation' };
    const scope = await backend.purgeScope(a.resourceId); await execute('purge-resource', { resourceId: a.resourceId, scope });
    const current = await backend.read(); const backup = await backend.backup();
    return { entries: current.entries.map(entry => entry.id).sort(), expectedEntries: [b.id, c.id].sort(), bExcerpts: current.entries.find(entry => entry.id === b.id).excerpts, relationCount: current.relations.length, relationSurvives: current.relations.some(relation => relation.fromEntryId === b.id && relation.toEntryId === c.id), staleRelation: current.relations.some(relation => relation.fromEntryId === a.id), orphanAnchors: current.anchors.length, leakedText: JSON.stringify(backup).includes('Sensitive upstream quotation'), rollbackPresent: Object.hasOwn(local, 'readingTrail.v1') };
  });
  assert.deepEqual(actual.entries, actual.expectedEntries);
  assert.deepEqual(actual.bExcerpts, []);
  assert.equal(actual.relationCount, 1);
  assert.equal(actual.relationSurvives, true);
  assert.equal(actual.staleRelation, false);
  assert.equal(actual.orphanAnchors, 0);
  assert.equal(actual.leakedText, false);
  assert.equal(actual.rollbackPresent, false);
});

test('resource purge removes accepted image bodies and bytes and retries pending legacy cleanup without another commit', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf, contextFor, local, chrome, hashValue, store }) => {
    const projectId = await createProject(); const target = { title: 'Private image material', url: 'https://example.org/private-image' };
    const first = await execute('save-entry', { projectId, target }); const initialEntry = entryOf(first); const library = first.library;
    const bytes = new Uint8Array([137, 80, 78, 71]); const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');
    const time = '2026-10-18T10:00:00.000Z';
    const body = { image: { blobId: 'private-crop', hash, mediaType: 'image/png', width: 1, height: 1, byteSize: 4 }, screenshot: { width: 2, height: 2, devicePixelRatio: 1, url: target.url, capturedAt: time }, selection: { x: 0, y: 0, width: 1, height: 1 } };
    const capture = { id: 'private-capture', libraryId: library.id, revision: 0, createdAt: null, recordOrigin: 'user_confirmed', sourceId: initialEntry.sourceId, inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'screenshot', version: '1' }, processedAt: time, coverage: [{ component: 'image', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'application/json', body, hash: await hashValue(body) }, errorCode: null };
    await execute('save-entry', { projectId, target, captures: [capture], captureIds: [capture.id] }, { blobs: [{ id: 'private-crop', blob: new Blob([bytes], { type: 'image/png' }) }] });
    local['readingTrail.v1'] = { retainedPrivateTitle: target.title };
    const scope = await backend.purgeScope(initialEntry.resourceId); const input = { resourceId: initialEntry.resourceId, scope }; const requestContext = await contextFor('purge-image');
    const remove = chrome.storage.local.remove; let failures = 1;
    chrome.storage.local.remove = async keys => { if (failures > 0) { failures--; throw new Error('Injected local storage interruption'); } return remove(keys); };
    let cleanupCode;
    try { await backend.execute('purge-resource', input, requestContext); } catch (error) { cleanupCode = error.code; }
    const formalAfterFirst = await backend.read(); const imageAfterFirst = await store.getBlob('private-crop');
    const retry = await backend.execute('purge-resource', input, requestContext); const backup = await backend.backup();
    return { cleanupCode, resources: formalAfterFirst.resources.length, captures: formalAfterFirst.captures.length, imageAfterFirst, retryReplayed: retry.replayed, sameRevision: retry.currentRevision === formalAfterFirst.revision, rollbackPresent: Object.hasOwn(local, 'readingTrail.v1'), backupBlobCount: backup.blobs.length, titleLeaked: JSON.stringify(backup).includes(target.title), receipts: retry.library.commits.filter(receipt => receipt.operationId === 'purge-image').length };
  });
  assert.deepEqual(actual, { cleanupCode: 'LEGACY_CLEANUP_PENDING', resources: 0, captures: 0, imageAfterFirst: null, retryReplayed: true, sameRevision: true, rollbackPresent: false, backupBlobCount: 0, titleLeaked: false, receipts: 1 });
});

test('v2 restore preserves all formal references while changing generation and rejecting stale writes', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf, contextFor, session }) => {
    const projectId = await createProject();
    const a = entryOf(await execute('save-entry', { projectId, target: { title: 'A', url: 'https://example.org/a' }, conceptNames: ['Evidence'] }));
    await execute('defer-entry', { projectId, parentId: a.id, target: { title: 'B', url: 'https://example.org/b' }, source: { url: 'https://example.org/a', title: 'A', quote: 'Retained trigger', anchor: { exact: 'Retained trigger', fragment: '#spot' } }, quote: 'Retained trigger' });
    const original = await backend.read(); const backup = await backend.backup(); const staleContext = await contextFor('pre-restore-command');
    session['wend.work.1'] = { selectedEntryId: a.id }; session['unrelated.preference'] = 'keep';
    await backend.clear(await contextFor());
    const restored = await backend.restore(backup, await contextFor()); let staleCode;
    try { await backend.execute('update-entry', { entryId: a.id, patch: { reason: 'Stale' } }, staleContext); } catch (error) { staleCode = error.code; }
    const current = await backend.read();
    const comparable = value => ({ ...value, generation: '' });
    return { sameData: JSON.stringify(comparable(current)) === JSON.stringify(comparable(original)), changedGeneration: restored.generation !== original.generation && restored.generation !== backup.library.generation, staleCode, entries: current.entries.length, sources: current.sources.length, anchors: current.anchors.length, relations: current.relations.length, topics: current.topics.length, later: current.entries.filter(entry => entry.followUpState === 'later').length, workRemoved: !Object.hasOwn(session, 'wend.work.1'), preferenceRetained: session['unrelated.preference'] };
  });
  assert.deepEqual(actual, { sameData: true, changedGeneration: true, staleCode: 'STALE_GENERATION', entries: 2, sources: 2, anchors: 1, relations: 1, topics: 1, later: 1, workRemoved: true, preferenceRetained: 'keep' });
});

test('writes without reviewed generation are rejected and notices carry scope without saved bodies', async () => {
  const actual = await run(async ({ backend, execute, notices }) => {
    let code;
    try { await backend.execute('create-project', { name: 'Should not exist' }, { operationId: 'missing-generation' }); } catch (error) { code = error.code; }
    const empty = await backend.read(); await execute('create-project', { name: 'Private project name' });
    return { code, rejectedRevision: empty.revision, rejectedProjects: empty.projects.length, notices: notices.length, keys: Object.keys(notices[0]).sort(), bodyLeaked: JSON.stringify(notices).includes('Private project name') };
  });
  assert.deepEqual(actual, { code: 'MISSING_CONTEXT', rejectedRevision: 0, rejectedProjects: 0, notices: 1, keys: ['generation', 'libraryId', 'revision', 'type'], bodyLeaked: false });
});

test('same DOI retains HTML and PDF access Sources while conflicting DOI at one URL keeps separate identity', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf, selected }) => {
    const projectId = await createProject();
    const a = entryOf(await execute('save-entry', { projectId, target: { title: 'Original title', doi: '10.1234/a', url: 'https://example.org/article#/route?item=1', format: 'html' } }));
    const pdf = entryOf(await execute('save-entry', { projectId, target: { title: 'Later provider title', doi: '10.1234/a', url: 'https://example.org/download.pdf#page=7', format: 'pdf' } }));
    const conflict = entryOf(await execute('save-entry', { projectId, target: { title: 'Different work', doi: '10.1234/b', url: 'https://example.org/article#/route?item=1', format: 'html' } }));
    const library = await backend.read(); const resource = library.resources.find(resource => resource.id === a.resourceId);
    return { resourceCount: library.resources.length, sourceCount: library.sources.length, sameResource: a.resourceId === pdf.resourceId, conflictSeparate: a.resourceId !== conflict.resourceId, savedUrls: [a, pdf, conflict].map(entry => library.sources.find(source => source.id === entry.sourceId).url), selectedTitle: selected(resource, 'title').value, candidateRetained: resource.metadata.title.values.some(value => value.value === 'Later provider title') };
  });
  assert.deepEqual(actual, { resourceCount: 2, sourceCount: 3, sameResource: true, conflictSeparate: true, savedUrls: ['https://example.org/article#/route?item=1', 'https://example.org/download.pdf#page=7', 'https://example.org/article#/route?item=1'], selectedTitle: 'Original title', candidateRetained: true });
});

test('a deferred resume accepts unrelated updates but detects a changed target Entry', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf, contextFor, store }) => {
    const projectId = await createProject();
    const entry = entryOf(await execute('defer-entry', { projectId, target: { title: 'Later', url: 'https://example.org/later' } }));
    const resumeContext = await contextFor('resume-after-unrelated');
    await execute('create-project', { name: 'Unrelated project' });
    const resumed = await backend.execute('resume-entry', { entryId: entry.id }, resumeContext);
    await execute('mark-later', { entryId: entry.id });
    const staleContext = await contextFor('stale-resume');
    await execute('update-entry', { entryId: entry.id, patch: { reason: 'New user correction' } });
    let code;
    try { await backend.execute('resume-entry', { entryId: entry.id }, staleContext); } catch (error) { code = error.code; }
    const current = await backend.read(); const finalEntry = current.entries.find(record => record.id === entry.id);
    return { resumedState: resumed.library.entries.find(record => record.id === entry.id).followUpState, code, stateAfterStale: finalEntry.followUpState, reason: finalEntry.reason, resources: current.resources.length, entries: current.entries.length, resumeReceipts: (await store.exportBackup()).library.commits.filter(receipt => receipt.operation === 'resume-entry').length };
  });
  assert.deepEqual(actual, { resumedState: 'resumed', code: 'STALE_PRECONDITION', stateAfterStale: 'later', reason: 'New user correction', resources: 1, entries: 1, resumeReceipts: 1 });
});

test('application backup and restore preserve image bytes, metadata origins and Relation Anchor references together', async () => {
  const actual = await run(async ({ backend, execute, createProject, entryOf, contextFor, hashValue, store }) => {
    const projectId = await createProject(); const target = { title: 'Observed image page', url: 'https://example.org/with-image' }; const time = '2026-10-18T10:00:00.000Z';
    const initial = await execute('save-entry', { projectId, target, evidence: { original: target, observedAt: time, method: { name: 'page-metadata', version: '1' } } });
    const first = entryOf(initial); const library = initial.library;
    const bytes = new Uint8Array([137, 80, 78, 71]); const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');
    const common = id => ({ id, libraryId: library.id, revision: 0, createdAt: null, recordOrigin: 'user_confirmed' });
    const body = { image: { blobId: 'retained-image', hash, mediaType: 'image/png', width: 1, height: 1, byteSize: 4 }, screenshot: { width: 2, height: 2, devicePixelRatio: 1, url: target.url, capturedAt: time }, selection: { x: 0, y: 0, width: 1, height: 1 } };
    const capture = { ...common('image-capture'), sourceId: first.sourceId, inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'screenshot', version: '1' }, processedAt: time, coverage: [{ component: 'image', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'application/json', body, hash: await hashValue(body) }, errorCode: null };
    const anchor = { ...common('image-anchor'), sourceId: first.sourceId, captureId: capture.id, selector: { type: 'image_region', x: 0, y: 0, width: 1, height: 1 }, fallbackSelectors: [], match: { state: 'unverified', method: null, checkedAt: null } };
    const imageUse = entryOf(await execute('save-entry', { projectId, parentId: first.id, target, captures: [capture], anchors: [anchor], captureIds: [capture.id] }, { blobs: [{ id: 'retained-image', blob: new Blob([bytes], { type: 'image/png' }) }] }));
    await execute('defer-entry', { projectId, parentId: imageUse.id, target: { title: 'Follow image', url: 'https://example.org/follow-image' }, triggerAnchorIds: [anchor.id] });
    const original = (await store.exportBackup()).library; const backup = await backend.backup();
    await backend.clear(await contextFor()); const restored = await backend.restore(backup, await contextFor());
    const blob = await store.getBlob('retained-image'); const restoredBackup = await backend.backup();
    const comparable = value => ({ ...value, generation: '' });
    return { sameData: JSON.stringify(comparable(original)) === JSON.stringify(comparable(restored)), imageBytes: [...new Uint8Array(await blob.arrayBuffer())], backupBytes: [...Buffer.from(restoredBackup.blobs[0].data, 'base64')], backupEncoding: restoredBackup.blobs[0].encoding, captureCount: restored.captures.length, anchorCount: restored.anchors.length, relationHasImageAnchor: restored.relations.some(relation => relation.fromEntryId === imageUse.id && relation.triggerAnchorIds.includes(anchor.id)), metadataOrigin: restored.resources.find(resource => resource.id === first.resourceId).metadata.title.values[0].origin.kind, generationChanged: restored.generation !== original.generation };
  });
  assert.deepEqual(actual, { sameData: true, imageBytes: [137, 80, 78, 71], backupBytes: [137, 80, 78, 71], backupEncoding: 'base64', captureCount: 2, anchorCount: 1, relationHasImageAnchor: true, metadataOrigin: 'capture', generationChanged: true });
});

test('a completed clear resumes pending legacy and session cleanup after backend recreation without clearing formal data twice', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject();
    await env.execute('save-entry', { projectId, target: { title: 'Clear private material', url: 'https://example.org/clear-private' } });
    const clearContext = await env.contextFor();
    env.local['readingTrail.v1'] = { body: 'Old private rollback content' };
    const privateKeys = ['preview.1', 'referenceNav.1', 'error.1', 'notice.1', 'wend.work.1', 'wend.processingJobs.1'];
    for (const key of privateKeys) env.session[key] = { privateText: 'Old private session content', target: { url: 'https://example.org/clear-private' } };
    env.session['unrelated.preference'] = 'preserve';
    const remove = env.chrome.storage.local.remove;
    env.chrome.storage.local.remove = async keys => { if (keys === 'readingTrail.v1') throw new Error('Rollback deletion interrupted'); return remove(keys); };
    let code;
    try { await env.backend.clear(clearContext); } catch (error) { code = error.code; }
    const committed = await env.store.read();
    const oldCachePresentAfterFailure = privateKeys.some(key => Object.hasOwn(env.session, key));
    env.chrome.storage.local.remove = remove;
    await env.restart();
    const recovered = await env.backend.read();
    return { code, formalCommitted: committed.entries.length === 0 && committed.projects.length === 0 && committed.revision === 0, scopeChanged: committed.generation !== clearContext.generation, oldCachePresentAfterFailure, sameGeneration: recovered.generation === committed.generation, revision: recovered.revision, commitCount: recovered.commits.length, rawLegacyRemoved: !Object.hasOwn(env.local, 'readingTrail.v1'), privateCachesRemoved: privateKeys.every(key => !Object.hasOwn(env.session, key)), markerRemoved: !Object.hasOwn(env.local, 'wend.clearCleanup'), preference: env.session['unrelated.preference'], draftsCleared: env.invalidations.map(event => event.reason) };
  });
  assert.deepEqual(actual, { code: 'LEGACY_CLEANUP_PENDING', formalCommitted: true, scopeChanged: true, oldCachePresentAfterFailure: true, sameGeneration: true, revision: 0, commitCount: 0, rawLegacyRemoved: true, privateCachesRemoved: true, markerRemoved: true, preference: 'preserve', draftsCleared: ['clear', 'clear'] });
});

test('pending clear cleanup survives expiration of the browser session and never reimports raw private rollback data', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject();
    await env.execute('save-entry', { projectId, target: { title: 'Before clear', url: 'https://example.org/before-clear' } });
    env.local['readingTrail.v1'] = { body: 'Must not reappear after browser restart' };
    const originalRemove = env.chrome.storage.local.remove;
    env.chrome.storage.local.remove = async keys => { if (keys === 'readingTrail.v1') throw new Error('Disk temporarily unavailable'); return originalRemove(keys); };
    try { await env.backend.clear(await env.contextFor()); } catch {}
    const cleared = await env.store.read();
    for (const key of Object.keys(env.session)) delete env.session[key];
    env.chrome.storage.local.remove = originalRemove;
    await env.restart();
    const recovered = await env.backend.read();
    return { rawRemoved: !Object.hasOwn(env.local, 'readingTrail.v1'), markerRemoved: !Object.hasOwn(env.local, 'wend.clearCleanup'), sameGeneration: recovered.generation === cleared.generation, entries: recovered.entries.length, projects: recovered.projects.length, revision: recovered.revision, mirrorGeneration: env.session['wend.activeScope'].generation };
  });
  assert.equal(actual.rawRemoved, true);
  assert.equal(actual.markerRemoved, true);
  assert.equal(actual.sameGeneration, true);
  assert.equal(actual.entries, 0);
  assert.equal(actual.projects, 0);
  assert.equal(actual.revision, 0);
  assert.ok(actual.mirrorGeneration);
});

test('purge cleans matching previews and hands drafts to the Draft module, while preserving an unrelated preview and relation', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject();
    const a = env.entryOf(await env.execute('save-entry', { projectId, target: { title: 'Sensitive A', url: 'https://example.org/a' } }));
    const b = env.entryOf(await env.execute('save-entry', { projectId, parentId: a.id, target: { title: 'B', url: 'https://example.org/b' }, source: { title: 'Sensitive A', url: 'https://example.org/a', quote: 'Sensitive A passage' }, quote: 'Sensitive A passage' }));
    const c = env.entryOf(await env.execute('save-entry', { projectId, parentId: b.id, target: { title: 'C', url: 'https://example.org/c' } }));
    const removedKeys = ['preview.1', 'referenceNav.1', 'wend.processingJobs.1'];
    const retainedKeys = ['preview.2', 'referenceNav.2', 'wend.processingJobs.2'];
    for (const key of removedKeys) env.session[key] = { target: { url: 'https://example.org/a#page=3' }, text: 'Sensitive A passage' };
    for (const key of retainedKeys) env.session[key] = { target: { url: 'https://example.org/b' }, text: 'Unfinished user text for B' };
    const retainedBefore = Object.fromEntries(retainedKeys.map(key => [key, structuredClone(env.session[key])]));
    env.local['readingTrail.v1'] = { body: 'Sensitive A passage' };
    await env.execute('purge-resource', { resourceId: a.resourceId, scope: await env.backend.purgeScope(a.resourceId) });
    const library = await env.backend.read();
    const purge = env.invalidations.find(event => event.reason === 'purge');
    const draftRule = { draftA: purge.mentions({ capture: { target: { url: 'https://example.org/a#page=3' } } }), draftB: purge.mentions({ capture: { target: { url: 'https://example.org/b' } }, form: { fields: { title: 'B' } } }) };
    return { draftRule, removed: removedKeys.every(key => !Object.hasOwn(env.session, key)), retained: JSON.stringify(Object.fromEntries(retainedKeys.map(key => [key, env.session[key]]))) === JSON.stringify(retainedBefore), rawRemoved: !Object.hasOwn(env.local, 'readingTrail.v1'), resourceRemoved: !library.resources.some(resource => resource.id === a.resourceId), relationKept: library.relations.some(relation => relation.fromEntryId === b.id && relation.toEntryId === c.id), noPurgedAnchorRefs: library.entries.find(entry => entry.id === b.id).excerpts.length === 0, markerRemoved: Object.keys(env.local).every(key => !key.startsWith('wend.purgeCleanup.')) };
  });
  assert.deepEqual(actual, { draftRule: { draftA: true, draftB: false }, removed: true, retained: true, rawRemoved: true, resourceRemoved: true, relationKept: true, noPurgedAnchorRefs: true, markerRemoved: true });
});

test('a committed purge resumes durable cleanup after browser session expiration without repeating deletion or losing a surviving relation', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject();
    const a = env.entryOf(await env.execute('save-entry', { projectId, target: { title: 'A cleanup', url: 'https://example.org/a-cleanup' } }));
    const b = env.entryOf(await env.execute('save-entry', { projectId, parentId: a.id, target: { title: 'B survives', url: 'https://example.org/b-survives' }, source: { title: 'A cleanup', url: 'https://example.org/a-cleanup', quote: 'A private passage' }, quote: 'A private passage' }));
    const c = env.entryOf(await env.execute('save-entry', { projectId, parentId: b.id, target: { title: 'C survives', url: 'https://example.org/c-survives' } }));
    env.local['readingTrail.v1'] = { body: 'A private passage' };
    env.session['draft.1'] = { target: { url: 'https://example.org/a-cleanup' }, quote: 'A private passage' };
    const requestContext = await env.contextFor('purge-pending-restart');
    const input = { resourceId: a.resourceId, scope: await env.backend.purgeScope(a.resourceId) };
    const remove = env.chrome.storage.local.remove;
    env.chrome.storage.local.remove = async keys => { if (keys === 'readingTrail.v1') throw new Error('Legacy cleanup interrupted'); return remove(keys); };
    let code;
    try { await env.backend.execute('purge-resource', input, requestContext); } catch (error) { code = error.code; }
    const committed = await env.store.read();
    const durableMarkerPresent = Object.keys(env.local).some(key => key.startsWith('wend.purgeCleanup.'));
    for (const key of Object.keys(env.session)) delete env.session[key];
    env.chrome.storage.local.remove = remove;
    await env.restart();
    const recovered = await env.backend.read();
    return { code, durableMarkerPresent, sameRevision: recovered.revision === committed.revision, sameGeneration: recovered.generation === committed.generation, entries: recovered.entries.length, relationSurvives: recovered.relations.some(relation => relation.fromEntryId === b.id && relation.toEntryId === c.id), rawRemoved: !Object.hasOwn(env.local, 'readingTrail.v1'), markersRemoved: Object.keys(env.local).every(key => !key.startsWith('wend.purgeCleanup.')), onePurgeReceipt: recovered.commits.filter(receipt => receipt.operationId === requestContext.operationId).length === 1, textRemoved: !JSON.stringify(await env.backend.backup()).includes('A private passage') };
  });
  assert.deepEqual(actual, { code: 'LEGACY_CLEANUP_PENDING', durableMarkerPresent: true, sameRevision: true, sameGeneration: true, entries: 2, relationSurvives: true, rawRemoved: true, markersRemoved: true, onePurgeReceipt: true, textRemoved: true });
});

test('a rejected stale purge leaves no cleanup marker and does not delete formal data or old rollback content', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject();
    const saved = await env.execute('save-entry', { projectId, target: { title: 'Keep after stale purge', url: 'https://example.org/stale-purge' } });
    const entry = env.entryOf(saved); const input = { resourceId: entry.resourceId, scope: await env.backend.purgeScope(entry.resourceId) };
    const requestContext = await env.contextFor('rejected-purge');
    requestContext.recordRevisions[`resources:${entry.resourceId}`] = 0;
    env.local['readingTrail.v1'] = { body: 'Rollback remains because no purge committed' };
    env.session['draft.1'] = { target: { url: 'https://example.org/stale-purge' }, quote: 'Unfinished user text' };
    let code;
    try { await env.backend.execute('purge-resource', input, requestContext); } catch (error) { code = error.code; }
    const current = await env.backend.read();
    return { code, sameRevision: current.revision === saved.currentRevision, entryRetained: current.entries.some(record => record.id === entry.id), resourceRetained: current.resources.some(record => record.id === entry.resourceId), noReceipt: !current.commits.some(receipt => receipt.operationId === requestContext.operationId), noCleanupMarker: Object.keys(env.local).every(key => !key.startsWith('wend.purgeCleanup.')), rollbackRetained: env.local['readingTrail.v1'].body, draftRetained: !env.invalidations.some(event => event.reason === 'purge') };
  });
  assert.deepEqual(actual, { code: 'STALE_PRECONDITION', sameRevision: true, entryRetained: true, resourceRetained: true, noReceipt: true, noCleanupMarker: true, rollbackRetained: 'Rollback remains because no purge committed', draftRetained: true });
});

test('full clear removes leftover aborted purge markers from current and obsolete generations', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject();
    const saved = await env.execute('save-entry', { projectId, target: { title: 'Clear leftover metadata', url: 'https://example.org/clear-leftover' } });
    const entry = env.entryOf(saved);
    env.local['wend.purgeCleanup.aborted-current'] = { generation: saved.library.generation, resourceId: entry.resourceId, sourceUrls: ['https://example.org/clear-leftover'] };
    env.local['wend.purgeCleanup.aborted-old'] = { generation: 'obsolete-generation', resourceId: 'old-resource', sourceUrls: ['https://example.org/old-private-source'] };
    env.local['readingTrail.v1'] = { body: 'Old rollback content' };
    env.local['unrelated.preference'] = 'preserve';
    const next = await env.backend.clear(await env.contextFor());
    return { entries: next.entries.length, resources: next.resources.length, revision: next.revision, noPurgeMarkers: Object.keys(env.local).every(key => !key.startsWith('wend.purgeCleanup.')), noClearMarker: !Object.hasOwn(env.local, 'wend.clearCleanup'), rollbackRemoved: !Object.hasOwn(env.local, 'readingTrail.v1'), noSourceUrlsRetained: !JSON.stringify(env.local).includes('private-source') && !JSON.stringify(env.local).includes('clear-leftover'), preference: env.local['unrelated.preference'] };
  });
  assert.deepEqual(actual, { entries: 0, resources: 0, revision: 0, noPurgeMarkers: true, noClearMarker: true, rollbackRemoved: true, noSourceUrlsRetained: true, preference: 'preserve' });
});

// ---- Data safety (FAI-61): migration failure, large backups, the safety copy before a restore.
const legacyTree = () => ({ version: 1, projects: [{ id: 'p', name: 'Old trail', question: '', createdAt: '2025-01-01T00:00:00.000Z' }], documents: [{ id: 'd', url: 'https://example.org/old', title: 'Old page', createdAt: '2025-01-01T00:00:00.000Z' }], concepts: [], entries: [
  { id: 'e1', projectId: 'p', documentId: 'd', parentId: 'e2', source: null, quote: 'First old quote', reason: '', question: '', status: 'open', conceptIds: [], createdAt: '2025-01-01T00:00:00.000Z' },
  { id: 'e2', projectId: 'p', documentId: 'd', parentId: 'e1', source: null, quote: 'Second old quote', reason: '', question: '', status: 'open', conceptIds: [], createdAt: '2025-01-01T00:00:00.000Z' }] });

test('a successful v1 migration keeps the old value unchanged as the copy from before the upgrade', async () => {
  const old = legacyTree(); old.entries[0].parentId = null;
  const actual = await run(async ({ backend, local }) => ({ entries: (await backend.read()).entries.length, rawUnchanged: JSON.stringify(local['readingTrail.v1']) === JSON.stringify(old), status: await backend.migrationStatus() }), { local: { 'readingTrail.v1': old } });
  assert.deepEqual(actual, { entries: 2, rawUnchanged: true, status: null });
});

test('a failed v1 migration keeps the old data unchanged, reports it once and lets the user keep reading', async () => {
  const old = legacyTree();
  const actual = await run(async ({ backend, execute, createProject, local, restart }) => {
    const status = await backend.migrationStatus();
    const projectId = await createProject();
    await execute('save-entry', { projectId, target: { title: 'New page', url: 'https://example.org/new' } });
    await backend.markMigrationNoticeSeen();
    await restart();
    const after = await backend.read();
    return { failed: status?.failed, legacyRetained: status?.legacyRetained, noticeSeen: (await backend.migrationStatus()).noticeSeen, rawUnchanged: JSON.stringify(local['readingTrail.v1']) === JSON.stringify(old), downloaded: JSON.stringify(await backend.legacyData()) === JSON.stringify(old), entries: after.entries.length };
  }, { local: { 'readingTrail.v1': old } });
  assert.deepEqual(actual, { failed: true, legacyRetained: true, noticeSeen: true, rawUnchanged: true, downloaded: true, entries: 1 });
});

test('after a failed migration, purging new material keeps the only copy of the old data and full clear removes it', async () => {
  const old = legacyTree();
  const actual = await run(async ({ backend, execute, createProject, entryOf, contextFor, local }) => {
    const projectId = await createProject();
    const saved = entryOf(await execute('save-entry', { projectId, target: { title: 'New page', url: 'https://example.org/new' } }));
    await execute('purge-resource', { resourceId: saved.resourceId, scope: await backend.purgeScope(saved.resourceId) });
    const keptAfterPurge = JSON.stringify(local['readingTrail.v1']) === JSON.stringify(old);
    await backend.clear(await contextFor());
    return { keptAfterPurge, removedByClear: !Object.hasOwn(local, 'readingTrail.v1'), status: await backend.migrationStatus() };
  }, { local: { 'readingTrail.v1': old } });
  assert.deepEqual(actual, { keptAfterPurge: true, removedByClear: true, status: null });
});

// The panel and the worker exchange a backup through these messages; each must stay under Chrome's 64 MiB message cap.
const MESSAGE_CAP = 64 * 1024 * 1024;
function transport(env) {
  const sizes = [];
  const routes = {
    'backup-v2': () => env.backend.backup({ blobData: false }),
    'backup-blob': ({ id }) => env.backend.backupBlob(id),
    'restore-blob': ({ stagingId, blob }) => env.backend.stageRestoreBlob(stagingId, blob),
    import: async ({ data, stagingId }) => env.backend.restore(data, { ...await env.contextFor(), stagingId }),
  };
  const call = async (type, extra = {}) => { sizes.push(JSON.stringify({ type, ...extra }).length); const result = await routes[type](extra); sizes.push(JSON.stringify(result ?? null).length); return result; };
  return { call, sizes };
}
async function addImage(env, projectId, index, byteSize) {
  const target = { title: `Image page ${index}`, url: `https://example.org/image-${index}` }, time = '2026-10-18T10:00:00.000Z';
  const first = env.entryOf(await env.execute('save-entry', { projectId, target }));
  const bytes = new Uint8Array(byteSize).fill(index + 1); bytes[0] = 137;
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');
  const library = await env.backend.read(), blobId = `image-${index}`;
  const body = { image: { blobId, hash, mediaType: 'image/png', width: 1, height: 1, byteSize }, screenshot: { width: 2, height: 2, devicePixelRatio: 1, url: target.url, capturedAt: time }, selection: { x: 0, y: 0, width: 1, height: 1 } };
  const capture = { id: `capture-${index}`, libraryId: library.id, revision: 0, createdAt: null, recordOrigin: 'user_confirmed', sourceId: first.sourceId, inputCaptureIds: [], observedAt: time, result: 'succeeded', method: { name: 'screenshot', version: '1' }, processedAt: time, coverage: [{ component: 'image', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'application/json', body, hash: await env.hashValue(body) }, errorCode: null };
  await env.execute('save-entry', { projectId, parentId: first.id, target, captures: [capture], captureIds: [capture.id] }, { blobs: [{ id: blobId, blob: new Blob([bytes], { type: 'image/png' }) }] });
  return { blobId, hash };
}
const digest = async blob => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(n => n.toString(16).padStart(2, '0')).join('');

test('a library over 64 MiB with images backs up to one file and restores completely, one image per message', async () => {
  const { exportBackupFile, restoreBackupFile } = await import('../src/lib/v2/backup-transfer.js');
  const actual = await run(async env => {
    const projectId = await env.createProject();
    const images = []; for (let index = 0; index < 4; index++) images.push(await addImage(env, projectId, index, 17 * 1024 * 1024));
    const original = await env.backend.read(), { call, sizes } = transport(env);
    const file = await exportBackupFile(call);
    const parsed = JSON.parse(await file.text());
    await env.backend.clear(await env.contextFor());
    await restoreBackupFile(call, parsed);
    const restored = await env.backend.read(), comparable = value => ({ ...value, generation: '' });
    const hashes = []; for (const { blobId } of images) hashes.push(await digest(await env.store.getBlob(blobId)));
    return { over64MiB: file.size > MESSAGE_CAP, version: parsed.version, numberArrays: parsed.blobs.some(entry => Array.isArray(entry.bytes)), largestMessageUnderCap: Math.max(...sizes) < MESSAGE_CAP, sameData: JSON.stringify(comparable(restored)) === JSON.stringify(comparable(original)), sameImages: hashes.join() === images.map(image => image.hash).join() };
  });
  assert.deepEqual(actual, { over64MiB: true, version: 3, numberArrays: false, largestMessageUnderCap: true, sameData: true, sameImages: true });
});

test('a v0.9.0 backup with images as number arrays still restores through the panel transfer', async () => {
  const { restoreBackupFile } = await import('../src/lib/v2/backup-transfer.js');
  const actual = await run(async env => {
    const projectId = await env.createProject(); const image = await addImage(env, projectId, 0, 4096);
    const current = await env.backend.backup();
    // The shape v0.9.0 wrote: format version 2, bytes as a JSON number array.
    const old = { format: 'wend-backup', version: 2, library: current.library, blobs: current.blobs.map(({ id, mediaType, data }) => ({ id, mediaType, bytes: [...Buffer.from(data, 'base64')] })) };
    await env.backend.clear(await env.contextFor());
    const { call } = transport(env); await restoreBackupFile(call, JSON.parse(JSON.stringify(old)));
    return { entries: (await env.backend.read()).entries.length, sameImage: await digest(await env.store.getBlob(image.blobId)) === image.hash };
  });
  assert.deepEqual(actual, { entries: 2, sameImage: true });
});

test('a restore keeps a safety copy first, and one undo returns the library and its images to before the restore', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject();
    await env.execute('save-entry', { projectId, target: { title: 'In the old backup', url: 'https://example.org/old-backup' } });
    const oldBackup = await env.backend.backup();
    const image = await addImage(env, projectId, 1, 2048);
    const before = (await env.store.exportBackup()).library;
    await env.backend.restore(oldBackup, await env.contextFor());
    const afterRestore = await env.backend.read(), offered = await env.backend.restoreSafety();
    await env.restart();
    const undone = await env.backend.undoRestore(await env.contextFor());
    const comparable = value => ({ ...value, generation: '' });
    return { restoredEntries: afterRestore.entries.length, offered: offered && { entries: offered.entries, projects: offered.projects }, sameAsBefore: JSON.stringify(comparable(undone)) === JSON.stringify(comparable(before)), newGeneration: undone.generation !== before.generation && undone.generation !== afterRestore.generation, sameImage: await digest(await env.store.getBlob(image.blobId)) === image.hash, offeredAfterUndo: await env.backend.restoreSafety(), draftsMarkedStale: env.invalidations.map(event => event.reason) };
  });
  assert.deepEqual(actual, { restoredEntries: 1, offered: { entries: 3, projects: 1 }, sameAsBefore: true, newGeneration: true, sameImage: true, offeredAfterUndo: null, draftsMarkedStale: ['restore', 'restore'] });
});

test('a restore with missing images changes nothing, and clear removes the safety copy of an earlier restore', async () => {
  const actual = await run(async env => {
    const projectId = await env.createProject(); await addImage(env, projectId, 2, 1024);
    const full = await env.backend.backup(), before = await env.backend.read();
    let incomplete; try { await env.backend.restore({ ...full, blobs: full.blobs.map(({ id, mediaType }) => ({ id, mediaType })) }, { ...await env.contextFor(), stagingId: 'never-sent' }); } catch (error) { incomplete = error.code; }
    const unchanged = (await env.backend.read()).generation === before.generation && await env.backend.restoreSafety() === null;
    await env.backend.restore(full, await env.contextFor()); const offered = Boolean(await env.backend.restoreSafety());
    await env.backend.clear(await env.contextFor());
    let undo; try { await env.backend.undoRestore(await env.contextFor()); } catch (error) { undo = error.code; }
    return { incomplete, unchanged, offered, afterClear: await env.backend.restoreSafety(), undo, marker: Object.hasOwn(env.local, 'wend.restoreSafety') };
  });
  assert.deepEqual(actual, { incomplete: 'BACKUP_INCOMPLETE', unchanged: true, offered: true, afterClear: null, undo: 'NO_RESTORE_SAFETY', marker: false });
});
