// The version-1 format (Research Trail v0.5.11 and its JSON backups) is migration input only. These tests keep the
// legacy validator strict: what it accepts is what migrateV1 turns into v2 records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateImport } from '../src/lib/v2/migration.js';
import { normalizeDOI } from '../src/lib/paper-identity.js';

const TIME = '2026-10-12T10:00:00.000Z';
// A library as v0.5.11 left it in chrome.storage.local 'readingTrail.v1'.
function legacy() {
  return {
    version: 1,
    projects: [{ id: 'p1', name: 'Research', question: 'What reduces hallucination?', createdAt: TIME }],
    documents: [{ id: 'd1', url: 'https://example.org/paper?id=1', title: 'Retrieval-augmented generation', doi: '', createdAt: TIME }],
    concepts: [{ id: 'c1', name: 'Retrieval-augmented generation', aliases: [] }, { id: 'c2', name: '知识追踪', aliases: [] }],
    entries: [{
      id: 'e1', projectId: 'p1', documentId: 'd1', parentId: null,
      source: { url: 'https://example.org/source', title: 'A review', quote: 'Retrieval augments generation.', anchor: { exact: 'Retrieval augments generation.', prefix: 'Context.', suffix: 'Another sentence.', fragment: '#section-2' } },
      quote: 'A result worth following.', reason: 'Check the evidence', question: '', status: 'open', conceptIds: ['c1', 'c2'], createdAt: TIME,
    }],
  };
}
const second = (value, patch = {}) => ({ ...structuredClone(value.entries[0]), id: 'e2', parentId: 'e1', source: null, ...patch });

test('valid import round-trips while rebuilding independent plain records', () => {
  const value = legacy();
  const validated = validateImport(JSON.parse(JSON.stringify(value)));
  assert.deepEqual(validated, value);
  assert.notEqual(validated.entries[0], value.entries[0]);
  assert.notEqual(validated.entries[0].conceptIds, value.entries[0].conceptIds);
});

test('import rejects unsupported formats, malformed lists, oversized text, and duplicate IDs', () => {
  const first = legacy();
  assert.throws(() => validateImport(null), /object/);
  assert.throws(() => validateImport({ ...first, version: 2 }), /version 1/);
  assert.throws(() => validateImport({ ...first, entries: {} }), /array/);
  assert.throws(() => validateImport({ ...first, projects: [...first.projects, first.projects[0]] }), /Duplicate project/);
  const long = legacy(); long.entries[0].quote = 'a'.repeat(6001);
  assert.throws(() => validateImport(long), /too long/);
  const invalidDate = legacy(); invalidDate.projects[0].createdAt = 'yesterday';
  assert.throws(() => validateImport(invalidDate), /ISO date/);
});

test('import rejects unsafe document and source URLs, including credentials', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'file:///etc/passwd', 'chrome://settings', 'https://user:secret@example.org', '//example.org', 'not a url']) {
    for (const location of ['document', 'source']) {
      const value = legacy();
      if (location === 'document') value.documents[0].url = url;
      else value.entries[0].source.url = url;
      assert.throws(() => validateImport(value), /URL/, `${location}: ${url}`);
    }
  }
});

test('import rejects broken document, project, parent, and concept references', () => {
  for (const field of ['documentId', 'projectId', 'parentId']) {
    const value = legacy(); value.entries[0][field] = 'unknown';
    assert.throws(() => validateImport(value), /missing/);
  }
  const missingConcept = legacy(); missingConcept.entries[0].conceptIds = ['unknown'];
  assert.throws(() => validateImport(missingConcept), /missing concept/);
});

test('import rejects cross-project parent links and multi-node cycles', () => {
  const cyclic = legacy(); cyclic.entries.push(second(cyclic)); cyclic.entries[0].parentId = 'e2';
  assert.throws(() => validateImport(cyclic), /cycle/);
  const cross = legacy(); cross.projects.push({ id: 'p2', name: 'Other', question: '', createdAt: TIME }); cross.entries.push(second(cross, { projectId: 'p2' }));
  assert.throws(() => validateImport(cross), /same reading project/);
});

test('import rejects ambiguous aliases and malformed aliases, and safely removes redundant ones', () => {
  const overlap = legacy(); overlap.concepts[1].aliases = ['retrieval augmented generation'];
  assert.throws(() => validateImport(overlap), /overlap/);
  const malformed = legacy(); malformed.concepts[0].aliases = [null];
  assert.throws(() => validateImport(malformed), /text/);
  const repeated = legacy(); repeated.concepts[0].aliases = ['RAG', 'rag', 'retrieval augmented generation'];
  assert.deepEqual(validateImport(repeated).concepts[0].aliases, ['RAG']);
});

