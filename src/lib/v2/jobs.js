import {getBrowserSessionId} from './continuation.js';

const PREFIX = 'wend.processingJobs.';
const ACTIVE = new Set(['queued', 'running']);
const clone = value => value === undefined ? value : structuredClone(value);
const failure = (code, message) => Object.assign(new Error(message), {code});
const unwrap = value => value?.library || value;
const jobFields = ['id', 'kind', 'libraryId', 'generation', 'browserSessionId', 'windowId', 'tabId', 'sourceUrl', 'draftId', 'baseRevision', 'observedAt', 'state', 'resultCode'];
const metadata = value => Object.fromEntries(jobFields.map(field => [field, value[field]]));
function url(value) {
  try {const parsed = new URL(value); return /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password ? parsed.href : null;} catch {return null;}
}
function validId(value) {return typeof value === 'string' && Boolean(value.trim()) && value.length <= 120;}
function snapshotDraft(value) {return value?.draft || value;}
// The draft a result belongs to: its identity, page and library generation. The reader's edits to that same draft
// (picking OCR lines into the quote, writing a reason) do not make the result stale.
function fingerprint(value) {const body = snapshotDraft(value); return JSON.stringify(body ? {id: body.id ?? null, url: body.target?.url ?? null, generation: body.generation ?? body.writeContext?.generation ?? null} : null);}

/**
 * Execution host only. Runners return an OCR {text,...} or caption {segments,...}
 * candidate, optionally wrapped as {candidate,resultCode}. No engine is selected
 * here. start returns running metadata; get polls metadata, takeCandidate checks
 * ownership again before an explicit user-confirmed save can use the payload.
 */
