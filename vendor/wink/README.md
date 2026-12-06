# winkNLP (part-of-speech tagging)

`wink-pos.mjs` is an ES module build of [wink-nlp](https://github.com/winkjs/wink-nlp) 2.4.0 with
[wink-eng-lite-web-model](https://github.com/winkjs/wink-eng-lite-web-model) 1.8.1, both MIT licensed (licences alongside).
It runs locally in the side panel; no text leaves the browser and nothing is downloaded at run time.

Research Trail uses it only to find phrase boundaries in an English citation sentence (`src/lib/concepts.js`).
Ranking, filtering and the two-keyword limit remain the extension's own rules.

| File | Content |
|---|---|
| `wink-pos.mjs` | Library and model code, not minified, formatted with Prettier 3.3.3 (`--print-width 120`) |
| `models/*.json` | The model's data files from `wink-eng-lite-web-model/dist/languages/cur/models/`, unmodified |
| `wink-model-data.mjs` | Loads the JSON files; `wink-pos.mjs` imports it first |
| `build/` | The entry and build script below. In the source repository only; not in the package |

Rebuild:

```
bun add wink-nlp@2.4.0 wink-eng-lite-web-model@1.8.1 prettier@3.3.3
cp build/entry.mjs build/build.mjs .
bun build.mjs
prettier --no-config --print-width 120 --parser babel out/entry.js > wink-pos.mjs
cp node_modules/wink-eng-lite-web-model/dist/languages/cur/models/*.json models/
```