test('unrecognized imported keys are discarded without prototype pollution', () => {
  const first = legacy();
  const poison = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"unknown":"discard"}');
  const value = { ...first, ...poison };
  value.entries = [{ ...first.entries[0], ...poison }];
  const next = validateImport(value);
  assert.equal(Object.hasOwn(next, '__proto__'), false);
  assert.equal(Object.hasOwn(next.entries[0], 'constructor'), false);
  assert.equal(Object.hasOwn(next, 'unknown'), false);
  assert.equal({}.polluted, undefined);
});

test('source anchor round-trips all location context and accepts a missing anchor as null', () => {
  const next = validateImport(legacy());
  assert.deepEqual(next.entries[0].source.anchor, { exact: 'Retrieval augments generation.', prefix: 'Context.', suffix: 'Another sentence.', fragment: '#section-2' });
  const bare = legacy(); bare.entries[0].source = { url: 'https://example.org/source', quote: 'Context.' };
  assert.equal(validateImport(bare).entries[0].source.anchor, null);
});

test('source anchor rejects hostile nested values and reconstructs only supported fields', () => {
  const hostile = ['javascript:alert(1)', [], { exact: { toString: 'hostile' } }, { prefix: ['text'] }, { suffix: 1 }, { fragment: 'javascript:alert(1)' }, { fragment: 'https://attacker.example/' }, { exact: 'x'.repeat(6001) }, { prefix: 'x'.repeat(501) }, { suffix: 'x'.repeat(501) }, { fragment: `#${'x'.repeat(60000)}` }];
  for (const anchor of hostile) {
    const value = legacy(); value.entries[0].source.anchor = anchor;
    assert.throws(() => validateImport(value), /Source anchor/);
  }
  const value = legacy();
  value.entries[0].source.anchor = JSON.parse('{"exact":"Evidence.","fragment":"#:~:text=Evidence.","__proto__":{"polluted":true},"unknown":{"nested":"discard"}}');
  const anchor = validateImport(value).entries[0].source.anchor;
  assert.deepEqual(anchor, { exact: 'Evidence.', prefix: '', suffix: '', fragment: '#:~:text=Evidence.' });
  assert.equal(Object.getPrototypeOf(anchor), Object.prototype);
  assert.equal({}.polluted, undefined);
});

test('optional author-year labels, full authors and year round-trip, and old backups without them stay valid', () => {
  const plain = legacy();
  assert.deepEqual(validateImport(plain), plain);
  const rich = legacy(); Object.assign(rich.documents[0], { citationLabel: '  Azzopardi  et al. (2018)  ', authors: ['  Jane   Doe  ', 'Jane Doe', '李 明'], year: '2024' });
  const document = validateImport(rich).documents[0];
  assert.equal(document.citationLabel, 'Azzopardi et al. (2018)');
  assert.deepEqual(document.authors, ['Jane Doe', '李 明']);
  assert.equal(document.year, '2024');
});

test('author/year boundaries reject malformed metadata in imports', () => {
  for (const authors of [null, 'Jane Doe', {}, [{}], [null], [''], ['x'.repeat(201)], Array(201).fill('A'), ['Bad\u0001name']]) {
    const imported = legacy(); imported.documents[0].authors = authors; assert.throws(() => validateImport(imported), /Author/);
  }
  for (const year of [null, 2024, {}, [], true, '24', 'year', '20245']) {
    const imported = legacy(); imported.documents[0].year = year; assert.throws(() => validateImport(imported), /Publication year/);
  }
});

test('legacy entries retain all keywords on import', () => {
  const value = legacy(); value.concepts.push({ id: 'legacy-third', name: 'Legacy third', aliases: [] }); value.entries[0].conceptIds.push('legacy-third');
  assert.equal(validateImport(value).entries[0].conceptIds.length, 3);
});

test('DOI prefixes and resolver URLs normalize ASCII case without collapsing distinct Unicode identifiers', () => {
  for (const doi of ['doi: 10.123/ABC', 'https://doi.org/10.123/ABC', 'http://dx.doi.org/10.123/ABC?from=test#here']) assert.equal(normalizeDOI(doi), '10.123/abc');
  assert.equal(normalizeDOI('https://doi.org/10.1000/%C3%81.BOOK'), '10.1000/Á.book');
  assert.notEqual(normalizeDOI('10.1000/á.BOOK'), normalizeDOI('https://doi.org/10.1000/%C3%81.BOOK'), 'DOI comparison must not fold non-ASCII case.');
  const imported = legacy(); imported.documents[0].doi = 'doi: 10.123/ABC';
  assert.equal(validateImport(imported).documents[0].doi, '10.123/abc');
});
