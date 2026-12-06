import test from 'node:test';
import assert from 'node:assert/strict';
import { REASONS, composeReason, parseReason, localizeReason } from '../src/lib/reasons.js';

test('a saved reason is re-expressed in the interface language, in both directions', () => {
  assert.equal(localizeReason('对比观点 · 对比 Kim & Ji (2026)', 'en'), 'Compare · with Kim & Ji (2026)');
  assert.equal(localizeReason('Compare · with Kim & Ji (2026)', 'zh'), '换个角度 · 对比 Kim & Ji (2026)');
  assert.equal(localizeReason('找灵感 · 用于 毕业设计', 'en'), 'Inspiration · for 毕业设计');
  assert.equal(localizeReason('Understand · about desire paths', 'zh'), '想弄懂 · 关于 desire paths');
  assert.equal(REASONS.length, 4, 'Four reasons fit on one line of the form.');
});

test('reasons saved by earlier versions still read in both languages', () => {
  assert.equal(localizeReason('追引用', 'en'), 'Citation');
  assert.equal(localizeReason('Author · by Marchionini', 'zh'), '追作者 · 作者是 Marchionini');
  assert.equal(localizeReason('理解概念 · 关于 预测编码', 'en'), 'Concept · about 预测编码');
  assert.equal(localizeReason('查证据', 'en'), 'Evidence');
  assert.deepEqual(parseReason('Citation · for the essay'), { key: '追引用', detail: 'the essay' });
});

test('each current reason round-trips through both languages', () => {
  for (const reason of REASONS) for (const language of ['zh', 'en']) {
    const text = composeReason(reason.key, 'X y', language);
    assert.deepEqual(parseReason(text), { key: reason.key, detail: 'X y' });
    assert.equal(localizeReason(localizeReason(text, 'en'), 'zh'), composeReason(reason.key, 'X y', 'zh'));
  }
});

test('free-text reasons are the reader’s own words and are never rewritten', () => {
  for (const text of ['Check the evidence', '想弄清方法部分', 'Citation needed for claim', '对比', '']) {
    assert.equal(localizeReason(text, 'en'), text); assert.equal(localizeReason(text, 'zh'), text); assert.equal(parseReason(text), null);
  }
  assert.equal(composeReason('不存在', 'x', 'en'), '');
});
