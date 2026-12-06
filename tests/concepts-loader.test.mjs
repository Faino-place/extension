// The keyword suggestions load once, on first use, together with their word lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadConcepts } from '../src/lib/concepts-loader.js';
import { normalizeConceptName } from '../src/lib/concept-name.js';
import * as direct from '../src/lib/concepts.js';

test('loadConcepts loads the suggestions and both word lists once, and the name rule stays the same', async () => {
  const fetched = [];
  const original = globalThis.fetch;
  globalThis.fetch = async url => { fetched.push(url); const text = await readFile(new URL(`../${url}`, import.meta.url), 'utf8'); return { json: async () => JSON.parse(text), text: async () => text }; };
  try {
    const [first, second] = await Promise.all([loadConcepts(path => path), loadConcepts(path => path)]);
    assert.equal(first, second);
    assert.equal(first.suggestConcepts, direct.suggestConcepts);
    assert.deepEqual(fetched.sort(), ['data/en-common.txt', 'data/zh-lexicon.json']);
    // The Chinese lexicon is in use: jieba parts of speech keep the nouns of this sentence.
    const names = first.suggestConcepts({ quote: '光合作用是植物和某些细菌利用光能制造有机物的过程。', context: { body: 'x '.repeat(300), links: [], emphasis: [], headings: [] } }).map(item => item.name);
    assert.ok(names.includes('细菌') && names.includes('光能'), names.join(', '));
    assert.equal(direct.normalizeConceptName, normalizeConceptName);
  } finally { globalThis.fetch = original; }
});