export function createProcessingJobs(chrome, {readLibrary, readDraft, onResult} = {}) {
  if (typeof readLibrary !== 'function' || typeof readDraft !== 'function') throw new TypeError('readLibrary and readDraft are required.');
  const storage = chrome.storage.session, running = new Map(), queues = new Map();
  let lifecycle = 0, clearing = Promise.resolve();
  const read = async () => unwrap(await readLibrary());
  const windowKey = windowId => {if (!Number.isInteger(windowId) || windowId < 0) throw failure('INVALID_JOB', 'A valid browser window is required.'); return PREFIX + windowId;};
  function serial(windowId, update) {
    const key = windowKey(windowId), prior = queues.get(windowId) || Promise.resolve();
    const request = prior.catch(() => {}).then(async () => {
      const value = (await storage.get(key))[key];
      const jobs = Array.isArray(value) ? value.filter(job => validId(job?.id)).map(metadata) : [];
      const result = await update(jobs);
      // Candidates, screenshots, OCR content and caption segments are never stored.
      if (jobs.length) await storage.set({[key]: jobs.map(metadata)});
      else await storage.remove(key);
      return result;
    });
    queues.set(windowId, request); return request;
  }
  async function ownership(item, {forSave = false} = {}) {
    const job = item.job, library = await read();
    if (library.id !== job.libraryId || library.generation !== job.generation) return 'STALE_LIBRARY';
    if (await getBrowserSessionId(storage) !== job.browserSessionId) return 'SESSION_EXPIRED';
    // A finished result was taken from the right page; the reader may have moved on before saving.
    if (!forSave) {
    let tab;
    try {tab = await chrome.tabs.get(job.tabId);} catch {return 'TAB_CLOSED';}
    if (tab.windowId !== job.windowId || !tab.url || url(tab.url) !== job.sourceUrl || (tab.pendingUrl && url(tab.pendingUrl) !== job.sourceUrl)) return 'PAGE_CHANGED';
    }
    const draft = await readDraft(job.windowId, job.draftId), body = snapshotDraft(draft);
    if (!body || body.id !== job.draftId || fingerprint(draft) !== item.draftFingerprint) return 'STALE_DRAFT';
    if ([body.generation, body.writeContext?.generation].some(generation => generation && generation !== job.generation)) return 'STALE_LIBRARY';
    return null;
  }
  function release(item, reason) {
    if (!item) return;
    item.candidate = null; item.draftFingerprint = null; item.controller.abort(reason);
    if (running.get(item.job.id) === item) running.delete(item.job.id);
  }
  function stop(item, job, reason) {
    release(item, reason);
    Object.assign(job, {state: 'cancelled', resultCode: reason});
    if (item) {item.job = clone(job); running.delete(job.id);}
  }
  async function cancel({windowId, jobId}, reason = 'CANCELLED') {
    await clearing;
    return serial(windowId, jobs => {
      const job = jobs.find(job => job.id === jobId);
      if (!job) {const item = running.get(jobId); if (item?.job.windowId === windowId) release(item, 'JOB_INVALIDATED'); return null;}
      stop(running.get(jobId), job, reason); return clone(job);
    });
  }
  async function get(windowId) {
    await clearing;
    return serial(windowId, async jobs => {
      for (const item of running.values()) if (item.job.windowId === windowId && !jobs.some(job => job.id === item.job.id)) release(item, 'JOB_INVALIDATED');
      for (const job of jobs) {
        const item = running.get(job.id);
        if (ACTIVE.has(job.state) && !item) Object.assign(job, {state: 'failed', resultCode: 'INTERRUPTED'});
        else if (job.state === 'succeeded' && !item?.candidate) Object.assign(job, {state: 'failed', resultCode: 'CANDIDATE_EXPIRED'});
        else if (item && (ACTIVE.has(job.state) || item.candidate)) {
          const reason = await ownership(item, {forSave: job.state === 'succeeded'});
          if (reason) stop(item, job, reason);
        }
      }
      return clone(jobs);
    });
  }
  async function takeCandidate({windowId, jobId, forSave = false}) {
    await clearing;
    return serial(windowId, async jobs => {
      const job = jobs.find(job => job.id === jobId), item = running.get(jobId);
      if (!job) {if (item?.job.windowId === windowId) release(item, 'JOB_INVALIDATED'); return null;}
      if (job.state !== 'succeeded' || !item?.candidate) return null;
      const reason = await ownership(item, {forSave});
      if (reason) {stop(item, job, reason); return null;}
      return clone(item.candidate);
    });
  }
  function classify(kind, result) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) return {code: 'UNAVAILABLE'};
    if (['unavailable', 'unsupported', 'failed'].includes(result.status)) return {code: typeof result.resultCode === 'string' ? result.resultCode : 'UNAVAILABLE'};
    const value = Object.hasOwn(result, 'candidate') ? result.candidate : result;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {code: 'INVALID_RESULT'};
    if (kind === 'image_ocr') {
      if (typeof value.text !== 'string') return {code: 'INVALID_RESULT'};
      if (!value.text.trim()) return {code: 'NO_TEXT', ...(value.image instanceof Blob && value.image.size ? {candidate: value} : {})};
    } else {
      if (!Array.isArray(value.segments)) return {code: 'INVALID_RESULT'};
      if (!value.segments.length || !value.segments.some(segment => typeof segment?.text === 'string' && segment.text.trim())) return {code: 'NO_CAPTIONS'};
      let last = -1;
      for (const segment of value.segments) {
        if (typeof segment.text !== 'string' || !segment.text.trim() || !Number.isFinite(segment.startSeconds) || segment.startSeconds < 0 || segment.startSeconds < last || (segment.endSeconds != null && (!Number.isFinite(segment.endSeconds) || segment.endSeconds <= segment.startSeconds))) return {code: 'INVALID_RESULT'};
        last = segment.startSeconds;
      }
    }
    return {code: typeof result.resultCode === 'string' ? result.resultCode : 'OK', candidate: value};
  }
  async function finish(item, result, error) {
    let deliver = false;
    await serial(item.job.windowId, async jobs => {
      const job = jobs.find(job => job.id === item.job.id);
      if (!job || !ACTIVE.has(job.state) || item.controller.signal.aborted) {release(item, 'JOB_INVALIDATED'); return;}
      const stale = await ownership(item);
      if (item.controller.signal.aborted || running.get(item.job.id) !== item) {release(item, 'JOB_INVALIDATED'); return;}
      if (stale) {stop(item, job, stale); return;}
      if (error) {
        Object.assign(job, {state: 'failed', resultCode: typeof error.code === 'string' ? error.code : 'PROCESSING_FAILED'}); item.candidate = null;
      } else {
        const outcome = classify(job.kind, result);
        Object.assign(job, {state: outcome.candidate ? 'succeeded' : 'failed', resultCode: outcome.code});
        item.candidate = outcome.candidate ? clone(outcome.candidate) : null; deliver = Boolean(item.candidate);
      }
      item.job = clone(job);
      if (!item.candidate) running.delete(job.id);
    });
    if (deliver && onResult) {
      // Read all ownership guards again after persistence, immediately before the
      // optional preview callback. A callback does not constitute a formal save.
      const candidate = await takeCandidate({windowId: item.job.windowId, jobId: item.job.id});
      if (candidate) {try {await onResult({job: clone(item.job), candidate});} catch { /* The retained candidate can still be retrieved for review. */ }}
    }
  }
  async function start({kind, windowId, tabId, sourceUrl, draftId, run}) {
    windowKey(windowId);
    const initialLifecycle = lifecycle;
    await clearing;
    if (lifecycle !== initialLifecycle) throw failure('JOB_INVALIDATED', 'The processing request was superseded by a library change.');
    const observedUrl = url(sourceUrl);
    if (!['image_ocr', 'existing_captions'].includes(kind) || !Number.isInteger(tabId) || tabId < 0 || !observedUrl || !validId(draftId) || typeof run !== 'function') throw failure('INVALID_JOB', 'The processing request is incomplete or unsupported.');
    let item;
    let job;
    try {job = await serial(windowId, async jobs => {
      if (lifecycle !== initialLifecycle) throw failure('JOB_INVALIDATED', 'The processing request was superseded by a library change.');
      const library = await read(), draft = await readDraft(windowId, draftId), body = snapshotDraft(draft);
      if (!body || body.id !== draftId) throw failure('DRAFT_NOT_FOUND', 'The original draft is no longer available.');
      if (body.target?.url && url(body.target.url) !== observedUrl) throw failure('DRAFT_SOURCE_MISMATCH', 'The draft belongs to another source.');
      if ([body.generation, body.writeContext?.generation].some(generation => generation && generation !== library.generation)) throw failure('STALE_LIBRARY', 'The draft belongs to an earlier library generation.');
      let tab;
      try {tab = await chrome.tabs.get(tabId);} catch {throw failure('TAB_CLOSED', 'The source tab is no longer available.');}
      if (!tab.url) throw failure('PAGE_ACCESS_UNAVAILABLE', 'The original source address cannot be checked.');
      if (tab.windowId !== windowId || url(tab.url) !== observedUrl || (tab.pendingUrl && url(tab.pendingUrl) !== observedUrl)) throw failure('PAGE_CHANGED', 'The source page changed before processing began.');
      for (const previous of jobs) {
        if (previous.kind === kind && previous.draftId === draftId && (ACTIVE.has(previous.state) || running.get(previous.id)?.candidate)) stop(running.get(previous.id), previous, 'SUPERSEDED');
        else if (ACTIVE.has(previous.state) && !running.has(previous.id)) Object.assign(previous, {state: 'failed', resultCode: 'INTERRUPTED'});
      }
      const job = {id: crypto.randomUUID(), kind, libraryId: library.id, generation: library.generation, browserSessionId: await getBrowserSessionId(storage), windowId, tabId, sourceUrl: observedUrl,
        draftId, baseRevision: library.revision, observedAt: new Date().toISOString(), state: 'running', resultCode: null};
      item = {job: clone(job), controller: new AbortController(), draftFingerprint: fingerprint(draft), candidate: null};
      if (lifecycle !== initialLifecycle) throw failure('JOB_INVALIDATED', 'The processing request was superseded by a library change.');
      running.set(job.id, item); jobs.push(job); return clone(job);
    });} catch (error) {
      release(item, error.code === 'JOB_INVALIDATED' ? 'JOB_INVALIDATED' : 'STORAGE_UNAVAILABLE');
      throw error;
    }
    // Detach only execution, so start can return a cancellable job immediately.
    // A stopped worker leaves metadata that get reports as interrupted.
    Promise.resolve().then(() => run({signal: item.controller.signal, jobId: job.id, sourceUrl: job.sourceUrl, observedAt: job.observedAt}))
      .then(result => finish(item, result), error => finish(item, null, error)).catch(() => release(item, 'STORAGE_UNAVAILABLE'));
    return job;
  }
  function invalidate() {
    // Advance synchronously so a start already awaiting draft/storage cannot
    // register a stale job after restore, clear or purge has begun cleanup.
    lifecycle++;
    for (const item of running.values()) release(item, 'JOB_INVALIDATED');
    const prior = clearing;
    clearing = prior.catch(() => {}).then(async () => {
      await Promise.allSettled([...queues.values()]);
      const values = await storage.get(null);
      const keys = Object.keys(values).filter(key => key.startsWith(PREFIX));
      const windows = new Set([...queues.keys(), ...keys.map(key => Number(key.slice(PREFIX.length))).filter(Number.isInteger)]);
      await Promise.all([...windows].map(windowId => serial(windowId, jobs => {jobs.length = 0;})));
      const allKeys = [...new Set([...keys, ...[...windows].map(windowId => PREFIX + windowId)])];
      if (allKeys.length) await storage.remove(allKeys);
      return true;
    });
    return clearing;
  }
  function cancelMatching(predicate, reason) {
    for (const item of running.values()) if ((ACTIVE.has(item.job.state) || item.candidate) && predicate(item.job)) cancel({windowId: item.job.windowId, jobId: item.job.id}, reason).catch(() => release(item, reason));
  }
  chrome.tabs.onUpdated?.addListener((tabId, change) => {if (change.url || change.status === 'loading') cancelMatching(job => job.tabId === tabId, 'PAGE_CHANGED');});
  chrome.tabs.onRemoved?.addListener(tabId => cancelMatching(job => job.tabId === tabId, 'TAB_CLOSED'));
  chrome.windows?.onRemoved?.addListener(windowId => cancelMatching(job => job.windowId === windowId, 'WINDOW_CLOSED'));
  return {start, cancel, get, takeCandidate, invalidate};
}
