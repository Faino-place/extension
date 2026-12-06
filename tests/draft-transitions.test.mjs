// The Draft module's private transition table (src/lib/draft/transitions.js).
// One window's state is {draft, pending}; every call to the Draft module is one event here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {transition, stateName} from '../src/lib/draft/transitions.js';

const record = (id, url = 'https://a.test/x') => ({id, kind: 'page', capture: {id, target: {url, title: 'A'}}, form: null, requestId: null, createdAt: 1, editedAt: 1});
const empty = {draft: null, pending: null};
const open = {draft: record('d1'), pending: null};
const pendingAction = {id: 'p1', kind: 'page', capture: {id: 'd2', target: {url: 'https://b.test/y'}}, previousDraftId: 'd1', createdAt: 2};
const contested = {draft: record('d1'), pending: pendingAction};
const offered = {draft: null, pending: {...pendingAction, previousDraftId: null}};

test('state names come from the slot contents', () => {
  assert.equal(stateName(empty), 'empty');
  assert.equal(stateName(open), 'open');
  assert.equal(stateName(contested), 'contested');
  assert.equal(stateName(offered), 'offered');
});

test('PROPOSE on an empty window opens the draft', () => {
  const out = transition(empty, {type: 'PROPOSE', draft: record('d9')});
  assert.equal(out.result.status, 'draft');
  assert.equal(out.next.draft.id, 'd9');
  assert.equal(out.next.pending, null);
});

test('PROPOSE on an offered window opens the draft and keeps the pending action', () => {
  const out = transition(offered, {type: 'PROPOSE', draft: record('d9')});
  assert.equal(out.result.status, 'draft');
  assert.equal(out.next.draft.id, 'd9');
  assert.equal(out.next.pending.id, 'p1');
});

test('PROPOSE of the same target on an open draft changes nothing', () => {
  for (const state of [open, contested]) {
    const out = transition(state, {type: 'PROPOSE', sameTarget: true, draft: record('d9')});
    assert.equal(out.result.status, 'same');
    assert.equal(out.next, state);
  }
});

test('PROPOSE of another target with whenOpen refuse is refused with the open draft', () => {
  assert.throws(() => transition(open, {type: 'PROPOSE', sameTarget: false, whenOpen: 'refuse', draft: record('d9')}),
    error => error.code === 'DRAFT_PENDING' && error.details.draft.id === 'd1');
});

test('PROPOSE of another target becomes the one pending action and never replaces the draft', () => {
  for (const state of [open, contested]) {
    const out = transition(state, {type: 'PROPOSE', sameTarget: false, whenOpen: 'pending', draft: record('d9'), pendingId: 'p9', at: 5});
    assert.equal(out.result.status, 'pending');
    assert.equal(out.next.draft.id, 'd1');
    assert.equal(out.next.pending.id, 'p9');
    assert.equal(out.next.pending.previousDraftId, 'd1');
    assert.equal(out.next.pending.capture.id, 'd9');
  }
});

test('EDIT replaces the form of the current draft only', () => {
  const out = transition(open, {type: 'EDIT', draftId: 'd1', form: {fields: {title: 'Mine'}}, at: 7});
  assert.deepEqual(out.next.draft.form, {fields: {title: 'Mine'}});
  assert.equal(out.next.draft.editedAt, 7);
  assert.deepEqual(out.next.draft.capture, open.draft.capture, 'Evidence stays as captured.');
  for (const [state, draftId] of [[open, 'other'], [empty, 'd1'], [offered, 'd1']])
    assert.throws(() => transition(state, {type: 'EDIT', draftId, form: {}}), {code: 'STALE_DRAFT'});
});

test('STAMP keeps the first request id', () => {
  const stamped = transition(open, {type: 'STAMP', draftId: 'd1', requestId: 'r1'}).next;
  assert.equal(stamped.draft.requestId, 'r1');
  const again = transition(stamped, {type: 'STAMP', draftId: 'd1', requestId: 'r2'});
  assert.equal(again.next.draft.requestId, 'r1');
  assert.equal(again.result.requestId, 'r1');
  assert.throws(() => transition(open, {type: 'STAMP', draftId: 'x', requestId: 'r1'}), {code: 'STALE_DRAFT'});
});

