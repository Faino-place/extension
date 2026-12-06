// A library of 2,000 entries on the real IndexedDB of Chromium (an on-disk profile, not an in-memory fake).
// One save through the backend must stay within its target (below), and a normal read must not load the receipt log.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, executablePath } from './browser.mjs';

const ENTRIES = 2000;
// Median of five single saves, measured in the page that owns the store (the background worker in the extension).
// Locally the target is 400 ms. GitHub's runners are 2.5 to 4 times slower and vary between runs, so on CI (CI is set)
// the target is 5 times the read of the same library in the same run (D-20261119-75). The new code measures 2 to 3.3
// times; the code before FAI-62 about 8 times, and about 760 ms on a Mac.
const SAVE_TARGET_MS = 400, CI_READ_FACTOR = 5;
const target = readMs => process.env.CI ? CI_READ_FACTOR * readMs : SAVE_TARGET_MS;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const origin = 'https://faino-store.test';
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.html': 'text/html' };

test(`one save in a library of ${ENTRIES} entries stays under ${process.env.CI ? `${CI_READ_FACTOR} times the read` : `${SAVE_TARGET_MS} ms`} on real IndexedDB`, { timeout: 600000 }, async () => {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'faino-large-library-'));
  const context = await chromium.launchPersistentContext(profile, { headless: true, executablePath, args: ['--no-sandbox'] });
  try {
    await context.route(`${origin}/**`, async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>store</title>' });
      const file = path.join(root, pathname);
      if (!file.startsWith(root)) return route.fulfill({ status: 404, body: '' });
      try { await route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: await readFile(file) }); }
      catch { await route.fulfill({ status: 404, body: '' }); }
    });
    const page = await context.newPage();
    await page.goto(`${origin}/`);
    const result = await page.evaluate(async ({ count }) => {
      const { createBackend } = await import('/src/lib/v2/backend.js');
      const { createStore } = await import('/src/lib/v2/store.js');
      const { createLibrary, emptyMetadata, hashValue, CONTRACT_VERSION } = await import('/src/lib/v2/contract.js');
      const lib = createLibrary(), actorId = lib.localActorId;
      const hex = n => n.toString(16).padStart(64, '0');
      const at = n => new Date(Date.UTC(2026, 0, 1) + n * 60000).toISOString();
      const common = (id, revision, n) => ({ id, libraryId: lib.id, revision, createdAt: at(n), recordOrigin: 'user_confirmed' });
      const receipt = (revision, operation, changes, transitions, resultRefs) => ({ operationId: `op-${revision}`, libraryId: lib.id, generation: lib.generation, actorId, actorKind: 'user', deviceId: lib.deviceId, operation, requestHash: hex(revision), intentHash: hex(revision + 1e6), baseRevision: revision - 1, revision, committedAt: at(revision), contractVersion: CONTRACT_VERSION, changes, transitions, resultRefs });
      const created = (type, id, revision) => ({ targetRef: { type, id }, beforeRevision: null, afterRevision: revision });
      for (let p = 0; p < 5; p++) {
        lib.projects.push({ ...common(`project-${p}`, p + 1, p), name: `Project ${p}`, context: { goal: '', question: `Question ${p}?` } });
        lib.commits.push(receipt(p + 1, 'create-project', [created('projects', `project-${p}`, p + 1)], [], [{ type: 'projects', id: `project-${p}` }]));
      }
      for (let t = 0; t < 300; t++) lib.topics.push({ ...common(`topic-${t}`, 5, 5), name: `topic ${t}`, aliases: [] });
      for (let i = 0; i < count; i++) {
        const revision = i + 6, project = `project-${Math.floor(i * 5 / count)}`, quote = `Passage ${i}: a sentence the reader selected about memory, archives and the history of reading practices in early modern Europe.`;
        const metadata = emptyMetadata(); metadata.title = { selectedId: `resource-${i}:title`, values: [{ id: `resource-${i}:title`, value: `Post number ${i} on reading`, origin: { kind: 'user', actorId } }] };
        lib.resources.push({ ...common(`resource-${i}`, revision, revision), kind: 'webpage', metadata, summary: null });
        lib.sources.push({ ...common(`source-${i}`, revision, revision), resourceId: `resource-${i}`, url: `https://blog${i % 40}.example.org/posts/${i}/reading-notes`, format: 'html' });
        lib.captures.push({ ...common(`capture-${i}`, revision, revision), sourceId: `source-${i}`, inputCaptureIds: [], observedAt: at(revision), result: 'succeeded', method: { name: 'selected-text', version: '1' }, processedAt: at(revision), coverage: [{ component: 'text', extent: 'selection' }], content: { kind: 'captured_fragment', mediaType: 'text/plain', body: quote, hash: await hashValue(quote) }, errorCode: null });
        lib.anchors.push({ ...common(`anchor-${i}`, revision, revision), sourceId: `source-${i}`, captureId: `capture-${i}`, selector: { type: 'text_quote', exact: quote, prefix: '', suffix: '' }, fallbackSelectors: [], match: { state: 'unverified', method: null, checkedAt: null } });
        lib.entries.push({ ...common(`entry-${i}`, revision, revision), projectId: project, resourceId: `resource-${i}`, sourceId: `source-${i}`, captureIds: [`capture-${i}`], shortTitle: null, context: null, reason: `Reason ${i}`, questionState: 'open', followUpState: 'none', topicIds: [`topic-${i % 300}`, `topic-${(i + 7) % 300}`], excerpts: [{ text: quote, role: 'resource', anchorId: `anchor-${i}`, origin: { kind: 'capture', captureId: `capture-${i}` } }] });
        const changes = [['resources', 'resource'], ['sources', 'source'], ['captures', 'capture'], ['anchors', 'anchor'], ['entries', 'entry']].map(([type, prefix]) => created(type, `${prefix}-${i}`, revision));
        if (i > 0 && lib.entries[i - 1].projectId === project) {
          lib.relations.push({ ...common(`relation-${i}`, revision, revision), projectId: project, fromEntryId: `entry-${i - 1}`, toEntryId: `entry-${i}`, type: 'unspecified', role: 'primary', triggerAnchorIds: [], targetAnchorIds: [], note: '', state: 'active' });
          changes.push(created('relations', `relation-${i}`, revision));
        }
        lib.commits.push(receipt(revision, 'save-entry', changes, [{ targetRef: { type: 'entries', id: `entry-${i}` }, field: 'followUpState', from: null, to: 'none' }, { targetRef: { type: 'entries', id: `entry-${i}` }, field: 'questionState', from: null, to: 'open' }], [{ type: 'entries', id: `entry-${i}` }]));
      }
      lib.revision = count + 5;
      const name = 'wend.local.v2.large', area = () => { const data = {}; return { async get(keys) { const list = keys === null ? Object.keys(data) : [keys].flat(); return Object.fromEntries(list.filter(key => key in data).map(key => [key, structuredClone(data[key])])); }, async set(value) { Object.assign(data, structuredClone(value)); }, async remove(keys) { for (const key of [keys].flat()) delete data[key]; } }; };
      const chrome = { storage: { local: area(), session: area() }, runtime: { sendMessage: async () => {} } };
      let store = createStore({ name });
      await store.activate(lib);
      store.close();
      store = createStore({ name });
      const backend = createBackend(chrome, { store, openSafety: () => createStore({ name: `${name}.safety` }) });
      const readStart = performance.now(); const current = await backend.read(); const readMs = performance.now() - readStart;
      const saves = [];
      for (let n = 0; n < 5; n++) {
        const library = await backend.read();
        const url = `https://journal.example.org/articles/10.5555/new-${n}`, quote = `A new passage ${n} about marginalia and the readers who wrote them.`;
        const input = { projectId: 'project-2', target: { title: `New article ${n}`, url }, quote, reason: 'Follows the archive question', conceptNames: ['marginalia', `topic ${n}`], evidence: { original: { url, title: `New article ${n}` }, observedAt: new Date().toISOString(), method: { name: 'page-metadata', version: '1' }, quote } };
        const started = performance.now();
        const saved = await backend.execute('save-entry', input, { generation: library.generation, baseRevision: library.revision });
        saves.push({ ms: performance.now() - started, revision: saved.committedRevision });
      }
      store.close();
      const reopened = createStore({ name });
      const after = await reopened.read(), backup = await reopened.exportBackup();
      reopened.close();
      await reopened.drop();
      return { entries: current.entries.length, readMs, readReceipts: current.commits.length, saves, entriesAfter: after.entries.length, revisionAfter: after.revision, loggedReceipts: backup.library.commits.length };
    }, { count: ENTRIES });
    const sorted = result.saves.map(save => save.ms).sort((a, b) => a - b), median = sorted[2];
    console.log(`large library: ${result.entries} entries · read ${result.readMs.toFixed(0)} ms · saves ${result.saves.map(save => save.ms.toFixed(0)).join(', ')} ms · median ${median.toFixed(0)} ms (target ${target(result.readMs).toFixed(0)} ms)`);
    assert.equal(result.entries, ENTRIES);
    assert.equal(result.entriesAfter, ENTRIES + 5);
    assert.deepEqual(result.saves.map(save => save.revision), [1, 2, 3, 4, 5].map(n => ENTRIES + 5 + n));
    assert.equal(result.readReceipts, 0, 'a normal read does not load the receipt log');
    assert.equal(result.loggedReceipts, ENTRIES + 5 + 5, 'every receipt stays in the log');
    assert.ok(median < target(result.readMs), `median save ${median.toFixed(0)} ms exceeds ${target(result.readMs).toFixed(0)} ms`);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
