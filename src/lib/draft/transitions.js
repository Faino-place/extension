// Private to the Draft module: how one window's slot {draft, pending} changes for each event.
// Pure. A refused event throws a DraftError and the caller keeps the old state.
// The table is data: TRANSITIONS[event.type][stateName(slot)] is the rule; a missing cell is ILLEGAL_TRANSITION.

export class DraftError extends Error {
  constructor(code, message, details) {super(message || code); this.name = 'DraftError'; this.code = code; if (details) this.details = details;}
}

export const EMPTY = Object.freeze({draft: null, pending: null});

/** 'empty' | 'offered' (pending only) | 'open' (draft) | 'contested' (draft and pending) */
export function stateName(slot) {
  if (slot.draft) return slot.pending ? 'contested' : 'open';
  return slot.pending ? 'offered' : 'empty';
}

const stale = () => {throw new DraftError('STALE_DRAFT', 'This draft was saved or closed elsewhere.');};
const changed = () => {throw new DraftError('DRAFT_CHANGED', 'The open draft changed. Choose again how to use this capture.');};
const draftFrom = (capture, kind, at) => ({id: capture.id, kind, capture, form: null, requestId: null, createdAt: capture.createdAt ?? at, editedAt: at});
const unchanged = slot => ({next: slot, result: {}});

// The draft is never replaced by a proposal (except the same page, which changes nothing).
// A newer proposal replaces an older pending action: there is at most one per window.
const proposeOnDraft = (slot, e) => {
  if (e.sameTarget) return {next: slot, result: {status: 'same'}};
  if (e.whenOpen === 'refuse') throw new DraftError('DRAFT_PENDING', 'Save or close the open draft first.', {draft: slot.draft.capture});
  const pending = {id: e.pendingId, kind: e.draft.kind, capture: e.draft.capture, previousDraftId: slot.draft.id, sameTarget: Boolean(e.matches), createdAt: e.at};
  return {next: {...slot, pending}, result: {status: 'pending'}};
};
const proposeOnEmpty = (slot, e) => ({next: {...slot, draft: e.draft}, result: {status: 'draft'}});
const edit = (slot, e) => {
  if (slot.draft.id !== e.draftId) stale();
  return {next: {...slot, draft: {...slot.draft, form: e.form, editedAt: e.at}}, result: {}};
};
const stamp = (slot, e) => {
  if (slot.draft.id !== e.draftId) stale();
  if (slot.draft.stale) throw new DraftError('DRAFT_RESTORED', 'The library was restored after this draft was started. Match it again or discard it.');
  const requestId = slot.draft.requestId || e.requestId;
  return {next: requestId === slot.draft.requestId ? slot : {...slot, draft: {...slot.draft, requestId}}, result: {requestId}};
};
const remove = (slot, e) => slot.draft.id === e.draftId ? {next: {...slot, draft: null}, result: {removed: true}} : {next: slot, result: {removed: false}};
const nothingToRemove = slot => ({next: slot, result: {removed: false}});
// The user's choice about the pending action. replace: the capture becomes the draft (the old draft is dropped).
// quote / keyword: the captured passage or phrase goes into the open draft of the same page; its form stays.
const accept = (slot, e) => {
  const pending = slot.pending;
  if (pending.id !== e.pendingId) throw new DraftError('STALE_ACTION', 'This request is no longer current.');
  if ((slot.draft?.id ?? null) !== (e.draftId ?? null)) changed();
  if (e.mode === 'replace') {
    if (slot.draft && pending.previousDraftId !== slot.draft.id) changed();
    return {next: {...slot, draft: draftFrom(pending.capture, pending.kind, e.at), pending: null}, result: {}};
  }
  const kind = e.mode === 'quote' ? 'selection' : 'keyword';
  if (!slot.draft || pending.kind !== kind || pending.previousDraftId !== slot.draft.id || !e.sameTarget) changed();
  const capture = e.mode === 'quote' ? {...slot.draft.capture, mode: 'selection', quote: pending.capture.quote || '', source: null} : {...slot.draft.capture, keyword: pending.capture.keyword};
  return {next: {...slot, draft: {...slot.draft, capture, editedAt: e.at}, pending: null}, result: {}};
};
const dismiss = (slot, e) => slot.pending?.id === e.pendingId ? {next: {...slot, pending: null}, result: {removed: true}} : nothingToRemove(slot);
// After a backup restore the draft stays, marked stale: it cannot be saved until the user matches it again.
const markStale = slot => slot.draft.stale ? unchanged(slot) : {next: {...slot, draft: {...slot.draft, stale: true}}, result: {}};
const rematch = (slot, e) => {
  if (slot.draft.id !== e.draftId) stale();
  const {stale: _, ...draft} = slot.draft;
  return {next: {...slot, draft: {...draft, capture: {...draft.capture, writeContext: e.writeContext}}}, result: {}};
};
// Clearing data: the caller has checked whether the draft and the pending action mention it.
const purge = (slot, e) => {
  const draft = e.dropDraft ? null : slot.draft, pending = e.dropPending ? null : slot.pending;
  return draft === slot.draft && pending === slot.pending ? nothingToRemove(slot) : {next: {...slot, draft, pending}, result: {removed: true}};
};
// A draft from before a browser restart, reattached or claimed into this window.
const place = (slot, e) => ({next: {...slot, draft: {...e.draft, capture: {...e.draft.capture, windowId: e.windowId}}}, result: {}});
const refusePlace = slot => {throw new DraftError('DRAFT_PENDING', 'Save or close the open draft first.', {draft: slot.draft.capture});};
const clear = () => ({next: EMPTY, result: {}});
const each = rule => ({empty: rule, offered: rule, open: rule, contested: rule});
const withDraft = rule => ({open: rule, contested: rule});
const withoutDraft = rule => ({empty: rule, offered: rule});

const TRANSITIONS = {
  PROPOSE: {...withoutDraft(proposeOnEmpty), ...withDraft(proposeOnDraft)},
  EDIT: {...withoutDraft(stale), ...withDraft(edit)},
  STAMP: {...withoutDraft(stale), ...withDraft(stamp)},
  COMMITTED: {...withoutDraft(nothingToRemove), ...withDraft(remove)},
  DISCARD: {...withoutDraft(nothingToRemove), ...withDraft(remove)},
  // Only a window with a pending action has something to accept.
  ACCEPT: {offered: accept, contested: accept},
  DISMISS: each(dismiss),
  RESTORED: {...withoutDraft(unchanged), ...withDraft(markStale)},
  REMATCH: {...withoutDraft(stale), ...withDraft(rematch)},
  PURGE: each(purge),
  PLACE: {...withoutDraft(place), ...withDraft(refusePlace)},
  CLEAR: each(clear),
};

/** @returns {{next:{draft:object|null,pending:object|null}, result:object}} */
export function transition(slot, event) {
  const rule = TRANSITIONS[event?.type]?.[stateName(slot)];
  if (!rule) throw new DraftError('ILLEGAL_TRANSITION', `No rule for ${event?.type} in ${stateName(slot)}.`);
  return rule(slot, event);
}
