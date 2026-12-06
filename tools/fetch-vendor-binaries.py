"""Fetch the large vendor binaries that stay out of git, then check each against tools/vendor-wasm.sha256.

Run from anywhere: python3 tools/fetch-vendor-binaries.py
Files that are already present with the pinned SHA-256 are left alone. A file whose hash does not match is an error.
The extension never downloads these at run time; they ship inside the package (tools/package-release.py checks them).
"""
from pathlib import Path
import base64
import hashlib
import re
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
PINS = ROOT / 'tools/vendor-wasm.sha256'
MODELS = 'https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/'
OPENCV = 'https://docs.opencv.org/4.10.0/opencv.js'


def download(url):
    print(f'downloading {url}')
    with urllib.request.urlopen(url, timeout=1800) as response:
        return response.read()


def ort_wasm():
    # The readable ONNX Runtime build has no public download; it is built from source (vendor/onnxruntime/README.md).
    # Return nothing, so the other files are still fetched; main() then reports this one as missing.
    print('vendor/onnxruntime/ort-wasm-simd-threaded.wasm has no download: run bash tools/ort-build/build.sh')
    return None


def opencv_wasm():
    # The upstream opencv.js embeds its WebAssembly as one base64 data URL; vendor/opencv/README.md explains the split.
    text = download(OPENCV).decode()
    return base64.b64decode(re.search(r'data:application/octet-stream;base64,([A-Za-z0-9+/=]+)', text).group(1))


SOURCES = {
    'vendor/onnxruntime/ort-wasm-simd-threaded.wasm': ort_wasm,
    'vendor/opencv/opencv_js.wasm': opencv_wasm,
    'vendor/paddleocr/models/PP-OCRv5_mobile_det_onnx_infer.tar': lambda: download(MODELS + 'PP-OCRv5_mobile_det_onnx_infer.tar'),
    'vendor/paddleocr/models/PP-OCRv5_mobile_rec_onnx_infer.tar': lambda: download(MODELS + 'PP-OCRv5_mobile_rec_onnx_infer.tar'),
}


def pins():
    return {path: digest for digest, path in (line.split() for line in PINS.read_text().splitlines() if line.strip())}


def main():
    failed = False
    for path, digest in pins().items():
        target = ROOT / path
        if not target.is_file():
            data = SOURCES[path]()
            target.parent.mkdir(parents=True, exist_ok=True)
            if data is not None and hashlib.sha256(data).hexdigest() == digest:
                target.write_bytes(data)
        actual = hashlib.sha256(target.read_bytes()).hexdigest() if target.is_file() else 'missing'
        print(f'{path}: {"OK" if actual == digest else "FAILED (" + actual + ")"}')
        failed |= actual != digest
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
