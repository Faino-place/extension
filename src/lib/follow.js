/** Permission-scoped temporary previews; only explicit choices persist. */
export const FOLLOW_PREFERENCE_KEY = 'readingTrail.followEnabled';
export function documentIdentity(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    // Bibliography and numbered section positions do not change a preview.
    // Unknown hashes and application routes remain part of the document.
    const directive = url.hash.indexOf(':~:text=');
    if (directive >= 0) url.hash = url.hash.slice(0, directive);
    if (/^#(?:page=\d+|(?:bib(?:liography)?|ref(?:erences?)?|refs|cite|citation|fn|footnote|sec(?:tion)?|fig(?:ure)?|table|eq(?:uation)?)(?:[.\-_:]?\d[\w.\-:]*)?|b\d+)$/iu.test(url.hash)) url.hash = '';
    return url.href;
  } catch { return ''; }
}
const normalizeLookupTitle = value => String(value || '').normalize('NFKC').toLocaleLowerCase('en').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/gu, ' ').trim();
function scholarLookupTitle(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'scholar.google.com' || url.pathname !== '/scholar_lookup') return '';
    const title = url.searchParams.get('title') || '';
    return title.length <= 1000 ? title.trim() : '';
  } catch { return ''; }
}

// This function is injected into an isolated extension world. Keep its helpers inside it.
export function installFollowObserver({ lookupTitle = '' } = {}) {
  const slot = '__researchTrailFollowObserver';
  if (globalThis[slot]) { globalThis[slot].expires = Date.now() + 90000; globalThis[slot].lookupTitle = lookupTitle; return; }
  const state = { expires: Date.now() + 90000, pending: null, lookupTitle };
  const normalizeTitle = value => String(value || '').normalize('NFKC').toLocaleLowerCase('en').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/gu, ' ').trim();
  const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
  const clip = (value, max) => normalize(value).slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
  const identity = value => { try { const u = new URL(value, location.href); if (!/^https?:$/.test(u.protocol) || u.username || u.password) return ''; const directive = u.hash.indexOf(':~:text='); if (directive >= 0) u.hash = u.hash.slice(0, directive); if (/^#(?:page=\d+|(?:bib(?:liography)?|ref(?:erences?)?|refs|cite|citation|fn|footnote|sec(?:tion)?|fig(?:ure)?|table|eq(?:uation)?)(?:[.\-_:]?\d[\w.\-:]*)?|b\d+)$/iu.test(u.hash)) u.hash = ''; return u.href; } catch { return ''; } };
  const title = () => clip(document.querySelector('meta[name="citation_title"],meta[property="og:title"]')?.content || document.querySelector('main h1,article h1,h1')?.textContent || document.title, 500);
  const citationLabel = anchor => {
    const cite = anchor.closest('cite,.ltx_cite,[role="doc-biblioref"]');
    const texts = [normalize(anchor.textContent)];
    if (cite && cite.querySelectorAll('a[href]').length === 1) texts.push(normalize(cite.textContent));
    return texts.find(text => text.length <= 200 && /\p{L}/u.test(text) && /\b(?:18|19|20)\d{2}[a-z]?\b/u.test(text)) || '';
  };
  const bibliography = '[role="doc-bibliography"],[role="doc-biblioentry"],.bibliography,.references,.reference,.reference-card,.bib-reference,.ref-list,.reference-list,.ltx_bibliography,.ltx_bibitem,.csl-bib-body,.csl-entry,#references,#bibliography,#refs';
  const entrySelector = '[role="doc-biblioentry"],li,.ref,.reference,.bibitem,.bibentry,.ltx_bibitem,.csl-entry';
  const referenceFor = anchor => {
    try {
      const u = new URL(anchor.href), here = new URL(location.href);
      if (identity(u.href) !== identity(here.href) || !u.hash) return null;
      let id = u.hash.slice(1); try { id = decodeURIComponent(id); } catch {}
      const target = document.getElementById(id) || document.getElementsByName(id)[0];
      if (!target) return /^(?:bib|ref|b\d)/i.test(id) ? { reference: null, referenceId: id.slice(0, 200) } : null;
      if (!(target.closest(bibliography) || /^(?:bib|ref|b\d)/i.test(target.id))) return null;
      const reference = target.closest(entrySelector) || target;
      return { reference, referenceId: reference.id || id.slice(0, 200) };
    } catch { return null; }
  };
  const referenceTargets = reference => {
    const result = [...reference.querySelectorAll('a[href]')].map(a => identity(a.href)).filter(url => url && url !== identity(location.href));
    const text = normalize(reference.textContent);
    const arxiv = text.match(/\barXiv\s*:\s*((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)/i);
    if (arxiv) result.push(`https://arxiv.org/abs/${arxiv[1]}`);
    const doi = text.match(/\b10\.\d{4,9}\/[^\s<>"?#]+/i);
    if (doi) result.push(`https://doi.org/${doi[0].replace(/[.,;]+$/, '')}`);
    return [...new Set(result)].slice(0, 12);
  };
  const sourceFor = anchor => {
    if (anchor.closest(bibliography) || anchor.closest('nav,header,footer')) return null;
    const block = anchor.closest('p,blockquote,figcaption,td,dd,li,.para,.paragraph,div[id^="para"],[role="paragraph"]');
    if (!block) return null;
    const text = normalize(block.textContent);
    if (!text || text.length > 30000) return null;
    const range = document.createRange(); range.selectNodeContents(block); range.setEndBefore(anchor);
    const before = range.toString().replace(/\s+/g, ' ').trimStart();
    const offset = before.length;
    const selected = normalize(window.getSelection()?.toString());
    let quote = '';
    const selectedStart = selected ? text.indexOf(selected) : -1;
    if (selected.length > 20 && selected.length <= 6000 && selectedStart >= 0 && selectedStart <= offset && selectedStart + selected.length >= offset) quote = selected;
    if (!quote) {
      const boundaries = [0];
      const matcher = /[.!?。！？](?:["'”’)]*)\s+/g;
      let match;
      while ((match = matcher.exec(text))) {
        const preceding = text.slice(Math.max(0, match.index - 12), match.index + 1);
        if (/(?:\bet al\.|\be\.g\.|\bi\.e\.|\b(?:Dr|Mr|Mrs|Prof|Fig|Eq)\.|\b[A-Z]\.)$/i.test(preceding)) continue;
        boundaries.push(match.index + match[0].length);
      }
      boundaries.push(text.length);
      for (let i = 0; i < boundaries.length - 1; i++) if (offset >= boundaries[i] && offset < boundaries[i + 1]) { quote = text.slice(boundaries[i], boundaries[i + 1]).trim(); break; }
    }
    if (!quote || quote.length > 6000) return null;
    const start = text.indexOf(quote);
    return { url: new URL(location.href).href, title: title(), quote, anchor: { exact: quote, prefix: start >= 0 ? text.slice(Math.max(0, start - 64), start) : '', suffix: start >= 0 ? text.slice(start + quote.length, start + quote.length + 64) : '', fragment: '' } };
  };
  const emit = data => { try { chrome.runtime.sendMessage({ type: 'follow-click', data }).catch(() => {}); } catch {} };
  const onClick = event => {
    if (Date.now() > state.expires || !event.isTrusted || ![0, 1].includes(event.button)) return;
    const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!target) return;
    const targetUrl = identity(target.href), sourceUrl = identity(location.href);
    if (!targetUrl || !sourceUrl) return;
    if (state.lookupTitle) {
      const heading = target.closest('h3.gs_rt');
      const resultTitle = heading?.querySelector('a[href]') === target ? normalize(target.textContent) : '';
      const matchingResults = [...document.querySelectorAll('h3.gs_rt')].map(node => node.querySelector('a[href]')).filter(anchor => anchor && normalizeTitle(anchor.textContent) === normalizeTitle(state.lookupTitle));
      // Only the title link of the exact requested lookup result can continue
      // the original citation. Other links/results are independent navigation.
      if (resultTitle && matchingResults.length === 1 && matchingResults[0] === target) {
        emit({ sourceUrl, lookupResultTitle: resultTitle, targets: [targetUrl], clickedUrl: target.href, newTab: event.button === 1 || event.ctrlKey || event.metaKey || target.target.toLowerCase() === '_blank', armed: true });
        return;
      }
    }
    const now = Date.now(), referenceContext = referenceFor(target);
    if (referenceContext) {
      const source = sourceFor(target);
      state.pending = source ? { source, target: { citationLabel: citationLabel(target) }, referenceId: referenceContext.referenceId, targets: referenceContext.reference ? referenceTargets(referenceContext.reference) : [], createdAt: now } : null;
      if (state.pending) emit({ ...state.pending, sourceUrl, armed: false, clickedUrl: target.href });
      return; // A citation hash or popover is still the current document.
    }
    if (targetUrl === sourceUrl) return;
    let source = sourceFor(target);
    const pending = state.pending;
    if (pending && now - pending.createdAt < 120000) {
      let ancestor = target, associated = false;
      while (ancestor && ancestor !== document.body) {
        if (pending.referenceId && [ancestor.id, ancestor.getAttribute('data-ref-id'), ancestor.getAttribute('data-reference-id')].includes(pending.referenceId)) { associated = true; break; }
        ancestor = ancestor.parentElement;
      }
      // ScienceDirect creates a lazy reference panel whose backlink is a sibling
      // of its outbound links, rather than an ancestor with the body reference ID.
      const item = target.closest('li,[role="doc-biblioentry"],.ltx_bibitem,.csl-entry');
      if (!associated && item && item.closest(bibliography) && pending.referenceId) {
        associated = [...item.querySelectorAll('a[href]')].some(link => {
          if (link.id === `ref-id-${pending.referenceId}`) return true;
          try {
            const url = new URL(link.href);
            return identity(url.href) === sourceUrl && decodeURIComponent(url.hash) === `#b${pending.referenceId}`;
          } catch { return false; }
        });
      }
      if (associated || (!source && pending.targets.includes(targetUrl))) source = pending.source;
    }
    const label = citationLabel(target) || (source === pending?.source ? pending.target?.citationLabel : '');
    const newTab = event.button === 1 || event.ctrlKey || event.metaKey || target.target.toLowerCase() === '_blank';
    emit({ sourceUrl, source, target: { citationLabel: label || '' }, targets: [targetUrl], clickedUrl: target.href, newTab, armed: Boolean(source), createdAt: now });
  };
  const stop = () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('auxclick', onClick, true);
    chrome.runtime.onMessage.removeListener(onMessage);
    clearInterval(state.timer);
    delete globalThis[slot];
  };
  const onMessage = message => { if (message?.type === 'follow-observer-stop') stop(); };
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);
  chrome.runtime.onMessage.addListener(onMessage);
  state.timer = setInterval(() => { if (Date.now() > state.expires) stop(); }, 15000);
  state.stop = stop;
  globalThis[slot] = state;
}

export function stopFollowObserver() { globalThis.__researchTrailFollowObserver?.stop(); }

export function createFollowController(chrome, capturePageContext, { captureTabContext } = {}) {
  const ports = new Map(), candidates = new Map(), pendingNavigation = new Map(), newTabs = new Map(), observed = new Map(), generations = new Map(), handoffs = new Map(), lookups = new Map();
  let enabled = true;
  const TTL = 120000;
  const origins = ['http://*/*', 'https://*/*'];
  const ready = Promise.all([
    chrome.storage.local.get(FOLLOW_PREFERENCE_KEY),
    chrome.storage.session.get('follow.enabled'),
  ]).then(([local, session]) => {
    const explicit = local[FOLLOW_PREFERENCE_KEY];
    const legacy = session['follow.enabled'];
    enabled = typeof explicit === 'boolean' ? explicit : typeof legacy === 'boolean' ? legacy : true;
  }).catch(() => {});
  const connected = windowId => [...ports.values()].includes(windowId);
  const navigationActive = windowId => connected(windowId) || (handoffs.get(windowId)?.expires || 0) >= Date.now();
  const permitted = async url => {
    const identity = documentIdentity(url); if (!identity || !chrome.permissions?.contains) return false;
    return chrome.permissions.contains({ origins: [`${new URL(identity).origin}/*`] }).catch(() => false);
  };
  const status = async () => { await ready; return { enabled, granted: await chrome.permissions?.contains?.({ origins }).catch(() => false) || false }; };
  const invalidate = windowId => generations.set(windowId, (generations.get(windowId) || 0) + 1);
  const prune = () => {
    const cutoff = Date.now() - TTL;
    for (const [id, value] of candidates) if (value.createdAt < cutoff) candidates.delete(id);
    for (const [id, value] of pendingNavigation) if (value.createdAt < cutoff) pendingNavigation.delete(id);
    for (const [id, value] of newTabs) if (value.createdAt < Date.now() - 2000) newTabs.delete(id);
    for (const [id, value] of lookups) if (value.candidate.createdAt < cutoff) lookups.delete(id);
  };
  const stopTab = async tabId => {
    observed.delete(tabId);
    try { await chrome.tabs.sendMessage?.(tabId, { type: 'follow-observer-stop' }); } catch {}
    try { await chrome.scripting.executeScript({ target: { tabId }, func: stopFollowObserver }); } catch {}
  };
  const clearWindow = async windowId => {
    clearTimeout(handoffs.get(windowId)?.timer); handoffs.delete(windowId);
    invalidate(windowId);
    await chrome.storage.session.remove(`preview.${windowId}`).catch(() => {});
    await Promise.all([...observed].filter(([, id]) => id === windowId).map(([tabId]) => stopTab(tabId)));
    for (const [id, value] of candidates) if (value.windowId === windowId) candidates.delete(id);
    for (const [id, value] of pendingNavigation) if (value.candidate.windowId === windowId) pendingNavigation.delete(id);
    for (const [id, value] of newTabs) if (value.tab.windowId === windowId) newTabs.delete(id);
    for (const [id, value] of lookups) if (value.candidate.windowId === windowId) lookups.delete(id);
  };
  const scheduleHandoff = (windowId, expires) => {
    clearTimeout(handoffs.get(windowId)?.timer);
    const timer = setTimeout(() => { if (!connected(windowId)) clearWindow(windowId).catch(() => {}); }, Math.max(0, expires - Date.now()));
    handoffs.set(windowId, { timer, expires });
  };
  const suspendWindow = async windowId => {
    // A page overlay disconnects during tab/navigation handoff. Pause reads at
    // once, but keep already captured click lineage briefly for the next panel.
    invalidate(windowId);
    const bound = [...pendingNavigation.values()].filter(value => value.candidate.windowId === windowId);
    scheduleHandoff(windowId, Math.max(Date.now() + 2000, ...bound.map(value => value.candidate.createdAt + TTL)));
    await chrome.storage.session.remove(`preview.${windowId}`).catch(() => {});
    await Promise.all([...observed].filter(([, id]) => id === windowId).map(([tabId]) => stopTab(tabId)));
  };
  const candidateFor = (tab, url) => {
    prune();
    const key = documentIdentity(url);
    const possible = [...candidates.values()].filter(value => value.armed && value.windowId === tab.windowId && [tab.id, tab.openerTabId].includes(value.sourceTabId) && value.targets.includes(key));
    return possible.length === 1 ? possible[0] : null;
  };
  const bindNavigation = (tab, startsNavigation = false, newlyCreated = false) => {
    if (!enabled || !navigationActive(tab.windowId)) return;
    const key = documentIdentity(tab.pendingUrl || tab.url);
    let candidate = candidateFor(tab, key);
    let awaitingFirstUrl = false;
    if (!candidate && newlyCreated && !key && Number.isInteger(tab.openerTabId)) {
      // Chrome can omit both the initial URL and pendingUrl for target=_blank,
      // then expose only a redirect's final URL. Bind only an explicit, trusted
      // new-tab click from this exact opener, created immediately beforehand.
      const intents = [...candidates.values()].filter(value => value.armed && value.newTab && value.windowId === tab.windowId && value.sourceTabId === tab.openerTabId && Date.now() - (value.intentAt || value.createdAt) <= 2000);
      if (intents.length === 1) { candidate = intents[0]; awaitingFirstUrl = true; candidates.delete(candidate.sourceTabId); }
    }
    if (candidate) {
      pendingNavigation.set(tab.id, { candidate, createdAt: Date.now(), awaitingFirstUrl }); newTabs.delete(tab.id);
      if (handoffs.has(tab.windowId)) scheduleHandoff(tab.windowId, Math.max(handoffs.get(tab.windowId).expires, candidate.createdAt + TTL));
    }
    else {
      const pending = pendingNavigation.get(tab.id);
      if (pending?.awaitingFirstUrl && Date.now() - pending.createdAt <= 10000) {
        if (key) pending.awaitingFirstUrl = false;
        return;
      }
      if (startsNavigation || tab.status !== 'loading') {
        pendingNavigation.delete(tab.id);
        if (pending && handoffs.has(tab.windowId) && ![...pendingNavigation.values()].some(value => value.candidate.windowId === tab.windowId)) scheduleHandoff(tab.windowId, Date.now() + 2000);
      }
    }
  };
  const observe = async tab => {
    if (!enabled || !connected(tab.windowId) || !await permitted(tab.url)) return false;
    const lookup = lookups.get(tab.id);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: installFollowObserver, args: [{ lookupTitle: lookup?.documentKey === documentIdentity(tab.url) ? lookup.title : '' }] });
    observed.set(tab.id, tab.windowId);
    return true;
  };
  const settling = new Map(), lastDocument = new Map();
  async function refresh(windowId, force = false, manual = false) {
    await ready;
    if (!manual && (!enabled || !connected(windowId))) return;
    const generation = (generations.get(windowId) || 0) + 1; generations.set(windowId, generation);
    let tab;
    try { [tab] = await chrome.tabs.query({ active: true, windowId }); } catch { return; }
    const previewKey = `preview.${windowId}`;
    const previous = (await chrome.storage.session.get(previewKey))[previewKey];
    // New tabs can activate at about:blank before their real URL is known.
    // Clearing a preview must not erase the source-click lineage for that load.
    if (!tab || tab.status === 'loading') {
      const loadingKey = documentIdentity(tab?.pendingUrl || tab?.url);
      if (!(tab && previous?.tabId === tab.id && previous.documentKey === loadingKey)) await chrome.storage.session.remove(previewKey).catch(() => {});
      return;
    }
    const key = documentIdentity(tab.url);
    if (lookups.get(tab.id)?.documentKey !== key) lookups.delete(tab.id);
    if (!key || !await permitted(tab.url)) {
      await chrome.storage.session.remove(previewKey).catch(() => {});
      if (observed.has(tab.id)) await stopTab(tab.id);
      return;
    }
    if (!force && previous?.documentKey === key && previous?.tabId === tab.id) { await observe(tab).catch(() => {}); return; }
    await chrome.storage.session.remove(previewKey).catch(() => {});
    try {
      const result = captureTabContext ? await captureTabContext(tab, {mode: 'page'}) : (await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: capturePageContext, args: [{ mode: 'page' }] }))[0]?.result;
      if (!result?.target || documentIdentity(result.target.url) !== key && documentIdentity(result.documentURL) !== key) return;
      if ((!manual && (!enabled || !connected(windowId))) || generations.get(windowId) !== generation) return;
      const [active] = await chrome.tabs.query({ active: true, windowId });
      if (active?.id !== tab.id || documentIdentity(active.url) !== key) return;
      prune();
      const bound = pendingNavigation.get(tab.id)?.candidate;
      const matched = candidateFor(tab, key) || (bound && bound.createdAt > Date.now() - TTL ? bound : null);
      const lookupTitle = scholarLookupTitle(key);
      const isLookup = Boolean(matched && lookupTitle && matched.targets.includes(key));
      if (isLookup) lookups.set(tab.id, { candidate: matched, documentKey: key, title: lookupTitle });
      const isScholarPage = new URL(key).hostname === 'scholar.google.com';
      const retained = manual && previous?.tabId === tab.id && previous.documentKey === key ? previous : null;
      const source = isScholarPage ? null : matched?.source || retained?.source || null;
      const target = { ...result.target };
      if (!isScholarPage && !target.citationLabel && matched?.target?.citationLabel) target.citationLabel = matched.target.citationLabel;
      // Where this page came from: the clicked source, or else the tab that opened it; and when.
      let origin = source ? { url: source.url, at: matched?.createdAt || retained?.origin?.at || Date.now() } : retained?.origin || null;
      // Navigated within the same tab: the page shown there before is where the reader came from.
      const before = lastDocument.get(tab.id);
      if (!origin && before && before.key !== key) origin = { url: before.url, at: Date.now() };
      if (!origin && Number.isInteger(tab.openerTabId) && typeof chrome.tabs?.get === 'function') { const opener = await Promise.resolve().then(() => chrome.tabs.get(tab.openerTabId)).catch(() => null); if (opener?.url && documentIdentity(opener.url) !== key) origin = { url: opener.url, at: previous?.origin?.at || Date.now() }; }
      const preview = { ...result, target, id: crypto.randomUUID(), windowId, tabId: tab.id, documentKey: key, createdAt: Date.now(), automatic: !manual, source, ...(origin ? { origin } : {}), quote: source?.quote || retained?.quote || '', warnings: result.warnings || [] };
      if (enabled && !result.pdf && !await observe(tab) && !manual) return;
      if ((!manual && (!enabled || !connected(windowId))) || generations.get(windowId) !== generation) return;
      const [stillActive] = await chrome.tabs.query({ active: true, windowId });
      if (stillActive?.id !== tab.id || documentIdentity(stillActive.url) !== key) return;
      // Still unsettled after the capture's own retries: look again a little later, a few times at most.
      const tries = result.unsettled ? (settling.get(tab.id)?.key === key ? settling.get(tab.id).tries : 0) + 1 : 0;
      if (result.unsettled && tries > 3) delete preview.unsettled;
      await chrome.storage.session.set({ [previewKey]: preview });
      lastDocument.set(tab.id, { key, url: target.url || tab.url });
      if (preview.unsettled) { settling.set(tab.id, { key, tries }); setTimeout(() => refresh(windowId, true).catch(() => {}), 2000); } else settling.delete(tab.id);
      pendingNavigation.delete(tab.id);
      if (matched) candidates.delete(matched.sourceTabId);
      return preview;
    } catch (error) { if (generations.get(windowId) === generation) await chrome.storage.session.remove(previewKey).catch(() => {}); if(manual)throw error; }
  }
  const refreshQuietly = (windowId, force = false) => { refresh(windowId, force).catch(() => {}); };
  const cleanSource = value => {
    if (!value || typeof value !== 'object' || !documentIdentity(value.url) || typeof value.quote !== 'string' || !value.quote.trim() || value.quote.length > 6000) return null;
    const text = (s, limit) => typeof s === 'string' ? s.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '') : '';
    return { url: new URL(value.url).href, title: text(value.title, 500), quote: value.quote, anchor: { exact: text(value.anchor?.exact || value.quote, 6000), prefix: text(value.anchor?.prefix, 500), suffix: text(value.anchor?.suffix, 500), fragment: '' } };
  };
  async function click(data, sender) {
    const receivedAt = Date.now();
    await ready;
    const tab = sender?.tab;
    if (!enabled || !tab?.id || !navigationActive(tab.windowId) || !await permitted(tab.url)) return false;
    const sourceUrl = documentIdentity(data?.sourceUrl);
    if (!sourceUrl || sourceUrl !== documentIdentity(sender.url || tab.url)) return false;
    prune();
    const lookup = lookups.get(tab.id);
    const continued = lookup && lookup.documentKey === sourceUrl && documentIdentity(tab.url) === sourceUrl && normalizeLookupTitle(data.lookupResultTitle) === normalizeLookupTitle(lookup.title) ? lookup.candidate : null;
    if (lookup) lookups.delete(tab.id);
    const source = continued?.source || cleanSource(data.source);
    const targets = [...new Set(Array.isArray(data.targets) ? data.targets.slice(0, 12).map(documentIdentity).filter(Boolean) : [])];
    if (!source || (!continued && documentIdentity(source.url) !== sourceUrl) || !targets.length) { candidates.delete(tab.id); return true; }
    const citationLabel = continued?.target?.citationLabel || (typeof data.target?.citationLabel === 'string' ? data.target.citationLabel.slice(0, 200) : '');
    candidates.set(tab.id, { sourceTabId: tab.id, windowId: tab.windowId, source, target: { citationLabel }, targets, armed: data.armed === true, newTab: data.newTab === true, createdAt: continued?.createdAt || receivedAt, intentAt: receivedAt });
    prune();
    // A tabs.onCreated event can beat the asynchronous permission check above.
    // Reconcile only tabs created after receipt of this exact new-tab click.
    if (data.newTab === true && data.armed === true) {
      const created = [...newTabs.values()].filter(value => value.tab.windowId === tab.windowId && value.tab.openerTabId === tab.id && value.createdAt >= receivedAt && !documentIdentity(value.tab.pendingUrl || value.tab.url));
      if (created.length === 1) {
        bindNavigation(created[0].tab, true, true);
        if (created[0].tab.active && pendingNavigation.has(created[0].tab.id)) refreshQuietly(tab.windowId, true);
      }
    }
    return true;
  }
  async function setEnabled(value) {
    await ready;
    if (value && !(await status()).granted) throw new Error('请先允许 Research Trail 读取要跟随的网页。');
    enabled = value === true;
    await chrome.storage.local.set({ [FOLLOW_PREFERENCE_KEY]: enabled });
    await chrome.storage.session.set({ 'follow.enabled': enabled });
    if (!enabled) {
      const windows = new Set([...ports.values(), ...observed.values(), ...handoffs.keys()]);
      await Promise.all([...windows].map(clearWindow)); candidates.clear(); pendingNavigation.clear(); newTabs.clear(); lookups.clear();
    } else for (const windowId of new Set(ports.values())) refreshQuietly(windowId, true);
    return status();
  }
  chrome.runtime.onConnect?.addListener(port => {
    if (port.name !== 'research-trail-panel' || (port.sender?.id && port.sender.id !== chrome.runtime.id)) return;
    let disconnected = false;
    port.onMessage.addListener(async message => {
      if (!Number.isInteger(message?.windowId)) return;
      // Only the native side panel connects; a port from inside a tab is never a panel.
      if (port.sender?.tab) return;
      if (disconnected) return;
      clearTimeout(handoffs.get(message.windowId)?.timer); handoffs.delete(message.windowId);
      ports.set(port, message.windowId);
      refreshQuietly(message.windowId);
    });
    port.onDisconnect.addListener(() => {
      disconnected = true;
      const windowId = ports.get(port); ports.delete(port);
      if (Number.isInteger(windowId) && !connected(windowId)) suspendWindow(windowId).catch(() => {});
    });
  });
  chrome.tabs.onUpdated?.addListener((tabId, change, tab) => {
    if (!enabled || !navigationActive(tab.windowId)) return;
    if (change.status === 'loading' || change.url) bindNavigation(tab, change.status === 'loading');
    if (connected(tab.windowId) && tab.active && (change.status === 'complete' || (change.url && tab.status !== 'loading'))) refreshQuietly(tab.windowId);
    // Single-page sites (YouTube, many apps) change the address first and the content and title a moment later.
    // When the title of the page in front no longer matches the preview, read the page again.
    // An in-page navigation is often read before the new content is drawn: check the page in front again shortly.
    if (tab.active && connected(tab.windowId) && (change.url || change.title || change.status === 'complete')) recheck(tabId);
  });
  const rechecks = new Map();
  function recheck(tabId) {
    for (const timer of rechecks.get(tabId) || []) clearTimeout(timer);
    if (typeof chrome.tabs?.get !== 'function') return;
    rechecks.set(tabId, [1500, 4000].map(delay => setTimeout(() => { Promise.resolve().then(() => chrome.tabs.get(tabId)).then(current => current?.active && current.status !== 'loading' && retitled(current)).catch(() => {}); }, delay)));
  }
  async function retitled(tab) {
    const key = `preview.${tab.windowId}`, previous = (await chrome.storage.session.get(key))[key];
    if (!documentIdentity(tab.url)) return;
    // No preview yet for the address in front (the first read raced the navigation): read it now.
    if (!previous || previous.tabId !== tab.id || previous.documentKey !== documentIdentity(tab.url)) { await refresh(tab.windowId, true); return; }
    const fold = value => String(value || '').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
    const shown = fold(previous.target?.title), now = fold(tab.title);
    if (!shown || !now || now.includes(shown) || shown.includes(now)) return;
    await refresh(tab.windowId, true);
  }
  chrome.tabs.onActivated?.addListener(({ windowId }) => refreshQuietly(windowId));
  chrome.tabs.onCreated?.addListener(tab => { if (enabled && navigationActive(tab.windowId)) newTabs.set(tab.id, { tab: { ...tab }, createdAt: Date.now() }); bindNavigation(tab, true, true); });
  chrome.tabs.onRemoved?.addListener(tabId => { lastDocument.delete(tabId); observed.delete(tabId); candidates.delete(tabId); pendingNavigation.delete(tabId); newTabs.delete(tabId); lookups.delete(tabId); });
  chrome.permissions?.onAdded?.addListener(() => { for (const windowId of new Set(ports.values())) refreshQuietly(windowId, true); });
  chrome.permissions?.onRemoved?.addListener(() => { for (const windowId of new Set(ports.values())) refreshQuietly(windowId, true); });
  return {
    status, setEnabled, click, refresh,
    refreshCurrent: windowId => refresh(windowId, true, true),
    async closeWindow(windowId) {
      for (const [port, id] of ports) if (id === windowId) { ports.delete(port); try { port.disconnect?.(); } catch {} }
      await clearWindow(windowId);
    },
    async getPreview(windowId) { await ready; if (!enabled || !connected(windowId)) return null; return (await chrome.storage.session.get(`preview.${windowId}`))[`preview.${windowId}`] || null; },
  };
}
