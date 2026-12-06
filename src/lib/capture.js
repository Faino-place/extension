// The Capture module: everything that reads a tab. capture(tab, intent) returns a capture result, or throws an Error
// whose .code says why not; CAPTURE codes and their texts are in i18n.js (errorMessage). The page itself is read by
// the classic scripts in src/page/, injected with executeScript({files}); PDFs are read in the offscreen document.
import {t} from './i18n.js';
import {arxivIdentifier, arxivListingMetadata, LAYOUT_WARNINGS} from './pdf-metadata.js';
import {completeCitedPaper} from './pdf-references.js';
import {createOffscreenDocument} from './offscreen-document.js';

// Injected in this order; capture-page.js defines FainoCapture.capture, which reads the page with the others.
export const PAGE_CAPTURE_FILES = Object.freeze(['src/page/capture-common.js', 'src/page/capture-metadata.js', 'src/page/capture-media.js', 'src/page/capture-region.js', 'src/page/capture-citation.js', 'src/page/capture-page.js']);

export const captureFailure = (code, details) => Object.assign(new Error(code), {code, ...(details ? {details} : {})});

export function pdfURLForTab(tab) {
  let url;
  try { url = new URL(tab?.url || tab?.pendingUrl); } catch { return ''; }
  if (url.protocol === 'chrome-extension:' && url.hostname === 'mhjfbmdgcfjbbpaeojofohoefgiehjai') {
    for (const key of ['file', 'src']) { const value = url.searchParams.get(key); if (/^https?:\/\//i.test(value || '')) return value; }
    return '';
  }
  return ['http:', 'https:'].includes(url.protocol) && /\.pdf$/i.test(url.pathname) ? url.href : '';
}

// A selection Chrome already gave the context menu, kept for review when the page cannot be read.
function selectedTextFallback(tab, options) {
  if (options.mode !== 'selection' || typeof options.selectionText !== 'string') return null;
  const quote = options.selectionText.trim().slice(0, 6000).replace(/[\uD800-\uDBFF]$/, '');
  if (!quote) return null;
  let url; try { url = new URL(pdfURLForTab(tab) || tab.url || tab.pendingUrl); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  url.hash = '';
  const title = typeof tab.title === 'string' ? tab.title.trim().slice(0, 500).replace(/[\uD800-\uDBFF]$/, '') : '';
  return {mode: 'selection', target: {url: url.href, title}, source: null, quote, warnings: [t('已保留选中文字，文章信息请手动核对。')]};
}

// Why a page could not be read: PAGE_ACCESS_REQUIRED when site access would fix it, otherwise PAGE_UNREADABLE.
// Chrome's scripting errors carry no code, so this is the one place that reads one of their messages.
async function accessFailure(api, error, tab) {
  if (typeof error?.code === 'string' && error.code !== 'HOST_PERMISSION_MISSING') return error;
  const unreadable = captureFailure('PAGE_UNREADABLE'), message = String(error?.message || '');
  // Chrome can omit tab.url without a host grant. Use its permission-specific error, rather than treating every
  // inaccessible page as a permission problem.
  const missingHost = error?.code === 'HOST_PERMISSION_MISSING' || /Missing host permissions?|Cannot access contents of[\s\S]*Extension manifest must request permission to access (?:the respective|this) host/i.test(message);
  if (!missingHost || /chrome(?:-extension)?:\/\/|edge:\/\/|about:|extensions gallery|cannot be scripted|PDF viewer/i.test(message)) return unreadable;
  const url = tab.url || tab.pendingUrl || message.match(/\burl\s+["']([^"']+)["']/i)?.[1];
  let parsed;
  if (url) {
    try { parsed = new URL(url); } catch { return unreadable; }
    if (!['http:', 'https:'].includes(parsed.protocol)) return unreadable;
    if (parsed.hostname === 'chromewebstore.google.com' || (parsed.hostname === 'chrome.google.com' && /^\/webstore(?:\/|$)/i.test(parsed.pathname))) return unreadable;
  }
  try {
    if (await api.permissions.contains({origins: ['http://*/*', 'https://*/*']})) return unreadable;
    if (parsed && await api.permissions.contains({origins: [`${parsed.protocol}//${parsed.hostname}/*`]})) return unreadable;
  } catch { return unreadable; }
  return captureFailure('PAGE_ACCESS_REQUIRED', {tabId: tab.id});
}

/** A reference picked in the reference finder, as a capture: the cited paper, quoted from the source article. */
export function referenceCapture(state, entry) {
  const original = state.sourceCapture?.target || {url: state.sourceURL, title: state.sourceTitle};
  return {mode: 'reference', target: {title: entry.title || '', authors: entry.authors || [], year: entry.year || '', citationLabel: entry.citationLabel || '', doi: entry.doi || '', url: entry.doi ? `https://doi.org/${entry.doi}` : ''}, source: {url: original.url || state.sourceURL, title: original.title || state.sourceTitle, quote: state.query}, quote: state.query, referenceText: entry.text, warnings: ['已提取参考文献，请核对后添加。']};
}

/** capture(tab, intent): intent = {mode: 'page' | 'selection' | 'citation', selectionText, linkUrl, srcUrl, frameId,
 * keepSelection}. keepSelection (context menu) keeps Chrome's selected text when the page cannot be read. */
export function createCapture(api, {offscreen = createOffscreenDocument(api), fetcher = fetch, language = () => ''} = {}) {
  const pending = new Map(), cache = new Map();
  // An arXiv PDF's first page rarely yields a reliable author list; the abstract
  // page on the same site states it. Same origin as the PDF already being read.
  async function arxivListing(url, data) {
    const id = arxivIdentifier(url);
    if (!id || !data?.target) return;
    try {
      const response = await fetcher(`https://arxiv.org/abs/${id}`, {credentials: 'omit', signal: AbortSignal.timeout(8000)});
      if (!response.ok) return;
      const listing = arxivListingMetadata(await response.text());
      if (!listing) return;
      const surname = name => name.includes(',') ? name.split(',')[0].trim() : name.split(' ').at(-1);
      const year = listing.year || data.target.year;
      Object.assign(data.target, {title: listing.title, authors: listing.authors, ...(year ? {year} : {}), ...(listing.abstract ? {abstract: listing.abstract} : {})});
      if (year) data.target.citationLabel = `${listing.authors.length > 2 ? `${surname(listing.authors[0])} et al.` : listing.authors.map(surname).join(' & ')} (${year})`;
      data.warnings = (data.warnings || []).filter(warning => !LAYOUT_WARNINGS.includes(warning));
    } catch {}
  }
  async function pdf(url) {
    const normalized = new URL(url); normalized.hash = ''; const key = normalized.href;
    if (cache.has(key) && Date.now() - cache.get(key).at < 300000) return structuredClone(cache.get(key).result);
    if (pending.has(key)) return structuredClone(await pending.get(key));
    const request = (async () => {
      const extract = () => offscreen.request({target: 'pdf-offscreen', type: 'pdf-extract', url: key});
      let data;
      // A check page in place of the PDF: wait for the site, then read again.
      for (let attempt = 0; ; attempt++) {
        try { data = await extract(); break; }
        catch (error) { if (error.code !== 'PDF_NOT_READY' || attempt >= 4) throw error; await new Promise(resolve => setTimeout(resolve, 1500)); }
      }
      await arxivListing(key, data);
      cache.set(key, {at: Date.now(), result: data});
      while (cache.size > 3) cache.delete(cache.keys().next().value);
      return data;
    })();
    pending.set(key, request);
    try { return structuredClone(await request); } finally { pending.delete(key); }
  }
  async function tabContext(tab, options, frameId) {
    const readPDF = async url => {
      if (!await api.permissions.contains({origins: [`${new URL(url).origin}/*`]})) throw captureFailure('HOST_PERMISSION_MISSING');
      const selected = options.mode === 'selection' && typeof options.selectionText === 'string' ? options.selectionText.trim().slice(0, 6000).replace(/[\uD800-\uDBFF]$/, '') : '';
      try { return {...await pdf(url), ...(selected ? {mode: 'selection', quote: selected} : {}), documentURL: tab.url}; }
      catch (error) { return {mode: selected ? 'selection' : 'page', target: {url, title: ''}, source: null, quote: selected, warnings: [error.message], pdf: {error: true, textAvailable: false}, documentURL: tab.url}; }
    };
    const known = pdfURLForTab(tab);
    if (known && options.mode !== 'citation') return readPDF(known);
    try {
      const target = {tabId: tab.id, frameIds: [frameId || 0]};
      const read = async () => {
        await api.scripting.executeScript({target, files: [...PAGE_CAPTURE_FILES]});
        return (await api.scripting.executeScript({target, func: value => globalThis.FainoCapture.capture(value), args: [{...options, language: language()}]}))[0]?.result;
      };
      let result = await read();
      // A single-page app that has changed its address but not yet its content (YouTube, ~1–3 s): read again shortly.
      for (let attempt = 0; result?.unsettled && attempt < 6; attempt++) { await new Promise(resolve => setTimeout(resolve, 700)); result = await read(); }
      if (result?.pdfURL && options.mode !== 'citation') return readPDF(result.pdfURL);
      return result;
    } catch (error) {
      // The native viewer often blocks scripting, including PDF URLs without a
      // .pdf suffix. Only an explicit response content type may take this path.
      if (options.mode !== 'citation' && /^https?:\/\//i.test(tab.url || '') && await api.permissions.contains({origins: [`${new URL(tab.url).origin}/*`]}).catch(() => false)) {
        try {
          const response = await fetcher(tab.url, {method: 'HEAD', credentials: 'include', signal: AbortSignal.timeout(8000)});
          if (response.ok && /application\/pdf/i.test(response.headers.get('content-type') || '')) return readPDF(tab.url);
        } catch {}
      }
      throw error;
    }
  }
  return async function capture(tab, intent = {}) {
    const {frameId = 0, keepSelection = false, ...options} = intent;
    let result;
    try { result = await tabContext(tab, options, frameId); }
    catch (error) { result = keepSelection ? selectedTextFallback(tab, options) : null; if (!result) throw await accessFailure(api, error, tab); }
    if (!result) throw captureFailure('CAPTURE_EMPTY');
    if (result.mode === 'citation' && typeof result.referenceText === 'string' && result.target) completeCitedPaper(result);
    return result;
  };
}
