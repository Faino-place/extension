/** Public bibliographic lookup only. No persistence, document upload, or model calls. */
import { normalizeDOI } from './paper-identity.js';

export const DOI_LOOKUP_ORIGINS = ['https://api.crossref.org/*', 'https://api.datacite.org/*'];
const STATES = new WeakMap();
const TOTAL_MS = 8500, REQUEST_MS = 5000, GAP_MS = 350, MAX_BYTES = 512000;
const CACHE_MS = 300000, CACHE_LIMIT = 100;
const ARTICLE_TYPES = new Set(['journal-article', 'proceedings-article', 'book-chapter']);
const POSSIBLE_TYPES = new Set([...ARTICLE_TYPES, 'posted-content', 'report', 'dissertation']);
const empty = (status, reason) => ({ status, candidates: [], ...(reason ? { reason } : {}) });
const clean = (value, max = 500) => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (_, key) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[key.toLowerCase()]).replace(/\s+/gu, ' ').trim().slice(0, max) : '';
const normalized = value => clean(value, 2000).normalize('NFKC').toLocaleLowerCase('en').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/gu, ' ').trim();
const doiName = value => { try { return normalizeDOI(typeof value === 'string' ? value : ''); } catch { return ''; } };
const yearName = value => /^[12]\d{3}$/.test(String(value ?? '')) ? String(value) : '';
const unsafeTitle = title => /^(?:(?:author |publisher[’']?s? )?(?:correction|erratum|corrigendum|retraction|withdrawal|expression of concern)|book review)(?:\b|\s*:)/iu.test(title);
function usableTitle(title) {
  if (title.length < 12 || title.length > 500 || unsafeTitle(title)) return false;
  if (/^(?:just a moment|checking your browser|access denied|forbidden|not found|untitled|document|download|pdf|error|sign in|log in)(?:[.!…\s\d:-]*)$/i.test(title)) return false;
  if (/^https?:\/\/|\.pdf$/i.test(title)) return false;
  return (title.match(/[\p{L}\p{N}]+/gu) || []).length >= 3 || (title.match(/[\u3400-\u9fff]/g) || []).length >= 6;
}
function arxivIdentity(value) {
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || !/^(?:www\.|export\.)?arxiv\.org$/i.test(url.hostname) || url.username || url.password) return null;
    const match = decodeURIComponent(url.pathname).match(/^\/(?:abs|pdf|html)\/((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7}))(v\d+)?(?:\.pdf)?\/?$/i);
    return match ? { id: match[1].toLowerCase(), version: (match[2] || '').toLowerCase() } : null;
  } catch { return null; }
}
function stateFor(fetchImpl) {
  if (!STATES.has(fetchImpl)) STATES.set(fetchImpl, { queue: Promise.resolve(), next: 0, cooldown: new Map(), cache: new Map() });
  return STATES.get(fetchImpl);
}
function aborted(signal) { if (signal?.aborted) throw signal.reason || new Error('Aborted'); }
function pause(ms, signal) {
  aborted(signal);
  return new Promise((resolve, reject) => {
    const stop = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); reject(signal.reason || new Error('Aborted')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, Math.max(0, ms));
    signal?.addEventListener('abort', stop, { once: true });
  });
}
async function boundedJSON(response, signal) {
  if (Number(response.headers?.get?.('content-length')) > MAX_BYTES) throw new Error('Response too large');
  if (!response.body?.getReader) {
    const text = await response.text(); if (text.length > MAX_BYTES) throw new Error('Response too large'); return JSON.parse(text);
  }
  const reader = response.body.getReader(), chunks = []; let bytes = 0;
  try {
    while (true) {
      aborted(signal); const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength; if (bytes > MAX_BYTES) throw new Error('Response too large'); chunks.push(value);
    }
    const data = new Uint8Array(bytes); let at = 0;
    for (const chunk of chunks) { data.set(chunk, at); at += chunk.byteLength; }
    return JSON.parse(new TextDecoder().decode(data));
  } finally { await reader.cancel().catch(() => {}); }
}
async function request(url, state, fetchImpl, signal) {
  const host = new URL(url).hostname;
  if ((state.cooldown.get(host) || 0) > Date.now()) throw new Error('Rate limited');
  const previous = state.queue;
  let release, acquired = false; state.queue = new Promise(resolve => { release = resolve; });
  try {
    await new Promise((resolve, reject) => {
      const stop = () => { signal.removeEventListener('abort', stop); reject(signal.reason); };
      if (signal.aborted) { stop(); return; }
      signal.addEventListener('abort', stop, { once: true });
      previous.then(() => { signal.removeEventListener('abort', stop); resolve(); }, reject);
    });
    acquired = true;
    aborted(signal); await pause(state.next - Date.now(), signal); aborted(signal);
    if ((state.cooldown.get(host) || 0) > Date.now()) throw new Error('Rate limited');
    state.next = Date.now() + GAP_MS;
    const controller = new AbortController();
    const stop = () => controller.abort(signal.reason); signal.addEventListener('abort', stop, { once: true });
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('Lookup timeout')); }, REQUEST_MS); });
    const cancelled = new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason || new Error('Aborted')), { once: true }));
    try {
      return await Promise.race([(async () => {
        const response = await fetchImpl(url, { method: 'GET', signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', headers: { Accept: 'application/json' } });
        if (response.status === 404) return null;
        if (response.status === 429) {
          const raw = response.headers?.get?.('retry-after');
          const seconds = Number(raw), until = Number.isFinite(seconds) && seconds > 0 ? Date.now() + seconds * 1000 : Date.parse(raw || '');
          state.cooldown.set(host, Math.max(Date.now() + 1000, Math.min(Date.now() + 60000, Number.isFinite(until) ? until : Date.now() + 30000)));
          throw new Error('Rate limited');
        }
        if (!response.ok) throw new Error('Lookup unavailable');
        return boundedJSON(response, controller.signal);
      })(), timeout, cancelled]);
    } finally { clearTimeout(timer); signal.removeEventListener('abort', stop); controller.abort(); }
  } finally { if (acquired) release(); else previous.then(release, release); }
}
function family(value) {
  const name = clean(value, 200).replace(/\s+et\s+al\.?$/i, '');
  return normalized(name.includes(',') ? name.split(',')[0] : name.split(/\s+/u).at(-1));
}
function initialsAgree(input, record) {
  const name = clean(input, 200).replace(/\s+et\s+al\.?$/i, '');
  const given = normalized(name.includes(',') ? name.split(',').slice(1).join(' ') : name.split(/\s+/u).slice(0, -1).join(' '));
  if (!given || !record.given) return true;
  const left = given.split(' '), right = normalized(record.given).split(' ');
  return left.slice(0, right.length).every((part, index) => part.length === 1 || right[index].length === 1 ? part[0] === right[index][0] : part === right[index]);
}
function titleSimilarity(a, b) {
  const left = new Set(normalized(a).split(' ')), right = new Set(normalized(b).split(' '));
  const overlap = [...left].filter(word => right.has(word)).length;
  return 2 * overlap / (left.size + right.size || 1);
}
function crossrefRecord(item) {
  if (!item || typeof item !== 'object') return null;
  const doi = doiName(item.DOI), title = clean(item.title?.[0]);
  const type = clean(item.type, 80);
  if (!doi || !title || unsafeTitle(title) || !POSSIBLE_TYPES.has(type)) return null;
  const records = (Array.isArray(item.author) ? item.author : []).slice(0, 50).map(author => ({ family: clean(author.family, 200), given: clean(author.given, 200), name: clean(author.name || [author.given, author.family].filter(Boolean).join(' '), 200) })).filter(author => author.name);
  const years = [...new Set(['published', 'published-print', 'published-online', 'issued'].map(key => yearName(item[key]?.['date-parts']?.[0]?.[0])).filter(Boolean))];
  const relatedVersions = Object.keys(item.relation || {}).filter(key => /(?:version|preprint|has-article|is-manuscript)/i.test(key));
  return { doi, title, authors: records.map(author => author.name), year: years[0] || '', source: 'Crossref', type, url: `https://doi.org/${doi}`, _records: records, _years: years, _versionRelations: relatedVersions, _autoType: ARTICLE_TYPES.has(type) };
}
function dataciteRecord(record, direct = false) {
  const item = record?.attributes || record;
  if (!item || typeof item !== 'object') return null;
  const doi = doiName(item.doi || record.id), title = clean(item.titles?.[0]?.title), rawType = clean(item.types?.resourceType, 80), general = clean(item.types?.resourceTypeGeneral, 80);
  const type = /preprint/i.test(rawType + ' ' + general) ? 'posted-content' : /journalarticle/i.test(general) ? 'journal-article' : /conferencepaper/i.test(general) ? 'proceedings-article' : /article/i.test(rawType) && general === 'Text' ? 'text' : /report/i.test(general) ? 'report' : '';
  if (!doi || !title || unsafeTitle(title) || (!type && !direct)) return null;
  const records = (Array.isArray(item.creators) ? item.creators : []).slice(0, 50).map(author => ({ family: clean(author.familyName, 200) || family(author.name), given: clean(author.givenName, 200), name: clean(author.name || [author.givenName, author.familyName].filter(Boolean).join(' '), 200) })).filter(author => author.name);
  const year = yearName(item.publicationYear);
  return { doi, title, authors: records.map(author => author.name), year, source: 'DataCite', type: type || general, url: `https://doi.org/${doi}`, _recordURL: clean(item.url, 2000), _records: records, _years: year ? [year] : [], _versionRelations: (item.relatedIdentifiers || []).filter(value => /version|preprint/i.test(value.relationType)).map(value => value.relationType), _autoType: ARTICLE_TYPES.has(type) };
}
function assess(record, input) {
  if (!record) return null;
  const exact = normalized(input.title) === normalized(record.title), similarity = titleSimilarity(input.title, record.title);
  if (!exact && similarity < 0.65) return null;
  const first = record._records[0];
  const authors = input.authors.length > 0 && first && family(input.authors[0]) === normalized(first.family) && initialsAgree(input.authors[0], first)
    && input.authors.every(author => record._records.some(candidate => family(author) === normalized(candidate.family) && initialsAgree(author, candidate)));
  const authorConflict = input.authors.length > 0 && record._records.length > 0 && !authors;
  const year = Boolean(input.year && record._years.includes(input.year));
  const yearConflict = Boolean(input.year && record._years.length && !year);
  if (authorConflict || (yearConflict && !exact)) return null;
  const evidence = [exact ? 'exact-title' : 'similar-title'];
  if (authors) evidence.push('authors-match'); if (year) evidence.push('year-match');
  if (yearConflict) evidence.push('year-differs');
  if (!input.authors.length || !record._records.length) evidence.push('authors-missing');
  if (!input.year || !record._years.length) evidence.push('year-missing');
  if (!record._autoType || record._versionRelations.length) evidence.push('version-check-needed');
  return { ...record, confidence: exact && authors && year && record._autoType && !record._versionRelations.length ? 'high' : 'possible', evidence, _similarity: similarity };
}
function publicCandidate(record) { return Object.fromEntries(Object.entries(record).filter(([key]) => !key.startsWith('_'))); }
function resultFor(records) {
  const unique = [...new Map(records.filter(Boolean).map(record => [record.doi, record])).values()].sort((a, b) => (b.confidence === 'high') - (a.confidence === 'high') || b._similarity - a._similarity).slice(0, 5);
  if (!unique.length) return empty('not-found');
  const candidates = unique.map(publicCandidate), high = unique.filter(record => record.confidence === 'high');
  // Close competing titles may represent editions or versions even if one is
  // missing authors/year. Search relevance scores are never confidence scores.
  const ambiguous = unique.length > 1;
  return high.length === 1 && !ambiguous ? { status: 'matched', candidate: publicCandidate(high[0]), candidates } : { status: 'candidates', candidates };
}

