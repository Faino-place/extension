import test from 'node:test';
import assert from 'node:assert/strict';
import { shortPaperTitle } from '../src/lib/titles.js';

test('uses distinctive title phrases before subtitles without inventing words', () => {
  assert.equal(shortPaperTitle('Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection'), 'Self-RAG');
  assert.equal(shortPaperTitle('Lost in the Middle: How Language Models Use Long Contexts'), 'Lost in the Middle');
  assert.equal(shortPaperTitle('T5: Exploring the Limits of Transfer Learning'), 'T5');
});

test('extracts a faithful main phrase from the actual conversational-search title', () => {
  assert.equal(shortPaperTitle('Conceptualizing agent-human interactions during the conversational search process'), 'Agent-human interactions');
  assert.equal(shortPaperTitle('Understanding user-initiated behaviors during the search process'), 'User-initiated behaviors');
});

test('removes only the narrow generic introductions, preserving acronyms and named terms', () => {
  assert.equal(shortPaperTitle('A study of retrieval-augmented generation'), 'Retrieval-augmented generation');
  assert.equal(shortPaperTitle('An empirical study of RAG failures'), 'RAG failures');
  assert.equal(shortPaperTitle('Towards robust evidence retrieval'), 'Robust evidence retrieval');
  assert.equal(shortPaperTitle('Understanding eBPF verification'), 'eBPF verification');
  assert.equal(shortPaperTitle('Understanding iPhone security'), 'iPhone security');
});

test('generic colon headings and incomplete prefixes do not produce empty or misleading labels', () => {
  assert.equal(shortPaperTitle('A Study: Evidence Retrieval in Language Models'), 'A Study: Evidence Retrieval in Language Models');
  assert.equal(shortPaperTitle('Introduction: Agent Evaluation'), 'Introduction: Agent Evaluation');
  assert.equal(shortPaperTitle('Understanding'), 'Understanding');
  assert.equal(shortPaperTitle('Towards'), 'Towards');
  assert.equal(shortPaperTitle('A study of'), 'A study of');
  assert.equal(shortPaperTitle('3: Empirical Findings'), '3: Empirical Findings');
});

test('keeps full titles when no conservative shortening applies, with no arbitrary character cutoff', () => {
  const title = 'Retrieval-Augmented Generation for Knowledge-Intensive Natural Language Processing Tasks';
  assert.equal(shortPaperTitle(title), title);
  assert.equal(shortPaperTitle('Attention Is All You Need'), 'Attention Is All You Need');
  assert.equal(shortPaperTitle('The Theory of Everything'), 'The Theory of Everything');
});

test('handles Unicode and empty inputs without adding semantic content', () => {
  assert.equal(shortPaperTitle('知识追踪：面向复杂阅读任务的方法'), '知识追踪');
  assert.equal(shortPaperTitle('  Lost   in the Middle:  A subtitle  '), 'Lost in the Middle');
  assert.equal(shortPaperTitle(''), '');
  assert.equal(shortPaperTitle(null), '');
  assert.equal(shortPaperTitle({ title: 'not text' }), '');
});
