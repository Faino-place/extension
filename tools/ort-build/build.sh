#!/usr/bin/env bash
# Build the readable ONNX Runtime Web files in vendor/onnxruntime/ (see the README there).
# Needs: git, python3, node/npm, cmake, ninja; about 6 GB free; 20-30 minutes on an M-series Mac.
# The work folder is fixed so that the paths embedded in the build (source-file names in error messages,
# "include:" comments in the loader) are the same on every machine and hold no user name.
# Usage: bash tools/ort-build/build.sh        (writes the three files into the vendor folder)
set -euo pipefail

REPO=https://github.com/intel/onnxruntime   # microsoft/onnxruntime has returned 404 since 2026-11-17
COMMIT=b5963e82c80ee66f88fa52e32d2bc08223fd96ce  # branch rel-1.24.1 = upstream ORT 1.24.1 + 7 Intel OpenVINO commits
EMSDK=4.0.23                                  # tools/ci_build/build_args.py --emsdk_version default
WORK=/private/tmp/faino-ort
HERE=$(cd "$(dirname "$0")" && pwd)
VENDOR=$HERE/../../vendor/onnxruntime

mkdir -p "$WORK"
if [ ! -d "$WORK/src/.git" ]; then
  git clone --depth 1 --branch rel-1.24.1 "$REPO" "$WORK/src"
fi
cd "$WORK/src"
test "$(git rev-parse HEAD)" = "$COMMIT" || { echo "rel-1.24.1 moved: expected $COMMIT"; exit 1; }
git apply --check "$HERE/faino-readable.patch" 2>/dev/null && git apply "$HERE/faino-readable.patch"
git submodule update --init --depth 1 cmake/external/emsdk
(cd cmake/external/emsdk && ./emsdk install "$EMSDK" && ./emsdk activate "$EMSDK")
# shellcheck disable=SC1091
source cmake/external/emsdk/emsdk_env.sh

# Same flags as upstream .github/workflows/web.yml (wasm_Release), without Closure and name minification (patch).
python3 tools/ci_build/build.py --build_dir "$WORK/build" --config Release --parallel --skip_submodule_sync \
  --build_wasm --enable_wasm_simd --enable_wasm_threads --target onnxruntime_webassembly --skip_tests --disable_rtti \
  --enable_wasm_api_exception_catching

# ort.wasm.mjs from the same commit, not minified (bundle mode "faino" from the patch).
(cd js && npm ci --ignore-scripts) && (cd js/common && npm ci) && (cd js/web && npm ci --ignore-scripts)
(cd js/web && npx tsc -p ./script --skipLibCheck && node script/build --bundle-mode=faino)

grep -v '^//# sourceMappingURL=' js/web/dist/ort.wasm.mjs > "$VENDOR/ort.wasm.mjs"
patch "$VENDOR/ort.wasm.mjs" "$HERE/wend-local-change.patch"
cp "$WORK/build/Release/ort-wasm-simd-threaded.mjs" "$WORK/build/Release/ort-wasm-simd-threaded.wasm" "$VENDOR/"
shasum -a 256 "$VENDOR/ort-wasm-simd-threaded.wasm"
echo "Done. Compare with tools/vendor-wasm.sha256. Remove $WORK when finished."