export async function lookupDOI({ title, authors, year, url, doi } = {}, { fetchImpl = fetch, signal } = {}) {
  if (typeof doi === 'string' && doi.trim()) return empty('not-found', 'doi-present');
  const input = { title: clean(title), authors: (Array.isArray(authors) ? authors : []).slice(0, 10).map(value => clean(value, 200)).filter(Boolean), year: yearName(year) };
  const arxiv = arxivIdentity(url);
  if (!arxiv && !usableTitle(input.title)) return empty('not-found', 'insufficient-metadata');
  if (signal?.aborted) return empty('unavailable', 'aborted');
  const state = stateFor(fetchImpl), key = JSON.stringify({ ...input, arxiv });
  const cached = state.cache.get(key);
  if (cached && cached.expires > Date.now()) return structuredClone(cached.value);
  if (cached) state.cache.delete(key);
  const controller = new AbortController(), abort = () => controller.abort(signal.reason);
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('Lookup deadline')), TOTAL_MS);
  const remember = value => { if (!controller.signal.aborted && value.status !== 'unavailable') { state.cache.set(key, { expires: Date.now() + CACHE_MS, value: structuredClone(value) }); if (state.cache.size > CACHE_LIMIT) state.cache.delete(state.cache.keys().next().value); } return value; };
  let failed = false;
  try {
    if (arxiv) {
      // This DOI pattern is used only as a lookup key. Nothing is returned until
      // DataCite verifies both the DOI and its exact arXiv record URL.
      const expected = `10.48550/arxiv.${arxiv.id}`;
      const json = await request(`https://api.datacite.org/dois/${encodeURIComponent(expected)}`, state, fetchImpl, controller.signal);
      const record = dataciteRecord(json?.data, true);
      if (!record || record.doi !== expected || arxivIdentity(record._recordURL)?.id !== arxiv.id) return remember(empty('not-found'));
      const titleConflict = usableTitle(input.title) && normalized(input.title) !== normalized(record.title);
      const yearConflict = input.year && record.year && input.year !== record.year;
      const authorsConflict = input.authors.length && record._records.length && !input.authors.every(author => record._records.some(candidate => family(author) === normalized(candidate.family) && initialsAgree(author, candidate)));
      const candidate = publicCandidate({ ...record, type: 'posted-content', confidence: titleConflict || yearConflict || authorsConflict ? 'possible' : 'identifier', evidence: ['verified-arxiv-id', 'preprint-version', ...(titleConflict ? ['title-differs'] : []), ...(yearConflict ? ['year-differs'] : []), ...(authorsConflict ? ['authors-differ'] : [])], identity: 'arxiv', version: arxiv.version });
      return remember(candidate.confidence === 'identifier' ? { status: 'matched', candidate, candidates: [candidate] } : { status: 'candidates', candidates: [candidate] });
    }
    const query = new URL('https://api.crossref.org/works');
    query.searchParams.set('query.bibliographic', [input.title, ...input.authors.slice(0, 3), input.year].filter(Boolean).join(' '));
    query.searchParams.set('rows', '5');
    query.searchParams.set('select', 'DOI,title,author,published,published-print,published-online,type,relation');
    try {
      const json = await request(query.href, state, fetchImpl, controller.signal);
      if (!Array.isArray(json?.message?.items)) throw new Error('Invalid Crossref response');
      const result = resultFor(json.message.items.slice(0, 5).map(item => assess(crossrefRecord(item), input)));
      if (result.candidates.length) return remember(result);
    } catch { failed = true; aborted(controller.signal); }
    const fallback = new URL('https://api.datacite.org/dois');
    const quoted = value => `"${value.replace(/[\\"]/g, ' ').trim()}"`;
    fallback.searchParams.set('query', `titles.title:${quoted(input.title)}${input.authors[0] ? ` AND creators.name:${quoted(family(input.authors[0]))}` : ''}`);
    fallback.searchParams.set('page[size]', '5');
    try {
      const json = await request(fallback.href, state, fetchImpl, controller.signal);
      if (!Array.isArray(json?.data)) throw new Error('Invalid DataCite response');
      const result = resultFor(json.data.slice(0, 5).map(item => assess(dataciteRecord(item), input)));
      return remember(result.candidates.length ? result : failed ? empty('unavailable') : result);
    } catch { return empty('unavailable'); }
  } catch { return empty('unavailable', signal?.aborted ? 'aborted' : undefined); }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
