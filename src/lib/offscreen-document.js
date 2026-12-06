// The one offscreen document, and the one adapter that creates it. PDF.js runs there in a worker (WORKERS) and local
// OCR in a sandboxed iframe (IFRAME_SCRIPTING, see ocr-engine.js). Nothing it reads leaves the device. Faino does not
// close it: Chrome keeps it while the background worker runs.
export const OFFSCREEN_DOCUMENT = Object.freeze({
  url: 'offscreen.html',
  reasons: ['WORKERS', 'IFRAME_SCRIPTING'],
  justification: 'Parse PDFs with the bundled PDF.js worker and read on-screen text with the bundled OCR in a sandboxed frame, locally; no page content is uploaded.',
});
// What a caller is told when the document gives no answer.
const NO_ANSWER = {'pdf-offscreen': 'PDF 解析未完成，请重试。', 'ocr-offscreen': 'OCR failed.'};

/** request(message) creates the document if needed, sends it one message and returns the answer's data. A refusal
 * throws an Error with the document's code (PDF_NOT_READY, PDF_TIMEOUT, OCR_FAILED, ...). */
export function createOffscreenDocument(api) {
  let creating = null;
  const exists = async () => (await api.runtime.getContexts({contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [api.runtime.getURL(OFFSCREEN_DOCUMENT.url)]})).length > 0;
  async function ensure() {
    if (await exists()) return;
    // Chrome allows one offscreen document: a creation that lost the race to another one is not a failure.
    creating ||= api.offscreen.createDocument({...OFFSCREEN_DOCUMENT, reasons: [...OFFSCREEN_DOCUMENT.reasons]})
      .catch(async error => { if (!await exists()) throw error; })
      .finally(() => { creating = null; });
    await creating;
  }
  async function request(message) {
    await ensure();
    const answer = await api.runtime.sendMessage(message);
    if (!answer?.ok) throw Object.assign(new Error(answer?.error || NO_ANSWER[message.target] || 'The offscreen document did not answer.'), {code: answer?.code || 'OFFSCREEN_FAILED'});
    return answer.data;
  }
  return {request};
}
