# compromise (second part-of-speech opinion)

`compromise-two.mjs` is a single-file ES module build of [compromise](https://github.com/spencermountain/compromise) 14.18.0
(`compromise/two`, the tagger without the phrase-level layer), MIT licensed (licence alongside). It runs locally in the
side panel; no text leaves the browser and nothing is downloaded at run time.

Research Trail uses only its word tags, as a second opinion beside winkNLP (`src/lib/concepts.js`): a word is treated as a
verb, and ends a phrase, only when both taggers say so. Its own noun-phrase grouping is not used.

Rebuild:

```
bun add compromise@14.18.0
# entry.mjs
#   import nlp from 'compromise/two'; export { nlp as compromise };
bun build entry.mjs --target=browser --format=esm --outfile=compromise-two.mjs
```
