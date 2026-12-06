# PaddleOCR.js 0.4.2 (local OCR pipeline)

`index.mjs` is `dist/index.mjs` from the official npm package `@paddleocr/paddleocr-js@0.4.2`, Apache-2.0 (licence
alongside). It runs in the sandboxed OCR page (`ocr-sandbox.html`) with ONNX Runtime Web (`vendor/onnxruntime/`) and
OpenCV.js (`vendor/opencv/`). Recognition runs on the device. Nothing is downloaded at run time: the models ship in
`models/`.

| File | Source | npm tarball SHA-256 |
|---|---|---|
| `index.mjs` | `@paddleocr/paddleocr-js@0.4.2`, `dist/index.mjs`, not minified; local changes below | `3b9ae2ce7214b17cb5a4c5dfd3b6c168a51c0ed442642126e71016ea9be9d114` |
| `deps/js-yaml.mjs` | `js-yaml@4.1.0`, `dist/js-yaml.mjs`, unmodified (MIT, `deps/LICENSE-js-yaml`) | `0dae332559cf22b21c26ea70e732afd8303ff99412f9c3d9d209faa8882cf2ca` |
| `deps/clipper.mjs` | `clipper-lib@6.4.2`, `clipper.js`, wrapped as an ES module (two lines added at the top, one export at the end; Boost licence, `deps/LICENSE-clipper-boost.txt`) | `634d7d7627939bbe63405f8876c43ba4009b1fec7ef8de153b0bed28e42466ec` |
| `deps/opencv-global.mjs` | Faino's own three-line adapter: exports `globalThis.cv`, which `ocr-sandbox.js` loads first | - |
| `models/PP-OCRv5_mobile_det_onnx_infer.tar` | PP-OCRv5 mobile text detection, ONNX, from PaddleX official model hosting (`paddle3.0.0/PP-OCRv5_mobile_det_onnx_infer.tar`), unmodified. Holds `inference.onnx` and `inference.yml` | file SHA-256 `781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30` |
| `models/PP-OCRv5_mobile_rec_onnx_infer.tar` | PP-OCRv5 mobile text recognition, same source, unmodified | file SHA-256 `f7e792bc836f36e7ef895ad47c426d75b0b75b1650caa6d63fe9418441ffba8c` |

The two model files are over the 5 MB git limit. They stay out of git, are pinned in `tools/vendor-wasm.sha256` and are
fetched with `python3 tools/fetch-vendor-binaries.py`. `src/lib/ocr-engine.js` checks each file against the same SHA-256
before it gives the bytes to the sandbox, and refuses a file that does not match.

## Local changes ("Wend change" in the code)

1. Package imports point at the bundled copies: `js-yaml` → `./deps/js-yaml.mjs`, `clipper-lib` → `./deps/clipper.mjs`,
   `@techstark/opencv-js` → `./deps/opencv-global.mjs`, `import("onnxruntime-web")` →
   `import("../onnxruntime/ort.wasm.mjs")`.
2. `applyOrtEnvironmentOptions` passes `ortOptions.wasmBinary` to ONNX Runtime (`env.wasm.wasmBinary`).
   `normalizeOrtOptions` keeps `wasmBinary`, so the bytes really arrive. The sandbox has no network access, so ONNX
   Runtime gets its WebAssembly from the message and does not fetch it.
3. Worker mode is removed. Deleted: `WorkerTransportClient`, `WorkerBackedPaddleOCR`, `createDefaultWorker` (which
   pointed at `./assets/worker-entry-C9UNuyOJ.js`, a file that is not in the npm build used here),
   `createWorkerBackedPaddleOCR`, `sourceToWorkerPayload` and `sourceToClonedImageBitmap`. These held the only two
   `cdn.jsdelivr.net` addresses (a fallback for the ONNX Runtime files). `PaddleOCR.create({worker})` now throws
   "worker mode is not bundled".
4. The six default model addresses (`paddle-model-ecology.bj.bcebos.com`) in `DEFAULT_MODEL_ASSETS` are `null`. A model
   selected by name only, without a file, throws an error instead of downloading.
5. The `//# sourceMappingURL=index.mjs.map` comment is removed (the map is not shipped).

No other line differs from the npm file. To check: `npm pack @paddleocr/paddleocr-js@0.4.2`, then diff `dist/index.mjs`
with this file.
