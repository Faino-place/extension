// Keyword rules that use the bundled word data: jieba (Chinese parts of speech and IDF, with OpenCC for
// traditional characters) and FrequencyWords (how common an English word is).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { suggestConcepts, setChineseLexicon, setEnglishFrequency } from '../src/lib/concepts.js';

setChineseLexicon(JSON.parse(readFileSync(new URL('../data/zh-lexicon.json', import.meta.url), 'utf8')));
setEnglishFrequency(readFileSync(new URL('../data/en-common.txt', import.meta.url), 'utf8'));
const names = (quote, extra = {}) => suggestConcepts({ quote, context: { body: 'x '.repeat(300), links: [], emphasis: [], headings: [] }, ...extra }).map(item => item.name);

test('everyday words, judgements and shell nouns are not offered as topics', () => {
  const found = names('This feels a lot like my shot-scraper javascript tool, and it offers a useful perspective on the same thing today.');
  assert.ok(found.includes('shot-scraper') || found.some(name => name.startsWith('shot-scraper')));
  for (const unwanted of ['lot', 'useful perspective', 'perspective', 'thing', 'same thing', 'today']) assert.ok(!found.includes(unwanted), unwanted);
});

test('specific terms stay, and a classifying adjective keeps its noun', () => {
  const found = names('Thinkers in the Global South worried that there was not enough economic growth in postcolonial countries.');
  for (const wanted of ['Global South', 'economic growth', 'postcolonial countries']) assert.ok(found.includes(wanted), wanted);
});

test('a dangling possessive names its owner and an -ing word before a name is dropped', () => {
  const found = names('Gödel’s results were a step toward proving Khot’s conjectures.');
  assert.ok(found.includes('Gödel')); assert.ok(!found.some(name => /proving|’s$/.test(name)));
});

test('jieba parts of speech split clauses at verbs and keep nouns made from verbs', () => {
  assert.deepEqual(names('光合作用是植物和某些细菌利用光能制造有机物的过程。').filter(name => /细菌|光能/.test(name)).sort(), ['光能', '细菌'].sort());
  const found = names('上周，Deno 宣布被 Cloudflare 收购，未来一年将只发布错误修复和安全更新。');
  for (const wanted of ['错误修复', '安全更新']) assert.ok(found.includes(wanted), wanted);
});

test('traditional characters are read through OpenCC, and ordinals and stray characters are not terms', () => {
  const found = names('拆卸武器時，首先把套筒在槍的後方鎖緊，接著把其彈匣釋放下來。');
  assert.ok(found.includes('套筒')); assert.ok(!found.includes('接著'));
  const island = names('古巴岛全岛面积为105,006平方公里，是加勒比海中最大的岛屿，世界第17大岛。');
  assert.ok(!island.some(name => /^第|世界第/.test(name)));
});
