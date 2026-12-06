import { COLLECTIONS, CONTRACT_VERSION, canonicalStringify, hashValue, validateLibrary } from './contract.js';
import { prepareEvidence } from './store.js';

export const OPERATIONS = Object.freeze(['create-project', 'update-project', 'save-entry', 'defer-entry', 'update-entry', 'remove-entry', 'mark-later', 'dismiss-later', 'resume-entry', 'add-relation', 'withdraw-relation', 'update-resource', 'purge-resource', 'migrate-v1']);
const BUSINESS = COLLECTIONS.filter(type => type !== 'commits');
const FIELDS = ['operationId', 'libraryId', 'generation', 'actorId', 'actorKind', 'operation', 'contractVersion', 'baseRevision', 'preconditions', 'proposal'];
// Plain JSON text first: equal text is equal data, and most records in a commit are unchanged.
const equal = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b) || canonicalStringify(a) === canonicalStringify(b);
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function validId(value) { return typeof value === 'string' && Boolean(value.trim()) && value.length <= 120; }
function freeze(value) { if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); } return value; }
function canonicalRequest(request) { return Object.fromEntries([...FIELDS, ...['intentHash', 'blobManifest'].filter(key => Object.hasOwn(request, key))].map(key => [key, request[key]])); }
function validateRequest(request) {
  for (const field of ['operationId', 'libraryId', 'generation', 'actorId']) if (!validId(request[field])) fail('INVALID_REQUEST', `${field} must be a non-empty ID.`);
  if (request.actorKind !== 'user') fail('ACTOR_REJECTED', 'Only an explicit local user can commit formal records.');
  if (request.contractVersion !== CONTRACT_VERSION) fail('UNSUPPORTED_CONTRACT', 'The request uses an unsupported contract.');
  if (!OPERATIONS.includes(request.operation)) fail('UNSUPPORTED_OPERATION', 'The operation is not registered.');
  if (!Number.isSafeInteger(request.baseRevision) || request.baseRevision < 0) fail('INVALID_REQUEST', 'The base revision must be non-negative.');
  if (!Array.isArray(request.preconditions)) fail('INVALID_REQUEST', 'Record preconditions are required.');
  const refs = new Set();
  for (const condition of request.preconditions) {
    const ref = condition?.targetRef;
    if (!ref || !BUSINESS.includes(ref.type) || !validId(ref.id) || Object.keys(ref).some(key => !['type', 'id'].includes(key))) fail('INVALID_REQUEST', 'A precondition must name a formal record.');
    const key = `${ref.type}:${ref.id}`;
    if (refs.has(key)) fail('INVALID_REQUEST', 'A record precondition is repeated.');
    refs.add(key);
    if (condition.expectedRevision !== null && (!Number.isSafeInteger(condition.expectedRevision) || condition.expectedRevision < 0)) fail('INVALID_REQUEST', 'A precondition revision is invalid.');
    if (condition.expectedState !== null && (!condition.expectedState || typeof condition.expectedState !== 'object' || Array.isArray(condition.expectedState))) fail('INVALID_REQUEST', 'A precondition state must be an object or null.');
    if (Object.keys(condition).some(key => !['targetRef', 'expectedRevision', 'expectedState'].includes(key))) fail('INVALID_REQUEST', 'Unknown precondition field.');
  }
  if (!request.proposal || typeof request.proposal !== 'object' || Array.isArray(request.proposal)) fail('INVALID_REQUEST', 'The proposal must be a typed object.');
  if (request.intentHash !== undefined && !/^[a-f0-9]{64}$/u.test(request.intentHash)) fail('INVALID_REQUEST', 'The intent fingerprint must be a SHA-256 digest.');
  canonicalStringify(canonicalRequest(request));
}
function checkScope(current, request) {
  if (!current || current.id !== request.libraryId) fail('LIBRARY_SCOPE_MISMATCH', 'The request belongs to another library.');
  if (current.generation !== request.generation) fail('STALE_GENERATION', 'The library was restored, migrated or cleared after this request was prepared.');
  if (current.localActorId !== request.actorId || request.actorKind !== 'user') fail('ACTOR_REJECTED', 'The request does not belong to the active local actor.');
  if (current.contractVersion !== request.contractVersion) fail('UNSUPPORTED_CONTRACT', 'The active library uses a different contract.');
  if (request.baseRevision > current.revision) fail('STALE_REVISION', 'The proposal refers to a future library revision.');
}
function mapRecords(library) { return Object.fromEntries(BUSINESS.map(type => [type, new Map(library[type].map(record => [record.id, record]))])); }
function checkConditions(maps, request) {
  for (const condition of request.preconditions) {
    const record = maps[condition.targetRef.type].get(condition.targetRef.id);
    if (condition.expectedRevision === null ? Boolean(record) : !record || record.revision !== condition.expectedRevision) fail('STALE_PRECONDITION', 'A record changed or disappeared after the proposal was prepared.');
    if (condition.expectedState !== null && (!record || Object.entries(condition.expectedState).some(([field, expected]) => !Object.hasOwn(record, field) || !equal(record[field], expected)))) fail('STALE_PRECONDITION', 'A record no longer has its expected state.');
  }
}
function addTransition(transitions, targetRef, field, from, to) { if (from !== to) transitions.push({ targetRef, field, from, to }); }
function checkImmutable(type, before, after) {
  if (type === 'captures' || type === 'anchors') fail('IMMUTABLE_EVIDENCE', 'Retained Captures and Anchors cannot be edited. Create replacement evidence.');
  if (before.createdAt !== after.createdAt || before.recordOrigin !== after.recordOrigin || before.libraryId !== after.libraryId) fail('IMMUTABLE_RECORD', 'Record ownership, origin and creation time cannot change.');
  if (type === 'sources' && (before.url !== after.url || before.resourceId !== after.resourceId)) fail('IMMUTABLE_SOURCE', 'A saved Source URL and Resource association cannot change.');
  if (type === 'resources') {
    for (const field of Object.keys(before.metadata)) {
      const values = new Map(after.metadata?.[field]?.values?.map(value => [value.id, value]) || []);
      for (const value of before.metadata[field].values) if (!values.has(value.id) || !equal(value, values.get(value.id))) fail('IMMUTABLE_METADATA', 'Accepted metadata values must be retained unchanged; append a corrected value.');
    }
  }
}
function transitionsFor(type, before, after, request, transitions, targetRef) {
  if (type === 'entries') {
    if (before && before.followUpState !== after.followUpState) {
      const allowed = request.operation === 'mark-later' ? before.followUpState !== 'later' && after.followUpState === 'later' : request.operation === 'dismiss-later' ? before.followUpState === 'later' && after.followUpState === 'dismissed' : request.operation === 'resume-entry' ? before.followUpState === 'later' && after.followUpState === 'resumed' : false;
      if (!allowed) fail('INVALID_TRANSITION', 'The operation cannot perform this follow-up transition.');
    }
    if (!before && !['none', 'later'].includes(after.followUpState)) fail('INVALID_TRANSITION', 'A new Entry starts with no follow-up or an explicit later state.');
    if (!before && request.operation === 'defer-entry' && after.followUpState !== 'later') fail('INVALID_TRANSITION', 'A deferred Entry must start in later state.');
    addTransition(transitions, targetRef, 'followUpState', before?.followUpState ?? null, after.followUpState);
    addTransition(transitions, targetRef, 'questionState', before?.questionState ?? null, after.questionState);
  }
  if (type === 'relations') addTransition(transitions, targetRef, 'relationState', before?.state ?? null, after.state);
  if (type === 'resources') for (const field of Object.keys(after.metadata)) addTransition(transitions, targetRef, 'selectedMetadata', before?.metadata[field].selectedId ?? null, after.metadata[field].selectedId);
}
function response(library, receipt, replayed) {
  return { library, receipt, committedRevision: receipt.revision, currentRevision: library.revision, resultRefs: receipt.resultRefs, resultExistence: receipt.resultRefs.map(ref => ({ ...ref, exists: library[ref.type].some(record => record.id === ref.id) })), replayed };
}

