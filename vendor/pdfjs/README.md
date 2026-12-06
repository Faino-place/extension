Mozilla PDF.js 5.6.205, Apache-2.0.

`pdf.mjs` and `pdf.worker.mjs` are the unminified modern build (`build/pdf.mjs`, `build/pdf.worker.mjs`) from the
official `pdfjs-dist@5.6.205` package. The source-map comment is removed, and `pdf.mjs` has one local change ("Wend
change"): `PDFWorker._createCDNWrapper` is removed. It built a `blob:` script that imports a worker from another host. A
worker on another origin now throws "cross-origin worker not supported". Faino's worker is the local
`src/lib/pdf-worker.js`.
Source: https://github.com/mozilla/pdf.js/tree/v5.6.205
The full license is included in LICENSE. All parsing and workers run locally.

The extension loads `src/lib/pdf-polyfills.js` first, because the modern build calls a few built-ins that Chrome 125
does not have. The worker starts from `src/lib/pdf-worker.js` for the same reason.

`new Function` appears in three places, all expected: `pdf.mjs:508` and `pdf.worker.mjs:508` (a probe that tests if eval
is allowed) and `pdf.worker.mjs` in the PostScript function compiler. Faino sets `isEvalSupported: false`
(`src/lib/pdf-parser.js`), and the extension policy blocks eval, so none of them runs.
