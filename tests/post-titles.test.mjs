import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, executablePath } from './browser.mjs';
import { capturePageContext } from './page-capture.mjs';
import { withoutByline } from '../src/lib/titles.js';

// Pages as the sites serve them, reduced to what titles depend on.
const PAGES = {
  // LinkedIn, signed out: the share title ends with the author, structured data names them, and an unrelated
  // article heading sits in an <h1> elsewhere on the page.
  'https://www.linkedin.com/posts/ada_engines-activity-1-abc': `<!doctype html><html><head><title>Engines that weave patterns | Ada Lovelace</title>
    <meta property="og:title" content="Engines that weave patterns | Ada Lovelace"><meta property="og:site_name" content="LinkedIn">
    <script type="application/ld+json">{"@type":"DiscussionForumPosting","url":"https://www.linkedin.com/posts/ada_engines-activity-1-abc","headline":"Engines that weave patterns","author":{"@type":"Person","name":"Ada Lovelace"}}</script></head>
    <body><main><p>Engines that weave patterns, the way a loom weaves flowers.</p></main><aside><h1>How the Feed Changed in 2025</h1></aside></body></html>`,
  // LinkedIn, signed in: nothing in the head; the post's header is drawn in the page.
  'https://www.linkedin.com/feed/update/urn:li:activity:2/': `<!doctype html><html><head><title>(3) Feed post | LinkedIn</title></head>
    <body><main><div class="update-components-actor__title"><span aria-hidden="true">Grace Hopper</span><span class="visually-hidden">Grace Hopper, verified</span></div><p>Compilers are translators.</p>
    <div class="comments-comment-item"><span class="update-components-actor__title"><span aria-hidden="true">Someone Else</span></span></div></main></body></html>`,
  'https://x.com/ada/status/123': `<!doctype html><html><head><title>Ada Lovelace on X: "The engine weaves algebraic patterns" / X</title></head><body><main><p>The engine weaves algebraic patterns.</p></main></body></html>`,
  'https://blog.example.org/desire-paths': `<!doctype html><html><head><title>Desire paths | Field Notes</title><meta name="author" content="Jane Doe"></head>
    <body><article><h1>Desire paths</h1><p>People cut across the lawn.</p></article></body></html>`,
  'https://blog.example.org/no-author': `<!doctype html><html><head><title>Advantages of monorepos</title></head><body><article><h1>Advantages of monorepos</h1><p>One repository.</p></article></body></html>`,
  'https://journal.example.org/paper': `<!doctype html><html><head><title>Attention Is All You Need</title><meta name="citation_title" content="Attention Is All You Need">
    <meta name="citation_author" content="Vaswani, Ashish"><meta name="citation_doi" content="10.5555/attention"></head><body><article><h1>Attention Is All You Need</h1></article></body></html>`,
};

let browser, page;
test.before(async () => {
  browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
  page = await browser.newPage();
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGES[route.request().url()] || '<!doctype html><title>Not found</title>' }));
});
test.after(() => browser?.close());
const read = async (url, language = 'en') => { await page.goto(url); return (await page.evaluate(capturePageContext, { mode: 'page', language })).target; };

test('a social post is titled by who wrote it, in the interface language', async () => {
  let target = await read('https://www.linkedin.com/posts/ada_engines-activity-1-abc');
  assert.equal(target.title, 'Post by Ada Lovelace | LinkedIn', 'Not the unrelated <h1> elsewhere on the page.');
  assert.deepEqual(target.authors, ['Ada Lovelace']);
  assert.equal((await read('https://www.linkedin.com/posts/ada_engines-activity-1-abc', 'zh')).title, 'Ada Lovelace 的帖子 | LinkedIn');
  target = await read('https://www.linkedin.com/feed/update/urn:li:activity:2/');
  assert.equal(target.title, 'Post by Grace Hopper | LinkedIn', 'Signed in: the post header, not a commenter.');
  assert.equal((await read('https://x.com/ada/status/123')).title, 'Post by Ada Lovelace | X');
});

test('an article keeps its headline and names its author after it; papers and unsigned pages are unchanged', async () => {
  assert.equal((await read('https://blog.example.org/desire-paths')).title, 'Desire paths · by Jane Doe');
  assert.equal((await read('https://blog.example.org/desire-paths', 'zh')).title, 'Desire paths · 作者：Jane Doe');
  assert.equal((await read('https://blog.example.org/no-author')).title, 'Advantages of monorepos');
  const paper = await read('https://journal.example.org/paper');
  assert.equal(paper.title, 'Attention Is All You Need');
  assert.equal(paper.scholarly, true);
});

test('concept suggestions read only the page’s own words in a composed title', () => {
  assert.equal(withoutByline('Post by Ada Lovelace | LinkedIn'), '');
  assert.equal(withoutByline('Ada Lovelace 的帖子 | LinkedIn'), '');
  assert.equal(withoutByline('Desire paths · by Jane Doe'), 'Desire paths');
  assert.equal(withoutByline('Desire paths · 作者：Jane Doe'), 'Desire paths');
  assert.equal(withoutByline('Stand by Me: a history'), 'Stand by Me: a history');
});
