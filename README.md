# Faino browser extension

Faino keeps your train of thought while you browse. When one page leads you to the next, you can save each step: the page, the line that caught you, and why you went on. Faino draws these steps as a path that you can come back to, export and continue.

- Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/faino/hoelpknhjkefckflbmpcmhabjaklglnn).
- Learn how to use it in the [guide](https://www.faino.place/extension/guide/).
- Read the [privacy policy](https://www.faino.place/privacy).

## What it does

- Saves a page, a quote, a citation, a PDF or a video moment as a step on a path.
- Reads text in images, scanned PDFs and videos without captions (OCR). The OCR runs on your computer.
- Finds the paper behind a DOI or an arXiv link and fills in its details.
- Exports a path as RIS for Zotero, EndNote and other reference managers, or as Markdown or a Word document. It can also save a backup of the whole library.
- The interface is in English and simplified Chinese. The Chrome Web Store listing is also in traditional Chinese.

Your records stay in your browser, in IndexedDB. Faino has no account and no sync. The extension contacts another server only in the cases that the [privacy policy](https://www.faino.place/privacy) lists:

- When you send feedback, it goes to Faino's own database.
- When paper details are on, Faino looks up the paper at Crossref and DataCite. For a PDF from arXiv, it reads the abstract page on arxiv.org.
- When you save a PDF, Faino downloads it again from the site where you read it. If Chrome does not say whether the address is a PDF, Faino first sends a HEAD request to that address.

OCR sends nothing. The models are part of the extension.

## Load it from this repository

1. Get Node.js 24 and Python 3.
2. Download the large files that are not in git (the OCR models and two WebAssembly files):

   ```bash
   python3 tools/fetch-vendor-binaries.py
   ```

   The script checks each file against `tools/vendor-wasm.sha256`. One file, the readable ONNX Runtime build, has no download. Copy it from the zip in this version's GitHub release, or build it with `bash tools/ort-build/build.sh` (tested on macOS; it needs cmake, ninja and about 6 GB of free space). Without these files, everything except OCR works.
3. Open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked**, and select this folder.

The code uses no build step. Chrome runs the files in `src/` as they are.

## Run the tests

```bash
npm ci
cd tests
node --test $(ls *.test.mjs | grep -v -x -F -f <(grep -v '^#' browser-tests.txt))
npx playwright install chromium
node --test $(grep -v '^#' browser-tests.txt)
```

The first command runs the tests that need no browser. The storage tests use an in-memory IndexedDB. The second group drives a real Chromium. One PDF test is skipped in this repository because its test file is a third-party paper.

## How this repository works

Faino is developed in a private repository. Each release copies the extension from there to this repository, as one commit with a tag such as `v0.10.0`. The zip in each GitHub release is the file that went to the Chrome Web Store.

Issues and pull requests are welcome. We apply an accepted pull request in the private repository. It comes back here with the next release, and the release commit names you as a co-author. See [CONTRIBUTING.md](CONTRIBUTING.md).

The code calls the extension "Wend" in a few internal names, such as the package name. They refer to the same extension.

## Licence

The code is under the [Apache License 2.0](LICENSE). Third-party code, data and fonts keep their own licences. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists them. The licence does not give you the right to use the Faino name or logo. See [TRADEMARKS.md](TRADEMARKS.md).

To report a security problem, see [SECURITY.md](SECURITY.md).
