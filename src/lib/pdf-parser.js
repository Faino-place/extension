import './pdf-polyfills.js';
import {getDocument, GlobalWorkerOptions} from '../../vendor/pdfjs/pdf.mjs';
import {extractPDFMetadata, pdfTextLines} from './pdf-metadata.js';

export const MAX_PDF_BYTES = 25 * 1024 * 1024;
GlobalWorkerOptions.workerSrc = new URL('./pdf-worker.js', import.meta.url).href;

export async function fetchPDFBytes(url, {fetcher = fetch, signal} = {}) {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('只能读取 HTTP 或 HTTPS PDF。');
  const response = await fetcher(parsed.href, {credentials: 'include', redirect: 'follow', signal});
  if (!response.ok) throw new Error(`PDF 下载失败（HTTP ${response.status}）。`);
  // Some sites (PubMed Central) first answer a PDF address with an HTML check page, then serve the PDF.
  if (/text\/html/i.test(response.headers.get('content-type') || '')) { await response.body?.cancel(); throw Object.assign(new Error('网站先返回了检查页，正在重试读取 PDF。'), {code: 'PDF_NOT_READY'}); }
  const declared = Number(response.headers.get('content-length'));
  if (declared > MAX_PDF_BYTES) { await response.body?.cancel(); throw new Error('PDF 超过 25 MB，未自动读取。'); }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('无法读取 PDF 数据。');
  const chunks = []; let length = 0;
  try {
    while (true) {
      const {done, value} = await reader.read(); if (done) break;
      length += value.byteLength;
      if (length > MAX_PDF_BYTES) { await reader.cancel(); throw new Error('PDF 超过 25 MB，未自动读取。'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  if (!new TextDecoder().decode(bytes.slice(0, 1024)).includes('%PDF-')) throw new Error('下载内容不是 PDF，可能需要登录或网站验证。');
  return bytes;
}

export async function parsePDFBytes(bytes, url, {signal} = {}) {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new Error('PDF 超过 25 MB，未自动读取。');
  const loading = getDocument({data: bytes, isEvalSupported: false, useWasm: false, disableFontFace: true, useSystemFonts: true, cMapUrl: new URL('../../vendor/pdfjs/cmaps/', import.meta.url).href, cMapPacked: true, standardFontDataUrl: new URL('../../vendor/pdfjs/standard_fonts/', import.meta.url).href, verbosity: 0});
  const abort = () => { loading.destroy().catch(() => {}); };
  signal?.addEventListener('abort', abort, {once: true});
  let pdf;
  try {
    pdf = await loading.promise;
    const meta = await pdf.getMetadata();
    const pages = [];
    for (let number = 1; number <= Math.min(4, pdf.numPages); number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push({width: page.view[2] - page.view[0], height: page.view[3] - page.view[1], lines: pdfTextLines(content.items)});
      page.cleanup();
    }
    return extractPDFMetadata({url, info: meta.info, metadata: meta.metadata ? Object.fromEntries(meta.metadata) : {}, pages, numPages: pdf.numPages});
  } catch (error) {
    if (error?.name === 'PasswordException') throw new Error('PDF 已加密，需要密码，未自动读取。');
    if (error?.name === 'InvalidPDFException') throw new Error('PDF 文件损坏或格式不受支持，未自动读取。');
    throw error;
  } finally { signal?.removeEventListener('abort', abort); if (pdf) await pdf.destroy(); else await loading.destroy(); }
}

// Reference indexing is an explicit action, separate from the four-page
// metadata preview. Bound work on long documents and preserve physical pages.
export async function parsePDFReferencePages(bytes, {signal} = {}) {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new Error('PDF 超过 25 MB，未自动读取。');
  const loading = getDocument({data: bytes, isEvalSupported: false, useWasm: false, disableFontFace: true, useSystemFonts: true, cMapUrl: new URL('../../vendor/pdfjs/cmaps/', import.meta.url).href, cMapPacked: true, standardFontDataUrl: new URL('../../vendor/pdfjs/standard_fonts/', import.meta.url).href, verbosity: 0});
  const abort = () => { loading.destroy().catch(() => {}); };
  signal?.addEventListener('abort', abort, {once: true});
  let pdf;
  try {
    pdf = await loading.promise;
    const scannedFrom = Math.max(1, pdf.numPages - 39), pages = [];
    for (let pageNumber = scannedFrom; pageNumber <= pdf.numPages; pageNumber++) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(pageNumber), content = await page.getTextContent();
      const rows = pdfTextLines(content.items), width = page.view[2] - page.view[0], middle = width / 2;
      // Keep a two-column bibliography in reading order, rather than joining
      // unrelated references horizontally on the same visual row.
      const paired = rows.filter(row => row.segments?.some(s => s.x < middle) && row.segments?.some(s => s.x >= middle));
      let lines = rows;
      if (paired.length >= 8 && paired.length / rows.length > .35) {
        const column = right => rows.map(row => ({...row, text: (row.segments || []).filter(s => right ? s.x >= middle : s.x < middle).map(s => s.text).join(' ')})).filter(row => row.text);
        lines = [...column(false), ...column(true)];
      }
      const bounded = lines.map(row => ({text: row.text.slice(0, 2000), x: row.x, y: row.y})).slice(0, 500);
      pages.push({pageNumber, text: bounded.map(row => row.text).join('\n').slice(0, 60000), lines: bounded});
      page.cleanup();
    }
    return {pages, numPages: pdf.numPages, scannedFrom};
  } finally { signal?.removeEventListener('abort', abort); if (pdf) await pdf.destroy(); else await loading.destroy(); }
}