/** The service worker is the sole formal writer. Reads, capture and navigation stay outside this coordinator. */
export function createCommitCoordinator(store) {
  return {
    async prepare(library, { operationId = crypto.randomUUID(), operation, proposal, preconditions = [], actorId = library.localActorId, actorKind = 'user', baseRevision = library.revision, generation = library.generation, intentHash, blobs = [] } = {}) {
      const request = structuredClone({ operationId, libraryId: library.id, generation, actorId, actorKind, operation, contractVersion: library.contractVersion, baseRevision, preconditions, proposal });
      if (intentHash !== undefined) request.intentHash = intentHash;
      const binaries = await store.prepareBlobs(blobs);
      if (binaries.size) request.blobManifest = store.describeBlobs(binaries);
      validateRequest(request);
      await prepareEvidence(proposal);
      request.requestHash = await hashValue(canonicalRequest(request));
      if (binaries.size) request.blobs = [...binaries].map(([id, blob]) => ({ id, blob }));
      return freeze(request);
    },
    async commit(input, mutate) {
      // Cloning prevents caller edits while asynchronous hashing is in flight.
      const request = structuredClone(input);
      validateRequest(request);
      if (await hashValue(canonicalRequest(request)) !== request.requestHash) fail('REQUEST_HASH_MISMATCH', 'The request changed after its hash was prepared.');
      const [preparedEvidence, preparedBlobs] = await Promise.all([prepareEvidence(request.proposal), store.prepareBlobs(request.blobs || [])]);
      if (!equal(store.describeBlobs(preparedBlobs), request.blobManifest || [])) fail('BLOB_HASH_MISMATCH', 'Binary payloads differ from the prepared request.');
      if (typeof mutate !== 'function') fail('INVALID_REQUEST', 'A synchronous registered command is required.');
      return store.transact(({ library: current, blobs }) => {
        checkScope(current, request);
        // The store loads only the receipt with this operation ID, if one exists.
        const prior = current.commits.find(receipt => receipt.operationId === request.operationId);
        if (prior) {
          if (prior.requestHash !== request.requestHash || prior.actorId !== request.actorId || prior.libraryId !== request.libraryId || prior.generation !== request.generation) fail('OPERATION_CONFLICT', 'This operation ID already identifies a different request.');
          return { library: current, blobs, result: response(current, prior, true) };
        }
        const maps = mapRecords(current);
        checkConditions(maps, request);
        const next = structuredClone(current);
        const outcome = mutate(next, request) || {};
        if (outcome && typeof outcome.then === 'function') fail('ASYNC_TRANSACTION', 'Command mutations must be synchronous.');
        const proposed = outcome.library || next;
        for (const field of ['id', 'generation', 'schemaVersion', 'contractVersion', 'localActorId', 'deviceId', 'visibility']) if (proposed[field] !== current[field]) fail('IMMUTABLE_LIBRARY', 'A normal commit cannot replace the library scope.');
        if (!equal(proposed.commits, current.commits)) fail('IMMUTABLE_RECEIPT', 'Command mutations cannot edit commit history.');
        const revision = current.revision + 1;
        if (!Number.isSafeInteger(revision)) fail('REVISION_EXHAUSTED', 'The local revision counter is exhausted.');
        const committedAt = new Date().toISOString();
        const changes = [], transitions = [];
        const conditions = new Map(request.preconditions.map(condition => [`${condition.targetRef.type}:${condition.targetRef.id}`, condition]));
        for (const type of BUSINESS) {
          if (!Array.isArray(proposed[type])) fail('INVALID_DATA', `The ${type} collection must remain an array.`);
          const after = new Map();
          for (const record of proposed[type]) {
            if (after.has(record.id)) fail('INVALID_DATA', `Duplicate ${type} ID.`);
            after.set(record.id, record);
            const before = maps[type].get(record.id);
            if (before && equal(before, record)) continue;
            if (before) {
              const condition = conditions.get(`${type}:${record.id}`);
              if (!condition || condition.expectedRevision !== before.revision) fail('MISSING_PRECONDITION', 'Changing an existing record requires its expected revision.');
              checkImmutable(type, before, record);
            } else if (record.createdAt === null && record.recordOrigin === 'user_confirmed') record.createdAt = committedAt;
            record.revision = revision;
            const targetRef = { type, id: record.id };
            changes.push({ targetRef, beforeRevision: before?.revision ?? null, afterRevision: revision });
            transitionsFor(type, before, record, request, transitions, targetRef);
          }
          for (const [id, before] of maps[type]) if (!after.has(id)) {
            const condition = conditions.get(`${type}:${id}`);
            if (!condition || condition.expectedRevision !== before.revision) fail('MISSING_PRECONDITION', 'Removing an existing record requires its expected revision.');
            changes.push({ targetRef: { type, id }, beforeRevision: before.revision, afterRevision: null });
          }
        }
        const resultRefs = structuredClone(outcome.resultRefs || []);
        for (const ref of resultRefs) if (!BUSINESS.includes(ref.type) || !proposed[ref.type].some(record => record.id === ref.id)) fail('INVALID_RESULT', 'A new commit result must identify existing formal data.');
        const receipt = { ...Object.fromEntries(['operationId', 'libraryId', 'generation', 'actorId', 'actorKind', 'operation', 'requestHash', 'baseRevision', 'contractVersion'].map(key => [key, request[key]])), deviceId: current.deviceId, revision, committedAt, changes, transitions, resultRefs };
        proposed.revision = revision;
        proposed.commits.push(receipt);
        if (request.intentHash !== undefined) receipt.intentHash = request.intentHash;
        const accepted = validateLibrary(proposed);
        const retainedBlobs = outcome.blobs || new Map(blobs);
        for (const [id, blob] of preparedBlobs) retainedBlobs.set(id, blob);
        const currentImageIds = new Set(accepted.captures.map(capture => capture.content?.body?.image?.blobId).filter(Boolean));
        for (const capture of current.captures) { const id = capture.content?.body?.image?.blobId; if (id && !currentImageIds.has(id)) retainedBlobs.delete(id); }
        return { library: accepted, validated: true, blobs: retainedBlobs, result: response(accepted, receipt, false) };
      }, { preparedEvidence, operationId: request.operationId });
    },
  };
}
