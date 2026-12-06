/** Temporary browser work state. This module never writes formal library data. */
const SESSION_KEY = 'wend.browserSessionId';
const WORK_PREFIX = 'wend.work.';
const sessions = new WeakMap();
const clone = value => value === undefined ? value : structuredClone(value);
const id = () => crypto.randomUUID();
const code = error => typeof error?.code === 'string' ? error.code : 'ACTION_FAILED';
const failure = (errorCode, message) => Object.assign(new Error(message), {code: errorCode});
const unwrap = value => value?.library || value;
const records = (library, name) => Array.isArray(library?.[name]) ? library[name] : Object.values(library?.[name] || {});
const record = (library, name, targetId) => records(library, name).find(item => item.id === targetId);

function sourceURL(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

const MEDIA_FILE = /\.(?:mp4|m4v|webm|ogv|ogg|mov|mp3|m4a|oga|opus|wav|flac)$/i;
const site = url => url.hostname.replace(/^(?:www|m)\./, '');
const youtubeVideo = url => site(url) === 'youtube.com' && (url.pathname === '/watch' && url.searchParams.get('v') || /^\/(?:shorts|live)\/[\w-]+/.test(url.pathname)) || site(url) === 'youtu.be' && url.pathname.length > 1;
const bilibiliVideo = url => site(url) === 'bilibili.com' && /^\/video\/[\w]+/.test(url.pathname);
const vimeoVideo = url => site(url) === 'vimeo.com' && /^\/\d+/.test(url.pathname);
// A start time in the address is a position, like a text fragment: it is ignored when deciding whether a tab is the source.
function withoutTime(url) {
  if (/^#t=[\d.:hms,]*$/i.test(url.hash)) url.hash = '';
  if ((youtubeVideo(url) || bilibiliVideo(url)) && url.searchParams.has('t')) url.searchParams.delete('t');
  return url;
}
const mediaTime = anchor => [anchor?.selector, ...(anchor?.fallbackSelectors || [])].find(selector => selector?.type === 'media_time' && Number.isFinite(selector.startSeconds) && selector.startSeconds >= 0) || null;

/** The source address that opens a video at a saved time, or null where the site has no known form (the plain address is opened). */
export function timedURL(value, seconds) {
  const url = sourceURL(value);
  if (!url || !Number.isFinite(seconds) || seconds < 0) return null;
  const start = Math.floor(seconds);
  withoutTime(url);
  if (youtubeVideo(url)) url.searchParams.set('t', `${start}s`);
  else if (bilibiliVideo(url)) url.searchParams.set('t', String(start));
  else if (vimeoVideo(url) && !url.hash) url.hash = `t=${start}s`;
  else if (MEDIA_FILE.test(url.pathname) && !url.hash) url.hash = `t=${start}`;
  else return null;
  return url.href;
}

// Only known position syntax is disposable. Application routes and queries stay.
function comparisonURL(value, format) {
  const url = sourceURL(value);
  if (!url) return '';
  if (url.hash.startsWith('#:~:text=')) url.hash = '';
  withoutTime(url);
  if (format === 'pdf' && /^#page=\d+(?:&(?:zoom|view|nameddest)=[^&]*)*$/.test(url.hash)) url.hash = '';
  return url.href;
}
function sourcePosition(source) {
  const url = sourceURL(source.url);
  return url?.hash && comparisonURL(source.url, source.format) !== url.href ? url.hash : null;
}
function matches(tab, source) {
  const target = comparisonURL(source.url, source.format);
  return Boolean(target && comparisonURL(tab?.url, source.format) === target &&
    (!tab.pendingUrl || comparisonURL(tab.pendingUrl, source.format) === target));
}

/** Runs only in an accessible page. Its result is current positioning, not evidence. */
export function restoreSavedPosition({url, format, selector}) {
  const comparable = value => {
    const parsed = new URL(value);
    if (parsed.hash.startsWith('#:~:text=')) parsed.hash = '';
    // Injected on its own, so the start-time rule of withoutTime() is repeated here.
    if (/^#t=[\d.:hms,]*$/i.test(parsed.hash)) parsed.hash = '';
    if (/^(?:(?:www|m)\.)?(?:youtube\.com|youtu\.be|bilibili\.com)$/.test(parsed.hostname) && parsed.searchParams.has('t')) parsed.searchParams.delete('t');
    if (format === 'pdf' && /^#page=\d+(?:&(?:zoom|view|nameddest)=[^&]*)*$/.test(parsed.hash)) parsed.hash = '';
    return parsed.href;
  };
  if (comparable(location.href) !== comparable(url)) return {status: 'unavailable', errorCode: 'PAGE_CHANGED'};
  if (selector.type === 'fragment') {
    let fragment;
    try { fragment = decodeURIComponent(selector.value.slice(1)); } catch { return {status: 'missing'}; }
    const element = document.getElementById(fragment) || [...document.getElementsByName(fragment)].find(node => node instanceof Element);
    if (!element) return {status: 'missing'};
    element.scrollIntoView({block: 'center', behavior: 'instant'});
    return {status: 'matched'};
  }
  if (selector.type === 'media_time') {
    // The main player: the one media element, or the largest visible video when a page also has previews or ads.
    const all = [...document.querySelectorAll('video, audio')];
    const area = node => { const box = node.getBoundingClientRect?.(); return box ? box.width * box.height : 0; };
    const shown = all.filter(node => node.tagName === 'VIDEO' && area(node) > 0).sort((a, b) => area(b) - area(a));
    const media = all.length === 1 ? all[0] : shown.length === 1 || shown.length > 1 && area(shown[0]) > 2 * area(shown[1]) ? shown[0] : null;
    if (!media) return {status: all.length ? 'ambiguous' : 'missing'};
    if (Number.isFinite(media.duration) && selector.startSeconds > media.duration) return {status: 'missing'};
    media.currentTime = selector.startSeconds;
    if (!(media.readyState < 1)) return {status: 'matched'};
    // A player still loading may reset the position when its metadata arrives; set it again then.
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve({status: 'matched'}), 8000);
      media.addEventListener('loadedmetadata', () => { clearTimeout(timer); media.currentTime = selector.startSeconds; resolve({status: 'matched'}); }, {once: true});
    });
  }
  if (selector.type !== 'text_quote' || !document.body) return {status: 'unavailable', errorCode: 'UNSUPPORTED_LOCATOR'};
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {acceptNode(node) {
    return node.parentElement?.closest('script, style, noscript, [hidden]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
  }});
  const nodes = []; let text = '', node;
  while ((node = walker.nextNode()) && text.length < 2_000_000) { nodes.push({node, offset: text.length}); text += node.textContent; }
  const positions = []; let offset = 0;
  while ((offset = text.indexOf(selector.exact, offset)) !== -1) {
    if ((!selector.prefix || text.slice(0, offset).endsWith(selector.prefix)) &&
      (!selector.suffix || text.slice(offset + selector.exact.length).startsWith(selector.suffix))) positions.push(offset);
    if (positions.length > 1) return {status: 'ambiguous'};
    offset += Math.max(1, selector.exact.length);
  }
  if (!positions.length) return {status: 'missing'};
  const first = positions[0], last = first + selector.exact.length;
  const start = nodes.find(item => item.offset + item.node.textContent.length > first);
  const end = nodes.find(item => item.offset + item.node.textContent.length >= last);
  if (!start || !end) return {status: 'missing'};
  const range = document.createRange(); range.setStart(start.node, first - start.offset); range.setEnd(end.node, last - end.offset);
  const element = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  element?.scrollIntoView({block: 'center', behavior: 'instant'});
  return {status: 'matched'};
}

/** One marker across browser work controllers, including concurrent first use. */
export async function getBrowserSessionId(storage) {
  if (!sessions.has(storage)) sessions.set(storage, (async () => {
    const values = await storage.get(SESSION_KEY);
    if (typeof values[SESSION_KEY] === 'string' && values[SESSION_KEY]) return values[SESSION_KEY];
    const value = id(); await storage.set({[SESSION_KEY]: value}); return value;
  })().catch(error => { sessions.delete(storage); throw error; }));
  return sessions.get(storage);
}

export function createContinuationController(chrome, {readLibrary, resumeEntry, onChange} = {}) {
  if (typeof readLibrary !== 'function' || typeof resumeEntry !== 'function') throw new TypeError('readLibrary and resumeEntry are required.');
  const storage = chrome.storage.session, queues = new Map(), tokens = new Map(), pending = new Map();
  const read = async () => unwrap(await readLibrary());
  const assertWindow = windowId => { if (!Number.isInteger(windowId) || windowId < 0) throw failure('INVALID_WINDOW', 'A valid browser window is required.'); };
  const nextToken = windowId => { const token = id(); tokens.set(windowId, token); return token; };
  const sessionId = () => getBrowserSessionId(storage);
  function normalize(existing, library, windowId, browserSessionId) {
    const sameLibrary = existing?.libraryId === library.id && (!existing.generation || existing.generation === library.generation);
    const state = sameLibrary ? clone(existing) : {};
    const sameSession = state.browserSessionId === browserSessionId;
    Object.assign(state, {libraryId: library.id, generation: library.generation, browserSessionId, windowId});
    state.projectId = record(library, 'projects', state.projectId)?.id || null;
    for (const field of ['selectedEntryId', 'continuationEntryId']) {
      const entry = record(library, 'entries', state[field]);
      state[field] = entry && entry.projectId === state.projectId ? entry.id : null;
    }
    state.draftId ??= null;
    state.processingJobs = Array.isArray(state.processingJobs) ? state.processingJobs : [];
    state.tabBindings = sameSession ? (state.tabBindings || []).filter(binding => {
      const entry = record(library, 'entries', binding.entryId), source = record(library, 'sources', binding.sourceId);
      return binding.browserSessionId === browserSessionId && entry && source && source.resourceId === entry.resourceId && entry.sourceId === source.id;
    }) : [];
    if (!sameSession || !record(library, 'entries', state.resumeAction?.entryId) || state.resumeAction?.generation !== library.generation) state.resumeAction = null;
    return state;
  }
  function work(windowId, transform = state => state, suppliedLibrary) {
    assertWindow(windowId);
    const previous = queues.get(windowId) || Promise.resolve();
    const task = previous.catch(() => {}).then(async () => {
      const library = suppliedLibrary || await read(), browserSessionId = await sessionId(), key = WORK_PREFIX + windowId;
      const state = normalize((await storage.get(key))[key], library, windowId, browserSessionId);
      await transform(state, library);
      await storage.set({[key]: state});
      if (onChange) { try { await onChange(clone(state)); } catch {} }
      return clone(state);
    });
    queues.set(windowId, task);
    return task;
  }
  function target(library, entryId) {
    const entry = record(library, 'entries', entryId);
    if (!entry || !record(library, 'projects', entry.projectId)) throw failure('ENTRY_NOT_FOUND', '这条记录已不存在。');
    if (!entry.sourceId) throw failure('NO_SOURCE', '这条记录只有书目信息，没有可打开的地址。');
    const source = record(library, 'sources', entry.sourceId);
    if (!source || source.resourceId !== entry.resourceId || !sourceURL(source.url)) throw failure('INVALID_SOURCE', '保存的访问地址不可用。');
    return {entry, source};
  }
  function check(library, originalLibrary, originalEntry, expectedRevision) {
    if (library.id !== originalLibrary.id || library.generation !== originalLibrary.generation) throw failure('STALE_LIBRARY', '资料库已恢复或切换，请重新选择继续。');
    const current = target(library, originalEntry.id).entry;
    if (current.revision !== expectedRevision || current.projectId !== originalEntry.projectId || current.resourceId !== originalEntry.resourceId || current.sourceId !== originalEntry.sourceId) throw failure('STALE_TARGET', '这条记录已被修改，请核对后重试。');
    return current;
  }
  async function observableTarget(source, bindings) {
    let unavailable = false;
    for (const binding of bindings.filter(item => item.sourceId === source.id)) {
      try { const tab = await chrome.tabs.get(binding.tabId); if (!tab.url) unavailable = true; if (matches(tab, source)) return {tab, verification: 'verified'}; } catch { /* A failed lookup does not classify the tab as closed. */ }
    }
    try {
      const tabs = await chrome.tabs.query({});
      for (const tab of tabs) { if (!tab.url) unavailable = true; if (matches(tab, source)) return {tab, verification: 'verified'}; }
    } catch { unavailable = true; }
    return {tab: null, verification: unavailable ? 'unavailable' : 'not_found'};
  }
  // A page still loading has no player or text to find yet.
  async function settled(tabId) {
    for (let waited = 0; waited < 15000; waited += 250) {
      try { if ((await chrome.tabs.get(tabId)).status !== 'loading') return; } catch { return; }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  async function relocate(tab, source, anchor, timed) {
    if (!anchor) return {status: sourcePosition(source) ? 'browser_requested' : 'not_requested'};
    // Captions are not page text: a caption step returns to its time in the video, not to the quoted words.
    const selector = mediaTime(anchor) || anchor.selector;
    try {
      const allowed = chrome.permissions?.contains && await chrome.permissions.contains({origins: [`${new URL(source.url).origin}/*`]});
      if (!allowed || !chrome.scripting?.executeScript) return timed ? {status: 'browser_requested'} : {status: 'unavailable', errorCode: 'LOCATOR_ACCESS_UNAVAILABLE'};
      await settled(tab.id);
      const response = await chrome.scripting.executeScript({target: {tabId: tab.id}, func: restoreSavedPosition, args: [{url: source.url, format: source.format, selector: clone(selector)}]});
      const value = response?.[0]?.result;
      if (timed && value?.status !== 'matched') return {status: 'browser_requested'};
      return value && ['matched', 'missing', 'ambiguous', 'unavailable'].includes(value.status) ? value : {status: 'unavailable', errorCode: 'LOCATOR_NO_RESULT'};
    } catch (error) { return timed ? {status: 'browser_requested'} : {status: 'unavailable', errorCode: code(error)}; }
  }
  async function run({entryId, windowId, requestId}, token) {
    const result = {ok: false, status: 'failed', browser: {status: 'not_attempted'}, commit: {status: 'not_attempted'}, locator: {status: 'not_requested'}};
    const active = () => tokens.get(windowId) === token;
    let originalLibrary, entry, source, action, openedTimed = false;
    try {
      originalLibrary = await read(); ({entry, source} = target(originalLibrary, entryId));
      const state = await work(windowId, (state, library) => {
        if (!active()) return;
        check(library, originalLibrary, entry, entry.revision);
        const previous = state.resumeAction;
        const retry = previous && previous.id === requestId && previous.entryId === entryId && previous.generation === library.generation && previous.expectedEntryRevision === entry.revision && previous.sourceId === source.id;
        const anchor = entry.excerpts?.filter(excerpt => excerpt.role === 'resource').map(excerpt => record(library, 'anchors', excerpt.anchorId)).find(anchor => anchor?.sourceId === source.id);
        action = {id: requestId || id(), entryId, sourceId: source.id, targetAnchorId: anchor?.id || null, generation: library.generation,
          expectedEntryRevision: entry.revision, operationId: entry.followUpState === 'later' ? (retry ? previous.operationId : id()) : null,
          state: 'opening', tabId: null, errorCode: null};
        state.resumeAction = action;
      });
      if (!active()) return {...result, status: 'superseded', errorCode: 'SUPERSEDED'};
      const available = await observableTarget(source, state.tabBindings);
      if (!active()) return {...result, status: 'superseded', errorCode: 'SUPERSEDED'};
      let tab;
      try {
        if (available.tab) {
          tab = await chrome.tabs.update(available.tab.id, {active: true, ...(sourcePosition(source) && available.tab.url !== source.url ? {url: source.url} : {})});
          if (tab.windowId !== windowId) await chrome.windows.update(tab.windowId, {focused: true});
          result.browser = {status: 'reused', tabId: tab.id, windowId: tab.windowId, verification: 'verified'};
        } else {
          // A video step opens at its saved time where the site reads one from the address; otherwise the plain address.
          const anchor = record(originalLibrary, 'anchors', action.targetAnchorId), time = mediaTime(anchor);
          const timed = time && timedURL(source.url, time.startSeconds);
          if (timed) { try { tab = await chrome.tabs.create({windowId, url: timed, active: true}); openedTimed = true; } catch { tab = null; } }
          tab ||= await chrome.tabs.create({windowId, url: source.url, active: true});
          result.browser = {status: 'opened', tabId: tab.id, windowId: tab.windowId, verification: available.verification};
        }
      } catch (error) { result.browser = {status: 'failed', errorCode: code(error)}; throw error; }
      // Retain actual bindings even if a newer attempt superseded this one. They
      // are hints only; every retry verifies the current browser URL again.
      await work(windowId, (state, library) => {
        if (library.id !== originalLibrary.id || library.generation !== originalLibrary.generation) return;
        const current = record(library, 'entries', entryId);
        if (!current || current.sourceId !== source.id) return;
        const binding = {entryId, sourceId: source.id, browserSessionId: state.browserSessionId, windowId: tab.windowId, tabId: tab.id,
          lastKnownUrl: sourceURL(tab.url)?.href || null, verifiedAt: matches(tab, source) ? new Date().toISOString() : null};
        state.tabBindings = state.tabBindings.filter(item => item.tabId !== tab.id); state.tabBindings.push(binding);
        if (active()) { state.resumeAction = {...action, state: 'page_ready', tabId: tab.id}; }
      });
      if (!active()) return {...result, status: 'superseded', errorCode: 'SUPERSEDED'};
      let currentLibrary = await read(); check(currentLibrary, originalLibrary, entry, entry.revision);
      if (entry.followUpState === 'later') {
        await work(windowId, state => { if (active()) state.resumeAction = {...action, state: 'commit_pending', tabId: tab.id}; });
        if (!active()) return {...result, status: 'superseded', errorCode: 'SUPERSEDED'};
        try {
          const response = await resumeEntry({entryId, generation: action.generation, expectedRevision: action.expectedEntryRevision, operationId: action.operationId});
          if (response?.ok === false) throw failure(response.errorCode || response.code || 'COMMIT_FAILED', response.message || '正式状态保存失败。');
          const committed = unwrap(response);
          const changedEntry = record(committed, 'entries', entryId);
          if (!changedEntry || changedEntry.followUpState !== 'resumed') throw failure('COMMIT_RESULT_UNAVAILABLE', '无法确认保存结果，请使用同一操作重试。');
          result.commit = {status: 'succeeded', operationId: action.operationId};
          currentLibrary = committed;
        } catch (error) { result.commit = {status: 'failed', errorCode: code(error), operationId: action.operationId}; throw error; }
      } else result.commit = {status: 'not_required'};
      if (!active()) return {...result, status: 'superseded', errorCode: 'SUPERSEDED'};
      const expected = record(currentLibrary, 'entries', entryId).revision;
      result.workState = await work(windowId, (state, latest) => {
        if (!active()) return;
        check(latest, originalLibrary, entry, expected);
        state.projectId = entry.projectId; state.selectedEntryId = entryId; state.continuationEntryId = entryId;
        state.resumeAction = {...action, state: 'done', tabId: tab.id};
      });
      if (!active()) return {...result, status: 'superseded', errorCode: 'SUPERSEDED'};
      const anchor = record(currentLibrary, 'anchors', action.targetAnchorId);
      result.locator = await relocate(tab, source, anchor, openedTimed);
      // A reused video tab that could not be moved in the page is sent to the saved time through its address.
      const time = mediaTime(anchor), timed = time && !openedTimed && result.locator.status !== 'matched' && timedURL(source.url, time.startSeconds);
      if (timed && active()) { try { await chrome.tabs.update(tab.id, {url: timed}); result.locator = {status: 'browser_requested'}; } catch { /* The page is open; only the time was not set. */ } }
      if (!active()) return {...result, status: 'superseded', errorCode: 'SUPERSEDED'};
      result.ok = true; result.status = 'succeeded';
      return result;
    } catch (error) {
      result.errorCode = code(error); result.message = error.message || '无法继续，请重试。';
      result.status = active() ? (['opened', 'reused'].includes(result.browser.status) ? 'partial' : 'failed') : 'superseded';
      if (action && active()) {
        try { result.workState = await work(windowId, state => { if (active() && state.resumeAction?.id === action.id) state.resumeAction = {...state.resumeAction, state: 'failed', errorCode: result.errorCode}; }); } catch { /* Formal/browser outcomes still remain visible to the caller. */ }
      }
      return result;
    }
  }
  function continueFrom(input) {
    assertWindow(input.windowId);
    const previous = pending.get(input.windowId);
    if (previous && tokens.get(input.windowId) === previous.token && previous.entryId === input.entryId && (!input.requestId || input.requestId === previous.requestId)) return previous.promise;
    const token = nextToken(input.windowId), item = {...input, token};
    item.promise = run(input, token).finally(() => { if (pending.get(input.windowId) === item) pending.delete(input.windowId); });
    pending.set(input.windowId, item); return item.promise;
  }
  async function select({windowId, entryId}) {
    return work(windowId, (state, library) => {
      const entry = record(library, 'entries', entryId);
      if (entryId !== null && !entry) throw failure('ENTRY_NOT_FOUND', '这条记录已不存在。');
      if (entry && state.projectId !== entry.projectId) { nextToken(windowId); state.projectId = entry.projectId; state.continuationEntryId = null; state.resumeAction = null; }
      state.selectedEntryId = entry?.id || null;
    });
  }
  async function afterSave({windowId, entryId, deferred = false}) {
    nextToken(windowId);
    return work(windowId, (state, library) => {
      const entry = record(library, 'entries', entryId);
      if (!entry) throw failure('ENTRY_NOT_FOUND', '已保存记录不可用。');
      if (state.projectId !== entry.projectId) state.continuationEntryId = null;
      state.projectId = entry.projectId; state.selectedEntryId = entry.id;
      if (!deferred) state.continuationEntryId = entry.id;
      state.resumeAction = null;
    });
  }
  async function invalidate() {
    const values = await storage.get(null);
    const windows = new Set([...queues.keys(), ...Object.keys(values).filter(key => key.startsWith(WORK_PREFIX)).map(key => Number(key.slice(WORK_PREFIX.length))).filter(Number.isInteger)]);
    for (const windowId of windows) nextToken(windowId);
    return Promise.all([...windows].map(windowId => work(windowId)));
  }
  return {continueFrom, get: windowId => work(windowId), select, afterSave, invalidate};
}
