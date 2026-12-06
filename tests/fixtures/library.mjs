// Test libraries built the way Faino builds them: real commands through the real backend and commit
// coordinator, on an in-memory IndexedDB (fake-indexeddb, a dev dependency). Nothing here writes a v1 library.
import { indexedDB } from 'fake-indexeddb';
import { createBackend } from '../../src/lib/v2/backend.js';
import { createStore } from '../../src/lib/v2/store.js';
import { COLLECTIONS } from '../../src/lib/v2/contract.js';

function memoryArea(data = {}) {
  return {
    async get(keys) {
      if (keys === null || keys === undefined) return structuredClone(data);
      const names = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      return Object.fromEntries(names.filter(key => Object.hasOwn(data, key)).map(key => [key, structuredClone(data[key])]));
    },
    async set(value) { Object.assign(data, structuredClone(value)); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key]; },
  };
}

// Records sort by creation time; wait for the clock so each command gets its own millisecond.
async function nextMillisecond() { const now = Date.now(); while (Date.now() === now) await new Promise(resolve => setTimeout(resolve, 1)); }

/** A fresh local library. `run` executes one command and returns its result references. */
export async function openLibrary() {
  const chrome = { storage: { local: memoryArea(), session: memoryArea() }, runtime: { async sendMessage() {} } };
  const store = createStore({ indexedDB, name: crypto.randomUUID() });
  const backend = createBackend(chrome, { store });
  await backend.read();
  async function run(operation, input) {
    await nextMillisecond();
    const current = await backend.read();
    const recordRevisions = Object.fromEntries(COLLECTIONS.filter(type => type !== 'commits').flatMap(type => current[type].map(record => [`${type}:${record.id}`, record.revision])));
    const result = await backend.execute(operation, input, { operationId: crypto.randomUUID(), generation: current.generation, baseRevision: current.revision, recordRevisions });
    return result.resultRefs;
  }
  const idOf = (refs, type) => refs.find(ref => ref.type === type)?.id;
  return {
    run,
    project: async input => idOf(await run('create-project', input), 'projects'),
    save: async input => idOf(await run('save-entry', input), 'entries'),
    read: () => backend.read(),
    close: () => store.close(),
  };
}

/**
 * Replay a reading plan as real commands. The plan names projects, documents, concepts and entries with local IDs
 * (projects, documents, concepts, entries: the panel's view vocabulary). Returns the v2 library, `ids` (local project,
 * entry and concept IDs → saved IDs) and `resourceIds` (local document IDs → saved Resource IDs).
 */
export async function buildLibrary(plan) {
  const library = await openLibrary(), ids = {}, resourceIds = {};
  try {
    for (const project of plan.projects) ids[project.id] = await library.project({ name: project.name, question: project.question || '', ...(project.untitled ? { untitled: true } : {}) });
    for (const entry of plan.entries) {
      const document = plan.documents.find(item => item.id === entry.documentId);
      const target = Object.fromEntries(Object.entries({ title: document.title, url: document.url, doi: document.doi, authors: document.authors, year: document.year, citationLabel: document.citationLabel }).filter(([, value]) => value !== undefined && value !== ''));
      const conceptNames = (entry.conceptIds || []).map(id => plan.concepts.find(concept => concept.id === id).name);
      const input = { projectId: ids[entry.projectId], target, quote: entry.quote || '', reason: entry.reason || '', question: entry.question || '', conceptNames };
      if (entry.parentId) input.parentId = ids[entry.parentId];
      if (entry.source) input.source = entry.source;
      if (entry.shortTitle) input.shortTitle = entry.shortTitle;
      ids[entry.id] = await library.save(input);
      if (entry.status && entry.status !== 'open') await library.run('update-entry', { entryId: ids[entry.id], patch: { status: entry.status } });
      resourceIds[document.id] = (await library.read()).entries.find(saved => saved.id === ids[entry.id]).resourceId;
    }
    for (const concept of plan.concepts) ids[concept.id] = (await library.read()).topics.find(topic => topic.name === concept.name)?.id;
    return { library: await library.read(), ids, resourceIds };
  } finally { library.close(); }
}
