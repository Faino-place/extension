import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrailDocument, trailOutline } from '../src/lib/trail-document.js';
import { openLibrary } from './fixtures/library.mjs';
import { projectLibrary } from '../src/lib/v2/projection.js';

// Two steps saved with real commands; the second was reached from the first.
async function sample() {
  const library = await openLibrary();
  try {
    const projectId = await library.project({ name: 'Untitled trail 10-14', question: '' });
    const first = await library.save({ projectId, target: { title: 'First <paper> & "notes"', url: 'https://example.org/a', citationLabel: 'Kim & Ji (2026)', doi: '10.1000/a(b)' }, reason: 'Citation · for the related work', conceptNames: ['exploratory search'] });
    await library.save({ projectId, parentId: first, target: { title: 'Second paper', url: 'https://example.org/b' }, quote: 'A line.\nAnother line.', reason: '', question: 'Why?', conceptNames: [] });
    return { library: await library.read(), projectId };
  } finally { library.close(); }
}

test('a project created on first save is untitled until it is named', async () => {
  const library = await openLibrary();
  try {
    const projectId = await library.project({ untitled: true, question: '' });
    assert.equal(projectLibrary(await library.read()).projects[0].untitled, true);
    await library.run('update-project', { projectId, patch: { name: 'Who initiates?', question: 'A question' } });
    const named = projectLibrary(await library.read()).projects[0];
    assert.equal(named.name, 'Who initiates?');
    assert.equal(named.question, 'A question');
    assert.equal(named.untitled, false);
  } finally { library.close(); }
});

test('the trail write-up follows reading order and names where each paper was reached from', async () => {
  const { library, projectId } = await sample();
  const outline = trailOutline(library, projectId, 'en');
  assert.deepEqual(outline.items.map(item => [item.depth, item.root]), [[0, true], [1, false]]);
  assert.match(outline.items[1].from, /Kim & Ji \(2026\)/);
  const markdown = createTrailDocument(library, { projectId, format: 'markdown', language: 'en', date: '2026-10-14' });
  assert.equal(markdown.name, 'wend-Untitled trail 10-14-2026-10-14.md');
  assert.match(markdown.content, /^# Untitled trail 10-14\n/);
  assert.match(markdown.content, /## First \\<paper\\> & "notes"/);
  assert.match(markdown.content, /### Second paper/);
  assert.match(markdown.content, /> A line\.\n> Another line\./);
  assert.match(markdown.content, /Why I came here: Not given/);
  assert.match(createTrailDocument(library, { projectId, format: 'markdown', language: 'zh' }).content, /为什么来到这里: 追引用 · 用于 the related work/);
});

test('the Word document is a well-formed package with escaped text and external links', async () => {
  const { library, projectId } = await sample();
  const docx = createTrailDocument(library, { projectId, format: 'docx', language: 'en' });
  assert.ok(docx.name.endsWith('.docx'));
  const bytes = docx.content, text = new TextDecoder().decode(bytes);
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  for (const part of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels']) assert.ok(text.includes(part), part);
  assert.ok(text.includes('First &lt;paper&gt; &amp; &quot;notes&quot;'));
  assert.ok(text.includes('Target="https://doi.org/10.1000/a(b)" TargetMode="External"'));
  assert.throws(() => createTrailDocument(library, { projectId, format: 'pdf' }));
  const empty = await openLibrary();
  try {
    const emptyId = await empty.project({ name: 'Empty', question: '' });
    const nothingSaved = await empty.read();
    assert.throws(() => createTrailDocument(nothingSaved, { projectId: emptyId, format: 'docx' }));
  } finally { empty.close(); }
});
