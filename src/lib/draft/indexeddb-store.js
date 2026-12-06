// Draft store adapter for the extension: its own IndexedDB database, apart from the library database,
// so backups, exports, restore and full-library reads never see drafts. One record per window.
const STORE = 'windows';
const request = req => new Promise((resolve, reject) => {req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);});

export function createIndexedDBDraftStore({name = 'wend-drafts', indexedDB = globalThis.indexedDB} = {}) {
  let opened;
  const db = () => opened || (opened = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, {keyPath: 'windowId'});};
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {opened = null; reject(req.error);};
  }));
  async function run(mode, action) {
    const tx = (await db()).transaction(STORE, mode), done = new Promise((resolve, reject) => {tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Draft write aborted.'));});
    const result = await request(action(tx.objectStore(STORE)));
    await done;
    return result;
  }
  return {
    async get(windowId) {return (await run('readonly', store => store.get(windowId))) ?? null;},
    async put(slot) {await run('readwrite', store => store.put(slot));},
    async all() {return run('readonly', store => store.getAll());},
  };
}
