import {findPDFReferences as defaultFindReferences, findListedReferences} from './pdf-references.js';

const keyFor = windowId => `referenceNav.${windowId}`;
const text = (value, max = 6000) => typeof value === 'string' ? value.trim().slice(0, max) : '';
function identity(value) {
  try { const url = new URL(value); if (!/^https?:$/.test(url.protocol) || url.username || url.password) return ''; url.hash = ''; return url.href; } catch { return ''; }
}

/** Where HTML articles print their reference lists, and what one entry looks like. */
export const REFERENCE_LISTS = '[role="doc-bibliography"], .ltx_bibliography, .c-article-references, #references, #reference-list, #references-list, .references, .ref-list, .reference-list, .bibliography, .csl-bib-body, #bibliography, #refs, section.ref-list, .reflist, .citations, .article-section__references, .references__list, [data-title="References"], #bibliography-section, .References, .bibliolist, .circle-list, #html-references_list, .html-references_list';
export const REFERENCE_ITEMS = 'li, [role="doc-biblioentry"], [role="listitem"], .ltx_bibitem, .csl-entry, .ref, .citation, .reference, .biblioentry, .circle-list__item';

/** Runs in the permitted document, never in Chrome's private PDF viewer. */
export function inspectReferenceDocument(linkHref = '', listSelector = '', itemSelector = '') {
  const valid = value => { try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; } };
  const pdfLike = value => { try { return /\.pdf$|\/doi\/pdf\//i.test(new URL(value, location.href).pathname); } catch { return false; } };
  const container = document.querySelector('#viewerContainer');
  const pages = [...document.querySelectorAll('.page[data-page-number]')];
  let query = window.getSelection()?.toString().trim().slice(0, 6000) || '';
  if (!query && linkHref) {
    const anchor = [...document.querySelectorAll('a[href]')].find(node => node.getAttribute('href') === linkHref || node.href === linkHref);
    if (anchor) query = anchor.textContent.trim().slice(0, 6000);
  }
  const pdfURLs = [];
  const add = value => { const url = valid(value); if (url && !pdfURLs.includes(url)) pdfURLs.push(url); };
  if (document.contentType === 'application/pdf' || pdfLike(location.href)) add(location.href);
  for (const meta of document.querySelectorAll('meta[name="citation_pdf_url"],meta[property="citation_pdf_url"]')) add(meta.content);
  for (const node of document.querySelectorAll('embed[src],iframe[src],object[data]')) {
    const value = node.getAttribute('src') || node.getAttribute('data');
    if (node.getAttribute('type') === 'application/pdf' || pdfLike(value)) add(value);
  }
  for (const anchor of document.querySelectorAll('a[href]')) if (pdfLike(anchor.href) && /pdf|download/i.test(`${anchor.textContent} ${anchor.getAttribute('aria-label') || ''} ${anchor.getAttribute('type') || ''}`)) add(anchor.href);
  // An HTML article's own reference list: locating stays on the page the reader is on.
  const references = [];
  if (!(container && pages.length) && listSelector && itemSelector && document.contentType !== 'application/pdf') {
    const items = [...new Set([...document.querySelectorAll(listSelector)].flatMap(list => [...list.querySelectorAll(itemSelector)]))].slice(0, 3000);
    const nested = new Set(items.filter(item => item.parentElement?.closest(itemSelector) && items.includes(item.parentElement.closest(itemSelector))));
    items.filter(item => !nested.has(item)).forEach((item, index) => {
      const text = (item.innerText || item.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length >= 25 && references.length < 1000) references.push({index, text: text.slice(0, 2000)});
    });
  }
  const listed = references.length >= 3;
  return {url: location.href, title: document.title.slice(0, 500), query, pdfURLs: pdfURLs.slice(0, 10), mode: container && pages.length ? 'dom' : listed ? 'html' : 'native', ...(listed ? {references} : {}),
    position: {windowX: scrollX, windowY: scrollY, containerTop: container?.scrollTop || 0, containerLeft: container?.scrollLeft || 0},
    pages: pages.slice(-15).map(page => ({pageNumber: Number(page.dataset.pageNumber), text: (page.querySelector('.textLayer')?.innerText || '').slice(0, 30000)}))};
}

/** The document ID is supplied to executeScript by the caller. */
export function moveReferenceDocument(operation) {
  if (operation.type === 'entry') {
    const items = [...new Set([...document.querySelectorAll(operation.listSelector)].flatMap(list => [...list.querySelectorAll(operation.itemSelector)]))].slice(0, 3000);
    const nested = new Set(items.filter(item => item.parentElement?.closest(operation.itemSelector) && items.includes(item.parentElement.closest(operation.itemSelector))));
    const item = items.filter(candidate => !nested.has(candidate))[operation.index];
    if (!item) throw new Error('This reference is no longer on the page.');
    for (let closed = item.closest('details:not([open])'); closed; closed = closed.parentElement?.closest('details:not([open])')) closed.open = true;
    item.scrollIntoView({block: 'center', behavior: 'instant'});
    // Mark the entry briefly; the page's own styles are restored afterwards.
    const previous = {outline: item.style.outline, offset: item.style.outlineOffset, background: item.style.backgroundColor};
    item.style.outline = '2px solid #2f55c8'; item.style.outlineOffset = '3px'; item.style.backgroundColor = 'rgba(47, 85, 200, .1)';
    setTimeout(() => { item.style.outline = previous.outline; item.style.outlineOffset = previous.offset; item.style.backgroundColor = previous.background; }, 2600);
    return true;
  }
  if (operation.type === 'restore-window') {
    window.scrollTo({top: operation.position.windowY, left: operation.position.windowX, behavior: 'instant'});
    return true;
  }
  const container = document.querySelector('#viewerContainer');
  if (!container) throw new Error('The original PDF viewer is no longer available.');
  if (operation.type === 'jump') {
    const page = [...document.querySelectorAll('.page[data-page-number]')].find(node => Number(node.dataset.pageNumber) === operation.pageNumber);
    if (!page) throw new Error('This reference page is not loaded in the viewer.');
    page.scrollIntoView({block: 'start', behavior: 'instant'});
  } else {
    container.scrollTo({top: operation.position.containerTop, left: operation.position.containerLeft, behavior: 'instant'});
    window.scrollTo({top: operation.position.windowY, left: operation.position.windowX, behavior: 'instant'});
  }
  return true;
}

/** Load a bounded tail of an ordinary DOM PDF viewer, using public DOM only. */
export async function loadReferenceText({expectedURL, position, maxPages = 15, timeoutMs = 8000}) {
  const documentKey = value => { const url = new URL(value); url.hash = ''; return url.href; };
  const sameDocument = () => documentKey(location.href) === documentKey(expectedURL);
  const container = document.querySelector('#viewerContainer');
  if (!container || !sameDocument()) throw new Error('The original PDF viewer is no longer available.');
  const pages = [...document.querySelectorAll('.page[data-page-number]')].slice(-Math.min(15, Math.max(1, maxPages)));
  const results = [], started = performance.now();
  let interrupted = false;
  const interrupt = event => { if (event.isTrusted) interrupted = true; };
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  for (const event of events) document.addEventListener(event, interrupt, {capture: true, passive: true});
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const recordPage = page => {
    const layer = page.querySelector('.textLayer'), rect = page.getBoundingClientRect();
    const spans = [...(layer?.querySelectorAll('span') || [])].filter(span => !span.querySelector('span') && span.textContent.trim()).slice(0, 4000);
    if (!spans.length) return {pageNumber: Number(page.dataset.pageNumber), text: (layer?.innerText || '').trim().slice(0, 30000)};
    const rows = [];
    let characters = 0;
    const pieces = spans.map(span => { const bounds = span.getBoundingClientRect(), value = span.textContent.trim().slice(0, Math.max(0, Math.min(2000, 30000 - characters))); characters += value.length; return {text: value, x: bounds.left - rect.left, y: bounds.top - rect.top, height: bounds.height}; }).filter(piece => piece.text).sort((a, b) => a.y - b.y || a.x - b.x);
    for (const piece of pieces) {
      let row = rows.at(-1);
      if (!row || Math.abs(row.y - piece.y) > Math.max(2, Math.min(piece.height * .2, 4))) { row = {y: piece.y, x: piece.x, segments: []}; rows.push(row); }
      row.segments.push({x: piece.x, text: piece.text});
    }
    const lines = rows.map(row => ({...row, segments: row.segments.sort((a, b) => a.x - b.x), text: row.segments.map(piece => piece.text).join(' ')}));
    return {pageNumber: Number(page.dataset.pageNumber), width: rect.width, height: rect.height, lines, text: lines.map(line => line.text).join('\n').slice(0, 30000)};
  };
  try {
    for (const page of pages) {
      if (interrupted || !sameDocument()) throw new Error('Reference scan stopped because the reading position changed.');
      if (performance.now() - started >= Math.min(8000, timeoutMs)) break;
      page.scrollIntoView({block: 'start', behavior: 'instant'});
      let value = '', last = '', stable = 0;
      for (let wait = 0; wait < 10; wait++) {
        await pause(50);
        if (interrupted || !sameDocument()) throw new Error('Reference scan stopped because the reading position changed.');
        value = (page.querySelector('.textLayer')?.innerText || '').trim().slice(0, 30000);
        stable = value && value === last ? stable + 1 : 0; last = value;
        if (stable >= 2 || performance.now() - started >= Math.min(8000, timeoutMs)) break;
      }
      if (value) results.push(recordPage(page));
    }
    return {pages: results, numPages: document.querySelectorAll('.page[data-page-number]').length, scannedFrom: Number(pages[0]?.dataset.pageNumber) || 1, partial: true};
  } finally {
    for (const event of events) document.removeEventListener(event, interrupt, {capture: true});
    if (!interrupted && sameDocument()) {
      container.scrollTo({top: position.containerTop, left: position.containerLeft, behavior: 'instant'});
      window.scrollTo({top: position.windowY, left: position.windowX, behavior: 'instant'});
    }
  }
}

/** Temporary bibliography navigation only. It never writes to the saved library. */
export function createReferenceNavigation(api, {readReferencePages, findPDFReferences = defaultFindReferences, captureTabContext, onChange, openPanel} = {}) {
  const generations = new Map(), mutations = new Map(), commits = new Map(), movedDocuments = new Set();
  const read = async windowId => (await api.storage.session.get(keyFor(windowId)))[keyFor(windowId)] || null;
  const validWindow = value => { if (!Number.isInteger(value) || value < 0) throw new Error('Invalid browser window.'); return value; };
  function assertGeneration(windowId, generation) {
    if ((generations.get(windowId) || 0) !== generation) throw new Error('This reference search was replaced by a newer request.');
  }
  function publish(windowId, state, generation) {
    const task = (commits.get(windowId) || Promise.resolve()).catch(() => {}).then(async () => {
      assertGeneration(windowId, generation);
      if (state) await api.storage.session.set({[keyFor(windowId)]: state});
      else await api.storage.session.remove(keyFor(windowId));
      assertGeneration(windowId, generation);
      try { await onChange?.(windowId, state); } catch {}
      assertGeneration(windowId, generation);
      return state;
    });
    commits.set(windowId, task);
    task.finally(() => { if (commits.get(windowId) === task) commits.delete(windowId); }).catch(() => {});
    return task;
  }
  async function active(windowId) { const [tab] = await api.tabs.query({windowId, active: true}); if (!tab) throw new Error('The active page is unavailable.'); return tab; }
  async function allowed(url) {
    if (!identity(url)) return false;
    return api.permissions.contains({origins: [`${new URL(url).origin}/*`]}).catch(() => false);
  }
  async function sameSource(state, {checkActive = true} = {}) {
    const tab = await api.tabs.get(state.sourceTabId).catch(() => null);
    if (!tab || tab.windowId !== state.windowId || identity(tab.url) !== identity(state.sourceURL)) throw new Error('The original article has been closed or changed.');
    if (checkActive) {
      const current = await active(state.windowId);
      if (current.id !== state.sourceTabId && current.id !== state.referenceTabId) throw new Error('The active page changed. Return to the article and try again.');
    }
    return tab;
  }
  function target(state) { return state.documentId ? {tabId: state.sourceTabId, documentIds: [state.documentId]} : {tabId: state.sourceTabId, frameIds: [state.frameId || 0]}; }
  async function unchangedDocument(state) {
    const result = await api.scripting.executeScript({target: target(state), func: () => location.href});
    if (!result?.length || identity(result[0].result) !== identity(state.frameURL || state.sourceURL)) throw new Error('The original article has been reloaded or changed.');
  }
  async function ownReferenceTab(state) {
    if (!Number.isInteger(state?.referenceTabId)) return null;
    const tab = await api.tabs.get(state.referenceTabId).catch(() => null);
    return tab && tab.windowId === state.windowId && identity(tab.url || tab.pendingUrl) === identity(state.pdfURL) ? tab : null;
  }
  async function closeOwnReference(state) { const tab = await ownReferenceTab(state); if (tab) await api.tabs.remove(tab.id); }
  function exclusive(windowId, operation) {
    const previous = mutations.get(windowId) || Promise.resolve();
    const next = previous.catch(() => {}).then(operation);
    mutations.set(windowId, next);
    next.finally(() => { if (mutations.get(windowId) === next) mutations.delete(windowId); }).catch(() => {});
    return next;
  }

  async function start(input = {}, sender) {
    const windowId = validWindow(input.windowId ?? sender?.tab?.windowId);
    const generation = (generations.get(windowId) || 0) + 1; generations.set(windowId, generation);
    await mutations.get(windowId)?.catch(() => {});
    await commits.get(windowId)?.catch(() => {});
    assertGeneration(windowId, generation);
    const previous = await read(windowId), current = await active(windowId);
    if (sender?.tab && (sender.tab.windowId !== windowId || sender.tab.id !== current.id)) throw new Error('The active page changed. Return to the article and try again.');
    if (Number.isInteger(input.tabId) && input.tabId !== current.id) throw new Error('The active page changed. Return to the article and try again.');
    const returning = previous?.referenceTabId === current.id && await ownReferenceTab(previous);
    const tab = returning ? await sameSource(previous, {checkActive: false}) : current;
    if (!identity(tab.url)) throw new Error('Open a standard webpage or PDF first.');
    if (!await allowed(tab.url)) throw new Error('Allow access to this site before finding its references.');
    let frameId = returning ? previous.frameId : Number.isInteger(input.frameId) && input.frameId >= 0 ? input.frameId : sender?.frameId || 0;
    let result;
    const inspect = async id => (await api.scripting.executeScript({target: {tabId: tab.id, frameIds: [id]}, func: inspectReferenceDocument, args: [text(input.linkHref, 8192), REFERENCE_LISTS, REFERENCE_ITEMS]}))[0];
    try { result = await inspect(frameId); } catch (error) {
      if (frameId) {
        frameId = 0;
        try { result = await inspect(0); } catch {}
      }
      if (!result) {
        if (!/\.pdf(?:[?#]|$)/i.test(tab.url)) throw error;
        frameId = 0;
        result = {frameId: 0, result: {url: tab.url, title: tab.title || '', query: '', mode: 'native', pdfURLs: [tab.url], pages: [], position: null}};
      }
    }
    const observed = result?.result;
    if (!observed || identity(observed.url) !== identity(frameId ? input.frameUrl || sender?.url || observed.url : tab.url)) throw new Error('The PDF document changed before it could be read.');
    const query = text(input.query) || text(observed.query);
    const candidatesURLs = (observed.pdfURLs || []).filter(value => identity(value));
    const pdfURL = candidatesURLs[0] || (/\.pdf(?:[?#]|$)/i.test(input.frameUrl || '') ? input.frameUrl : '');
    const continuing = previous?.sourceTabId === tab.id && identity(previous.sourceURL) === identity(tab.url) && previous.documentId === (result.documentId || '') && previous.frameId === frameId;
    const keepPosition = continuing && (previous.returnPending || previous.status === 'viewing' || movedDocuments.has(previous.id));
    const retainedTab = continuing ? await ownReferenceTab(previous) : null;
    const cleanupReference = previous?.cleanupReference || (!continuing && Number.isInteger(previous?.referenceTabId) ? {windowId, referenceTabId: previous.referenceTabId, pdfURL: previous.pdfURL} : null);
    const state = {id: crypto.randomUUID(), windowId, status: query ? 'searching' : 'needs-query', query, candidates: [], mode: observed.mode === 'dom' ? 'dom' : observed.mode === 'html' ? 'html' : 'native', sourceTabId: tab.id, sourceURL: tab.url, sourceTitle: text(observed.title, 500), frameId, frameURL: observed.url, documentId: result.documentId || '', position: keepPosition ? previous.position : observed.position, pdfURL: identity(pdfURL), ...(keepPosition ? {returnPending: true} : {}), ...(retainedTab ? {referenceTabId: retainedTab.id} : {}), ...(cleanupReference ? {cleanupReference} : {})};
    const fresh = async () => {
      assertGeneration(windowId, generation);
      const now = await active(windowId), source = await api.tabs.get(tab.id).catch(() => null);
      assertGeneration(windowId, generation);
      if (now.id !== current.id || !source || identity(source.url) !== identity(tab.url)) throw new Error('The active page changed. Return to the article and try again.');
    };
    await fresh();
    await publish(windowId, state, generation);
    if (previous) movedDocuments.delete(previous.id);
    try { await openPanel?.(windowId); } catch {}
    await fresh();
    if (!query) return state;
    try {
      let pages = [];
      if (state.mode === 'html') {
        state.candidates = findListedReferences(observed.references || [], query).slice(0, 50);
        state.status = state.candidates.length ? 'candidates' : 'not-found';
        await fresh();
        if (captureTabContext) {
          try { state.sourceCapture = await captureTabContext(tab, {mode: 'page', frameId}); } catch {}
        }
        await fresh();
        if (state.cleanupReference) { await closeOwnReference(state.cleanupReference); delete state.cleanupReference; await fresh(); }
        return await publish(windowId, state, generation);
      }
      if (pdfURL) {
        try {
          if (!await allowed(pdfURL)) throw new Error('Allow access to the PDF download site before finding references.');
          const parsed = await readReferencePages?.(pdfURL); pages = parsed?.pages || []; state.numPages = parsed?.numPages; state.scannedFrom = parsed?.scannedFrom;
        } catch (error) {
          if (state.mode !== 'dom') throw error;
          state.warning = 'The PDF download was unavailable; only loaded reference text could be searched.';
        }
      }
      if (!pages.length && state.mode === 'dom') {
        const loaded = await exclusive(windowId, async () => {
          await fresh();
          if (!await allowed(state.sourceURL)) throw new Error('Site access is no longer available.');
          await unchangedDocument(state); await fresh();
          const [value] = await api.scripting.executeScript({target: target(state), func: loadReferenceText, args: [{expectedURL: state.frameURL, position: observed.position}]});
          await fresh(); return value;
        });
        pages = loaded?.result?.pages || observed.pages || [];
        state.numPages = loaded?.result?.numPages;
        state.scannedFrom = loaded?.result?.scannedFrom;
        state.warning ||= 'Only the last 15 loaded PDF pages could be searched.';
      }
      if (!pages.length) throw new Error('No readable PDF reference pages were found.');
      state.candidates = findPDFReferences(pages, query).slice(0, 50);
      state.status = state.candidates.length ? 'candidates' : 'not-found';
      await fresh();
      if (captureTabContext) {
        try { state.sourceCapture = await captureTabContext(tab, {mode: 'page', frameId}); } catch {}
      }
      await fresh();
      if (state.cleanupReference) { await closeOwnReference(state.cleanupReference); delete state.cleanupReference; await fresh(); }
      return await publish(windowId, state, generation);
    } catch (error) {
      if (generations.get(windowId) !== generation) throw error;
      await fresh();
      state.status = 'error'; state.error = error.message || String(error);
      return publish(windowId, state, generation);
    }
  }
  async function jump(input = {}) {
    const windowId = validWindow(input.windowId);
    const generation = generations.get(windowId) || 0;
    return exclusive(windowId, async () => {
      assertGeneration(windowId, generation);
      const state = await read(windowId), candidate = state?.candidates?.find(item => item.id === input.candidateId);
      if (!state || !candidate || !Number.isInteger(candidate.pageNumber) || candidate.pageNumber < 1) throw new Error('Choose an available reference first.');
      await sameSource(state); await unchangedDocument(state);
      if (!await allowed(state.sourceURL)) throw new Error('Site access is no longer available.');
      assertGeneration(windowId, generation);
      if (state.mode === 'html') {
        movedDocuments.add(state.id);
        await api.scripting.executeScript({target: target(state), func: moveReferenceDocument, args: [{type: 'entry', index: candidate.entryIndex, listSelector: REFERENCE_LISTS, itemSelector: REFERENCE_ITEMS}]});
      }
      else if (state.mode === 'dom') {
        movedDocuments.add(state.id);
        await api.scripting.executeScript({target: target(state), func: moveReferenceDocument, args: [{type: 'jump', pageNumber: candidate.pageNumber}]});
      }
      else {
        if (!state.pdfURL || !await allowed(state.pdfURL)) throw new Error('Allow access to this PDF before opening its reference page.');
        const referenceURL = new URL(state.pdfURL); referenceURL.hash = `page=${candidate.pageNumber}`;
        const existing = await ownReferenceTab(state);
        assertGeneration(windowId, generation);
        if (existing) {
          await api.tabs.update(existing.id, {url: referenceURL.href, active: true});
          assertGeneration(windowId, generation);
          await api.tabs.reload(existing.id);
        } else {
          const reference = await api.tabs.create({windowId, url: referenceURL.href, active: true, openerTabId: state.sourceTabId});
          state.referenceTabId = reference.id;
          if ((generations.get(windowId) || 0) !== generation) { await closeOwnReference(state); assertGeneration(windowId, generation); }
        }
      }
      state.status = 'viewing'; state.selectedId = candidate.id; state.returnPending = true;
      return publish(windowId, state, generation);
    });
  }
  async function back(windowId) {
    validWindow(windowId);
    const generation = generations.get(windowId) || 0;
    return exclusive(windowId, async () => {
      assertGeneration(windowId, generation);
      const state = await read(windowId); if (!state) return null;
      await sameSource(state); await unchangedDocument(state);
      assertGeneration(windowId, generation);
      await api.tabs.update(state.sourceTabId, {active: true});
      assertGeneration(windowId, generation);
      if (state.mode === 'html') await api.scripting.executeScript({target: target(state), func: moveReferenceDocument, args: [{type: 'restore-window', position: state.position}]});
      else if (state.mode === 'dom') await api.scripting.executeScript({target: target(state), func: moveReferenceDocument, args: [{type: 'restore', position: state.position}]});
      else await closeOwnReference(state);
      delete state.referenceTabId; delete state.selectedId; delete state.returnPending; movedDocuments.delete(state.id); state.status = state.candidates.length ? 'candidates' : 'needs-query';
      return publish(windowId, state, generation);
    });
  }
  async function dismiss(windowId) {
    validWindow(windowId); const generation = (generations.get(windowId) || 0) + 1; generations.set(windowId, generation);
    return exclusive(windowId, async () => { assertGeneration(windowId, generation); const state = await read(windowId); assertGeneration(windowId, generation); if (state) { await closeOwnReference(state); await closeOwnReference(state.cleanupReference); movedDocuments.delete(state.id); } return publish(windowId, null, generation); });
  }
  return {start, get: windowId => read(validWindow(windowId)), jump, back, dismiss};
}
