// Local OCR, offscreen side. PaddleOCR.js (PP-OCRv5 mobile, Apache-2.0) runs in a sandboxed frame (ocr-sandbox.html),
// because OpenCV.js builds functions at run time, which extension pages may not. This side reads the bundled model files
// (vendor/paddleocr/models/), checks each against its pinned SHA-256 and hands the sandbox the image, the model bytes and
// the bundled WebAssembly. Nothing is downloaded; images and text never leave the device.
export const OCR_MODEL_ID = 'PP-OCRv5_mobile';
// Same files and hashes as tools/vendor-binaries.sha256 (the packager checks that the two lists agree).
export const OCR_MODELS = {
  det: { path: 'vendor/paddleocr/models/PP-OCRv5_mobile_det_onnx_infer.tar', sha256: '781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30' },
  rec: { path: 'vendor/paddleocr/models/PP-OCRv5_mobile_rec_onnx_infer.tar', sha256: 'f7e792bc836f36e7ef895ad47c426d75b0b75b1650caa6d63fe9418441ffba8c' },
};

const hex = buffer => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');

/** Bytes of one bundled model file, refused if its SHA-256 is not the pinned one. */
export async function modelBytes(name, read = path => fetch(chrome.runtime.getURL(path)).then(response => response.arrayBuffer())) {
  const { path, sha256 } = OCR_MODELS[name];
  const bytes = await read(path);
  const actual = hex(await crypto.subtle.digest('SHA-256', bytes));
  if (actual !== sha256) throw Object.assign(new Error(`OCR model ${name} failed its integrity check.`), { code: 'MODEL_INTEGRITY_FAILED' });
  return bytes;
}

/** The models ship with the extension, so they are always available. Kept for the 'ocr-status' message. */
export async function modelsCached() { return true; }

let frame = null, ready = null, sent = false, nextId = 0;
const waiting = new Map();
function sandbox() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('ocr-sandbox.html'); frame.hidden = true;
    const timer = setTimeout(() => reject(new Error('The OCR sandbox did not start.')), 30000);
    addEventListener('message', event => {
      if (event.source !== frame.contentWindow) return;
      if (event.data?.type === 'ocr-sandbox-ready') { clearTimeout(timer); resolve(frame.contentWindow); return; }
      const request = waiting.get(event.data?.id);
      if (!request) return;
      waiting.delete(event.data.id);
      if (event.data.ok) request.resolve(event.data.data); else request.reject(new Error(event.data.error));
    });
    document.body.append(frame);
  }).catch(error => { ready = null; frame?.remove(); throw error; });
  return ready;
}

/** Recognise text in part of a PNG screenshot (crop in screenshot pixels; missing means all of it). */
export async function recognise(dataURL, crop) {
  const target = await sandbox();
  const image = await (await fetch(dataURL)).arrayBuffer();
  // Models and WebAssembly are sent once; the sandbox keeps the engine after that.
  const extra = sent ? {} : {
    models: { det: await modelBytes('det'), rec: await modelBytes('rec') },
    wasm: await (await fetch(chrome.runtime.getURL('vendor/onnxruntime/ort-wasm-simd-threaded.wasm'))).arrayBuffer(),
    opencvWasm: await (await fetch(chrome.runtime.getURL('vendor/opencv/opencv_js.wasm'))).arrayBuffer(),
  };
  const id = ++nextId;
  const result = await new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    target.postMessage({ id, type: 'recognise', image, crop, ...extra }, '*');
  });
  sent = true;
  return { ...result, png: `data:image/png;base64,${base64(result.png)}`, modelId: OCR_MODEL_ID };
}

function base64(buffer) {
  const bytes = new Uint8Array(buffer); let text = '';
  for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(text);
}
