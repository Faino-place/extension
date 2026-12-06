import test from 'node:test';
import assert from 'node:assert/strict';
import { createCapture } from '../src/lib/capture.js';

const url = 'https://publisher.example/article.pdf';
function harness({ failParse = false, granted = true } = {}) {
  const log = { injections: [], extractions: [], heads: [] };
  const api = {
    permissions: { contains: async () => granted },
    runtime: {
      getURL: file => `chrome-extension://test/${file}`,
      getContexts: async () => [{}],
      sendMessage: async message => {
        log.extractions.push(message);
        return failParse ? { ok: false, error: 'Controlled parser failure.' } : { ok: true, data: {
          mode: 'page', target: { url: message.url, title: 'A Scientific Article', doi: '10.1234/actual-article', authors: ['Ada Lovelace'], year: '2020' },
          source: null, quote: '', warnings: [], pdf: { textAvailable: true },
        } };
      },
    },
    scripting: { executeScript: async input => {
      log.injections.push(input);
      throw new Error('Cannot access a chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/ frame.');
    } },
  };
  const capture = createCapture(api, { fetcher: async (request, options) => {
    log.heads.push({ url: request, method: options.method });
    return new Response('', { status: 200, headers: { 'content-type': 'application/pdf' } });
  } });
  return { capture, log };
}

test('a native PDF selection uses the parent article URL and ignores its nested viewer frame ID', async () => {
  const { capture, log } = harness();
  const result = await capture({ id: 15, windowId: 3, url }, { mode: 'selection', selectionText: 'The exact sentence explicitly selected in the PDF.', frameId: 27 });
  assert.equal(result.mode, 'selection');
  assert.equal(result.quote, 'The exact sentence explicitly selected in the PDF.');
  assert.equal(result.target.url, url); assert.equal(result.documentURL, url);
  assert.equal(result.target.doi, '10.1234/actual-article');
  assert.deepEqual(result.target.authors, ['Ada Lovelace']); assert.equal(result.target.year, '2020');
  assert.equal(result.source, null);
  assert.deepEqual(log.injections, []); assert.deepEqual(log.heads, []);
  assert.deepEqual(log.extractions, [{ target: 'pdf-offscreen', type: 'pdf-extract', url }]);
});

test('cached PDF metadata cannot reuse the preceding selection or invent a quote on page capture', async () => {
  const { capture, log } = harness(), tab = { id: 15, url };
  const first = await capture(tab, { mode: 'selection', selectionText: 'First selection.', frameId: 27 });
  first.target.title = 'Caller edited the draft title';
  const second = await capture(tab, { mode: 'selection', selectionText: 'Second distinct selection.', frameId: 31 });
  const page = await capture(tab, { mode: 'page', frameId: 27 });
  assert.equal(second.quote, 'Second distinct selection.'); assert.equal(second.target.title, 'A Scientific Article');
  assert.equal(page.quote, ''); assert.equal(page.mode, 'page');
  assert.equal(log.extractions.length, 1); assert.deepEqual(log.injections, []);
});

test('PDF parse failure preserves selected text and original PDF identity for manual completion', async () => {
  const { capture } = harness({ failParse: true });
  const result = await capture({ id: 15, url }, { mode: 'selection', selectionText: 'Keep this selected text despite parser failure.', frameId: 99 });
  assert.equal(result.mode, 'selection'); assert.equal(result.quote, 'Keep this selected text despite parser failure.');
  assert.deepEqual(result.target, { url, title: '' }); assert.equal(result.documentURL, url);
  assert.equal(result.source, null); assert.equal(result.pdf.error, true);
  assert.deepEqual(result.warnings, ['Controlled parser failure.']);
});

test('an extensionless native PDF retries the top-level HTTP resource after blocked viewer scripting', async () => {
  const { capture, log } = harness(), resource = 'https://publisher.example/download/42';
  const result = await capture({ id: 16, url: resource }, { mode: 'selection', selectionText: 'A selection from an extensionless PDF.', frameId: 29 });
  assert.equal(result.target.url, resource); assert.equal(result.documentURL, resource);
  assert.equal(result.quote, 'A selection from an extensionless PDF.');
  assert.deepEqual(log.injections[0].target, { tabId: 16, frameIds: [29] });
  assert.deepEqual(log.heads, [{ url: resource, method: 'HEAD' }]);
  assert.equal(log.extractions[0].url, resource);
});

test('a native viewer wrapper resolves its explicit PDF file rather than extracting Chrome UI metadata', async () => {
  const { capture, log } = harness();
  const viewer = `chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html?file=${encodeURIComponent(url)}`;
  const result = await capture({ id: 17, url: viewer }, { mode: 'selection', selectionText: 'Selected PDF text.', frameId: 34 });
  assert.equal(result.target.url, url); assert.equal(result.target.title, 'A Scientific Article');
  assert.equal(result.quote, 'Selected PDF text.'); assert.deepEqual(log.injections, []);
});

test('permission refusal causes no PDF extraction or substitute text', async () => {
  const { capture, log } = harness({ granted: false });
  await assert.rejects(capture({ id: 15, url }, { mode: 'selection', selectionText: 'Explicit selection.', frameId: 21 }), { code: 'PAGE_ACCESS_REQUIRED' });
  assert.deepEqual(log.extractions, []); assert.deepEqual(log.injections, []); assert.deepEqual(log.heads, []);
});
