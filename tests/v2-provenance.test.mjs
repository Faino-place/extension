import test from 'node:test';
import assert from 'node:assert/strict';
let buildMetadataEvidence;
try { ({ buildMetadataEvidence } = await import('../src/lib/v2/provenance.js')); } catch {}
import { hashValue } from '../src/lib/v2/contract.js';
const base = { libraryId: 'library', actorId: 'actor', sourceId: 'source', captureId: 'capture', observedAt: '2026-10-18T10:00:00.000Z', method: { name: 'page-metadata', version: '1' } };
const original = { url: 'https://example.org/article', title: 'Captured title', authors: ['Author One'], year: '2025', doi: '10.1234/captured' };
const user = { kind: 'user', actorId: 'actor' };
const captureOrigin = { kind: 'capture', captureId: 'capture' };

test('confirmed captured metadata retains its acquired origin and exact retained basis', async () => {
  assert.equal(typeof buildMetadataEvidence, 'function', 'metadata evidence builder must be available');
  const result = await buildMetadataEvidence({ ...base, original, target: { ...original, citationLabel: 'User label' } });
  assert.deepEqual(result.metadataOrigins, { title: captureOrigin, authors: captureOrigin, year: captureOrigin, doi: captureOrigin, citationLabel: user });
  assert.deepEqual(result.capture.content.body, { metadata: { title: 'Captured title', authors: ['Author One'], year: '2025', doi: '10.1234/captured' } });
  assert.equal(result.capture.content.hash, await hashValue(result.capture.content.body));
  assert.deepEqual(result.capture.coverage, [{ component: 'metadata', extent: 'partial' }]);
  assert.equal(result.capture.sourceId, 'source');
  assert.equal(result.capture.observedAt, base.observedAt);
  assert.equal(result.capture.processedAt, base.observedAt);
  assert.equal(result.capture.createdAt, null, 'the Commit coordinator assigns formal creation time');
  assert.equal(result.capture.result, 'succeeded');
  assert.equal(result.capture.content.kind, 'extracted_data');
  assert.equal(result.capture.errorCode, null);
});

test('a user correction changes only the corrected fields origin and keeps raw acquisition immutable', async () => {
  const frozenOriginal = structuredClone(original); Object.freeze(frozenOriginal.authors); Object.freeze(frozenOriginal);
  const result = await buildMetadataEvidence({ ...base, original: frozenOriginal, target: { ...original, title: 'User corrected title', authors: ['Different author'] } });
  assert.deepEqual(result.metadataOrigins.title, user);
  assert.deepEqual(result.metadataOrigins.authors, user);
  assert.deepEqual(result.metadataOrigins.year, captureOrigin);
  assert.deepEqual(result.metadataOrigins.doi, captureOrigin);
  assert.equal(result.capture.content.body.metadata.title, 'Captured title');
  assert.deepEqual(result.capture.content.body.metadata.authors, ['Author One']);
  assert.deepEqual(frozenOriginal, original);
});

test('manual staging and incomplete acquisition descriptors cannot fabricate captured provenance', async () => {
  for (const options of [{ original: null }, { observedAt: null }, { method: null }, { observedAt: 'invalid' }]) {
    const result = await buildMetadataEvidence({ ...base, original, target: original, ...options });
    assert.equal(result.capture, null);
    assert.deepEqual(Object.values(result.metadataOrigins), [user, user, user, user, user]);
  }
  const missingTime = await buildMetadataEvidence({ libraryId: 'library', actorId: 'actor', sourceId: 'source', captureId: 'capture', original, target: original, method: base.method });
  assert.equal(missingTime.capture, null);
});

test('no unused raw capture is retained when every accepted metadata value was edited', async () => {
  const result = await buildMetadataEvidence({ ...base, original: { title: 'Raw' }, target: { title: 'Edited' } });
  assert.equal(result.capture, null);
  assert.deepEqual(result.metadataOrigins.title, user);
});

test('selected registry values keep complete lookup provenance while later user edits stay user-authored', async () => {
  const lookup = { service: 'Crossref', query: '10.1234/captured', observedAt: '2026-10-18T10:01:00.000Z', method: { name: 'doi-lookup', version: '1' }, recordId: '10.1234/captured', values: { ...original } };
  const result = await buildMetadataEvidence({ ...base, original: null, target: { ...original, title: 'User title' }, doiLookup: lookup });
  assert.equal(result.capture, null);
  assert.deepEqual(result.metadataOrigins.title, user);
  assert.deepEqual(result.metadataOrigins.doi, { kind: 'lookup', service: 'Crossref', query: '10.1234/captured', observedAt: lookup.observedAt, method: lookup.method, recordId: '10.1234/captured' });
  assert.deepEqual(result.metadataOrigins.authors, result.metadataOrigins.doi);
  lookup.method.version = 'changed';
  assert.equal(result.metadataOrigins.doi.method.version, '1');
});

test('a registry name and DOI alone do not invent an observation or lookup method', async () => {
  const result = await buildMetadataEvidence({ ...base, original: null, target: original, doiLookup: { doi: original.doi, source: 'Crossref' } });
  assert.equal(result.capture, null);
  assert.deepEqual(result.metadataOrigins.doi, user);
});

test('equivalent DOI notation retains capture basis without changing its raw observed value', async () => {
  const result = await buildMetadataEvidence({ ...base, original: { doi: 'https://doi.org/10.1234/CAPTURED' }, target: { doi: '10.1234/captured' } });
  assert.deepEqual(result.metadataOrigins.doi, captureOrigin);
  assert.equal(result.capture.content.body.metadata.doi, 'https://doi.org/10.1234/CAPTURED');
});
