import { COLLECTIONS, LIMITS, canonicalStringify, hashValue, validateLibrary } from './contract.js';

const HEADER = '_meta';
const BINARY = 'blobs';
const LOG = 'commits';
const STORES = [HEADER, ...COLLECTIONS, BINARY];
const VERSION = 2;
// Receipts form an append-only log. Only a backup reads all of it. A normal read loads the purge receipts, from
// which the backend resumes an interrupted cleanup; a commit loads the one receipt its operation ID may already have.
const RECEIPTS = {
  all: log => log.index('revision').getAll(),
  cleanup: log => log.index('operation').getAll('purge-resource'),
};
const keyOf = (type, value) => type === 'commits' ? value.operationId : value.id;
// Plain JSON text first: equal text is equal data, and most records in a write are unchanged.
const same = (a, b) => a === b || a !== undefined && b !== undefined && (JSON.stringify(a) === JSON.stringify(b) || canonicalStringify(a) === canonicalStringify(b));
function failure(code, message) { return Object.assign(new Error(message), { code }); }
function headerOf(library) { return Object.fromEntries(Object.entries(library).filter(([key]) => !COLLECTIONS.includes(key))); }

function blobMap(values) {
  const map = new Map();
  const entries = values instanceof Map ? [...values].map(([id, blob]) => ({ id, blob })) : values;
  if (!Array.isArray(entries)) throw failure('INVALID_BLOB', 'Blob input must be an array or Map.');
  for (const item of entries) {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || item.id.length > 120 || map.has(item.id)) throw failure('INVALID_BLOB', 'Blob IDs must be unique non-empty IDs.');
    const blob = item.blob instanceof Blob ? item.blob : Array.isArray(item.bytes) && item.bytes.every(n => Number.isInteger(n) && n >= 0 && n <= 255) ? new Blob([new Uint8Array(item.bytes)], { type: item.mediaType || '' }) : null;
    if (!blob) throw failure('INVALID_BLOB', 'Retained binary content must have Blob bytes.');
    map.set(item.id, blob);
  }
  return map;
}

/** Hash only prepared evidence before opening a storage transaction. */
export async function prepareEvidence(value) {
  const bodies = new Map();
  const visit = item => {
    if (!item || typeof item !== 'object') return;
    if (item.sourceId && item.result === 'succeeded' && item.content?.body !== undefined) {
      const key = canonicalStringify(item.content.body);
      if (!bodies.has(key)) bodies.set(key, { body: item.content.body, declared: new Set() });
      bodies.get(key).declared.add(item.content.hash);
    }
    for (const child of Object.values(item)) visit(child);
  };
  visit(value);
  const hashes = new Map();
  await Promise.all([...bodies].map(async ([key, { body, declared }]) => {
    const hash = await hashValue(body);
    if ([...declared].some(value => value !== hash)) throw failure('CONTENT_HASH_MISMATCH', 'A Capture hash does not describe its retained content.');
    hashes.set(key, hash);
  }));
  return hashes;
}

