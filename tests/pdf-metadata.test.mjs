import test from 'node:test';
import assert from 'node:assert/strict';
import {extractPDFMetadata, pdfTextLines} from '../src/lib/pdf-metadata.js';
import {pdfURLForTab, createCapture} from '../src/lib/capture.js';
const row = (text, y, size = 10) => ({text, y, size});
const page = lines => ({height: 800, lines});

test('PDF document metadata supplies title, names, publication date and an unambiguous DOI', () => {
  const value = extractPDFMetadata({url: 'https://example.org/paper.pdf', info: {Title: 'A useful scientific title', Author: 'Ada Lovelace; Grace Hopper', CreationDate: 'D:20260101000000'}, metadata: {'prism:doi': '10.1234/EXAMPLE', 'prism:publicationdate': '2020-02-01', 'pdf:keywords': 'reasoning; retrieval'}, pages: [page([row('Abstract', 500), row('This is a sufficiently long abstract about reasoning and retrieval.', 480), row('Introduction', 440), row('First-page introduction.', 420)])]});
  assert.equal(value.target.title, 'A useful scientific title');
  assert.deepEqual(value.target.authors, ['Ada Lovelace', 'Grace Hopper']);
  assert.equal(value.target.year, '2020');
  assert.equal(value.target.citationLabel, 'Lovelace & Hopper (2020)');
  assert.equal(value.target.doi, '10.1234/example');
  assert.deepEqual(value.target.keywords, ['reasoning', 'retrieval']);
  assert.match(value.target.abstract, /sufficiently long abstract/);
  assert.equal(value.quote, '');
});
test('file creation year and bibliography DOI do not become publication metadata', () => {
  const value = extractPDFMetadata({url: 'https://example.org/document.pdf', info: {Title: 'A reliable document title', CreationDate: 'D:20260101000000'}, pages: [page([row('A reliable document title', 700, 20), row('Abstract', 650), row('A long abstract that explains the paper without publishing a DOI.', 620), row('References', 400), row('Other paper DOI 10.9999/unrelated', 380)])]});
  assert.equal(value.target.year, undefined);
  assert.equal(value.target.doi, undefined);
});
test('conflicting first-page DOIs are omitted instead of choosing the first', () => {
  const value = extractPDFMetadata({url: 'https://example.org/paper.pdf', metadata: {'prism:doi': '10.1234/one'}, pages: [page([row('Scientific paper title', 730, 20), row('DOI: 10.1234/two', 700), row('Abstract', 680)])]});
  assert.equal(value.target.doi, undefined);
  assert.ok(value.warnings.some(text => text.includes('多个不同 DOI')));
});
test('visible title supersedes filename metadata and explicit email bylines exclude affiliations', () => {
  const value = extractPDFMetadata({url: 'https://example.org/author-preprint.pdf', info: {Title: 'Microsoft Word - working.docx', Author: 'Admin'}, pages: [page([row('A Meaningful Article Title', 720, 20), row('Continued on a Second Line', 696, 20), row('Ada Lovelace (ada@example.org)', 660), row('University of Example', 646), row('Grace Hopper (grace@example.org)', 620), row('Published online 2021', 590), row('Abstract', 560), row('A long abstract with reliable document text about algorithms.', 540)])]});
  assert.equal(value.target.title, 'A Meaningful Article Title Continued on a Second Line');
  assert.deepEqual(value.target.authors, ['Ada Lovelace', 'Grace Hopper']);
  assert.equal(value.target.year, '2021');
});
test('image-only document warns and does not fabricate names, year or abstract', () => {
  const value = extractPDFMetadata({url: 'https://example.org/scan.pdf', pages: [page([])]});
  for (const key of ['authors', 'year', 'doi', 'abstract', 'excerpt']) assert.equal(value.target[key], undefined);
  assert.equal(value.pdf.textAvailable, false);
  assert.ok(value.warnings.some(text => text.includes('OCR')));
});
test('text geometry rejoins split title letters and retains spaces at real gaps', () => {
  const rows = pdfTextLines([{str: 'S', transform: [1,0,0,18,10,700], width: 10, height: 18}, {str: 'erendipity', transform: [1,0,0,18,20,700], width: 80, height: 18}, {str: 'Strategies', transform: [1,0,0,18,110,700], width: 60, height: 18}]);
  assert.equal(rows[0].text, 'Serendipity Strategies');
});
test('recognizes suffix/native viewer URLs but does not mistake repository pages for PDFs', () => {
  assert.equal(pdfURLForTab({url: 'https://example.org/file.PDF?download=1'}), 'https://example.org/file.PDF?download=1');
  assert.equal(pdfURLForTab({url: 'https://repository.org/article/12'}), '');
  assert.equal(pdfURLForTab({url: 'file:///private/paper.pdf'}), '');
  assert.equal(pdfURLForTab({url: 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html?file=https%3A%2F%2Fexample.org%2Fpaper.pdf'}), 'https://example.org/paper.pdf');
});
test('PDF permission refusal causes no offscreen creation or fetch; HTML uses existing capture', async () => {
  const calls = [];
  const api = {permissions: {contains: async () => false}, scripting: {executeScript: async () => [{result: {target: {title: 'HTML paper', url: 'https://example.org/article'}}}]} };
  const capture = createCapture(api, {fetcher: async () => { calls.push('fetch'); }});
  await assert.rejects(capture({id: 1, url: 'https://example.org/paper.pdf'}), {code: 'PAGE_ACCESS_REQUIRED'});
  assert.deepEqual(calls, []);
  assert.equal((await capture({id: 1, url: 'https://example.org/article'})).target.title, 'HTML paper');
});

 test('short first-page bibliography is not DOI evidence without an abstract or introduction', () => {
  const value = extractPDFMetadata({url: 'https://example.org/commentary.pdf', info: {Title: 'A commentary on exploratory search'}, pages: [page([row('A commentary on exploratory search',750,20),row('Jane Reader',710,11),row('A short commentary without an abstract heading.',670),row('References',200,12),row('Other Author (2020). A cited paper. https://doi.org/10.1234/cited-paper',80)])]});
  assert.equal(value.target.doi, undefined);
 });

test('descriptive Subject prose mentioning another paper does not assign its DOI', () => {
  const value = extractPDFMetadata({url:'https://example.org/commentary.pdf',info:{Title:'A commentary on exploratory search',Subject:'This paper extends an earlier work, see DOI 10.1234/earlier-work.'},pages:[page([row('A commentary on exploratory search',750,20),row('Abstract',650),row('This commentary explains its own subject without another identifier.',620)])]});
  assert.equal(value.target.doi,undefined);
});

test('explicit PDF selected text survives local parsing while parsed text stays outside quote', async () => {
  const api={permissions:{contains:async()=>true},runtime:{getURL:path=>`chrome-extension://id/${path}`,getContexts:async()=>[{}],sendMessage:async()=>({ok:true,data:{mode:'page',target:{url:'https://example.org/paper.pdf',title:'PDF paper'},source:null,quote:'',warnings:[],pdf:{textAvailable:true}}})}};
  const capture=createCapture(api);
  const value=await capture({id:1,url:'https://example.org/paper.pdf'},{mode:'selection',selectionText:'A sentence I explicitly selected in this PDF.'});
  assert.equal(value.mode,'selection');assert.equal(value.quote,'A sentence I explicitly selected in this PDF.');
});

test('a two-column abstract excludes neighboring figure text and spaced bylines precede affiliations', () => {
  const value=extractPDFMetadata({url:'https://example.org/paper.pdf',pages:[{width:600,height:800,lines:[row('A Reliable Scientific Paper Title',750,20),{...row('Ada Lovelace Grace Hopper',715,12),segments:[{text:'Ada Lovelace',x:150},{text:'Grace Hopper',x:320}]},row('Example University',695,12),{...row('Abstract',650,12),x:155},{...row('A sufficiently long scientific abstract. Figure labels from unrelated diagram',620),x:80,segments:[{text:'A sufficiently long scientific abstract.',x:80},{text:'Figure labels from unrelated diagram',x:325}]},{...row('Second sentence about relevant concepts.',600),x:80},{...row('Introduction',550,12),x:80},row('©2024 Scientific Society',25)]}]});
  assert.deepEqual(value.target.authors,['Ada Lovelace','Grace Hopper']);assert.equal(value.target.year,'2024');assert.equal(value.target.abstract,'A sufficiently long scientific abstract. Second sentence about relevant concepts.');
});
test('a title-matched publication citation supplies a year without using PDF creation dates', () => {
  const value=extractPDFMetadata({url:'https://example.org/preprint.pdf',info:{Title:'Microsoft Word - preprint.docx',CreationDate:'D:20160801000000'},pages:[page([row('Lovelace, A. (2017). A Scientific Framework for Exploration. Journal of Science.',770),row('A Scientific Framework for Exploration',700,20),row('Ada Lovelace, Example University',650,12)])]});
  assert.equal(value.target.year,'2017');assert.deepEqual(value.target.authors,['Ada Lovelace']);
});

test('arXiv identifiers give the first-submission year and are read from abs, pdf and html URLs only', async () => {
  const { arxivIdentifier, arxivYear } = await import('../src/lib/pdf-metadata.js');
  assert.equal(arxivIdentifier('https://arxiv.org/pdf/1706.03762v7'), '1706.03762');
  assert.equal(arxivIdentifier('https://arxiv.org/pdf/2402.03300.pdf'), '2402.03300');
  assert.equal(arxivIdentifier('https://arxiv.org/abs/hep-th/9901001v2'), 'hep-th/9901001');
  assert.equal(arxivIdentifier('https://example.org/pdf/1706.03762'), '');
  assert.equal(arxivIdentifier('https://arxiv.org/list/cs.CL/recent'), '');
  assert.equal(arxivYear('1706.03762'), '2017');
  assert.equal(arxivYear('hep-th/9901001'), '1999');
  assert.equal(arxivYear('not-an-id'), '');
});

test('arXiv abstract-page metadata is read from citation tags and rejected when incomplete', async () => {
  const { arxivListingMetadata } = await import('../src/lib/pdf-metadata.js');
  const html = '<meta name="citation_title" content="Attention Is All You Need" /><meta name="citation_author" content="Vaswani, Ashish" /><meta name="citation_author" content="Shazeer, Noam" /><meta name="citation_date" content="2017/06/12" /><meta name="citation_abstract" content="Models &amp; attention." />';
  assert.deepEqual(arxivListingMetadata(html), { title: 'Attention Is All You Need', authors: ['Vaswani, Ashish', 'Shazeer, Noam'], year: '2017', abstract: 'Models & attention.' });
  assert.equal(arxivListingMetadata('<title>Just a moment...</title>'), null);
  assert.equal(arxivListingMetadata('<meta name="citation_title" content="Only a title" />'), null);
});
