import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, executablePath } from './browser.mjs';
import { capturePageContext, locateQuote } from './page-capture.mjs';

const base = 'https://reading-trail.test';
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.route('**/*', async route => {
    const name = new URL(route.request().url()).pathname === '/target.html' ? 'target.html' : 'source.html';
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: await readFile(new URL(`./fixtures/${name}`, import.meta.url)) });
  });
  await page.goto(`${base}/source.html`);
  let value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: `${base}/source.html#ref-rag` });
  assert.equal(value.target.url, 'https://doi.org/10.5555/rag.2020');
  assert.equal(value.target.title, 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks');
  assert.equal(value.target.doi, '10.5555/rag.2020');
  assert.equal(value.target.citationLabel, undefined, 'A numeric body reference must not invent author/year text.');
  assert.equal(value.source.quote, 'Retrieval-augmented generation connects external knowledge to language models [1].');
  assert.equal(value.source.url, `${base}/source.html`);
  assert.equal(value.warnings.length, 0);
  assert.deepEqual(await page.evaluate(locateQuote, value.source.anchor), { found: true });

  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: '#ref-shared' });
  assert.equal(value.target.url, 'https://example.org/shared-paper');
  assert.equal(value.source.quote, '');
  assert.match(value.warnings.join(' '), /多次引用/);

  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: '#ref-shared', selectionText: 'External memory reduces repeated computation [2].' });
  assert.equal(value.source.quote, 'External memory reduces repeated computation [2].');
  assert.equal(value.warnings.length, 0);

  await page.locator('#second-context').evaluate(element => {
    const range = document.createRange(); range.selectNodeContents(element);
    window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
  });
  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: '#ref-shared' });
  assert.equal(value.source.quote, 'Retrieval can introduce conflicting evidence [2]. It needs careful evaluation.');
  assert.equal(value.warnings.length, 0);
  await page.evaluate(() => window.getSelection().removeAllRanges());

  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: `${base}/target.html` });
  assert.equal(value.target.title, 'Dense Passage Retrieval');
  assert.equal(value.source.quote, 'We compare this approach with Dense Passage Retrieval for finding relevant passages.');

  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: 'https://doi.org/10.5555/rag.2020' });
  assert.equal(value.source.quote, 'Retrieval-augmented generation connects external knowledge to language models [1].');
  assert.ok(!value.source.quote.includes('Lewis et al'));

  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: 'javascript:void(0)' });
  assert.equal(value.target.url, '');
  assert.match(value.warnings.join(' '), /HTTP/);

  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: '#bib.math' });
  assert.equal(value.target.url, 'https://arxiv.org/abs/2402.03300');
  assert.equal(value.target.title, 'Deepseekmath: Pushing the limits of mathematical reasoning in open language models');
  assert.equal(value.source.quote, 'Grouped relative policy optimization was described in Shao et al. (2024).');
  assert.equal(value.target.citationLabel, 'Shao et al. (2024)');
  assert.match(value.warnings.join(' '), /参考文献排版/);

  value = await page.evaluate(capturePageContext, { mode: 'page' });
  assert.equal(value.target.title, 'Understanding Retrieval and Memory');
  assert.equal(value.target.doi, '10.1234/source.2026');
  assert.equal(value.target.citationLabel, undefined, 'A title or DOI year is not authorship metadata.');
  assert.equal(value.source, null);
  assert.equal(value.quote, '');

  await page.locator('#selected-context').evaluate(element => {
    const range = document.createRange(); range.selectNodeContents(element);
    window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
  });
  value = await page.evaluate(capturePageContext, { mode: 'selection' });
  assert.equal(value.quote, 'A concept can span multiple inline elements without losing context.');
  assert.equal(value.source, null);
  assert.deepEqual(await page.evaluate(locateQuote, { exact: value.quote }), { found: true });
  assert.equal((await page.evaluate(locateQuote, { exact: 'This sentence never existed.' })).found, false);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<p>Repeated quote.</p><p>Repeated quote.</p>'));
  assert.equal((await page.evaluate(locateQuote, { exact: 'Repeated quote.' })).found, false);
  await page.evaluate(() => {
    document.querySelector('meta[name="citation_title"]').content = 'T'.repeat(700);
    document.querySelector('meta[name="citation_doi"]').content = `10.1234/${'d'.repeat(1100)}`;
    document.querySelector('#ref-rag cite').textContent = 'B'.repeat(700);
  });
  value = await page.evaluate(capturePageContext, { mode: 'page', selectionText: 'S'.repeat(7000) });
  assert.equal(value.target.title.length, 500);
  assert.equal(value.target.doi.length, 1000);
  assert.equal(value.quote.length, 6000);
  assert.match(value.warnings.join(' '), /截取/);
  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: '#ref-rag' });
  assert.equal(value.source.title.length, 500);
  assert.equal(value.target.title.length, 500);
  assert.ok(value.source.anchor.exact.length <= 6000 && value.source.anchor.prefix.length <= 500 && value.source.anchor.fragment.length <= 60000);
  await page.evaluate(() => {
    document.head.insertAdjacentHTML('beforeend', '<meta name="citation_author" content="Azzopardi, Leif"><meta name="citation_author" content="Paul Thomas"><meta name="citation_author" content="Nick Craswell"><meta name="citation_publication_date" content="2018/07/08">');
    document.querySelector('#external-context a').textContent = 'Azzopardi et al. (2018)';
    document.querySelector('#external-context a').removeAttribute('title');
  });
  value = await page.evaluate(capturePageContext, { mode: 'page' });
  assert.equal(value.target.citationLabel, 'Azzopardi et al. (2018)');
  value = await page.evaluate(capturePageContext, { mode: 'citation', linkUrl: `${base}/target.html` });
  assert.equal(value.target.citationLabel, 'Azzopardi et al. (2018)');
  assert.equal(value.target.title, '', 'An in-text author-year label is not a paper title.');
  await page.evaluate(() => {
    document.querySelectorAll('meta[name="citation_author"]')[2].remove();
    document.querySelector('meta[name="citation_author"]').content = 'Leif Azzopardi';
  });
  value = await page.evaluate(capturePageContext, { mode: 'page' });
  assert.equal(value.target.citationLabel, 'Azzopardi & Thomas (2018)');
  await page.evaluate(() => document.querySelector('meta[name="citation_publication_date"]').remove());
  value = await page.evaluate(capturePageContext, { mode: 'page' });
  assert.equal(value.target.citationLabel, undefined, 'An author without a reliable year must not get a guessed citation label.');

  // Video moments: only subtitle/caption tracks count, the captioned video wins over an ad player of the same size,
  // and captions drawn as page text are read from known players.
  await page.evaluate(() => {
    document.body.innerHTML = '<video id="ad" style="width:640px;height:360px;display:block"></video><video id="talk" style="width:640px;height:360px;display:block"></video>';
    const track = (kind, mode, text, language = 'en') => ({ kind, mode, language, id: '', activeCues: text ? [{ startTime: 12.5, endTime: 15, text }] : [] });
    Object.defineProperty(document.querySelector('#ad'), 'textTracks', { value: [track('metadata', 'hidden', 'https://image.mux.com/x/storyboard.jpg#xywh=0,0,284,160')] });
    Object.defineProperty(document.querySelector('#talk'), 'textTracks', { value: [track('chapters', 'hidden', 'Intro'), track('subtitles', 'showing', 'Schools kill <i>creativity</i>')] });
    Object.defineProperty(document.querySelector('#talk'), 'currentTime', { value: 13.27 });
  });
  value = await page.evaluate(capturePageContext, { mode: 'page' });
  assert.deepEqual([value.media.kind, value.media.method, value.media.htmlKind, value.media.time], ['captions', 'text-track', 'subtitles', 13.3]);
  assert.deepEqual(value.media.segments, [{ startSeconds: 12.5, endSeconds: 15, text: 'Schools kill creativity' }]);
  await page.evaluate(() => { document.querySelector('#talk').remove(); });
  value = await page.evaluate(capturePageContext, { mode: 'page' });
  assert.equal(value.media.kind, 'video', 'a storyboard metadata track is not read as captions');
  for (const [player, html] of [['Plyr', '<div class="plyr__captions"><span class="plyr__caption">A line from Plyr</span></div>'], ['JW Player', '<div class="jw-captions"><span class="jw-text-track-cue">A line from JW</span></div>'], ['Bilibili', '<div class="bili-subtitle-x-subtitle-panel"><span class="bili-subtitle-x-subtitle-panel-text">一行哔哩哔哩字幕</span></div>'], ['Vimeo', '<div class="vp-captions"><span>A line from Vimeo</span></div>'], ['TED', '<div id="subtitles-container"><div><span dir="ltr"><span class="whitespace-pre-line">A line from TED</span></span></div></div>']]) {
    await page.evaluate(markup => { document.querySelectorAll('.overlay').forEach(node => node.remove()); document.body.insertAdjacentHTML('beforeend', `<div class="overlay">${markup}</div>`); }, html);
    value = await page.evaluate(capturePageContext, { mode: 'page' });
    assert.equal(value.media.method, 'visible-captions', `${player} captions drawn as page text are read`);
    assert.match(value.media.segments[0].text, /line|字幕/);
  }
  await page.evaluate(() => { document.querySelectorAll('.overlay').forEach(node => node.remove()); document.body.insertAdjacentHTML('beforeend', '<div class="overlay"><span class="bili-subtitle-x-subtitle-panel-text">字幕样式测试</span></div>'); });
  value = await page.evaluate(capturePageContext, { mode: 'page' });
  assert.equal(value.media.kind, 'video', "Bilibili's subtitle style preview is not a caption");
  console.log('Capture tests passed: local references, body context, ambiguity, selection, links, metadata, quote navigation, video captions.');
} finally {
  await browser?.close();
}
