// PaddleOCR.js (PP-OCRv5 mobile) inside the sandboxed page. Receives {id, type:'recognise', image, crop, models, wasm,
// opencvWasm} from the offscreen page and answers {id, ok, data|error}. Nothing here can reach the network or extension
// storage, so the OpenCV WebAssembly comes in the message too.

let engine = null, opencv = null;

/** Loads vendor/opencv/opencv.js with the given WebAssembly and waits until globalThis.cv is ready. */
function loadOpenCV(wasmBinary) {
  return new Promise((resolve, reject) => {
    globalThis.opencvModuleArguments = { wasmBinary, onRuntimeInitialized: resolve };
    const script = document.createElement('script');
    script.src = 'vendor/opencv/opencv.js'; // relative to ocr-sandbox.html
    script.onerror = () => reject(new Error('OpenCV.js could not be loaded.'));
    document.head.append(script);
  });
}

async function ensure(models, wasm, opencvWasm) {
  if (engine) return engine;
  // A failed engine start may be retried; OpenCV itself is loaded only once.
  await (opencv ||= loadOpenCV(opencvWasm).catch(error => { opencv = null; throw error; }));
  // PaddleOCR reads globalThis.cv when it is imported, so it is imported only after OpenCV is ready.
  const { PaddleOCR } = await import('../vendor/paddleocr/index.mjs');
  const det = URL.createObjectURL(new Blob([models.det])), rec = URL.createObjectURL(new Blob([models.rec]));
  try {
    engine = await PaddleOCR.create({
      textDetectionModelName: 'PP-OCRv5_mobile_det', textDetectionModelAsset: { url: det },
      textRecognitionModelName: 'PP-OCRv5_mobile_rec', textRecognitionModelAsset: { url: rec },
      ortOptions: { backend: 'wasm', wasmBinary: wasm, numThreads: 1 },
    });
    return engine;
  } finally { URL.revokeObjectURL(det); URL.revokeObjectURL(rec); }
}

async function recognise({ image, crop, models, wasm, opencvWasm }) {
  const ocr = await ensure(models, wasm, opencvWasm);
  const bitmap = await createImageBitmap(new Blob([image], { type: 'image/png' }));
  const area = crop ? { x: Math.max(0, Math.round(crop.x)), y: Math.max(0, Math.round(crop.y)), width: Math.round(crop.width), height: Math.round(crop.height) } : { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
  area.width = Math.max(1, Math.min(area.width, bitmap.width - area.x)); area.height = Math.max(1, Math.min(area.height, bitmap.height - area.y));
  const canvas = new OffscreenCanvas(area.width, area.height);
  canvas.getContext('2d').drawImage(bitmap, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height);
  const png = await canvas.convertToBlob({ type: 'image/png' });
  const started = performance.now();
  const [result] = await ocr.predict(png);
  const lines = (result?.items || []).filter(item => item.text?.trim()).map(item => {
    const xs = item.poly.map(point => point[0]), ys = item.poly.map(point => point[1]);
    const x = Math.max(0, Math.min(...xs)) / area.width, y = Math.max(0, Math.min(...ys)) / area.height;
    return { text: item.text.trim(), score: item.score, region: { x, y, width: Math.max(1e-6, Math.min(1 - x, (Math.max(...xs) - Math.min(...xs)) / area.width)), height: Math.max(1e-6, Math.min(1 - y, (Math.max(...ys) - Math.min(...ys)) / area.height)) } };
  }).sort((a, b) => Math.abs(a.region.y - b.region.y) > 0.01 ? a.region.y - b.region.y : a.region.x - b.region.x);
  return { lines, text: lines.map(line => line.text).join('\n'), crop: area, size: { width: bitmap.width, height: bitmap.height }, png: await png.arrayBuffer(), ms: Math.round(performance.now() - started) };
}

addEventListener('message', event => {
  if (event.source !== parent || event.data?.type !== 'recognise') return;
  const { id } = event.data;
  recognise(event.data).then(data => parent.postMessage({ id, ok: true, data }, '*', [data.png]), error => parent.postMessage({ id, ok: false, error: String(error?.message || error) }, '*'));
});
parent.postMessage({ type: 'ocr-sandbox-ready' }, '*');
