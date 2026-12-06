import {fetchPDFBytes, parsePDFBytes, parsePDFReferencePages} from './lib/pdf-parser.js';

let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'pdf-offscreen' || !['pdf-extract','pdf-reference-pages'].includes(message.type) || sender.id !== chrome.runtime.id || sender.tab || sender.url && sender.url !== chrome.runtime.getURL('src/background.js')) return false;
  const task = queue.catch(() => {}).then(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try { const bytes = await fetchPDFBytes(message.url, {signal: controller.signal}); return message.type === 'pdf-reference-pages' ? await parsePDFReferencePages(bytes, {signal: controller.signal}) : await parsePDFBytes(bytes, message.url, {signal: controller.signal}); }
    finally { clearTimeout(timer); }
  });
  queue = task;
  task.then(data => respond({ok: true, data}), error => respond(error.name === 'AbortError' ? {ok: false, error: 'PDF 下载超时，请重试。', code: 'PDF_TIMEOUT'} : {ok: false, error: error.message, code: error.code || 'PDF_FAILED'}));
  return true;
});

// Local OCR (PaddleOCR.js, models bundled). Its own queue, so a long recognition never holds up PDF reading.
let ocrQueue = Promise.resolve(), ocrModule = null;
const loadOCR = () => ocrModule ||= import('./lib/ocr-engine.js');
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'ocr-offscreen' || !['ocr-recognise', 'ocr-status'].includes(message.type) || sender.id !== chrome.runtime.id || sender.tab || sender.url && sender.url !== chrome.runtime.getURL('src/background.js')) return false;
  if (message.type === 'ocr-status') { loadOCR().then(ocr => ocr.modelsCached()).then(cached => respond({ok: true, data: {cached}}), error => respond({ok: false, error: error.message})); return true; }
  const task = ocrQueue.catch(() => {}).then(async () => {
    const ocr = await loadOCR();
    return ocr.recognise(message.image, message.crop, progress => chrome.runtime.sendMessage({type: 'ocr-progress', windowId: message.windowId, ...progress}).catch(() => {}));
  });
  ocrQueue = task;
  task.then(data => respond({ok: true, data}), error => respond({ok: false, error: error.message, code: error.code || 'OCR_FAILED'}));
  return true;
});
