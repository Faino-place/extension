// Draft module: the one owner of drafts (草稿). Runs in the background worker, which is the only writer.
// A draft is what a capture produced and the user has not saved yet; it is never a formal record.
//
// Interface
//   propose(windowId, {kind, targetUrl?, read?|result?, whenOpen?}) -> {status:'draft'|'same'|'pending', snapshot}
//                                                    every capture (and later Automode) comes in here; with a draft
//                                                    open it becomes the window's one pending action
//   snapshot(windowId) -> WindowSnapshot            waits for calls already queued for that window
//   subscribe(windowId|'*'|'recoverable', listener) -> unsubscribe  listener(snapshot) after every durable change,
//                                                    in rev order; a window listener first gets the current snapshot;
//                                                    'recoverable' listeners get the recoverable list.
//                                                    Listeners are awaited and must not call back into the module.
//   edit(windowId, {draftId, form}) -> {rev}        form is the panel's opaque form state; fields.url|doi|title win over the capture
//   commit(windowId, draftId, run, {requestId}) -> run's result
//   discard(windowId, draftId) -> boolean
//   accept(windowId, {pendingId, draftId, mode:'replace'|'quote'|'keyword'}) -> WindowSnapshot
//   dismiss(windowId, pendingId) -> boolean
//   invalidate({reason:'clear'|'restore'|'purge', mentions?}) -> {affected, windowIds}
//                                                    clear deletes every draft; restore marks drafts stale;
//                                                    purge deletes the drafts and pending actions that mentions(value) finds
//   rematch(windowId, draftId, {writeContext}) -> {rev}  a stale draft is matched to the current library again
//   recover(windows:[{windowId, urls}]) -> {reattached, recoverable}  once after a browser restart
//   recoverable() -> [draft]; claim(windowId, draftId) -> WindowSnapshot; discardRecoverable(draftId) -> boolean
// Errors are Error with .code: INVALID_WINDOW, INVALID_PROPOSAL, PROPOSAL_TOO_LARGE, CAPTURE_EMPTY, DRAFT_PENDING,
// STALE_DRAFT, STALE_ACTION, DRAFT_CHANGED, DRAFT_RESTORED, DRAFT_STORAGE_FAILED, UNSUPPORTED_INVALIDATION,
// ILLEGAL_TRANSITION. A refused call leaves the state unchanged.
// Errors thrown by a proposal's read() or by commit's run() pass through unchanged.
//
// Ports: store {get, put, all} (IndexedDB or memory), clock {now, id}, library {hasReceipt(requestId)},
// sameTarget(a, b) (same DOI, else same document URL).
import {transition, DraftError, EMPTY} from './transitions.js';

// A guard against runaway records, well above any page capture; the follow preview keeps its own 512 000 limit.
const MAX_BYTES = 4000000;
// The store record that holds drafts from before a browser restart that no window took back.
const RECOVERABLE = 'recoverable';
const MODES = ['replace', 'quote', 'keyword'];
const isWindow = value => Number.isInteger(value) && value >= 0;
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export {DraftError};