/** Durable local storage. Callers perform hashing and all other asynchronous work before transact. */
export function createStore({ indexedDB = globalThis.indexedDB, name = 'wend.local.v2' } = {}) {
  if (!indexedDB?.open) throw failure('STORAGE_UNAVAILABLE', 'IndexedDB is required for formal Faino data.');
  const verifiedBlobs = new WeakMap();
  let connection = null;
  let opening = null;
  async function open() {
    if (connection) return connection;
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, VERSION);
      let settled = false;
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of STORES) if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: store === HEADER ? 'key' : store === LOG ? 'operationId' : 'id' });
        // Version 2: the receipts already in the store become the log; the indexes cover them in the same upgrade.
        const log = request.transaction.objectStore(LOG);
        if (!log.indexNames.contains('revision')) log.createIndex('revision', 'revision');
        if (!log.indexNames.contains('operation')) log.createIndex('operation', 'operation');
      };
      request.onerror = () => { settled = true; reject(request.error || failure('STORAGE_OPEN_FAILED', 'Could not open the local library.')); };
      request.onblocked = () => { settled = true; reject(failure('STORAGE_BLOCKED', 'Another connection is blocking a storage upgrade.')); };
      request.onsuccess = () => {
        if (settled) return request.result.close();
        connection = request.result;
        connection.onversionchange = () => { connection?.close(); connection = null; opening = null; };
        resolve(connection);
      };
    });
    try { return await opening; } catch (error) { opening = null; throw error; }
  }

  async function prepareBlobs(values) {
    const binaries = blobMap(values);
    await Promise.all([...binaries].map(async ([, blob]) => {
      if (blob.size > LIMITS.blobBytes) throw failure('BLOB_TOO_LARGE', 'The retained image exceeds the local size limit.');
      if (verifiedBlobs.has(blob)) return;
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, '0')).join('');
      verifiedBlobs.set(blob, { hash, mediaType: blob.type, byteSize: blob.size });
    }));
    return binaries;
  }
  function describeBlobs(binaries) {
    return [...binaries].map(([id, blob]) => {
      const info = verifiedBlobs.get(blob);
      if (!info) throw failure('UNPREPARED_BLOB', 'Hash binary evidence before starting a transaction.');
      return { id, ...info };
    });
  }

  // All getAll requests are queued together. The final success event runs the
  // synchronous callback while IndexedDB still owns an active transaction.
  // `receipts` is 'all', 'cleanup' or null; `receiptId` loads the one receipt with that operation ID instead.
  async function snapshot(mode, callback, { includeBlobs = true, receipts = null, receiptId = null } = {}) {
    const db = await open();
    const requestedStores = includeBlobs ? STORES : STORES.filter(store => store !== BINARY);
    return new Promise((resolve, reject) => {
      let tx;
      try { tx = db.transaction(requestedStores, mode); } catch (error) { reject(error); return; }
      const records = { [LOG]: [] };
      const reads = requestedStores.filter(store => store !== LOG || receipts || receiptId);
      let remaining = reads.length;
      let result;
      let thrown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(thrown || tx.error || failure('STORAGE_ABORTED', 'The local transaction was aborted.'));
      tx.onerror = () => {};
      for (const store of reads) {
        const objectStore = tx.objectStore(store);
        const request = store !== LOG ? objectStore.getAll() : receiptId ? objectStore.get(receiptId) : RECEIPTS[receipts](objectStore);
        request.onsuccess = () => {
          records[store] = store !== LOG || Array.isArray(request.result) ? request.result : request.result ? [request.result] : [];
          if (--remaining) return;
          try {
            const header = records[HEADER].find(item => item.key === 'library')?.value;
            const library = header ? { ...header, ...Object.fromEntries(COLLECTIONS.map(type => [type, records[type]])) } : null;
            const blobs = new Map((records[BINARY] || []).map(({ id, blob, hash, mediaType, byteSize }) => { verifiedBlobs.set(blob, { hash, mediaType, byteSize }); return [id, blob]; }));
            result = callback({ library, blobs, tx });
            if (result && typeof result.then === 'function') throw failure('ASYNC_TRANSACTION', 'Transaction callbacks must be synchronous.');
          } catch (error) {
            thrown = error;
            try { tx.abort(); } catch { reject(error); }
          }
        };
      }
    });
  }

  async function lookup(store, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      let value = null;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error || failure('STORAGE_ABORTED', 'The local read was aborted.'));
      tx.onerror = () => {};
      const request = tx.objectStore(store).get(key);
      request.onsuccess = () => { value = request.result ?? null; };
    });
  }

  function persist(tx, before, after, oldBlobs, newBlobs, evidence = new Map(), validated = false) {
    const checked = validated ? after : validateLibrary(after);
    const referencedBlobIds = new Set();
    const oldCaptures = new Map((before?.captures || []).map(capture => [capture.id, capture]));
    for (const capture of checked.captures) {
      if (capture.result !== 'succeeded') continue;
      if (!same(oldCaptures.get(capture.id), capture) && evidence.get(canonicalStringify(capture.content.body)) !== capture.content.hash) throw failure('UNPREPARED_EVIDENCE', 'Hash new retained content before starting a transaction.');
      const image = capture.content.body?.image;
      if (!image?.blobId) continue;
      referencedBlobIds.add(image.blobId);
      const blob = newBlobs.get(image.blobId);
      if (!blob) throw failure('MISSING_BLOB', 'An image Capture references missing retained bytes.');
      const info = verifiedBlobs.get(blob);
      if (!info || info.hash !== image.hash) throw failure('BLOB_HASH_MISMATCH', 'Retained image bytes do not match their declared hash.');
      if (info.byteSize !== image.byteSize || info.mediaType !== image.mediaType) throw failure('BLOB_METADATA_MISMATCH', 'Retained image size or media type does not match the Capture.');
    }
    for (const id of newBlobs.keys()) if (!referencedBlobIds.has(id)) throw failure('ORPHAN_BLOB', 'Every retained binary must belong to an image Capture.');
    if (!before || !same(headerOf(before), headerOf(checked))) tx.objectStore(HEADER).put({ key: 'library', value: headerOf(checked) });
    for (const type of COLLECTIONS) {
      const previous = new Map((before?.[type] || []).map(item => [keyOf(type, item), item]));
      const next = new Map(checked[type].map(item => [keyOf(type, item), item]));
      const objectStore = tx.objectStore(type);
      for (const id of previous.keys()) if (!next.has(id)) objectStore.delete(id);
      for (const [id, item] of next) if (!same(previous.get(id), item)) objectStore.put(item);
    }
    for (const [id, blob] of newBlobs) if (typeof id !== 'string' || !id.trim() || id.length > 120 || !(blob instanceof Blob)) throw failure('INVALID_BLOB', 'A binary store entry is invalid.');
    for (const id of oldBlobs.keys()) if (!newBlobs.has(id)) tx.objectStore(BINARY).delete(id);
    for (const [id, blob] of newBlobs) if (oldBlobs.get(id) !== blob) {
      const info = verifiedBlobs.get(blob);
      if (!info) throw failure('UNPREPARED_BLOB', 'Hash binary evidence before starting a transaction.');
      const oldInfo = verifiedBlobs.get(oldBlobs.get(id));
      if (oldInfo && oldInfo.hash !== info.hash) throw failure('IMMUTABLE_BLOB', 'An existing binary ID cannot be assigned different bytes.');
      tx.objectStore(BINARY).put({ id, blob, ...info });
    }
  }

  return {
    prepareBlobs,
    describeBlobs,
    read: () => snapshot('readonly', ({ library }) => library, { includeBlobs: false, receipts: 'cleanup' }),
    getReceipt: operationId => lookup('commits', operationId),
    getBlob: async id => (await lookup(BINARY, id))?.blob || null,
    async activate(library, { blobs = [], expectedGeneration, expectedRevision } = {}) {
      const checked = validateLibrary(library);
      const [binaries, evidence] = await Promise.all([prepareBlobs(blobs), prepareEvidence(checked.captures)]);
      return snapshot('readwrite', ({ library: previous, blobs: previousBlobs, tx }) => {
        if (expectedGeneration !== undefined && (previous?.generation ?? null) !== expectedGeneration) throw failure('STALE_GENERATION', 'The active library changed before activation.');
        if (expectedRevision !== undefined && previous?.revision !== expectedRevision) throw failure('STALE_REVISION', 'The active revision changed before activation.');
        if (previous?.generation === checked.generation) throw failure('GENERATION_REQUIRED', 'Activation requires a fresh library generation.');
        // A new generation replaces the whole receipt log with the receipts of the activated library.
        tx.objectStore(LOG).clear();
        persist(tx, previous, checked, previousBlobs, binaries, evidence);
        return structuredClone(checked);
      });
    },
    async transact(callback, { preparedEvidence = new Map(), operationId = null } = {}) {
      if (typeof callback !== 'function') throw failure('INVALID_TRANSACTION', 'A synchronous transaction callback is required.');
      return snapshot('readwrite', ({ library, blobs, tx }) => {
        const before = structuredClone(library);
        const previousBlobs = new Map(blobs);
        const next = callback({ library, blobs });
        if (next && typeof next.then === 'function') throw failure('ASYNC_TRANSACTION', 'Transaction callbacks must be synchronous.');
        if (!next || !Object.hasOwn(next, 'library')) throw failure('INVALID_TRANSACTION', 'A transaction must return its next library.');
        const binaries = next.blobs === undefined ? blobs : next.blobs;
        if (!(binaries instanceof Map)) throw failure('INVALID_BLOB', 'A transaction Blob result must be a Map.');
        // `validated` means the library is the unchanged result of validateLibrary (the commit coordinator does this).
        persist(tx, before, next.library, previousBlobs, binaries, preparedEvidence, next.validated === true);
        return next.result;
      }, { receiptId: operationId });
    },
    async exportBackup() {
      // One consistent snapshot. Callers encode the Blobs; the store does not turn bytes into JSON.
      const data = await snapshot('readonly', ({ library, blobs }) => ({ library, blobs }), { receipts: 'all' });
      return { library: data.library, blobs: [...data.blobs].map(([id, blob]) => ({ id, blob })) };
    },
    close() { connection?.close(); connection = null; opening = null; },
    /** Delete the whole database. The instance can open it again, empty. */
    async drop() {
      connection?.close(); connection = null; opening = null;
      await new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error || failure('STORAGE_DELETE_FAILED', 'Could not delete the local copy.'));
        request.onblocked = () => reject(failure('STORAGE_BLOCKED', 'Another connection is blocking deletion of the local copy.'));
      });
    },
  };
}
