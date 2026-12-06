// Wend runs PaddleOCR.js on the main thread of a sandboxed page (ocr-sandbox.html), where vendor/opencv/opencv.js is
// loaded first as a classic script and sets globalThis.cv. Anywhere else, using OpenCV fails with a clear message.
export default globalThis.cv ?? { get Mat() { throw new Error('OpenCV.js is loaded only in the OCR sandbox page.'); } };
