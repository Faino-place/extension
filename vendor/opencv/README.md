# OpenCV.js 4.10.0 (local OCR image steps)

OpenCV.js is the Emscripten build of [OpenCV](https://github.com/opencv/opencv) 4.10.0, Apache-2.0 (licence alongside).
PaddleOCR.js uses it in the sandboxed OCR page (`ocr-sandbox.html`) for image processing. It runs locally; images never
leave the device.

The upstream file is a single script with the WebAssembly embedded as one base64 string. Faino ships it in two readable
parts instead:

| File | Content |
|---|---|
| `opencv_js.wasm` | The embedded WebAssembly, decoded byte for byte |
| `opencv.js` | The upstream script, formatted with Prettier 3.3.3 (`--print-width 120`). Two lines change: `wasmBinaryFile` names `opencv_js.wasm`, and the module arguments come from `globalThis.opencvModuleArguments` |

`src/ocr-sandbox.js` sets `opencvModuleArguments.wasmBinary` to the bytes of `opencv_js.wasm` (sent by the offscreen page,
because the sandbox cannot fetch extension files) and then loads `opencv.js`.

OpenCV.js creates small helper functions at run time with `new Function` (Emscripten embind). That is why it runs only in
the sandboxed page, whose policy allows it; extension pages do not.