test('COMMITTED and DISCARD delete the named draft and keep the pending action', () => {
  for (const type of ['COMMITTED', 'DISCARD']) {
    const out = transition(contested, {type, draftId: 'd1'});
    assert.equal(out.next.draft, null);
    assert.equal(out.next.pending.id, 'p1');
    assert.equal(out.result.removed, true);
    const miss = transition(open, {type, draftId: 'other'});
    assert.equal(miss.next, open);
    assert.equal(miss.result.removed, false);
  }
});

test('PROPOSE records whether the pending capture is about the same page', () => {
  const out = transition(open, {type: 'PROPOSE', sameTarget: false, matches: true, whenOpen: 'pending', draft: {...record('d9'), kind: 'selection'}, pendingId: 'p9', at: 5});
  assert.equal(out.next.pending.sameTarget, true);
  assert.equal(out.next.pending.kind, 'selection');
});

test('ACCEPT replace makes the pending capture the draft', () => {
  for (const [state, draftId] of [[contested, 'd1'], [offered, null]]) {
    const out = transition(state, {type: 'ACCEPT', pendingId: 'p1', draftId, mode: 'replace', at: 9});
    assert.equal(out.next.draft.id, 'd2');
    assert.equal(out.next.draft.form, null);
    assert.equal(out.next.pending, null);
  }
});

test('ACCEPT quote and keyword merge into the same draft and keep its form', () => {
  const draft = {...record('d1'), form: {fields: {title: 'Mine'}}};
  const quote = transition({draft, pending: {...pendingAction, kind: 'selection', capture: {id: 'd2', target: {url: 'https://a.test/x'}, quote: 'q'}}}, {type: 'ACCEPT', pendingId: 'p1', draftId: 'd1', mode: 'quote', sameTarget: true, at: 9});
  assert.equal(quote.next.draft.id, 'd1'); assert.equal(quote.next.draft.capture.quote, 'q'); assert.equal(quote.next.draft.capture.mode, 'selection');
  assert.deepEqual(quote.next.draft.form, {fields: {title: 'Mine'}});
  const keyword = transition({draft, pending: {...pendingAction, kind: 'keyword', capture: {id: 'd2', target: {url: 'https://a.test/x'}, keyword: 'k'}}}, {type: 'ACCEPT', pendingId: 'p1', draftId: 'd1', mode: 'keyword', sameTarget: true, at: 9});
  assert.equal(keyword.next.draft.capture.keyword, 'k'); assert.equal(keyword.next.pending, null);
});

test('ACCEPT refuses a choice that no longer fits', () => {
  const selection = {draft: record('d1'), pending: {...pendingAction, kind: 'selection'}};
  for (const [state, event, code] of [
    [contested, {pendingId: 'old', draftId: 'd1', mode: 'replace'}, 'STALE_ACTION'],
    [contested, {pendingId: 'p1', draftId: 'other', mode: 'replace'}, 'DRAFT_CHANGED'],
    [{draft: record('d3'), pending: pendingAction}, {pendingId: 'p1', draftId: 'd3', mode: 'replace'}, 'DRAFT_CHANGED'],
    [selection, {pendingId: 'p1', draftId: 'd1', mode: 'quote', sameTarget: false}, 'DRAFT_CHANGED'],
    [selection, {pendingId: 'p1', draftId: 'd1', mode: 'keyword', sameTarget: true}, 'DRAFT_CHANGED'],
    [{...offered, pending: {...offered.pending, kind: 'selection'}}, {pendingId: 'p1', draftId: null, mode: 'quote', sameTarget: true}, 'DRAFT_CHANGED'],
  ]) assert.throws(() => transition(state, {type: 'ACCEPT', ...event}), {code});
});

test('DISMISS removes only the named pending action', () => {
  assert.equal(transition(contested, {type: 'DISMISS', pendingId: 'p1'}).next.pending, null);
  assert.equal(transition(contested, {type: 'DISMISS', pendingId: 'p1'}).next.draft.id, 'd1');
  for (const state of [empty, open, contested]) assert.equal(transition(state, {type: 'DISMISS', pendingId: 'other'}).result.removed, false);
});

