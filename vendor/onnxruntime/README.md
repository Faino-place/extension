# ONNX Runtime Web 1.24.1, readable build (local OCR inference)

Built from source, MIT licensed (licence alongside). It runs the two OCR models in the sandboxed OCR page, on the CPU
(WebAssembly, one thread). Nothing is sent over the network, and nothing is loaded from another host.

## Source

| Item | Value |
|---|---|
| Repository | `https://github.com/intel/onnxruntime`, branch `rel-1.24.1` |
| Commit | `b5963e82c80ee66f88fa52e32d2bc08223fd96ce` |
| Upstream base | ORT 1.24.1 release commit `470ae16` ("Patch pools to use older agent version on ARM64", 2026-02-03). The 7 Intel commits after it change only `docs/python/ReadMeOV.rst`, `setup.py` and one warning pragma in `include/onnxruntime/core/framework/int2.h`. The web and wasm code is upstream |
| Why this fork | `github.com/microsoft/onnxruntime` has returned 404 since 2026-11-17 |
| Emscripten | emsdk 4.0.23 (the version the branch pins) |

Build script: `tools/ort-build/build.sh`. It applies `tools/ort-build/faino-readable.patch` to the source and
`tools/ort-build/wend-local-change.patch` to `ort.wasm.mjs`. It builds in the fixed folder `/private/tmp/faino-ort`.
The build compiles source paths into the loader and the wasm. A fixed folder keeps these paths the same on every
machine and free of user names. The packager check `check_local_paths` fails the build if a shipped file contains a
home folder path.

| File | How it is made |
|---|---|
| `ort-wasm-simd-threaded.wasm` | `tools/ci_build/build.py` with the upstream release flags (`--config Release --build_wasm --enable_wasm_simd --enable_wasm_threads --target onnxruntime_webassembly --disable_rtti --enable_wasm_api_exception_catching`). Over 5 MB, so out of git; pinned in `tools/vendor-wasm.sha256` |
| `ort-wasm-simd-threaded.mjs` | The Emscripten loader from the same link step, unchanged |
| `ort.wasm.mjs` | `js/web/script/build.ts` from the same commit, the `ort.wasm.mjs` task only (not minified). Source-map comment removed; one local change (below) |

In the wasm build, the patch changes the link step only. It removes `--closure 1` and adds `--minify 0` and `-lexports.js`. The loader
keeps its readable names, whitespace and comments. The wasm keeps readable import and export names (for example
`OrtInit`, `env.__cxa_throw`). The wasm code is still optimised at `-O3`.

`vendor/paddleocr/index.mjs` imports `ort.wasm.mjs`, which imports the loader from the same folder.
`src/ocr-sandbox.js` passes the bytes of the `.wasm` file as `wasmBinary`, so ONNX Runtime does not fetch it.

## Local change ("Wend change" in the code)

- `importWasmModule` refuses a loader URL that is not a `chrome-extension:` URL or on the page's own origin. Faino never
  sets `wasmPaths`, so the loader always comes from this folder. The guard keeps it that way if a later change sets
  `wasmPaths`.
