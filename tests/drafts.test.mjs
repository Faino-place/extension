// The Draft module through its interface (src/lib/draft/drafts.js), with the in-memory store.
// The same cases run against the IndexedDB store (fake-indexeddb) at the end of this file.
import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {createDrafts} from '../src/lib/draft/drafts.js';
import {createMemoryDraftStore} from '../src/lib/draft/memory-store.js';
import {createIndexedDBDraftStore} from '../src/lib/draft/indexeddb-store.js';

const sameUrl = (a, b) => Boolean(a?.url && b?.url && a.url.replace(/#.*$/, '') === b.url.replace(/#.*$/, ''));
function ports({store = createMemoryDraftStore(), receipts = new Set()} = {}) {
  let n = 0, t = 1000;
  return {store, clock: {now: () => ++t, id: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`}, library: {hasReceipt: async id => receipts.has(id)}, sameTarget: sameUrl};
}
const page = (url, title = 'A page') => ({mode: 'page', target: {url, title}, source: null, quote: '', warnings: []});

test('propose on an empty window reads once and opens a draft', async () => {
  const drafts = createDrafts(ports());
  let reads = 0;
  const out = await drafts.propose(1, {kind: 'page', targetUrl: 'https://a.test/x', read: async () => {reads++; return page('https://a.test/x');}});
  assert.equal(out.status, 'draft');
  assert.equal(reads, 1);
  const draft = out.snapshot.draft;
  assert.match(draft.id, /^[\da-f-]{36}$/);
  assert.equal(draft.capture.id, draft.id);
  assert.equal(draft.capture.windowId, 1);
  assert.equal(draft.capture.target.title, 'A page');
  assert.deepEqual(await drafts.snapshot(1), out.snapshot);
  assert.equal((await drafts.snapshot(2)).draft, null, 'Windows never share a draft.');
});

test('propose of the same page returns the open draft without reading the tab', async () => {
  const drafts = createDrafts(ports());
  const first = await drafts.propose(1, {kind: 'page', targetUrl: 'https://a.test/x', read: async () => page('https://a.test/x')});
  const again = await drafts.propose(1, {kind: 'page', targetUrl: 'https://a.test/x#part', read: async () => assert.fail('must not read')});
  assert.equal(again.status, 'same');
  assert.equal(again.snapshot.draft.id, first.snapshot.draft.id);
});

test('propose of another page with whenOpen refuse is refused, state unchanged, no read', async () => {
  const drafts = createDrafts(ports());
  const first = await drafts.propose(1, {kind: 'page', targetUrl: 'https://a.test/x', read: async () => page('https://a.test/x')});
  await assert.rejects(drafts.propose(1, {kind: 'page', targetUrl: 'https://b.test/y', whenOpen: 'refuse', read: async () => assert.fail('must not read')}),
    error => error.code === 'DRAFT_PENDING' && error.details.draft.id === first.snapshot.draft.id);
  assert.deepEqual(await drafts.snapshot(1), first.snapshot);
});

test('propose of another page by default becomes the pending action', async () => {
  const drafts = createDrafts(ports());
  const first = await drafts.propose(1, {kind: 'page', targetUrl: 'https://a.test/x', read: async () => page('https://a.test/x')});
  const out = await drafts.propose(1, {kind: 'page', targetUrl: 'https://b.test/y', read: async () => page('https://b.test/y')});
  assert.equal(out.status, 'pending');
  assert.equal(out.snapshot.draft.id, first.snapshot.draft.id);
  assert.equal(out.snapshot.pending.capture.target.url, 'https://b.test/y');
  assert.equal(out.snapshot.pending.previousDraftId, first.snapshot.draft.id);
});

test('a failed read passes its error through and leaves the window as it was', async () => {
  const drafts = createDrafts(ports());
  const denied = Object.assign(new Error('Allow access'), {code: 'PAGE_ACCESS_REQUIRED', details: {tabId: 4}});
  await assert.rejects(drafts.propose(1, {kind: 'page', read: async () => {throw denied;}}), error => error === denied);
  await assert.rejects(drafts.propose(1, {kind: 'page', read: async () => null}), {code: 'CAPTURE_EMPTY'});
  assert.equal((await drafts.snapshot(1)).draft, null);
});

test('invalid calls are typed errors', async () => {
  const drafts = createDrafts(ports());
  await assert.rejects(drafts.propose('1', {kind: 'page', result: page('https://a.test')}), {code: 'INVALID_WINDOW'});
  await assert.rejects(drafts.propose(1, {kind: 'page', result: {mode: 'page'}}), {code: 'INVALID_PROPOSAL'});
  await assert.rejects(drafts.propose(1, {kind: 'page', result: page('https://a.test/' + 'x'.repeat(4000001))}), {code: 'PROPOSAL_TOO_LARGE'});
});

test('concurrent proposals for one window read the page once', async () => {
  const drafts = createDrafts(ports());
  let release, reads = 0;
  const gate = new Promise(resolve => {release = resolve;});
  const proposal = {kind: 'page', targetUrl: 'https://a.test/x', read: async () => {reads++; await gate; return page('https://a.test/x');}};
  const one = drafts.propose(1, proposal), two = drafts.propose(1, proposal), seen = drafts.snapshot(1);
  release();
  const [a, b, s] = await Promise.all([one, two, seen]);
  assert.equal(reads, 1);
  assert.equal(a.status, 'draft'); assert.equal(b.status, 'same');
  assert.equal(s.draft.id, a.snapshot.draft.id, 'A snapshot taken during a capture waits for its result.');
});

test('edit stores the form; the form wins over the captured target', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x', 'Captured title')});
  const form = {draft: {id: snapshot.draft.id}, fields: {title: 'My title', url: 'https://a.test/x', reason: 'why'}, chosen: ['k']};
  await drafts.edit(1, {draftId: snapshot.draft.id, form});
  const after = await drafts.snapshot(1);
  assert.deepEqual(after.draft.form, form);
  assert.equal(after.draft.effective.title, 'My title');
  assert.equal(after.draft.capture.target.title, 'Captured title', 'Edits never change the captured evidence.');
  assert.ok(after.rev > snapshot.rev);
});

test('an edit for a draft that is not the window\'s current draft is refused', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  await assert.rejects(drafts.edit(2, {draftId: snapshot.draft.id, form: {}}), {code: 'STALE_DRAFT'});
  await assert.rejects(drafts.edit(1, {draftId: 'other', form: {}}), {code: 'STALE_DRAFT'});
  assert.equal((await drafts.snapshot(1)).draft.form, null);
});

test('commit hands a stable request id to the save, then deletes the draft', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  await drafts.edit(1, {draftId: snapshot.draft.id, form: {fields: {title: 'Mine'}}});
  const seen = [];
  const saved = await drafts.commit(1, snapshot.draft.id, async c => {seen.push(c); return 'entry-1';}, {requestId: snapshot.draft.id});
  assert.equal(saved, 'entry-1');
  assert.equal(seen[0].requestId, snapshot.draft.id);
  assert.equal(seen[0].draftId, snapshot.draft.id);
  assert.deepEqual(seen[0].form, {fields: {title: 'Mine'}});
  assert.equal((await drafts.snapshot(1)).draft, null);
});

test('a failed save keeps the draft and its request id; the retry reuses it', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  await assert.rejects(drafts.commit(1, snapshot.draft.id, async () => {throw Object.assign(new Error('quota'), {code: 'QUOTA'});}, {requestId: 'r-first'}), {code: 'QUOTA'});
  assert.equal((await drafts.snapshot(1)).draft.id, snapshot.draft.id);
  let requestId;
  await drafts.commit(1, snapshot.draft.id, async c => {requestId = c.requestId;}, {requestId: 'r-second'});
  assert.equal(requestId, 'r-first', 'The first stamped request id is kept, so the backend replays instead of duplicating.');
});

test('a double save runs the save under one request id and does not fail', async () => {
  const receipts = new Set(), saves = [];
  const drafts = createDrafts(ports({receipts}));
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  // The backend keeps one receipt per request id: a second run with the same id is a replay.
  const save = async c => {const replayed = receipts.has(c.requestId); receipts.add(c.requestId); saves.push({id: c.requestId, replayed}); return {replayed};};
  const [one, two] = await Promise.all([drafts.commit(1, snapshot.draft.id, save, {requestId: 'r1'}), drafts.commit(1, snapshot.draft.id, save, {requestId: 'r1'})]);
  const late = await drafts.commit(1, snapshot.draft.id, save, {requestId: 'r1'});
  assert.deepEqual(saves.map(s => s.id), ['r1', 'r1', 'r1']);
  assert.equal(saves.filter(s => !s.replayed).length, 1, 'Only one formal record is written.');
  assert.equal(one.replayed, false); assert.equal(two.replayed, true); assert.equal(late.replayed, true);
  assert.equal((await drafts.snapshot(1)).draft, null);
});

test('commit of an unknown draft without a receipt is refused', async () => {
  const drafts = createDrafts(ports());
  await assert.rejects(drafts.commit(1, 'nope', async () => assert.fail('must not save'), {requestId: 'r9'}), {code: 'STALE_DRAFT'});
});

test('discard deletes only the named current draft', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  assert.equal(await drafts.discard(1, 'other'), false);
  assert.equal((await drafts.snapshot(1)).draft.id, snapshot.draft.id);
  assert.equal(await drafts.discard(1, snapshot.draft.id), true);
  assert.equal((await drafts.snapshot(1)).draft, null);
});

test('subscribers see each durable change in rev order; a window subscriber gets the current snapshot first', async () => {
  const drafts = createDrafts(ports());
  const all = [], one = [];
  drafts.subscribe('*', s => {all.push(s);});
  const stop = drafts.subscribe(1, s => {one.push(s);});
  await drafts.snapshot(1);
  assert.equal(one.length, 1); assert.equal(one[0].draft, null);
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  await drafts.edit(1, {draftId: snapshot.draft.id, form: {fields: {}}});
  await drafts.propose(2, {kind: 'page', result: page('https://b.test')});
  assert.deepEqual(all.map(s => s.windowId), [1, 1, 2]);
  assert.ok(all[1].rev > all[0].rev);
  stop();
  await drafts.discard(1, snapshot.draft.id);
  assert.equal(one.length, 3, 'An unsubscribed listener hears nothing more.');
});

const sel = (url, quote) => ({mode: 'selection', target: {url, title: 'A page'}, source: {url: 'https://from.test'}, quote, warnings: []});

test('with a draft open, every kind of capture becomes the one pending action and never replaces the draft', async () => {
  const drafts = createDrafts(ports());
  const first = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  for (const kind of ['selection', 'citation', 'keyword', 'image', 'reference', 'automode']) {
    const out = await drafts.propose(1, {kind, result: {...sel('https://b.test/y', kind), keyword: kind}});
    assert.equal(out.status, 'pending', kind);
    assert.equal(out.snapshot.draft.id, first.snapshot.draft.id, kind);
    assert.equal(out.snapshot.pending.kind, kind, 'A newer capture replaces the older pending action.');
    assert.equal(out.snapshot.pending.sameTarget, false);
  }
  const page2 = await drafts.propose(1, {kind: 'page', targetUrl: 'https://b.test/y', read: async () => page('https://b.test/y')});
  assert.equal(page2.status, 'pending', 'The toolbar "add page" with another draft open is a pending action, not an error.');
});

test('accept quote and keyword merge into the open draft of the same page; its form stays', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x', 'Captured')});
  const form = {fields: {title: 'Typed title', url: 'https://a.test/x'}};
  await drafts.edit(1, {draftId: snapshot.draft.id, form});
  const quote = await drafts.propose(1, {kind: 'selection', result: sel('https://a.test/x#part', 'The passage')});
  assert.equal(quote.snapshot.pending.sameTarget, true);
  const merged = await drafts.accept(1, {pendingId: quote.snapshot.pending.id, draftId: snapshot.draft.id, mode: 'quote'});
  assert.equal(merged.draft.id, snapshot.draft.id);
  assert.equal(merged.draft.capture.quote, 'The passage'); assert.equal(merged.draft.capture.source, null);
  assert.deepEqual(merged.draft.form, form); assert.equal(merged.draft.effective.title, 'Typed title');
  assert.equal(merged.pending, null);
  const keyword = await drafts.propose(1, {kind: 'keyword', result: {...page('https://a.test/x'), keyword: 'cognitive load'}});
  const withKeyword = await drafts.accept(1, {pendingId: keyword.snapshot.pending.id, draftId: snapshot.draft.id, mode: 'keyword'});
  assert.equal(withKeyword.draft.capture.keyword, 'cognitive load'); assert.deepEqual(withKeyword.draft.form, form);
});

test('accept replace swaps the draft; a stale choice is refused and changes nothing', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  const other = await drafts.propose(1, {kind: 'selection', result: sel('https://b.test/y', 'Elsewhere')});
  const pendingId = other.snapshot.pending.id;
  await assert.rejects(drafts.accept(1, {pendingId, draftId: snapshot.draft.id, mode: 'quote'}), {code: 'DRAFT_CHANGED'}, 'Another page cannot go into this draft.');
  await assert.rejects(drafts.accept(1, {pendingId: 'old', draftId: snapshot.draft.id, mode: 'replace'}), {code: 'STALE_ACTION'});
  await assert.rejects(drafts.accept(1, {pendingId, draftId: 'old-form', mode: 'replace'}), {code: 'DRAFT_CHANGED'});
  await assert.rejects(drafts.accept(1, {pendingId, draftId: snapshot.draft.id, mode: 'merge'}), {code: 'INVALID_PROPOSAL'});
  assert.equal((await drafts.snapshot(1)).pending.id, pendingId);
  const replaced = await drafts.accept(1, {pendingId, draftId: snapshot.draft.id, mode: 'replace'});
  assert.equal(replaced.draft.id, other.snapshot.pending.capture.id); assert.equal(replaced.draft.capture.quote, 'Elsewhere');
  assert.equal(replaced.draft.form, null); assert.equal(replaced.pending, null);
  await assert.rejects(drafts.accept(1, {pendingId, draftId: replaced.draft.id, mode: 'replace'}), {code: 'ILLEGAL_TRANSITION'}, 'Nothing is pending any more.');
});

test('a pending action outlives a discarded draft; only replace can take it then', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  const later = await drafts.propose(1, {kind: 'selection', result: sel('https://a.test/x', 'Later')});
  await drafts.discard(1, snapshot.draft.id);
  await assert.rejects(drafts.accept(1, {pendingId: later.snapshot.pending.id, draftId: null, mode: 'quote'}), {code: 'DRAFT_CHANGED'});
  const taken = await drafts.accept(1, {pendingId: later.snapshot.pending.id, draftId: null, mode: 'replace'});
  assert.equal(taken.draft.capture.quote, 'Later');
});

test('dismiss removes only the named pending action', async () => {
  const drafts = createDrafts(ports());
  await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  const other = await drafts.propose(1, {kind: 'page', result: page('https://b.test/y')});
  assert.equal(await drafts.dismiss(1, 'old'), false);
  assert.equal(await drafts.dismiss(1, other.snapshot.pending.id), true);
  const after = await drafts.snapshot(1);
  assert.equal(after.pending, null); assert.equal(after.draft.capture.target.url, 'https://a.test/x');
  assert.equal(await drafts.dismiss(2, 'none'), false);
});

test('form edits win over late DOI and OCR results; an old form from another window cannot overwrite', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', targetUrl: 'https://a.test/x', result: page('https://a.test/x', 'Captured')});
  const form = {fields: {title: 'Typed by the user', url: 'https://a.test/x', doi: ''}};
  await drafts.edit(1, {draftId: snapshot.draft.id, form});
  // A late page read (for example after a DOI or OCR lookup) is the same page: nothing changes.
  const late = await drafts.propose(1, {kind: 'page', targetUrl: 'https://a.test/x', read: async () => assert.fail('must not read')});
  assert.equal(late.status, 'same');
  // A late OCR passage or other result becomes a pending action; it does not touch the typed form.
  const ocr = await drafts.propose(1, {kind: 'image', result: {...page('https://a.test/x', 'OCR title'), quote: 'Read from the screen'}});
  assert.equal(ocr.status, 'pending');
  const now = await drafts.snapshot(1);
  assert.deepEqual(now.draft.form, form); assert.equal(now.draft.effective.title, 'Typed by the user');
  // A form from window 2, or a form for a draft that was replaced, is refused.
  await drafts.propose(2, {kind: 'page', result: page('https://c.test')});
  await assert.rejects(drafts.edit(2, {draftId: snapshot.draft.id, form: {fields: {title: 'Old form'}}}), {code: 'STALE_DRAFT'});
  const replaced = await drafts.accept(1, {pendingId: ocr.snapshot.pending.id, draftId: snapshot.draft.id, mode: 'replace'});
  await assert.rejects(drafts.edit(1, {draftId: snapshot.draft.id, form: {fields: {title: 'Old form'}}}), {code: 'STALE_DRAFT'});
  assert.equal((await drafts.snapshot(1)).draft.id, replaced.draft.id);
  assert.equal((await drafts.snapshot(2)).draft.form, null);
});

test('invalidate clear deletes every draft and pending action, including recoverable ones', async () => {
  const drafts = createDrafts(ports());
  await drafts.propose(1, {kind: 'page', result: page('https://a.test')});
  await drafts.propose(1, {kind: 'page', result: page('https://a2.test')});
  await drafts.propose(2, {kind: 'page', result: page('https://b.test')});
  await drafts.propose(3, {kind: 'page', result: page('https://c.test')});
  await drafts.recover([{windowId: 1, urls: ['https://a.test']}]);
  await drafts.propose(2, {kind: 'page', result: page('https://new.test')});
  assert.deepEqual(await drafts.invalidate({reason: 'clear'}), {affected: 4, windowIds: [1, 2]});
  assert.equal((await drafts.snapshot(1)).draft, null);
  assert.equal((await drafts.snapshot(2)).draft, null);
  assert.deepEqual(await drafts.recoverable(), []);
  await assert.rejects(drafts.invalidate({reason: 'other'}), {code: 'UNSUPPORTED_INVALIDATION'});
  await assert.rejects(drafts.invalidate({reason: 'purge'}), {code: 'UNSUPPORTED_INVALIDATION'});
});

test('invalidate purge deletes only the drafts and pending actions that mention the cleared data', async () => {
  const drafts = createDrafts(ports());
  await drafts.propose(1, {kind: 'page', result: page('https://gone.test/a')});
  const kept = await drafts.propose(2, {kind: 'page', result: page('https://keep.test/b')});
  await drafts.propose(2, {kind: 'selection', result: sel('https://gone.test/a', 'From the cleared page')});
  const typed = await drafts.propose(3, {kind: 'page', result: page('https://keep.test/c')});
  await drafts.edit(3, {draftId: typed.snapshot.draft.id, form: {fields: {url: 'https://gone.test/a'}}});
  const mentions = value => JSON.stringify(value).includes('gone.test');
  assert.deepEqual(await drafts.invalidate({reason: 'purge', mentions}), {affected: 3, windowIds: [1, 2, 3]});
  assert.equal((await drafts.snapshot(1)).draft, null);
  const two = await drafts.snapshot(2);
  assert.equal(two.draft.id, kept.snapshot.draft.id); assert.equal(two.pending, null);
  assert.equal((await drafts.snapshot(3)).draft, null, 'A typed form that mentions the data counts too.');
});

test('after a restore drafts stay, marked stale; they cannot be saved until matched again or discarded', async () => {
  const drafts = createDrafts(ports());
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: {...page('https://a.test/x'), writeContext: {generation: 'old', baseRevision: 3}}});
  await drafts.edit(1, {draftId: snapshot.draft.id, form: {fields: {title: 'Typed'}}});
  assert.deepEqual(await drafts.invalidate({reason: 'restore'}), {affected: 1, windowIds: [1]});
  const stale = await drafts.snapshot(1);
  assert.equal(stale.draft.stale, true); assert.equal(stale.draft.form.fields.title, 'Typed');
  await assert.rejects(drafts.commit(1, snapshot.draft.id, async () => assert.fail('must not save'), {requestId: 'r1'}), {code: 'DRAFT_RESTORED'});
  await drafts.edit(1, {draftId: snapshot.draft.id, form: {fields: {title: 'Still typing'}}});
  await assert.rejects(drafts.rematch(1, 'other', {writeContext: {generation: 'new', baseRevision: 0}}), {code: 'STALE_DRAFT'});
  await drafts.rematch(1, snapshot.draft.id, {writeContext: {generation: 'new', baseRevision: 0}});
  const matched = await drafts.snapshot(1);
  assert.equal(matched.draft.stale, undefined); assert.deepEqual(matched.draft.capture.writeContext, {generation: 'new', baseRevision: 0});
  assert.equal(await drafts.commit(1, snapshot.draft.id, async () => 'saved', {requestId: 'r1'}), 'saved');
  const other = await drafts.propose(2, {kind: 'page', result: page('https://b.test')});
  await drafts.invalidate({reason: 'restore'});
  assert.equal(await drafts.discard(2, other.snapshot.draft.id), true, 'A stale draft can be discarded.');
});

test('after a browser restart a draft reattaches only to the one window that shows its page and has no draft', async () => {
  const drafts = createDrafts(ports());
  const a = await drafts.propose(1, {kind: 'page', result: page('https://a.test/x')});
  await drafts.edit(1, {draftId: a.snapshot.draft.id, form: {fields: {title: 'Typed A'}}});
  await drafts.propose(1, {kind: 'page', result: page('https://pending.test')});
  const b = await drafts.propose(2, {kind: 'page', result: page('https://b.test/y')});
  const c = await drafts.propose(3, {kind: 'page', result: page('https://c.test/z')});
  const d = await drafts.propose(4, {kind: 'page', result: page('https://a.test/x#again')});
  // New session: window ids start again. Window 2 shows A; B is open in two windows; nobody shows C.
  const out = await drafts.recover([{windowId: 2, urls: ['https://a.test/x#intro']}, {windowId: 7, urls: ['https://b.test/y']}, {windowId: 8, urls: ['https://b.test/y', 'https://other.test']}]);
  assert.deepEqual(out, {reattached: 1, recoverable: 3});
  const two = await drafts.snapshot(2);
  assert.equal(two.draft.id, a.snapshot.draft.id); assert.equal(two.draft.capture.windowId, 2); assert.equal(two.draft.form.fields.title, 'Typed A');
  assert.equal(two.pending, null, 'Pending actions do not survive a restart.');
  for (const windowId of [1, 3, 4, 7, 8]) assert.equal((await drafts.snapshot(windowId)).draft, null);
  const list = await drafts.recoverable();
  assert.deepEqual(list.map(item => item.id).sort(), [b.snapshot.draft.id, c.snapshot.draft.id, d.snapshot.draft.id].sort(), 'D wants the same window as A, which already has a draft.');
  // Claim one in a window; a window with a draft cannot claim.
  await assert.rejects(drafts.claim(2, c.snapshot.draft.id), {code: 'DRAFT_PENDING'});
  const claimed = await drafts.claim(9, c.snapshot.draft.id);
  assert.equal(claimed.draft.id, c.snapshot.draft.id); assert.equal(claimed.draft.capture.windowId, 9);
  await assert.rejects(drafts.claim(10, c.snapshot.draft.id), {code: 'STALE_DRAFT'});
  assert.equal(await drafts.discardRecoverable(b.snapshot.draft.id), true);
  assert.equal(await drafts.discardRecoverable(b.snapshot.draft.id), false);
  assert.deepEqual((await drafts.recoverable()).map(item => item.id), [d.snapshot.draft.id]);
});

test('recoverable listeners hear the list change', async () => {
  const drafts = createDrafts(ports());
  const heard = [];
  drafts.subscribe('recoverable', list => {heard.push(list.length);});
  const a = await drafts.propose(1, {kind: 'page', result: page('https://a.test')});
  await drafts.recover([]);
  await drafts.discardRecoverable(a.snapshot.draft.id);
  assert.deepEqual(heard.slice(-2), [1, 0]);
});

test('a store write failure leaves the state unchanged', async () => {
  const store = createMemoryDraftStore();
  const drafts = createDrafts(ports({store}));
  const {snapshot} = await drafts.propose(1, {kind: 'page', result: page('https://a.test')});
  const put = store.put;
  store.put = async () => {throw new Error('QuotaExceededError');};
  await assert.rejects(drafts.edit(1, {draftId: snapshot.draft.id, form: {fields: {}}}), {code: 'DRAFT_STORAGE_FAILED'});
  store.put = put;
  assert.equal((await drafts.snapshot(1)).draft.form, null);
});

// A reload or update of the extension starts a new module over the same store.
for (const [name, makeStore] of [['memory', () => {const store = createMemoryDraftStore(); return () => store;}], ['IndexedDB', () => {const name = `wend-drafts-test-${Math.random()}`; return () => createIndexedDBDraftStore({name});}]]) {
  test(`draft, form and stamped request id survive a reload (${name} store)`, async () => {
    const reopen = makeStore();
    const before = createDrafts(ports({store: reopen()}));
    const {snapshot} = await before.propose(5, {kind: 'page', result: page('https://a.test/x')});
    await before.edit(5, {draftId: snapshot.draft.id, form: {fields: {title: 'Typed before reload'}}});
    await assert.rejects(before.commit(5, snapshot.draft.id, async () => {throw new Error('worker stopped');}, {requestId: 'r-before'}));
    const after = createDrafts(ports({store: reopen()}));
    const restored = await after.snapshot(5);
    assert.equal(restored.draft.id, snapshot.draft.id);
    assert.equal(restored.draft.form.fields.title, 'Typed before reload');
    let requestId;
    await after.commit(5, snapshot.draft.id, async c => {requestId = c.requestId;}, {requestId: 'r-after'});
    assert.equal(requestId, 'r-before');
    assert.equal((await createDrafts(ports({store: reopen()})).snapshot(5)).draft, null);
  });
}

test('the recoverable list is kept in the IndexedDB store next to the window slots', async () => {
  const name = `wend-drafts-test-${Math.random()}`;
  const before = createDrafts(ports({store: createIndexedDBDraftStore({name})}));
  const a = await before.propose(1, {kind: 'page', result: page('https://a.test')});
  await before.recover([]);
  const after = createDrafts(ports({store: createIndexedDBDraftStore({name})}));
  assert.deepEqual((await after.recoverable()).map(item => item.id), [a.snapshot.draft.id]);
  assert.equal((await after.claim(4, a.snapshot.draft.id)).draft.id, a.snapshot.draft.id);
});
