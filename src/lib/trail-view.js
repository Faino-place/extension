import { normalizeDOI, paperKeys, samePaper } from './paper-identity.js';
import { comparisonUrl } from './v2/contract.js';

function identity(target) {
  let url = '', doi = normalizeDOI(target?.doi);
  if (target?.url) {
    const parsed = new URL(target.url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    if (!doi && /^(?:dx\.)?doi\.org$/i.test(parsed.hostname) && /^\/10\./i.test(parsed.pathname)) doi = normalizeDOI(target.url);
    url = comparisonUrl(parsed.href);
  }
  return { url, doi };
}

/** Recognize saved reading contexts in a projected view (projection.js) using the same DOI-first identity as saves. */
export function findSavedEntry(library, projectId, target, preferredEntryId = '') {
  let wanted;
  try { wanted = identity(target); } catch { return null; }
  if (!wanted || (!wanted.url && !wanted.doi)) return null;
  const documents = new Map(library.documents.map(document => [document.id, document]));
  const doiMatches = [], urlMatches = [], paperMatches = [];
  let wantedKeys; try { wantedKeys = paperKeys(target?.url || '', wanted.doi); } catch { wantedKeys = new Set(); }
  for (const entry of library.entries) {
    if (entry.projectId !== projectId) continue;
    const document = documents.get(entry.documentId);
    if (!document) continue;
    const doi = document.doi || '';
    // An Entry retains its own access representation even when another use of
    // the same Resource has a different Source (for example, HTML and PDF).
    const accessUrl = entry.accessUrl || '';
    let saved;
    try { saved = identity({ url: accessUrl, doi }); } catch { continue; }
    if (!saved) continue;
    if (wanted.doi && saved.doi === wanted.doi) doiMatches.push(entry);
    else if (wanted.url && saved.url === wanted.url && (!wanted.doi || !saved.doi || saved.doi === wanted.doi)) urlMatches.push(entry);
    // The same paper at another address (its PDF, another version).
    else if (wantedKeys.size && samePaper(wantedKeys, paperKeys(accessUrl, doi))) paperMatches.push(entry);
  }
  const matches = doiMatches.length ? doiMatches : urlMatches.length ? urlMatches : paperMatches;
  const preferred = matches.find(entry => entry.id === preferredEntryId);
  if (preferred) return preferred;
  let latest = null;
  for (const entry of matches) if (!latest || (entry.createdAt || '') >= (latest.createdAt || '')) latest = entry;
  return latest;
}

/** Stable parent-first forest; entries and stored parent relationships are unchanged. */
export function flattenTrail(entries) {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const children = new Map(entries.map(entry => [entry.id, []]));
  const roots = [];
  for (const entry of entries) {
    if (entry.parentId && entry.parentId !== entry.id && byId.has(entry.parentId)) children.get(entry.parentId).push(entry);
    else roots.push(entry);
  }
  const visited = new Set(), forest = [], descendants = new Map();
  function walk(root) {
    if (visited.has(root.id)) return;
    forest.push(root); visited.add(root.id);
    const stack = [root];
    while (stack.length) {
      const entry = stack.pop(), attached = [];
      for (const child of children.get(entry.id)) {
        if (visited.has(child.id)) continue;
        visited.add(child.id); attached.push(child);
      }
      descendants.set(entry.id, attached);
      for (let i = attached.length - 1; i >= 0; i--) stack.push(attached[i]);
    }
  }
  roots.forEach(walk);
  // Imported libraries reject cycles, but a partial or malformed view must not hang.
  entries.forEach(walk);
  const rows = [], stack = [];
  for (let i = forest.length - 1; i >= 0; i--) stack.push({ entry: forest[i], depth: 0, isLast: i === forest.length - 1, parent: null });
  while (stack.length) {
    const current = stack.pop();
    const row = {
      entry: current.entry, depth: current.depth, root: current.depth === 0, isLast: current.isLast,
      // Materialize connector flags on demand so a deep forest stays linear in memory.
      get ancestorLast() {
        const flags = new Array(current.depth);
        let ancestor = current.parent;
        for (let i = current.depth - 1; i >= 0; i--) { flags[i] = ancestor.isLast; ancestor = ancestor.parent; }
        return flags;
      },
    };
    rows.push(row);
    const attached = descendants.get(current.entry.id);
    for (let i = attached.length - 1; i >= 0; i--) stack.push({ entry: attached[i], depth: current.depth + 1, isLast: i === attached.length - 1, parent: current });
  }
  return rows;
}
