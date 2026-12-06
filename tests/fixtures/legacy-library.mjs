// A reading trail in the version-1 format that Research Trail v0.5.11 kept in chrome.storage.local
// ('readingTrail.v1') and wrote to JSON backups. Test input for migration only: Faino never writes this format.
import { validateImport } from '../../src/lib/v2/migration.js';

/** steps: [{ target: { url, title }, quote, reason, conceptNames, parent: index of an earlier step }] */
export function legacyTrail({ project, steps }) {
  const now = () => new Date().toISOString(), id = () => crypto.randomUUID(), projectId = id();
  const library = { version: 1, projects: [{ id: projectId, name: project.name, question: project.question || '', createdAt: now(), ...(project.untitled ? { untitled: true } : {}) }], documents: [], entries: [], concepts: [] };
  const withoutHash = url => { const parsed = new URL(url); parsed.hash = ''; return parsed.href; };
  for (const step of steps) {
    let document = library.documents.find(item => withoutHash(item.url) === withoutHash(step.target.url));
    if (!document) library.documents.push(document = { id: id(), url: step.target.url, title: step.target.title, doi: '', createdAt: now() });
    const conceptIds = (step.conceptNames || []).map(name => {
      let concept = library.concepts.find(item => item.name.toLowerCase() === name.toLowerCase());
      if (!concept) library.concepts.push(concept = { id: id(), name, aliases: [] });
      return concept.id;
    });
    library.entries.push({ id: id(), projectId, documentId: document.id, parentId: Number.isInteger(step.parent) ? library.entries[step.parent].id : null, source: null, quote: step.quote || '', reason: step.reason || '', question: '', status: 'open', conceptIds, createdAt: now() });
  }
  return validateImport(library);
}
