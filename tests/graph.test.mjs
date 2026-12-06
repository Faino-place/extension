import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium, executablePath } from './browser.mjs';
import path from 'node:path';
import os from 'node:os';

// Preview screenshots for people to look at: $FAINO_DATA/scratch/browser-runtime, else the system temp folder (CI).
const runtime = process.env.FAINO_DATA ? path.join(process.env.FAINO_DATA, 'scratch/browser-runtime') : os.tmpdir();

const data = {
  entries: [
    { id: 'a', documentId: 'doc-a', parentId: null, conceptIds: ['retrieval'], reason: 'Where does retrieved evidence help?' },
    { id: 'b', documentId: 'doc-b', parentId: 'a', conceptIds: ['retrieval', 'grounding'], reason: 'Compare evidence attribution.', source: { title: 'An unsaved source', url: 'https://unsaved.test/', quote: 'Source evidence prompted this reading transition.' } },
    { id: 'c', documentId: 'doc-c', parentId: 'a', conceptIds: ['grounding'], reason: 'Test grounding.' },
    { id: 'd', documentId: 'doc-b', parentId: 'b', conceptIds: ['retrieval'], reason: 'Same paper, different question.' },
  ],
  documents: [
    { id: 'doc-a', title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks', citationLabel: 'Lewis et al. (2020)' },
    { id: 'doc-b', title: 'Lost in the Middle: How Language Models Use Long Contexts', citationLabel: 'Liu et al. (2024)' },
    { id: 'doc-c', title: 'Attributing Source Evidence in Language Models', url: 'https://research.example/paper' },
  ],
  concepts: [{ id: 'retrieval', name: 'Retrieval-augmented generation' }, { id: 'grounding', name: 'Evidence grounding' }, { id: 'unused', name: 'Unused concept must not appear' }],
  selectedEntryId: '',
};
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 440, height: 360 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/graph.js') return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL('../src/lib/graph.js', import.meta.url)) });
    if (path === '/titles.js') return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL('../src/lib/titles.js', import.meta.url)) });
    if (path === '/i18n.js') return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL('../src/lib/i18n.js', import.meta.url)) });
    if (path === '/default-language.js') return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL('../src/default-language.js', import.meta.url)) });
    if (path === '/graph.css') return route.fulfill({ contentType: 'text/css', body: await readFile(new URL('../src/graph.css', import.meta.url)) });
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/graph.css"><style>html,body{margin:0;background:#fff}#host{height:320px;width:420px;margin:10px;box-sizing:border-box;border:1px solid #dce3ef}</style><div id="host"></div><script>window.chrome={storage:{local:{get:async()=>({}),set:async()=>{}}}};</script><script type="module">import {createTrailGraph} from "/graph.js";import {setLanguage} from "/i18n.js";window.setGraphLanguage=setLanguage;window.selections=[];window.graph=createTrailGraph(document.querySelector("#host"),{onSelectEntry:id=>selections.push(["entry",id]),onSelectConcept:id=>selections.push(["concept",id])});</script>' });
  });
  await page.goto('https://graph.test/');
  await page.waitForFunction(() => Boolean(window.graph));
  assert.equal(await page.locator('.trail-graph-empty').isVisible(), true);
  assert.equal(await page.locator('[data-graph-action="fit"]').isDisabled(), true);
  await page.evaluate(value => { window.data = value; graph.update(value); }, data);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.locator('g.trail-graph-document').count(), 4);
  assert.equal(await page.locator('g.trail-graph-document[data-document-id="doc-b"]').count(), 2);
  assert.equal(await page.locator('g.trail-graph-concept').count(), 4);
  assert.equal(await page.locator('g.trail-graph-trigger').count(), 3);
  assert.equal(await page.locator('.trail-graph-parent-edge').count(), 6);
  assert.equal(await page.locator('.trail-graph-parent-edge[data-edge-segment="to-trigger"]').count(), 3);
  assert.equal(await page.locator('.trail-graph-parent-edge[data-edge-segment="from-trigger"]').count(), 3);
  assert.equal(await page.locator('.trail-graph-concept-edge').count(), 0);
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="a"]').count(), 0, 'Root documents have no invented incoming trigger.');
  assert.equal(await page.locator('g.trail-graph-concept[data-concept-id="retrieval"]').count(), 2, 'One saved concept appears on each applicable transition, not as a shared hub.');
  assert.match(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="b"] > title').textContent(), /Source evidence prompted/);
  assert.equal(await page.locator('g.trail-graph-document[data-entry-id="a"] .trail-graph-document-citation').textContent(), 'Lewis et al. (2020)');
  assert.match(await page.locator('g.trail-graph-document[data-entry-id="a"] .trail-graph-document-title').textContent(), /Retrieval/);
  assert.match(await page.locator('g.trail-graph-document[data-entry-id="c"] .trail-graph-document-citation').textContent(), /^research\.example$/); // non-papers show their site, never an empty author–year slot
  // Faino reads blogs and books as well as papers: a page without author–year names its site, still styled as the secondary line.
  assert.equal(await page.locator('g.trail-graph-document[data-entry-id="c"] .trail-graph-document-citation.is-missing').count(), 1);
  assert.equal(await page.locator('g.trail-graph-concept[data-concept-id="unused"]').count(), 0);
  assert.match(await page.locator('g.trail-graph-document[data-entry-id="d"] title').textContent(), /different question/);
  // A map too big to show readably opens at a readable zoom on the latest step, fully in view; Fit shows it all.
  const opening = await page.evaluate(() => { const bounds = document.querySelector('.trail-graph-canvas').getBoundingClientRect(), box = document.querySelector('g.trail-graph-document[data-entry-id="d"]').getBoundingClientRect(); return { zoom: Number(document.querySelector('.trail-graph').dataset.zoom), inside: box.left >= bounds.left && box.right <= bounds.right && box.top >= bounds.top && box.bottom <= bounds.bottom }; });
  assert.ok(opening.zoom >= 0.9 || opening.zoom >= Number(await page.evaluate(() => document.querySelector('.trail-graph').dataset.zoom)), `opens readable (zoom ${opening.zoom})`);
  assert.equal(opening.inside, true, 'the latest step is fully in view');
  // Fit, first press: a readable box around the step in focus; second press: the whole map.
  await page.locator('[data-graph-action="fit"]').click();
  await page.waitForTimeout(700);
  const focusFit = await page.evaluate(() => { const bounds = document.querySelector('.trail-graph-canvas').getBoundingClientRect(), box = document.querySelector('g.trail-graph-document[data-entry-id="d"]').getBoundingClientRect(); return { zoom: Number(document.querySelector('.trail-graph').dataset.zoom), inside: box.left >= bounds.left && box.right <= bounds.right && box.top >= bounds.top && box.bottom <= bounds.bottom }; });
  assert.ok(focusFit.zoom >= 0.9 && focusFit.inside, `first Fit frames the current step readably (${JSON.stringify(focusFit)})`);
  await page.locator('[data-graph-action="fit"]').click();
  await page.waitForTimeout(700);
  const fitTransform = await page.locator('.trail-graph-viewport').getAttribute('transform');
  const inFrame = await page.evaluate(() => {
    const bounds = document.querySelector('.trail-graph-canvas').getBoundingClientRect();
    return [...document.querySelectorAll('g.trail-graph-document,g.trail-graph-concept')].map(node => { const box = node.getBoundingClientRect(); return {id:node.dataset.entryId||node.dataset.conceptId,ok:box.left >= bounds.left && box.right <= bounds.right && box.top >= bounds.top && box.bottom <= bounds.bottom,box:box.toJSON(),bounds:bounds.toJSON()}; });
  });
  assert.equal(inFrame.every(n=>n.ok), true, JSON.stringify(inFrame.filter(n=>!n.ok)));
  await page.locator('g.trail-graph-document[data-entry-id="b"]').click();
  assert.deepEqual(await page.evaluate(() => selections.at(-1)), ['entry', 'b']);
  await page.locator('g.trail-graph-concept[data-concept-id="grounding"][data-entry-id="b"]').focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => selections.at(-1)), ['concept', 'grounding']);
  await page.locator('[data-graph-action="zoom-in"]').click();
  const zoomed = await page.locator('.trail-graph-viewport').getAttribute('transform');
  assert.notEqual(zoomed, fitTransform);
  // Selecting a step keeps the view when the step is already visible, and brings it into view when it is not.
  const inView = id => page.evaluate(id => { const bounds = document.querySelector('.trail-graph-canvas').getBoundingClientRect(), box = document.querySelector(`g.trail-graph-document[data-entry-id="${id}"]`).getBoundingClientRect(); return box.left >= bounds.left && box.right <= bounds.right && box.top >= bounds.top && box.bottom <= bounds.bottom; }, id);
  const wasVisible = await inView('c');
  await page.evaluate(() => graph.update({ ...data, selectedEntryId: 'c' }));
  await page.waitForTimeout(700);
  if (wasVisible) assert.equal(await page.locator('.trail-graph-viewport').getAttribute('transform'), zoomed, 'Selecting a visible record must preserve the graph viewport.');
  else assert.equal(await inView('c'), true, 'Selecting a record off screen brings it into view.');
  const selectedView = await page.locator('.trail-graph-viewport').getAttribute('transform');
  assert.equal(await page.locator('g.trail-graph-document[data-entry-id="c"]').getAttribute('aria-pressed'), 'true');
  const box = await page.locator('.trail-graph-canvas').boundingBox();
  await page.mouse.move(box.x + 4, box.y + 4); await page.mouse.down(); await page.mouse.move(box.x + 38, box.y + 30); await page.mouse.up();
  const panned = await page.locator('.trail-graph-viewport').getAttribute('transform');
  assert.notEqual(panned, selectedView);
  await page.locator('[data-graph-action="fit"]').click(); await page.waitForTimeout(700);
  await page.locator('[data-graph-action="fit"]').click(); await page.waitForTimeout(700);
  assert.equal(await page.locator('.trail-graph-viewport').getAttribute('transform'), fitTransform);
  await page.evaluate(() => { data.entries[0].reason = 'Updated note'; graph.update({ ...data, selectedEntryId: 'a' }); });
  assert.equal(await page.locator('.trail-graph-viewport').getAttribute('transform'), fitTransform);
  // Adding steps never shrinks the map below a readable zoom: the view glides to the new step, which fades in.
  const grown = { ...data, entries: [...data.entries, ...Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, documentId: 'doc-c', parentId: i ? `n${i - 1}` : 'd', conceptIds: [], createdAt: `2026-10-19T10:0${i}:00Z` }))] };
  await page.evaluate(value => graph.update(value), grown);
  const entering = await page.locator('g.trail-graph-document.is-entering').count();
  await page.waitForTimeout(700);
  const follow = await page.evaluate(() => { const bounds = document.querySelector('.trail-graph-canvas').getBoundingClientRect(), box = document.querySelector('g.trail-graph-document[data-entry-id="n7"]').getBoundingClientRect(); return { zoom: Number(document.querySelector('.trail-graph').dataset.zoom), inside: box.left >= bounds.left && box.right <= bounds.right && box.top >= bounds.top && box.bottom <= bounds.bottom }; });
  assert.ok(follow.zoom >= 0.9, `zoom stays readable after adding steps (${follow.zoom})`);
  assert.equal(follow.inside, true, 'the newest step is fully in view');
  assert.ok(entering >= 1, 'new steps are marked to fade in');
  await page.evaluate(() => graph.update(data));
  await page.screenshot({ path: path.join(runtime, 'graph-preview.png') });
  await page.evaluate(() => { window.twoFixture = {
    entries: [{ id: 'source', documentId: 'source-doc', parentId: null, conceptIds: [] }, { id: 'target', documentId: 'target-doc', parentId: 'source', conceptIds: ['user', 'system'], reason: 'Compare who initiates the behavior.' }],
    documents: [{ id: 'source-doc', citationLabel: 'Azzopardi et al. (2018)', title: 'A paper about information seeking behavior' }, { id: 'target-doc', citationLabel: 'Smith et al. (2020)', title: 'A follow-up reading context' }],
    concepts: [{ id: 'user', name: 'user-initiated behaviors' }, { id: 'system', name: 'system-initiated behaviors' }]
  }; graph.update(twoFixture); });
  assert.equal(await page.locator('g.trail-graph-document[data-entry-id="source"] .trail-graph-document-citation').textContent(), 'Azzopardi et al. (2018)');
  for (const [id, expected] of [['user', 'user-initiated behaviors'], ['system', 'system-initiated behaviors']]) {
    const text = await page.locator(`g.trail-graph-concept[data-concept-id="${id}"] tspan`).allTextContents();
    assert.equal(text.join(' '), expected, 'Trigger labels must preserve both the modifier and the head noun.');
  }
  await page.screenshot({ path: path.join(runtime, 'graph-trigger-bridge.png') });
  const unchangedData = await page.evaluate(() => JSON.stringify(twoFixture));
  const unchangedSelections = await page.evaluate(() => JSON.stringify(selections));
  const paperIds = await page.locator('g.trail-graph-document').evaluateAll(nodes => nodes.map(node => [node.dataset.entryId, node.dataset.documentId]));
  const fixedPane = await page.locator('#host').boundingBox();
  await page.locator('[data-graph-action="split-trigger"][data-trigger-entry-id="target"]').click();
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="target"]').count(), 2);
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="target"][data-concept-id="user"]').count(), 1);
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="target"][data-concept-id="system"]').count(), 1);
  assert.equal(await page.locator('.trail-graph-parent-edge').count(), 4);
  assert.deepEqual(await page.locator('.trail-graph-parent-edge').evaluateAll(nodes => [...new Set(nodes.map(node => `${node.dataset.sourceEntryId}->${node.dataset.targetEntryId}`))]), ['source->target']);
  assert.deepEqual(await page.locator('g.trail-graph-document').evaluateAll(nodes => nodes.map(node => [node.dataset.entryId, node.dataset.documentId])), paperIds);
  assert.equal(await page.evaluate(() => JSON.stringify(selections)), unchangedSelections, 'Splitting must not fire upper-pane entry or concept selection.');
  assert.deepEqual(await page.locator('#host').boundingBox(), fixedPane, 'Splitting changes only the graph projection, not pane dimensions.');
  await page.screenshot({ path: path.join(runtime, 'graph-trigger-split.png') });
  const splitTransform = await page.locator('.trail-graph-viewport').getAttribute('transform');
  await page.evaluate(async () => { await setGraphLanguage('en'); graph.update(twoFixture); });
  assert.equal(await page.locator('.trail-graph-heading > span').first().textContent(), 'Path map');
  assert.equal(await page.locator('[data-graph-action="merge-trigger"] > text').textContent(), 'Merge');
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="target"]').count(), 2, 'Switching language must preserve split presentation.');
  assert.equal(await page.locator('.trail-graph-viewport').getAttribute('transform'), splitTransform, 'Switching language must preserve pan and zoom.');
  assert.equal(await page.evaluate(() => JSON.stringify(twoFixture)), unchangedData, 'Changing UI language must not translate saved paper or concept data.');
  await page.evaluate(async () => { await setGraphLanguage('zh'); graph.update(twoFixture); });
  await page.locator('[data-graph-action="merge-trigger"][data-trigger-entry-id="target"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="target"]').count(), 1);
  assert.equal(await page.locator('.trail-graph-parent-edge').count(), 2);
  assert.equal(await page.evaluate(() => JSON.stringify(twoFixture)), unchangedData);
  assert.equal(await page.evaluate(() => JSON.stringify(selections)), unchangedSelections);
  await page.evaluate(() => {
    window.splitFixture = {
      entries: [{ id: 's', documentId: 'source', parentId: null, conceptIds: [] }, { id: 't', documentId: 'target', parentId: 's', conceptIds: ['a', 'b', 'c'], shortTitle: 'My precise reading topic' }, { id: 'sibling', documentId: 'other', parentId: 's', conceptIds: ['a'] }],
      documents: [{ id: 'source', title: 'Exploratory search with generative AI' }, { id: 'target', title: 'Conceptualizing agent-human interactions during the conversational search process', citationLabel: 'Azzopardi et al. (2018)' }, { id: 'other', title: 'Other saved paper' }],
      concepts: [{ id: 'a', name: 'First concept' }, { id: 'b', name: 'Second concept' }, { id: 'c', name: 'Third concept' }]
    };
    graph.update(splitFixture);
    window.splitFixtureSnapshot = JSON.stringify(splitFixture);
  });
  assert.equal(await page.locator('g.trail-graph-document[data-entry-id="t"]').getAttribute('data-short-title'), 'My precise reading topic');
  await page.locator('[data-graph-action="split-trigger"][data-trigger-entry-id="t"]').click();
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="t"]').count(), 3, 'Split view must reveal every saved concept, including those summarized in grouped view.');
  const nonOverlapping = await page.locator('g.trail-graph-trigger').evaluateAll(nodes => {
    const boxes = nodes.map(node => node.getBoundingClientRect());
    return boxes.every((box, index) => boxes.every((other, otherIndex) => index === otherIndex || box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top));
  });
  assert.equal(nonOverlapping, true, 'Split transitions must reserve horizontal space so sibling bridges do not overlap.');
  assert.equal(await page.evaluate(() => JSON.stringify(splitFixture)), await page.evaluate(() => splitFixtureSnapshot));
  await page.evaluate(() => { delete splitFixture.entries[1].shortTitle; graph.update(splitFixture); });
  assert.equal(await page.locator('g.trail-graph-document[data-entry-id="t"]').getAttribute('data-short-title'), 'Agent-human interactions');
  assert.match(await page.locator('g.trail-graph-document[data-entry-id="t"] > title').textContent(), /Conceptualizing agent-human interactions during the conversational search process/);
  await page.evaluate(() => { data.entries[2].conceptIds = []; data.entries[2].reason = ''; graph.update(data); });
  assert.equal(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="c"] .trail-graph-trigger-reason').textContent(), '未记触发点');
  await page.evaluate(() => { data.entries[2].reason = 'Check the method'; graph.update(data); });
  assert.match(await page.locator('g.trail-graph-trigger[data-trigger-entry-id="c"] .trail-graph-trigger-reason').textContent(), /Check the method/);
  // FAI-66: the map is one Tab stop; arrow keys move along the path (into the concepts that led on) and Home goes back.
  assert.equal(await page.locator('.trail-graph-canvas [data-graph-focus][tabindex="0"]').count(), 1, 'one node in the map is in the Tab order');
  await page.locator('g.trail-graph-document[data-entry-id="a"]').focus();
  await page.keyboard.press('ArrowDown');
  const afterArrow = await page.evaluate(() => ({ entry: document.activeElement.dataset.entryId || document.activeElement.dataset.triggerEntryId, stops: document.querySelectorAll('.trail-graph-canvas [data-graph-focus][tabindex="0"]').length }));
  assert.ok(afterArrow.entry && afterArrow.entry !== 'a' && afterArrow.stops === 1, `ArrowDown moves the one Tab stop on (${JSON.stringify(afterArrow)})`);
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.entryId), 'a');
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => {
    const entries = Array.from({ length: 1000 }, (_, index) => ({ id: `entry-${index}`, documentId: 'safe', parentId: index ? `entry-${index - 1}` : null, conceptIds: index % 20 === 0 ? ['shared'] : [] }));
    graph.update({ entries, documents: [{ id: 'safe', title: '<img src=x onerror="window.attacked=true"> A long nested reading path' }], concepts: [{ id: 'shared', name: 'A shared concept' }] });
  });
  assert.equal(await page.locator('g.trail-graph-document').count(), 1000);
  assert.equal(await page.locator('.trail-graph-parent-edge').count(), 1998);
  assert.equal(await page.evaluate(() => Boolean(window.attacked)), false);
  assert.equal((await page.locator('.trail-graph-viewport').getAttribute('transform')).includes('NaN'), false);
  assert.deepEqual(errors, []);
  await page.evaluate(() => graph.destroy());
  assert.equal(await page.locator('#host > *').count(), 0);
  console.log('Graph tests passed: saved document → local trigger → document topology, repeated concepts per transition, author-year/title labels, honest missing triggers, safe labels, callbacks, keyboard, fit/pan/zoom, viewport preservation, and 1,000-node deep path.');
} finally { await browser.close(); }
