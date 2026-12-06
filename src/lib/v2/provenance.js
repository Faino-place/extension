import { canonicalStringify, hashValue, normalizeDOI } from './contract.js';

const FIELDS = ['title', 'authors', 'year', 'doi', 'citationLabel'];
const validId = value => typeof value === 'string' && Boolean(value.trim()) && value.length <= 120;
const validMethod = value => value && typeof value.name === 'string' && Boolean(value.name.trim()) && value.name.length <= 120 && typeof value.version === 'string' && Boolean(value.version.trim()) && value.version.length <= 120;
function observedTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value) || !Number.isFinite(Date.parse(value))) return null;
  const [year, month, day, hour, minute, second] = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/u).slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || hour > 23 || minute > 59 || second > 59) return null;
  return new Date(value).toISOString();
}
function present(field, value) {
  if (field === 'authors') return Array.isArray(value) && value.length > 0 && value.every(name => typeof name === 'string' && Boolean(name.trim()));
  if (typeof value !== 'string' || !value.trim()) return false;
  if (field === 'year') return /^\d{4}$/u.test(value);
  if (field === 'doi') { try { return Boolean(normalizeDOI(value)); } catch { return false; } }
  return true;
}
function matches(field, accepted, acquired) {
  if (!present(field, accepted) || !present(field, acquired)) return false;
  if (field === 'doi') return normalizeDOI(accepted) === normalizeDOI(acquired);
  return canonicalStringify(accepted) === canonicalStringify(acquired);
}
function lookupDescriptor(lookup) {
  const observedAt = observedTime(lookup?.observedAt);
  if (!lookup || typeof lookup.service !== 'string' || !lookup.service.trim() || typeof lookup.query !== 'string' || !lookup.query.trim() || !observedAt || !validMethod(lookup.method) || !(lookup.recordId === null || typeof lookup.recordId === 'string' && lookup.recordId.trim()) || !lookup.values || typeof lookup.values !== 'object' || Array.isArray(lookup.values)) return null;
  return { kind: 'lookup', service: lookup.service, query: lookup.query, observedAt, method: structuredClone(lookup.method), recordId: lookup.recordId };
}

/**
 * The background worker supplies `original` only for an actual observed capture.
 * A manual draft or a registry label alone supplies no acquisition evidence.
 * Confirmation preserves origin; a changed accepted value gets user origin.
 */
export async function buildMetadataEvidence({ libraryId, actorId, target = {}, original = null, sourceId, captureId, observedAt, method, doiLookup = null }) {
  if (!validId(libraryId) || !validId(actorId)) throw Object.assign(new Error('Metadata evidence requires its library and local actor.'), { code: 'INVALID_EVIDENCE' });
  const metadataOrigins = Object.fromEntries(FIELDS.map(field => [field, { kind: 'user', actorId }]));
  const lookup = lookupDescriptor(doiLookup);
  const acquisitionTime = observedTime(observedAt);
  const canCapture = original && typeof original === 'object' && !Array.isArray(original) && validId(sourceId) && validId(captureId) && acquisitionTime && validMethod(method);
  let usedCapture = false;
  for (const field of FIELDS) {
    if (lookup && matches(field, target[field], doiLookup.values[field])) metadataOrigins[field] = structuredClone(lookup);
    else if (canCapture && matches(field, target[field], original[field])) {
      metadataOrigins[field] = { kind: 'capture', captureId };
      usedCapture = true;
    }
  }
  if (!usedCapture) return { metadataOrigins, capture: null };
  const retainedMetadata = Object.fromEntries(FIELDS.filter(field => present(field, original[field])).map(field => [field, structuredClone(original[field])]));
  const body = { metadata: retainedMetadata };
  const capture = {
    id: captureId, libraryId, revision: 0, createdAt: null, recordOrigin: 'user_confirmed',
    sourceId, inputCaptureIds: [], observedAt: acquisitionTime, result: 'succeeded',
    method: structuredClone(method), processedAt: acquisitionTime,
    coverage: [{ component: 'metadata', extent: 'partial' }],
    content: { kind: 'extracted_data', mediaType: 'application/json', body, hash: await hashValue(body) },
    errorCode: null,
  };
  return { metadataOrigins, capture };
}