export function createDrafts({store, clock, library, sameTarget}) {
  const queues = new Map(), listeners = new Map();

  function queue(windowId, operation) {
    const prior = queues.get(windowId) || Promise.resolve(), next = prior.catch(() => {}).then(operation);
    queues.set(windowId, next);
    return next.finally(() => {if (queues.get(windowId) === next) queues.delete(windowId);});
  }
  const checkWindow = windowId => {if (!isWindow(windowId)) throw new DraftError('INVALID_WINDOW', 'A valid browser window is required.');};
  async function load(windowId) {return (await store.get(windowId)) || {...EMPTY, windowId, rev: 0};}
  function effective(draft) {
    const target = {...draft.capture.target}, fields = draft.form?.fields;
    if (isObject(fields)) for (const name of ['url', 'doi', 'title']) if (typeof fields[name] === 'string') target[name] = fields[name];
    return target;
  }
  const withEffective = draft => draft && {...draft, effective: effective(draft)};
  const view = slot => structuredClone({windowId: slot.windowId, rev: slot.rev, draft: withEffective(slot.draft), pending: slot.pending});

  async function notify(key, value) {
    for (const listener of [...listeners.get(key) || [], ...key === RECOVERABLE ? [] : listeners.get('*') || []]) {
      try {await listener(structuredClone(value));} catch {}
    }
  }
  async function put(record) {
    try {await store.put(record);} catch (cause) {throw Object.assign(new DraftError('DRAFT_STORAGE_FAILED', 'The draft could not be stored on this device.'), {cause, quota: cause?.name === 'QuotaExceededError'});}
  }
  // Runs one event against the stored slot: a refused event throws before anything is written.
  async function apply(slot, event) {
    const {next, result} = transition(slot, event);
    if (next === slot) return {result, snapshot: view(slot)};
    const saved = {windowId: slot.windowId, draft: next.draft, pending: next.pending, rev: slot.rev + 1};
    await put(saved);
    const snapshot = view(saved);
    await notify(slot.windowId, snapshot);
    return {result, snapshot};
  }
  function checkCapture(value) {
    if (!isObject(value) || !isObject(value.target)) throw new DraftError('INVALID_PROPOSAL', 'A capture needs a target.');
    if (JSON.stringify(value).length > MAX_BYTES) throw new DraftError('PROPOSAL_TOO_LARGE', 'The capture is too large for a draft.');
  }
  async function loadList() {return (await store.get(RECOVERABLE))?.drafts || [];}
  async function saveList(drafts) {await put({windowId: RECOVERABLE, drafts}); await notify(RECOVERABLE, drafts.map(withEffective));}
  // Every stored window slot (the recoverable list is not one).
  async function windowIds() {return (await store.all()).map(record => record.windowId).filter(isWindow);}

  async function propose(windowId, proposal) {
    checkWindow(windowId);
    if (!isObject(proposal) || typeof proposal.kind !== 'string' || (typeof proposal.read !== 'function' && !isObject(proposal.result))) throw new DraftError('INVALID_PROPOSAL', 'A proposal needs a kind and a read() or result.');
    const whenOpen = proposal.whenOpen === 'refuse' ? 'refuse' : 'pending';
    return queue(windowId, async () => {
      const slot = await load(windowId), at = clock.now();
      // An open draft and a known target: decide before reading the tab.
      if (slot.draft && typeof proposal.targetUrl === 'string') {
        const same = proposal.kind === 'page' && sameTarget(effective(slot.draft), {url: proposal.targetUrl});
        if (same || whenOpen === 'refuse') {const {result, snapshot} = await apply(slot, {type: 'PROPOSE', sameTarget: same, whenOpen}); return {...result, snapshot};}
      }
      const read = proposal.result ?? await proposal.read();
      if (!read) throw new DraftError('CAPTURE_EMPTY', 'The capture returned nothing.');
      checkCapture(read);
      const id = clock.id(), capture = {...structuredClone(read), id, windowId, createdAt: at};
      const draft = {id, kind: proposal.kind, capture, form: null, requestId: null, createdAt: at, editedAt: at};
      // The same page as the open draft: a page capture changes nothing; a quote or keyword can go into the draft.
      const matches = Boolean(slot.draft) && sameTarget(effective(slot.draft), capture.target);
      const {result, snapshot} = await apply(slot, {type: 'PROPOSE', draft, sameTarget: matches && proposal.kind === 'page', matches, whenOpen, pendingId: clock.id(), at});
      return {...result, snapshot};
    });
  }

  async function snapshot(windowId) {checkWindow(windowId); return queue(windowId, async () => view(await load(windowId)));}

  function subscribe(windowId, listener) {
    if (windowId !== '*' && windowId !== RECOVERABLE) checkWindow(windowId);
    const set = listeners.get(windowId) || new Set();
    set.add(listener); listeners.set(windowId, set);
    if (isWindow(windowId)) queue(windowId, async () => {const value = view(await load(windowId)); if (set.has(listener)) await listener(value);}).catch(() => {});
    return () => set.delete(listener);
  }

  async function edit(windowId, {draftId, form} = {}) {
    checkWindow(windowId);
    if (!isObject(form)) throw new DraftError('INVALID_PROPOSAL', 'A form edit needs the form.');
    if (JSON.stringify(form).length > MAX_BYTES) throw new DraftError('PROPOSAL_TOO_LARGE', 'The form is too large for a draft.');
    return queue(windowId, async () => ({rev: (await apply(await load(windowId), {type: 'EDIT', draftId, form: structuredClone(form), at: clock.now()})).snapshot.rev}));
  }

  // check and stamp (in the window queue) -> run the save (outside it) -> delete the draft if it is still the same one.
  // A draft that is already gone but whose request has a receipt is a replay (a double save, or a save that finished
  // before a crash): run() goes ahead and the backend answers from the receipt.
  async function commit(windowId, draftId, run, {requestId} = {}) {
    checkWindow(windowId);
    if (typeof run !== 'function') throw new TypeError('commit needs a save function.');
    const committable = await queue(windowId, async () => {
      const slot = await load(windowId);
      if (slot.draft?.id !== draftId && requestId && await library.hasReceipt(requestId)) return {draftId, requestId, replay: true};
      const {result, snapshot: s} = await apply(slot, {type: 'STAMP', draftId, requestId: requestId || draftId});
      return {draftId, requestId: result.requestId, capture: s.draft.capture, form: s.draft.form, effective: s.draft.effective};
    });
    const outcome = await run(structuredClone(committable));
    await queue(windowId, async () => apply(await load(windowId), {type: 'COMMITTED', draftId}));
    return outcome;
  }

  async function discard(windowId, draftId) {
    checkWindow(windowId);
    return queue(windowId, async () => (await apply(await load(windowId), {type: 'DISCARD', draftId})).result.removed);
  }

  async function accept(windowId, {pendingId, draftId = null, mode} = {}) {
    checkWindow(windowId);
    if (!MODES.includes(mode)) throw new DraftError('INVALID_PROPOSAL', 'Accept needs a mode: replace, quote or keyword.');
    return queue(windowId, async () => {
      const slot = await load(windowId);
      const same = Boolean(slot.draft && slot.pending) && sameTarget(effective(slot.draft), slot.pending.capture.target);
      return (await apply(slot, {type: 'ACCEPT', pendingId, draftId, mode, sameTarget: same, at: clock.now()})).snapshot;
    });
  }

  async function dismiss(windowId, pendingId) {
    checkWindow(windowId);
    return queue(windowId, async () => (await apply(await load(windowId), {type: 'DISMISS', pendingId})).result.removed);
  }

  async function invalidate({reason, mentions} = {}) {
    if (!['clear', 'restore', 'purge'].includes(reason) || (reason === 'purge' && typeof mentions !== 'function')) throw new DraftError('UNSUPPORTED_INVALIDATION', `Invalidation "${reason}" is not handled.`);
    const event = slot => reason === 'clear' ? {type: 'CLEAR'} : reason === 'restore' ? {type: 'RESTORED'}
      : {type: 'PURGE', dropDraft: Boolean(slot.draft) && mentions({capture: slot.draft.capture, form: slot.draft.form}), dropPending: Boolean(slot.pending) && mentions(slot.pending.capture)};
    const windows = [];
    for (const windowId of await windowIds()) {
      await queue(windowId, async () => {
        const slot = await load(windowId);
        if (!slot.draft && !slot.pending) return;
        if ((await apply(slot, event(slot))).snapshot.rev !== slot.rev) windows.push(windowId);
      });
    }
    // Drafts waiting to be claimed after a restart follow the same rule.
    let listed = 0;
    await queue(RECOVERABLE, async () => {
      const list = await loadList();
      if (!list.length) return;
      const next = reason === 'clear' ? [] : reason === 'restore' ? list.map(draft => ({...draft, stale: true})) : list.filter(draft => !mentions({capture: draft.capture, form: draft.form}));
      if (JSON.stringify(next) === JSON.stringify(list)) return;
      listed = reason === 'restore' ? list.filter(draft => !draft.stale).length : list.length - next.length;
      await saveList(next);
    });
    return {affected: windows.length + listed, windowIds: windows};
  }

  async function rematch(windowId, draftId, {writeContext} = {}) {
    checkWindow(windowId);
    if (!isObject(writeContext)) throw new DraftError('INVALID_PROPOSAL', 'Matching a draft again needs the current library context.');
    return queue(windowId, async () => ({rev: (await apply(await load(windowId), {type: 'REMATCH', draftId, writeContext: structuredClone(writeContext)})).snapshot.rev}));
  }

  // After a browser restart every stored window id is from the old session. A draft goes back automatically only
  // when exactly one open window shows its page and that window has no draft; the rest wait to be claimed.
  // Pending actions do not survive a restart.
  async function recover(windows) {
    if (!Array.isArray(windows)) throw new DraftError('INVALID_PROPOSAL', 'Recovery needs the open windows.');
    return queue(RECOVERABLE, async () => {
      const ids = await windowIds(), found = [];
      for (const windowId of ids) {const slot = await load(windowId); if (slot.draft) found.push(slot.draft);}
      // Kept first, so a failure below cannot lose a draft.
      const list = [...await loadList(), ...found];
      if (found.length) await saveList(list);
      for (const windowId of ids) await queue(windowId, async () => {const slot = await load(windowId); if (slot.draft || slot.pending) await apply(slot, {type: 'CLEAR'});});
      const kept = [], attached = new Set();
      for (const draft of list) {
        const target = effective(draft);
        const open = windows.filter(win => isWindow(win?.windowId) && Array.isArray(win.urls) && win.urls.some(url => typeof url === 'string' && sameTarget(target, {url})));
        const windowId = open.length === 1 ? open[0].windowId : null;
        if (windowId === null || attached.has(windowId)) {kept.push(draft); continue;}
        try {await queue(windowId, async () => apply(await load(windowId), {type: 'PLACE', draft, windowId})); attached.add(windowId);}
        catch (error) {if (error.code !== 'DRAFT_PENDING') throw error; kept.push(draft);}
      }
      if (kept.length !== list.length || found.length) await saveList(kept);
      return {reattached: attached.size, recoverable: kept.length};
    });
  }

  async function recoverable() {return queue(RECOVERABLE, async () => structuredClone((await loadList()).map(withEffective)));}

  async function claim(windowId, draftId) {
    checkWindow(windowId);
    return queue(RECOVERABLE, async () => {
      const list = await loadList(), draft = list.find(item => item.id === draftId);
      if (!draft) throw new DraftError('STALE_DRAFT', 'This draft was claimed or discarded elsewhere.');
      const {snapshot: s} = await queue(windowId, async () => apply(await load(windowId), {type: 'PLACE', draft, windowId}));
      await saveList(list.filter(item => item.id !== draftId));
      return s;
    });
  }

  async function discardRecoverable(draftId) {
    return queue(RECOVERABLE, async () => {
      const list = await loadList(), next = list.filter(item => item.id !== draftId);
      if (next.length === list.length) return false;
      await saveList(next);
      return true;
    });
  }

  return {propose, snapshot, subscribe, edit, commit, discard, accept, dismiss, invalidate, rematch, recover, recoverable, claim, discardRecoverable};
}
