const clean = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const limit = (value, length) => clean(value).slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
const unique = values => [...new Set(values.filter(Boolean))];
const years = value => unique(String(value || '').match(/\b(?:19|20)\d{2}\b/g) || []);
const doiValues = value => unique((String(value || '').match(/\b10\.\d{4,9}\/[^\s<>"?#]+/ig) || []).map(item => {
  let doi = item.replace(/[.,;]+$/, '');
  while (doi.endsWith(')') && (doi.match(/\)/g)?.length || 0) > (doi.match(/\(/g)?.length || 0)) doi = doi.slice(0, -1);
  return doi.replace(/[A-Z]/g, letter => letter.toLowerCase());
}));
const names = value => unique([].concat(value || []).flatMap(item => typeof item === 'string' ? item.split(/\s*(?:;|\band\b|&)\s*/i) : []).map(name => limit(name, 200)).filter(name => name && /\p{L}/u.test(name) && !/^(?:unknown|anonymous|user|admin|administrator|author|microsoft|word)$/i.test(name) && !/@|https?:|\b(?:university|department|faculty|college|institute|laboratory|research group)\b/i.test(name))).slice(0, 200);

// Warnings about details read from the first page's layout; a better source (the arXiv listing) makes them moot.
export const LAYOUT_WARNINGS = Object.freeze(['标题根据 PDF 首页排版提取，请确认。', '作者根据 PDF 首页排版提取，可能不完整，请确认。']);

export function pdfTextLines(items = []) {
  const rows = [], buckets = new Map();
  for (const item of items.slice(0, 50000)) {
    if (typeof item.str !== 'string' || !item.str || !item.transform) continue;
    const x = item.transform[4], y = item.transform[5], size = Math.abs(item.height || item.transform[3] || 0);
    const key = Math.round(y / 2);
    let row = [key-1, key, key+1].flatMap(value => buckets.get(value) || []).find(candidate => Math.abs(candidate.y - y) <= Math.max(1.5, size * .12));
    if (!row) { row = { y, size, items: [] }; rows.push(row); if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(row); }
    row.size = Math.max(row.size, size); row.items.push({ text: item.str, x, end: x + (item.width || 0), size });
  }
  return rows.sort((a, b) => b.y - a.y).map(row => {
    const ordered = row.items.sort((a, b) => a.x - b.x);
    let text = '', previous, segment = null; const segments = [];
    for (const item of ordered) {
      const gap = previous ? item.x - previous.end : 0;
      const separated = previous && gap > Math.max(1, item.size * .14);
      if (!segment || gap > Math.max(14, item.size * 1.45)) { segment = {text: '', x: item.x}; segments.push(segment); }
      const join = separated && !/\s$/.test(text) && !/^\s/.test(item.text) ? ' ' : '';
      text += join + item.text; segment.text += (segment.text ? join : '') + item.text;
      previous = item;
    }
    return { text: clean(text), size: row.size, y: row.y, x: ordered[0]?.x || 0, segments: segments.map(value => ({...value,text:clean(value.text)})).filter(value => value.text) };
  }).filter(row => row.text);
}

/** Uses document/front-matter evidence only; no bibliography or remote lookup. */
/** arXiv identifier (without version) from an abs, pdf or html URL. */
export function arxivIdentifier(url) {
  const match = String(url || '').match(/^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf|html)\/((?:\d{4}\.\d{4,5})|(?:[a-z-]+(?:\.[A-Z]{2})?\/\d{7}))(?:v\d+)?(?:\.pdf)?(?:[?#].*)?$/i);
  return match ? match[1] : '';
}
export function arxivYear(id) {
  const digits = String(id || '').match(/(\d{2})\d{2}(?:\.\d{4,5}|\d{3})$/)?.[1];
  if (!digits) return '';
  return `${Number(digits) >= 91 ? 19 : 20}${digits}`;
}
/** Read the citation metadata arXiv prints on its abstract page for the same paper. */
export function arxivListingMetadata(html) {
  const decode = value => String(value || '').replace(/&(amp|lt|gt|quot|#39|apos);/g, (_, name) => ({amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'"})[name]).replace(/\s+/g, ' ').trim();
  const values = name => [...String(html || '').slice(0, 400000).matchAll(new RegExp(`<meta\\s+name="${name}"\\s+content="([^"]*)"`, 'gi'))].map(match => decode(match[1])).filter(Boolean);
  const title = values('citation_title')[0] || '', authors = unique(values('citation_author')).slice(0, 200);
  if (!title || !authors.length) return null;
  return { title: limit(title, 500), authors: authors.map(name => limit(name, 200)), year: years(values('citation_date')[0])[0] || '', abstract: limit(values('citation_abstract')[0] || '', 6000) };
}
export function extractPDFMetadata({ url, info = {}, metadata = {}, pages = [], numPages = pages.length }) {
  const warnings = [], target = { url, title: '' };
  const get = (...keys) => keys.map(key => metadata[key]).find(value => value != null && value !== '') || '';
  const first = pages[0]?.lines || [];
  const abstractIndex = first.findIndex(line => /^(?:abstract|summary|摘要)\b\s*[:.—-]?/iu.test(line.text));
  const introIndex = first.findIndex(line => /^(?:\d+[.\s]*)?(?:introduction|background|引言)\b/iu.test(line.text));
  const referenceIndex = first.findIndex(line => /^(?:\d+[.\s]*)?(?:references|bibliography|参考文献)\b/iu.test(line.text));
  const endHeader = Math.min(abstractIndex >= 0 ? abstractIndex : introIndex >= 0 ? introIndex : Math.min(first.length, 35), referenceIndex >= 0 ? referenceIndex : first.length);
  const header = first.slice(0, endHeader);
  const usefulTitle = value => {
    const title = limit(value, 500);
    if (title.length < 8 || !/\p{L}/u.test(title) || /^(?:untitled|document|microsoft\s*word|powerpoint|latex|word\s*document)/i.test(title) || /\.(?:pdf|docx?|tex)$/i.test(title)) return '';
    if (/\bet al\b.*\b(?:19|20)\d{2}\b|\b(?:preprint|prepring|manuscript|draft)\s*\d*$/i.test(title)) return '';
    try {
      const filename = decodeURIComponent(new URL(url).pathname.split('/').at(-1) || '').replace(/\.pdf$/i, '').replace(/[_-]/g, ' ');
      if (title.toLowerCase() === clean(filename).toLowerCase()) return '';
    } catch {}
    return title;
  };
  let visualTitle = '';
  const titleRows = header.filter(line => line.text.length >= 8 && !/@|https?:|^(?:preprint|accepted|published|copyright|doi|arxiv|journal|proceedings)\b/i.test(line.text));
  const maxFont = Math.max(0, ...titleRows.map(line => line.size));
  const bodySizes = first.filter(line => line.text.length > 65).map(line => line.size).sort((a,b)=>a-b);
  const bodySize = bodySizes[Math.floor(bodySizes.length / 2)] || 10;
  const leading = titleRows.find(row => row.size >= maxFont * .97 && row.size >= bodySize * 1.15);
  if (leading) {
    const start = first.indexOf(leading), rows = [leading];
    for (let i = start + 1; i < Math.min(first.length, start + 5); i++) {
      const row = first[i], previous = rows.at(-1);
      if (row.size < maxFont * .9 || previous.y - row.y > maxFont * 2.2 || /@/.test(row.text)) break;
      rows.push(row);
    }
    visualTitle = usefulTitle(rows.map(row => row.text).join(' '));
  }
  target.title = usefulTitle(get('dc:title')) || usefulTitle(info.Title) || visualTitle;
  if (!target.title) { target.title = ''; warnings.push('PDF 未提供可靠标题，请补充后保存。'); }
  else if (!usefulTitle(get('dc:title')) && !usefulTitle(info.Title)) warnings.push(LAYOUT_WARNINGS[0]);

  // Explicit name/email bylines are stronger evidence than arbitrary lines or
  // an editor's single Author value left behind by a PDF producer.
  const bylines = names(header.filter(line => /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(line.text)).map(line => line.text.split(/\s*\(/)[0]).filter(line => /^(?:\p{Lu}[\p{L}’'.-]*\s+){1,5}\p{Lu}[\p{L}’'.-]*$/u.test(line)));
  const organisation = /\b(?:university|universit[àéy]|institute|laborator(?:y|ies)|labs?|research|college|school|department|cent(?:er|re)|academy|corporation|inc|ltd|google|deepmind|microsoft|meta|facebook|openai|brain|ai)\b/i;
  for (let i = bylines.length - 1; i >= 0; i--) if (organisation.test(bylines[i])) bylines.splice(i, 1);
  const xmpAuthors = names(get('dc:creator'));
  const infoAuthors = names(info.Author);
  const affiliation = /\b(?:university|department|faculty|college|institute|laboratory)\b/i;
  const affiliationIndex = header.findIndex(line => affiliation.test(line.text));
  const namePattern = /^(?:\p{Lu}[\p{L}’'.-]*\s+){1,4}\p{Lu}[\p{L}’'.-]*$/u;
  const layoutNames = affiliationIndex < 0 ? [] : names([
    ...header.slice(Math.max(0, affiliationIndex - 4), affiliationIndex).filter(line => line.size < maxFont * .9).flatMap(line => (line.segments || [{text:line.text}]).map(segment => segment.text)).filter(text => namePattern.test(text)),
    ...header.filter(line => affiliation.test(line.text) && line.text.includes(',')).map(line => line.text.split(',')[0].trim()).filter(text => namePattern.test(text)),
  ]);
  for (let i = layoutNames.length - 1; i >= 0; i--) if (organisation.test(layoutNames[i])) layoutNames.splice(i, 1);
  const authors = xmpAuthors.length ? xmpAuthors : bylines.length >= 2 ? bylines : infoAuthors.length ? infoAuthors : layoutNames.length ? layoutNames : bylines;
  if (authors.length) target.authors = authors;
  // Names read off the page layout can be incomplete or out of order.
  if (authors.length && !xmpAuthors.length && authors !== infoAuthors) warnings.push(LAYOUT_WARNINGS[1]);
  const metaYears = years(get('prism:publicationdate', 'prism:coverdate', 'dc:date'));
  const normalizeTitle = value => clean(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const selfCitation = header.slice(0,3).filter(line => target.title.length > 20 && normalizeTitle(line.text).includes(normalizeTitle(target.title)));
  const publicationLines = [...header, ...first.filter(line => line.y < (pages[0]?.height || 800)*.1 && /copyright|©/.test(line.text)), ...selfCitation].filter(line => /(?:final version appears as|please cite|published(?: online)?|publication date|copyright|©|arxiv:)/i.test(line.text) || selfCitation.includes(line));
  const headerYears = years(publicationLines.map(line => line.text).join(' '));
  if (metaYears.length === 1) target.year = metaYears[0];
  else if (headerYears.length === 1) target.year = headerYears[0];
  // PDF CreationDate/ModDate describe the file, not a publication date.
  const arxivId = arxivIdentifier(url);
  if (arxivId) target.year = arxivYear(arxivId) || target.year;
  const subjectDOI = /^(?:doi\s*:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}\/[^\s<>]+[.]?$/i.test(clean(info.Subject)) ? info.Subject : '';
  const metadataDOIs = doiValues([get('prism:doi'), get('dc:identifier'), info.DOI, subjectDOI].flat().join(' '));
  const footer = first.slice(0, referenceIndex >= 0 ? referenceIndex : first.length).filter(line => line.y < (pages[0]?.height || 800) * .13 && /\b10\.\d{4,9}\//.test(line.text));
  const headerDOIs = doiValues([...header, ...footer].map(line => line.text).join(' '));
  const candidates = unique([...metadataDOIs, ...headerDOIs]);
  if (candidates.length === 1) target.doi = limit(candidates[0], 1000);
  else if (candidates.length > 1) warnings.push('PDF 中有多个不同 DOI，未自动选用，请确认。');

  const allLines = pages.slice(0, 4).flatMap(page => page.lines || []).slice(0, 3000);
  const section = (startPattern, stopPattern, maxLength, {samePage = false, maxRows = Infinity} = {}) => {
    const start = allLines.findIndex(row => startPattern.test(row.text));
    if (start < 0) return '';
    const startPage = pages.find(page => (page.lines || []).includes(allLines[start]));
    const half = (startPage?.width || 0) / 2;
    const leftColumn = half && allLines[start].x < half;
    const sectionText = row => !half ? row.text : (row.segments || [{text:row.text,x:row.x}]).filter(segment => leftColumn ? segment.x < half : segment.x >= half).map(segment => segment.text).join(' ');
    const output = [sectionText(allLines[start]).replace(startPattern, '').replace(/^\s*[:.—-]\s*/, '')];
    for (let i = start + 1; i < allLines.length && output.join(' ').length < maxLength; i++) {
      if (i - start > maxRows || samePage && !startPage?.lines.includes(allLines[i])) break;
      const text = sectionText(allLines[i]); if (!text) continue;
      if (stopPattern.test(text)) break;
      output.push(text);
    }
    return limit(output.join(' ').replace(/(\p{L})-\s+(\p{Ll})/gu, '$1$2'), maxLength);
  };
  const abstract = limit(get('dc:description', 'prism:teaser') || section(/^(?:abstract|summary|摘要)\b\s*[:.—-]?/iu, /^(?:keywords?|index terms|\d*[.\s]*(?:introduction|background)|参考文献|references|bibliography)\b/iu, 6000), 6000);
  if (abstract.length >= 40) target.abstract = abstract;
  const keywordText = [get('pdf:keywords', 'dc:subject'), info.Keywords, section(/^(?:keywords?|index terms)\b\s*[:.—-]?/iu, /^(?:\d*[.\s]*(?:introduction|background|abstract)|references|bibliography)\b/iu, 2500, {samePage:true,maxRows:8})].flat().filter(Boolean).join('; ');
  const keywords = unique(keywordText.split(/[;,，；]/).map(value => limit(value, 200)).filter(value => value && value.length <= 200)).slice(0, 50);
  if (keywords.length) target.keywords = keywords;
  if (!target.abstract) {
    const text = allLines.filter(row => !/@|https?:|^(?:references|bibliography)\b/i.test(row.text)).map(row => row.text).join(' ');
    if (text.length >= 40) target.excerpt = limit(text, 6000);
  }
  if (authors.length && target.year) {
    const surname = name => name.includes(',') ? name.split(',')[0].trim() : name.split(' ').at(-1);
    target.citationLabel = limit(`${authors.length > 2 ? `${surname(authors[0])} et al.` : authors.map(surname).join(' & ')} (${target.year})`, 200);
  }
  if (!allLines.length) warnings.push('此 PDF 没有可提取文字，可能是扫描件；当前版本不进行 OCR。');
  return { mode: 'page', target, source: null, quote: '', warnings, pdf: { pages: numPages, parsedPages: pages.length, textAvailable: allLines.length > 0 } };
}