test('RESTORED marks the draft stale; STAMP then refuses it; REMATCH clears the mark', () => {
  const marked = transition(open, {type: 'RESTORED'}).next;
  assert.equal(marked.draft.stale, true);
  assert.equal(transition(marked, {type: 'RESTORED'}).next, marked);
  assert.throws(() => transition(marked, {type: 'STAMP', draftId: 'd1', requestId: 'r1'}), {code: 'DRAFT_RESTORED'});
  const matched = transition(marked, {type: 'REMATCH', draftId: 'd1', writeContext: {generation: 'g2'}}).next;
  assert.equal(matched.draft.stale, undefined); assert.deepEqual(matched.draft.capture.writeContext, {generation: 'g2'});
  assert.equal(transition(empty, {type: 'RESTORED'}).next, empty);
});

test('PURGE drops what the caller found mentioned', () => {
  const both = transition(contested, {type: 'PURGE', dropDraft: true, dropPending: true});
  assert.deepEqual(both.next, {draft: null, pending: null}); assert.equal(both.result.removed, true);
  assert.equal(transition(contested, {type: 'PURGE', dropDraft: false, dropPending: true}).next.draft.id, 'd1');
  const none = transition(contested, {type: 'PURGE', dropDraft: false, dropPending: false});
  assert.equal(none.next, contested); assert.equal(none.result.removed, false);
});

test('PLACE puts a draft from before a restart into a window without a draft', () => {
  const placed = transition(offered, {type: 'PLACE', draft: record('d8'), windowId: 4}).next;
  assert.equal(placed.draft.id, 'd8'); assert.equal(placed.draft.capture.windowId, 4); assert.equal(placed.pending.id, 'p1');
  for (const state of [open, contested]) assert.throws(() => transition(state, {type: 'PLACE', draft: record('d8'), windowId: 4}), {code: 'DRAFT_PENDING'});
});

test('CLEAR empties every state', () => {
  for (const state of [empty, open, contested, offered]) assert.deepEqual(transition(state, {type: 'CLEAR'}).next, empty);
});

test('an unknown event is a typed error', () => {
  assert.throws(() => transition(open, {type: 'NOPE'}), {code: 'ILLEGAL_TRANSITION'});
});

// Every cell of the table: the events each state refuses, and the code it refuses them with.
// ILLEGAL_TRANSITION is a missing cell; the other codes are refusals written into the table.
const REFUSED = {
  empty: {EDIT: 'STALE_DRAFT', STAMP: 'STALE_DRAFT', ACCEPT: 'ILLEGAL_TRANSITION', REMATCH: 'STALE_DRAFT'},
  offered: {EDIT: 'STALE_DRAFT', STAMP: 'STALE_DRAFT', REMATCH: 'STALE_DRAFT'},
  open: {ACCEPT: 'ILLEGAL_TRANSITION', PLACE: 'DRAFT_PENDING'},
  contested: {PLACE: 'DRAFT_PENDING'},
};
const EVENTS = {
  PROPOSE: {draft: record('d9'), sameTarget: false, whenOpen: 'pending', pendingId: 'p9', at: 1},
  EDIT: {draftId: 'd1', form: {}, at: 1}, STAMP: {draftId: 'd1', requestId: 'r1'}, COMMITTED: {draftId: 'd1'}, DISCARD: {draftId: 'd1'},
  ACCEPT: {pendingId: 'p1', draftId: null, mode: 'replace', at: 1}, DISMISS: {pendingId: 'p1'}, RESTORED: {},
  REMATCH: {draftId: 'd1', writeContext: {}}, PURGE: {dropDraft: true, dropPending: true}, PLACE: {draft: record('d8'), windowId: 4}, CLEAR: {},
};
for (const [name, state] of Object.entries({empty, offered, open, contested})) {
  test(`every event in the ${name} state is either a rule or a typed refusal`, () => {
    for (const [type, fields] of Object.entries(EVENTS)) {
      const refused = REFUSED[name][type], event = {type, ...fields, ...(type === 'ACCEPT' && state.draft ? {draftId: 'd1'} : {})};
      if (refused) assert.throws(() => transition(state, event), {code: refused}, `${type} in ${name}`);
      else assert.doesNotThrow(() => transition(state, event), `${type} in ${name}`);
    }
  });
}
