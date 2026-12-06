# Third-party notices

The Faino extension includes the components below. Each one keeps its own licence. The full licence text is in the folder named in the table. The README in each `vendor/` folder gives the exact source and any local changes.

## Code

| Folder | Component | Version | Licence |
|---|---|---|---|
| `vendor/compromise/` | [compromise](https://github.com/spencermountain/compromise) (`compromise/two`) | 14.18.0 | MIT |
| `vendor/floating-ui/` | [Floating UI core](https://github.com/floating-ui/floating-ui) | 1.6.9 | MIT |
| `vendor/onnxruntime/` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime), readable build from the `rel-1.24.1` branch of [intel/onnxruntime](https://github.com/intel/onnxruntime) | 1.24.1 | MIT |
| `vendor/opencv/` | [OpenCV.js](https://github.com/opencv/opencv) | 4.10.0 | Apache-2.0 |
| `vendor/paddleocr/` | [PaddleOCR.js](https://www.npmjs.com/package/@paddleocr/paddleocr-js) | 0.4.2 | Apache-2.0 |
| `vendor/paddleocr/deps/` | [js-yaml](https://github.com/nodeca/js-yaml) | 4.1.0 | MIT |
| `vendor/paddleocr/deps/` | [clipper-lib](https://www.npmjs.com/package/clipper-lib) | 6.4.2 | Boost Software License 1.0 |
| `vendor/pdfjs/` | [PDF.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | 5.6.205 | Apache-2.0 |
| `vendor/pdfjs/cmaps/` | Character maps (CMaps) by Adobe, shipped with PDF.js | 5.6.205 | BSD-style (`vendor/pdfjs/cmaps/LICENSE`) |
| `vendor/pdfjs/standard_fonts/` | Standard fonts shipped with PDF.js: the Foxit fonts from PDFium, and Liberation Sans | 5.6.205 | BSD-style (`LICENSE_FOXIT`) and SIL Open Font License 1.1 (`LICENSE_LIBERATION`) |
| `vendor/wink/` | [wink-nlp](https://github.com/winkjs/wink-nlp) and [wink-eng-lite-web-model](https://github.com/winkjs/wink-eng-lite-web-model) | 2.4.0 and 1.8.1 | MIT |
| `vendor/wordnet/` | Word lists derived from [WordNet 3.0](https://wordnet.princeton.edu/), in `src/lib/ing-lexicon.js` | 3.0 | WordNet 3.0 licence |

The ONNX Runtime WebAssembly file is built from source code that includes other open-source libraries. ONNX Runtime lists them, with their licences, in its [ThirdPartyNotices.txt](https://github.com/microsoft/onnxruntime/blob/main/ThirdPartyNotices.txt).

## Models

| Folder | Component | Licence |
|---|---|---|
| `vendor/paddleocr/models/` | PP-OCRv5 mobile text detection and recognition models (ONNX), from [PaddleX](https://github.com/PaddlePaddle/PaddleX). Not in git; see the README | Apache-2.0 |

## Data

| Folder | Component | Licence |
|---|---|---|
| `data/` | `en-common.txt`: the 5,000 most frequent English words from [FrequencyWords](https://github.com/hermitdave/FrequencyWords) | CC BY-SA 4.0 (`data/LICENSE-frequencywords.txt`). This licence applies to `en-common.txt` only |
| `data/` | `zh-lexicon.json`: built from [jieba](https://github.com/fxsjy/jieba) and [OpenCC](https://github.com/BYVoid/OpenCC) | MIT (`data/LICENSE-jieba`) and Apache-2.0 (`data/LICENSE-opencc`) |

## Fonts

| Folder | Font | Licence |
|---|---|---|
| `fonts/` | [Fraunces](https://github.com/undercasetype/Fraunces) | SIL Open Font License 1.1 |
| `fonts/` | [Newsreader](https://github.com/productiontype/Newsreader) | SIL Open Font License 1.1 |
| `fonts/` | [Source Sans 3](https://github.com/adobe-fonts/source-sans) | SIL Open Font License 1.1 |

## Images

| Folder | Images | Licence |
|---|---|---|
| `welcome/` | Insect engravings and old maps on the welcome page | Public domain |
