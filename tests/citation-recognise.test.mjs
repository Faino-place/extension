import test from 'node:test';
import assert from 'node:assert/strict';
import {recogniseCitation} from '../src/lib/citation-recognise.js';

const label = input => recogniseCitation(typeof input === 'string' ? {text: input} : input)?.label ?? null;

test('numbered citations as readers actually select them', () => {
  assert.equal(label('[12]'), '[12]');
  assert.equal(label('[12],'), '[12]');
  assert.equal(label('[1,'), '[1]');
  assert.equal(label('(12)'), '[12]');
  assert.equal(label('[2–5]'), '[2–5]');
  assert.equal(label('[1, 3, 5]'), '[1, 3, 5]');
  assert.equal(label('¹²'), '[12]');
  // Dragging over "1" in "[1, 2]" leaves the brackets outside the selection; the page context shows them.
  assert.equal(label({text: '1', before: 'patient-centred care [', after: ', 2]. PROs ensure'}), '[1]');
  // A linked superscript number with no brackets at all (Nature, PNAS).
  assert.equal(label({text: '3', links: ['3']}), '[3]');
  assert.equal(label({text: '[1,', links: ['1']}), '[1]');
});

test('numbers that are not citations stay unrecognised', () => {
  for (const text of ['12', '2020', '(2020)', '45 participants', 'memory', 'In 2020 the study found', 'Since 1998, rates rose', 'March 2021', 'Table 2']) assert.equal(label(text), null, text);
  assert.equal(label({text: '2020', before: 'published in (', after: ') by'}), null);
});

test('author–year citations, whole or partly selected', () => {
  assert.equal(label('Smith et al., 2020'), 'Smith et al., 2020');
  assert.equal(label('(Smith et al., 2020)'), 'Smith et al., 2020');
  assert.equal(label('Vaswani et al. (2017)'), 'Vaswani et al., 2017');
  assert.equal(label('Foster & Ford, 2003'), 'Foster & Ford, 2003');
  assert.equal(label('van der Berg 2019'), 'Berg, 2019', 'a lower-case particle is left out; the family name still matches');
  assert.equal(label('Van der Berg 2019'), 'Van der Berg, 2019');
  assert.equal(label('(Smith 2020; Jones and Lee 2019)'), 'Smith, 2020 +1');
  assert.equal(recogniseCitation({text: '(Smith 2020; Jones and Lee 2019)'}).query, 'Smith, 2020; Jones and Lee, 2019');
  assert.equal(label('张三，2020'), '张三，2020');
  // Only the author selected; the year follows on the page.
  assert.equal(label({text: 'Smith et al.', after: ', 2020) showed that'}), 'Smith et al., 2020');
  assert.equal(label({text: 'Smith', links: ['Smith et al., 2020']}), 'Smith et al., 2020');
  assert.equal(label({text: 'Smith', after: ' argued that'}), null);
  assert.equal(label('Smith'), null);
});

test('queries feed the reference matcher in the form it understands', () => {
  assert.equal(recogniseCitation({text: '(1)'}).query, '[1]');
  assert.equal(recogniseCitation({text: 'Foster & Ford, 2003'}).query, 'Foster & Ford, 2003');
  assert.equal(recogniseCitation({text: 'x'.repeat(500)}), null);
});
