import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, executablePath } from './browser.mjs';
import { capturePageContext } from './page-capture.mjs';

const articleURL = 'https://www.sciencedirect.com/science/article/pii/S1071581926000467';
const title = 'Exploratory search with generative AI: An empirical study on the impact of interaction design strategies on information exploration and cognitive load';
const doi = '10.1016/j.ijhcs.2026.103771';
const fixture = await readFile(new URL('./fixtures/sciencedirect-metadata.html', import.meta.url), 'utf8');
const jsonScript = value => `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`;
let count = 0;
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: fixture }));
  await page.goto(`${articleURL}#sec0037`);
  const capture = () => page.evaluate(capturePageContext, { mode: 'page' });
  const setHTML = html => page.setContent(html);
  let value = await capture();
  assert.equal(value.target.title, title);
  assert.equal(value.target.doi, doi);
  assert.deepEqual(value.target.authors, ['Nakyung Kim', 'Yong Gu Ji']);
  assert.equal(value.target.year, '2026');
  assert.equal(value.target.citationLabel, 'Kim & Ji (2026)');
  assert.deepEqual(value.warnings, []); count++;

  // Dynamically inserted reference cards cannot override main-page metadata.
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div class="reference-card" role="dialog"><div id="author-group"><button data-xocs-content-type="author"><span class="given-name">Popup</span><span class="surname">Person</span></button></div><a aria-describedby="doi-link-tooltip" href="https://doi.org/10.9999/popup">DOI</a><time datetime="1901-01-01">1901</time><meta name="citation_author" content="Popup Person"><meta name="citation_doi" content="10.9999/popup"></div>'));
  value = await capture();
  assert.deepEqual(value.target.authors, ['Nakyung Kim', 'Yong Gu Ji']);
  assert.equal(value.target.doi, doi); count++;

  await page.evaluate(() => document.head.querySelectorAll('meta[name="citation_doi"], meta[name="dc.identifier"]').forEach(node => node.remove()));
  value = await capture();
  assert.equal(value.target.doi, doi, 'The scoped current-article DOI link is a reliable fallback.'); count++;

  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: '#bib0003' });
  assert.equal(value.target.citationLabel, 'Azzopardi et al. (2018)');
  assert.equal(value.target.doi, '10.1145/3173574.3173812');
  assert.equal(value.target.authors, undefined, 'Current source authors must never become cited target authors.');
  assert.equal(value.target.year, undefined); count++;

  await setHTML('<head><meta NAME="CiTaTiOn_TiTlE" content="Case-insensitive scholarly metadata"><meta name="CITATION_AUTHOR" content="Azzopardi, Leif"><meta property="Citation.Author" content="Paul Thomas"><meta name="citation_publication_date" content="not supplied"><meta property="PRISM.publicationDate" content="2018-07-08"><meta name="citation_doi" content="invalid"><meta property="DC.Identifier" content="https://doi.org/10.1234/Mixed.Case"></head><main><h1>Short heading</h1></main>');
  value = await capture();
  assert.equal(value.target.title, 'Case-insensitive scholarly metadata');
  assert.deepEqual(value.target.authors, ['Azzopardi, Leif', 'Paul Thomas']);
  assert.equal(value.target.year, '2018');
  assert.equal(value.target.citationLabel, 'Azzopardi & Thomas (2018)');
  assert.equal(value.target.doi, '10.1234/Mixed.Case'); count++;

  await setHTML(`<head>${jsonScript({ '@graph': [
    { '@type': 'ScholarlyArticle', url: 'https://example.org/other-paper', headline: 'Other paper', author: [{ name: 'Wrong Person' }], datePublished: '1901', identifier: '10.9999/other' },
    { '@type': 'ScholarlyArticle', url: articleURL, headline: title, author: [{ name: 'Nakyung Kim' }, { givenName: 'Yong Gu', familyName: 'Ji' }], datePublished: '2026-03-01', identifier: { '@type': 'PropertyValue', propertyID: 'DOI', value: doi } },
  ] })}</head><main><h1>${title}</h1></main>`);
  value = await capture();
  assert.equal(value.target.title, title);
  assert.equal(value.target.doi, doi);
  assert.deepEqual(value.target.authors, ['Nakyung Kim', 'Yong Gu Ji']);
  assert.equal(value.target.citationLabel, 'Kim & Ji (2026)'); count++;

  await setHTML(`<head>${jsonScript({ '@graph': [
    { '@type': 'WebPage', '@id': articleURL, mainEntity: { '@id': '#main-paper' } },
    { '@type': 'ScholarlyArticle', '@id': '#main-paper', headline: title, author: [{ '@id': '#kim' }, { '@id': '#ji' }], datePublished: '2026', sameAs: `https://doi.org/${doi}` },
    { '@type': 'Person', '@id': '#kim', name: 'Nakyung Kim' },
    { '@type': 'Person', '@id': '#ji', givenName: 'Yong Gu', familyName: 'Ji' },
    { '@type': 'ScholarlyArticle', '@id': '#ref42', name: 'Reference paper', author: { name: 'Wrong Person' }, datePublished: '1901', identifier: '10.9999/reference' },
  ] })}</head><main><h1>Publisher heading</h1></main>`);
  value = await capture();
  assert.equal(value.target.title, title);
  assert.deepEqual(value.target.authors, ['Nakyung Kim', 'Yong Gu Ji']);
  assert.equal(value.target.doi, doi); count++;

  await setHTML(`<head>${jsonScript({ '@type': 'Article', headline: title, author: 'Nakyung Kim', datePublished: '2026', identifier: doi })}</head><main><h1>${title}</h1></main>`);
  value = await capture();
  assert.equal(value.target.citationLabel, 'Kim (2026)', 'An exact main heading also identifies Article JSON-LD without a URL.'); count++;

  await setHTML(`<head>${jsonScript({ '@type': 'Article', '@id': '#ref12', headline: 'Reference only', author: 'Wrong Author', datePublished: '1901', identifier: '10.9999/reference' })}</head><main><h1>Current article</h1><section id="sec001"><div class="author-group" id="author-group"><button data-xocs-content-type="author"><span class="given-name">Body</span><span class="surname">Author</span></button></div><a class="doi" href="https://doi.org/10.9999/body">Cited DOI</a><time datetime="1940">1940</time></section><div class="ReferenceLinks"><a class="doi" href="https://doi.org/10.9999/reference">DOI</a></div></main>`);
  value = await capture();
  assert.equal(value.target.title, 'Current article');
  for (const key of ['authors', 'year', 'doi', 'citationLabel']) assert.equal(value.target[key], undefined, `${key} must not come from references or body content.`);
  count++;

  await setHTML(`<head>${jsonScript([
    { '@type': 'Article', url: articleURL, author: 'Ambiguous A', identifier: '10.9999/a', datePublished: '1901' },
    { '@type': 'Article', url: articleURL, author: 'Ambiguous B', identifier: '10.9999/b', datePublished: '1902' },
  ])}<script type="application/ld+json">{"malformed":</script></head><main><h1>Ambiguous metadata</h1></main>`);
  value = await capture();
  for (const key of ['authors', 'year', 'doi', 'citationLabel']) assert.equal(value.target[key], undefined);
  count++;

  await setHTML(`<head>${jsonScript({ '@graph': [
    { '@type': 'Article', url: articleURL, headline: title, author: [{ '@id': '#unknown' }], dateModified: '2099' },
    { '@id': '#unknown', sameAs: 'https://example.org/person' },
  ] })}</head><main><h1>${title}</h1></main>`);
  value = await capture();
  assert.equal(value.target.authors, undefined);
  assert.equal(value.target.year, undefined, 'Modification time is not publication year.'); count++;

  await setHTML(`<head>${jsonScript({ '@type': 'ScholarlyArticle', '@id': '#card-2', headline: 'An unrelated recommendation', author: 'Wrong Person', datePublished: '1901', identifier: '10.9999/recommendation' })}</head><main><h1>Actual current article</h1></main>`);
  value = await capture();
  for (const key of ['authors', 'year', 'doi', 'citationLabel']) assert.equal(value.target[key], undefined, 'An arbitrary same-page fragment does not identify the main paper.');
  assert.equal(value.target.title, 'Actual current article'); count++;

  await setHTML(`<head>${Array.from({ length: 205 }, (_, index) => `<meta name="citation_author" content="${'A'.repeat(210)} ${index}">`).join('')}<meta name="citation_year" content="2026"></head><main><h1>Bounded metadata</h1></main>`);
  value = await capture();
  assert.ok(value.target.authors.length <= 200);
  assert.ok(value.target.authors.every(name => name.length <= 200));
  assert.ok(value.target.citationLabel.length <= 200); count++;

  // Found on live sites by the usage flows (apps/extension/tests/flows):
  // Wikipedia's structured data puts a short description in "headline" and the title in "name".
  await setHTML(`<head>${jsonScript({ '@type': 'Article', name: 'Richard Mpong', headline: 'Ghanaian footballer' })}<title>Richard Mpong - Wikipedia</title></head><main><h1>Richard Mpong</h1></main>`);
  assert.equal((await capture()).target.title, 'Richard Mpong'); count++;
  // A blog that puts its site name in <h1> (linking home) and the post title lower down.
  await setHTML(`<head><title>Claude Fable is relentlessly proactive</title><meta property="og:title" content="Simon Willison’s Weblog"></head><body><h1><a href="/">Simon Willison’s Weblog</a></h1><h2>Claude Fable is relentlessly proactive</h2></body>`);
  assert.equal((await capture()).target.title, 'Claude Fable is relentlessly proactive'); count++;
  // A hidden notice in <h1> (PubMed keeps “Cookies must be enabled” there) is not the title.
  await setHTML(`<head><title>Managing drug-induced psychosis - PubMed</title></head><main><h1 style="display:none">Cookies must be enabled</h1><h1>Managing drug-induced psychosis</h1></main>`);
  assert.equal((await capture()).target.title, 'Managing drug-induced psychosis'); count++;
  // Chinese Wikipedia puts an “[编辑]” edit link inside <h1>.
  await setHTML(`<head><title>深谷站 - 维基百科，自由的百科全书</title></head><main><h1 id="firstHeading">深谷站<span class="mw-editsection"><span class="mw-editsection-bracket">[</span><a href="/edit">编辑</a><span class="mw-editsection-bracket">]</span></span></h1></main>`);
  assert.equal((await capture()).target.title, '深谷站'); count++;
  // After in-page navigation (YouTube), og:url and og:title still describe the previous page.
  await page.evaluate(() => history.replaceState(null, '', `${location.pathname}?v=new`));
  await setHTML(`<head><title>New video - YouTube</title><meta property="og:url" content="${articleURL}?v=previous"><meta property="og:title" content="Previous video"></head><main><h1>New video</h1></main>`);
  assert.equal((await capture()).target.title, 'New video'); count++;
  assert.ok(!(await capture()).unsettled, 'a page whose title has caught up is settled'); count++;
  // The address changed but the page still shows the previous video: reported as unsettled, so Faino reads again.
  await setHTML(`<head><title>Previous video - YouTube</title><meta property="og:url" content="${articleURL}?v=previous"><meta property="og:title" content="Previous video"></head><main><h1>Previous video</h1></main>`);
  assert.equal((await capture()).unsettled, true); count++;
  // A head that only adds a parameter to this same page (?page=1) is not a page caught mid-switch.
  await page.evaluate(() => history.replaceState(null, '', location.pathname));
  await setHTML(`<head><title>Topic - Site</title><meta property="og:url" content="${articleURL}?page=1"><meta property="og:title" content="Topic"></head><main><h1>Topic</h1></main>`);
  assert.ok(!(await capture()).unsettled); count++;

  console.log(`Metadata capture tests passed: ${count} scenarios, including observed ScienceDirect authors/DOI, case-insensitive metadata, matched JSON-LD, reference isolation, and bounds.`);
} finally { await browser?.close(); }
