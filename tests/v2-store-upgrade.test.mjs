import test from 'node:test';
import assert from 'node:assert/strict';
// In-memory IndexedDB (dev dependency, tests only) injected through createStore({ indexedDB }).
import { indexedDB } from 'fake-indexeddb';
import { createBackend } from '../src/lib/v2/backend.js';
import { createStore } from '../src/lib/v2/store.js';
import { COLLECTIONS } from '../src/lib/v2/contract.js';

const area = () => { const data = {}; return { async get(keys) { const list = keys === null ? Object.keys(data) : [keys].flat(); return Object.fromEntries(list.filter(key => key in data).map(key => [key, structuredClone(data[key])])); }, async set(value) { Object.assign(data, structuredClone(value)); }, async remove(keys) { for (const key of [keys].flat()) delete data[key]; } }; };
const fakeChrome = () => ({ storage: { local: area(), session: area() }, runtime: { sendMessage: async () => {} } });
const request = value => new Promise((resolve, reject) => { value.onsuccess = () => resolve(value.result); value.onerror = () => reject(value.error); });

/** Version 1 of the local database, as the store created it: one object store per collection and no indexes. */
async function writeVersion1(name, library) {
  const open = indexedDB.open(name, 1);
  open.onupgradeneeded = () => { for (const store of ['_meta', ...COLLECTIONS, 'blobs']) open.result.createObjectStore(store, { keyPath: store === '_meta' ? 'key' : store === 'commits' ? 'operationId' : 'id' }); };
  const db = await request(open);
  const tx = db.transaction(['_meta', ...COLLECTIONS], 'readwrite');
  tx.objectStore('_meta').put({ key: 'library', value: Object.fromEntries(Object.entries(library).filter(([key]) => !COLLECTIONS.includes(key))) });
  for (const type of COLLECTIONS) for (const record of library[type]) tx.objectStore(type).put(record);
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); });
  db.close();
}

test('a version 1 database upgrades in place: records and every receipt are kept, and the receipts become the indexed log', async () => {
  // Realistic content from the real commands: a project, three saves and a purge.
  const source = createStore({ indexedDB, name: crypto.randomUUID() }), backend = createBackend(fakeChrome(), { store: source, openSafety: () => createStore({ indexedDB, name: crypto.randomUUID() }) });
  const context = async () => { const current = await backend.read(); return { generation: current.generation, baseRevision: current.revision }; };
  const projectId = (await backend.execute('create-project', { name: 'Upgrade' }, await context())).resultRefs[0].id;
  for (const n of [1, 2, 3]) await backend.execute('save-entry', { projectId, target: { title: `Article ${n}`, url: `https://example.org/${n}` }, quote: `Passage ${n}`, conceptNames: ['archives'] }, await context());
  const purged = (await backend.read()).entries[0].resourceId;
  await backend.execute('purge-resource', { resourceId: purged, scope: await backend.purgeScope(purged) }, await context());
  const original = (await source.exportBackup()).library;
  source.close(); await source.drop();
  assert.equal(original.commits.length, 5);

  const name = crypto.randomUUID();
  await writeVersion1(name, original);
  const store = createStore({ indexedDB, name });
  const read = await store.read();
  const backup = (await store.exportBackup()).library;
  const receipts = await Promise.all(original.commits.map(receipt => store.getReceipt(receipt.operationId)));
  store.close();

  const db = await request(indexedDB.open(name));
  const log = db.transaction('commits').objectStore('commits');
  const indexes = [...log.indexNames].sort(), version = db.version;
  const purges = await request(log.index('operation').getAll('purge-resource'));
  db.close();

  const records = library => Object.fromEntries(COLLECTIONS.filter(type => type !== 'commits').map(type => [type, [...library[type]].sort((a, b) => a.id.localeCompare(b.id))]));
  assert.equal(version, 2);
  assert.deepEqual(indexes, ['operation', 'revision']);
  assert.deepEqual(records(read), records(original), 'a normal read returns every record');
  assert.deepEqual(read.commits.map(receipt => receipt.operation), ['purge-resource'], 'a normal read loads only the purge receipts');
  assert.deepEqual(purges.map(receipt => receipt.operation), ['purge-resource']);
  assert.deepEqual(backup.commits, [...original.commits].sort((a, b) => a.revision - b.revision), 'the backup holds the whole log in revision order');
  assert.deepEqual(receipts, original.commits);

  // The upgraded store keeps working: a new save appends one receipt and a replay finds it in the log.
  const upgraded = createStore({ indexedDB, name }), next = createBackend(fakeChrome(), { store: upgraded, openSafety: () => createStore({ indexedDB, name: crypto.randomUUID() }) });
  const current = await next.read(), saveContext = { generation: current.generation, baseRevision: current.revision, operationId: 'after-upgrade' };
  const input = { projectId, target: { title: 'After the upgrade', url: 'https://example.org/after' } };
  const saved = await next.execute('save-entry', input, saveContext);
  const replay = await next.execute('save-entry', input, saveContext);
  const after = (await upgraded.exportBackup()).library;
  upgraded.close();
  assert.equal(saved.committedRevision, original.revision + 1);
  assert.equal(replay.replayed, true);
  assert.equal(after.commits.length, original.commits.length + 1);
  assert.equal(after.commits.at(-1).operationId, 'after-upgrade');
});
