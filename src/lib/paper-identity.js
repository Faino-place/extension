// One paper, several addresses: the article page, its PDF, a versioned copy. These keys name the paper from its
// address alone, so the PDF opened from a saved article is recognised as the same source. Patterns follow the
// address schemes the services publish (DOI in the path or query, arXiv, ACL Anthology, PubMed Central, Nature).

/** DOI equivalence folds Basic Latin case only; Unicode characters remain distinct. */
export function normalizeDOI(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error('DOI must be text.');
  if (value.length > 1000) throw new Error('DOI is too long (maximum 1000 characters).');
  let result = value.trim();
  if (!result) return '';
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(result)) throw new Error('DOI contains unsupported control characters.');
  result=result.replace(/^doi:\s*/i,'');
  if(/^https?:\/\//i.test(result)){
    let parsed;
    try{parsed=new URL(result);}catch{throw new Error('DOI must be a valid DOI name or doi.org link.');}
    if(!/^(?:dx\.)?doi\.org$/i.test(parsed.hostname)||parsed.username||parsed.password)throw new Error('DOI must be a valid DOI name or doi.org link.');
    try{result=decodeURIComponent(parsed.pathname.replace(/^\//,''));}catch{throw new Error('DOI must be a valid DOI name or doi.org link.');}
  }
  if(!/^10\.\d+(?:\.\d+)*\/\S+$/u.test(result)||/[\u0000-\u001f\u007f]/u.test(result))throw new Error('DOI must be a valid DOI name or doi.org link.');
  return result.replace(/[A-Z]/g,character=>character.toLowerCase());
}

const DOI_TAIL = /(?:\/(?:full|pdf|epdf|abstract|fulltext|meta|figures|references|html|text)|\.(?:full|abstract))*(?:\.pdf)?(?:\+html)?$/i;

function cleanDOI(value) {
  let doi = value.replace(/[),.;]+$/, '');
  for (let i = 0; i < 3; i++) doi = doi.replace(DOI_TAIL, '');
  // bioRxiv and medRxiv add a version to the DOI in their addresses ("…123456v2").
  if (/^10\.1101\//.test(doi)) doi = doi.replace(/v\d+$/i, '');
  try { return normalizeDOI(doi); } catch { return ''; }
}

/** Keys for the paper at this address (and with this DOI, if known). Empty for ordinary web pages. */
export function paperKeys(url, doi = '') {
  const keys = new Set();
  const add = value => { if (value) keys.add(value); };
  if (doi) { try { add(`doi:${normalizeDOI(doi)}`); } catch {} }
  let parsed;
  try { parsed = new URL(url); } catch { return keys; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return keys;
  const host = parsed.hostname.replace(/^www\./, '');
  let path = parsed.pathname, query = parsed.search;
  try { path = decodeURIComponent(path); query = decodeURIComponent(query); } catch {}
  if (/(?:^|\.)doi\.org$/.test(host)) add(`doi:${cleanDOI(path.slice(1))}`);
  else {
    const inAddress = `${path}${query}`.match(/\b(10\.\d{4,9}\/[^\s?#&"<>]+)/);
    if (inAddress) add(`doi:${cleanDOI(inAddress[1])}`);
  }
  const arxiv = host.endsWith('arxiv.org') && path.match(/^\/(?:abs|pdf|html)\/([a-z-]+(?:\.[A-Z]{2})?\/\d{7}|\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?\/?$/i);
  if (arxiv) add(`arxiv:${arxiv[1].toLowerCase()}`);
  for (const key of [...keys]) { const id = key.match(/^doi:10\.48550\/arxiv\.(.+)$/i); if (id) add(`arxiv:${id[1].toLowerCase()}`); }
  const acl = host === 'aclanthology.org' && path.match(/^\/([A-Z]\d{2}-\d{4}|\d{4}\.[a-z0-9-]+\.\d+)(?:\.pdf)?\/?$/i);
  if (acl) add(`acl:${acl[1].toLowerCase()}`);
  const pmc = /(?:^|\.)ncbi\.nlm\.nih\.gov$|^europepmc\.org$/.test(host) && path.match(/\/(PMC\d+)(?:\/|$)/i);
  if (pmc) add(`pmc:${pmc[1].toUpperCase()}`);
  const nature = host === 'nature.com' && path.match(/^\/articles\/([a-z0-9-]+?)(?:\.pdf)?\/?$/i);
  if (nature) add(`nature:${nature[1].toLowerCase()}`);
  for (const key of [...keys]) if (key === 'doi:') keys.delete(key);
  return keys;
}

/** Whether two sets of paper keys name the same paper. */
export function samePaper(a, b) {
  for (const key of a) if (b.has(key)) return true;
  return false;
}
