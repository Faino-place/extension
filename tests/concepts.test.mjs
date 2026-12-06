import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConceptName, suggestConcepts } from '../src/lib/concepts.js';

test('normalizes case, Unicode hyphens, and spacing consistently', () => {
  assert.equal(normalizeConceptName('  Retrieval–Augmented GENERATION '), 'retrieval augmented generation');
});

test('title-only terms cannot become suggestions when a quote is present', () => {
  const suggestions = suggestConcepts({ quote: 'Hallucination remains unresolved.', title: 'Quantum Entanglement in Space' });
  assert.ok(suggestions.length > 0);
  assert.ok(suggestions.every(item => !/quantum|entanglement|space/i.test(item.name)));
  assert.deepEqual(suggestConcepts({ quote: 'This paper presents a new method.', title: 'Retrieval-Augmented Generation', keywords: ['Neural networks'] }), []);
});

test('retains useful quote-only terms while title boosts complete technical phrases', () => {
  const suggestions = suggestConcepts({
    quote: 'Retrieval-augmented generation reduces hallucination by using external evidence [12].',
    title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
  });
  assert.equal(suggestions[0].normalized, 'retrieval augmented generation');
  assert.ok(suggestions[0].reasons.includes('引用句＋标题'));
  assert.ok(suggestions.some(item => item.normalized === 'hallucination' && item.reasons.includes('仅引用句')));
});

test('generic prose and numeric citations do not produce concepts', () => {
  assert.deepEqual(suggestConcepts({ quote: 'This paper proposes a new method and shows the results [12, 14].', title: 'A Novel Method' }), []);
});

test('filters reporting phrases seen in real literature while retaining technical terms', () => {
  const suggestions = suggestConcepts({ quote: 'Prior work explored various approaches to reinforcement learning.' });
  assert.ok(suggestions.some(item => item.normalized === 'reinforcement learning'));
  assert.ok(!suggestions.some(item => /explor|various/iu.test(item.name)));
});

test('prioritizes complete user/system initiated behavior concepts without title overlap', () => {
  const suggestions = suggestConcepts({
    quote: 'Azzopardi et al. (2018) characterized user-initiated behaviors as interruptions and interrogations, while system-initiated behaviors include suggestions and explanations.',
    title: 'Conceptualizing agent-human interactions during the conversational search process',
  }, 2);
  assert.deepEqual(suggestions.map(item => item.name), ['user-initiated behaviors', 'system-initiated behaviors']);
  assert.ok(suggestions.every(item => item.reasons.includes('仅引用句')));
});

test('compound modifier and noun ranking generalizes beyond the supplied example', () => {
  const suggestions = suggestConcepts({ quote: 'We compare patient-centered care with goal-directed navigation and discuss outcomes.' }, 2);
  assert.deepEqual(new Set(suggestions.map(item => item.name)), new Set(['patient-centered care', 'goal-directed navigation']));
});

test('compound ranking neither imports title-only terms nor invents a missing noun', () => {
  const suggestions = suggestConcepts({ quote: 'The behaviors are user-initiated.', title: 'System-initiated behaviors in conversational search' });
  assert.ok(suggestions.every(item => !item.name.includes('system')));
  assert.ok(!suggestions.some(item => item.normalized === 'user initiated behaviors'));
  assert.ok(suggestions.some(item => item.name === 'user-initiated'));
});

test('keeps short complete phrases instead of favoring single title words', () => {
  const suggestions = suggestConcepts({
    quote: 'Attention mechanisms allow neural networks to selectively focus on relevant information.',
    title: 'Attention Is All You Need',
  });
  assert.ok(suggestions.some(item => item.normalized === 'attention mechanisms'));
  assert.ok(suggestions.some(item => item.normalized === 'neural networks'));
  assert.ok(!suggestions.some(item => item.normalized === 'attention'));
});

test('maps a confirmed acronym alias and removes its duplicate suggestion', () => {
  const suggestions = suggestConcepts({
    quote: 'RAG reduces hallucination.', title: 'RAG Evaluation',
    concepts: [{ id: 'rag', name: 'Retrieval-augmented generation', aliases: ['RAG'] }],
  });
  assert.equal(suggestions[0].existingId, 'rag');
  assert.equal(suggestions[0].name, 'Retrieval-augmented generation');
  assert.ok(suggestions[0].reasons.includes('已确认别名'));
  assert.ok(!suggestions.some(item => item.normalized === 'rag'));
});

test('does not invent expansions or match acronyms inside other words', () => {
  const concepts = [{ id: 'rag', name: 'Retrieval-augmented generation', aliases: ['RAG'] }];
  assert.ok(!suggestConcepts({ quote: 'Fragmentation affects graph partitioning.', concepts }).some(item => item.existingId));
  const suggestions = suggestConcepts({ quote: 'RAG reduces hallucination.' });
  assert.ok(suggestions.some(item => item.name === 'RAG'));
  assert.ok(!suggestions.some(item => /retrieval/i.test(item.name)));
});

test('preserves separate confirmed concepts when their aliases are ambiguous', () => {
  const suggestions = suggestConcepts({ quote: 'IR improves retrieval.', concepts: [
    { id: 'info', name: 'Information retrieval', aliases: ['IR'] },
    { id: 'inverse', name: 'Inverse rendering', aliases: ['IR'] },
  ] });
  assert.deepEqual(new Set(suggestions.filter(item => item.existingId).map(item => item.existingId)), new Set(['info', 'inverse']));
});

test('Chinese title overlap provides literal phrases without inventing synonyms', () => {
  const suggestions = suggestConcepts({ quote: '本文讨论检索增强生成如何减少幻觉。', title: '检索增强生成研究' });
  assert.ok(suggestions.some(item => item.name === '检索增强生成'));
  assert.ok(suggestions.every(item => item.existingId || '本文讨论检索增强生成如何减少幻觉。'.includes(item.name)));
});

test('treats malicious source data only as strings, without executing it', () => {
  globalThis.__conceptEngineExecuted = false;
  const suggestions = suggestConcepts({
    quote: '<img src=x onerror="globalThis.__conceptEngineExecuted=true"> Retrieval-augmented generation reduces hallucination.',
    title: '<script>globalThis.__conceptEngineExecuted=true</script> Retrieval-Augmented Generation',
    concepts: [{ id: 'malicious', name: '<img onerror="alert(1)">', aliases: ['hallucination'] }],
  });
  assert.equal(globalThis.__conceptEngineExecuted, false);
  assert.ok(suggestions.every(item => typeof item.name === 'string' && typeof item.score === 'number'));
  assert.ok(suggestions.some(item => item.existingId === 'malicious'));
  delete globalThis.__conceptEngineExecuted;
});

test('input, output size, and immutability boundaries are predictable', () => {
  const concepts = Object.freeze([Object.freeze({ id: 'rag', name: 'RAG', aliases: Object.freeze([]) })]);
  assert.doesNotThrow(() => suggestConcepts({ quote: 'RAG reduces hallucination.', concepts }));
  assert.equal(suggestConcepts({ quote: 'RAG reduces hallucination.' }, 1).length, 1);
  assert.deepEqual(suggestConcepts({ quote: 'RAG reduces hallucination.' }, 0), []);
  assert.deepEqual(suggestConcepts({ quote: null, title: null, concepts: null }), []);
});

const articleCases = [
  {
    id: 'Azzopardi 2018',
    quote: 'Azzopardi et al. (2018) characterized user-initiated behaviors as interruptions and interrogations, while system-initiated behaviors include suggestions and explanations.',
    title: 'Conceptualizing agent-human interactions during the conversational search process',
    first: 'user-initiated behaviors', include: ['user-initiated behaviors', 'system-initiated behaviors'], exclude: /Azzopardi|characterized/u,
  },
  {
    id: 'Ooi 2015',
    quote: 'To address the challenges of prompting, many systems have adopted system-initiated strategies such as query suggestion, clarification, or information scaffolding (Ooi et al., 2015; Wu et al., 2023; Keyvan and Huang, 2022).',
    title: 'A survey of query expansion, query suggestion and query refinement techniques',
    first: 'query suggestion', include: ['clarification', 'information scaffolding', 'system-initiated strategies'], exclude: /challenges|adopted|query expansion|query refinement|Ooi|Huang/u,
  },
  {
    id: 'Keyvan and Huang 2022',
    quote: 'To address the challenges of prompting, many systems have adopted system-initiated strategies such as query suggestion, clarification, or information scaffolding (Ooi et al., 2015; Wu et al., 2023; Keyvan and Huang, 2022).',
    title: 'How to approach ambiguous queries in conversational search: a survey of techniques, approaches, tools, and challenges',
    include: ['query suggestion', 'clarification', 'information scaffolding'], exclude: /challenges|adopted|ambiguous queries|conversational search|Ooi|Huang/u,
  },
  {
    id: 'Zamani 2023',
    quote: 'From a mixed-initiative interaction perspective, prompt initiative reflects the extent to which users actively drive the conversation in a dialogue-based search system (Aliannejadi et al., 2021; Zamani et al., 2023).',
    title: 'Conversational information seeking',
    include: ['mixed-initiative interaction', 'prompt initiative', 'dialogue-based search system'], exclude: /perspective|reflects|actively|drive|extent|information seeking/u,
  },
  {
    id: 'Goddard 2012',
    quote: "While system-generated prompts can reduce the burden of prompt formulation and enhance efficiency (Yamamoto, 2024), they may also undermine users' search initiative, thereby reinforcing automation bias (Goddard et al., 2012).",
    title: 'Automation bias: a systematic review of frequency, effect mediators, and mitigators',
    first: 'automation bias', include: ['system-generated prompts', 'prompt formulation', 'search initiative'], exclude: /enhance|undermine|reinforcing|thereby|Goddard/u,
  },
  {
    id: 'Simkute 2025',
    quote: 'Simkute et al. (2025) also cautioned that AI suggestions may distract users from engaging in deeper, independent reasoning.',
    title: 'Ironies of generative AI: understanding and mitigating productivity loss in Human-AI interaction',
    include: ['AI suggestions', 'independent reasoning'], exclude: /Simkute|cautioned|distract|engaging|deeper|productivity loss/u,
  },
  {
    id: 'Sanchez and Wiley 2009',
    quote: 'These paged or modular layouts can improve topic comprehension and reduce cognitive load compared to continuous scroll-based designs (Sanchez and Wiley, 2009; Haverkamp et al., 2023).',
    title: 'To scroll or not to scroll: scrolling, working memory capacity, and comprehending complex texts',
    include: ['scroll-based designs', 'modular layouts', 'topic comprehension', 'cognitive load'], exclude: /^paged$|working memory|Sanchez|Haverkamp/u,
  },
  {
    id: 'Sweller 1998',
    quote: 'To better understand the cognitive processes involved in exploratory search, this study adopts Cognitive Load Theory (CLT) (Sweller et al., 1998).',
    title: 'Cognitive architecture and instructional design',
    first: 'Cognitive Load Theory', include: ['cognitive processes', 'exploratory search', 'CLT'], exclude: /adopts|involved|better|understand|cognitive architecture|Sweller/u,
  },
];

for (const fixture of articleCases) {
  test(`observed ScienceDirect citation: ${fixture.id}`, () => {
    const input = Object.freeze({ quote: fixture.quote, title: fixture.title });
    const suggestions = suggestConcepts(input);
    const names = suggestions.map(item => item.name);
    if (fixture.first) assert.equal(names[0], fixture.first);
    for (const term of fixture.include) assert.ok(names.includes(term), `${fixture.id}: expected ${term}; got ${names.join(', ')}`);
    assert.ok(names.every(name => !fixture.exclude.test(name)), `${fixture.id}: unwanted clause/author/title-only text`);
    const literal = normalizeConceptName(fixture.quote);
    assert.ok(suggestions.every(item => ` ${literal} `.includes(` ${item.normalized} `)), 'Every generated label must be a literal source phrase.');
    assert.ok(names.length <= 5);
    assert.ok(suggestions.every(item => !('selected' in item)), 'Recommendations do not make the user’s selection.');
    if (process.env.CONCEPT_REPORT) console.log(JSON.stringify({ case: fixture.id, candidates: names }));
  });
}

test('citation and clause-boundary rules generalize to unrelated author names and domains', () => {
  const suggestions = suggestConcepts({ quote: 'Miller and Jones (2020) cautioned that patient-centered care can enhance adherence, while Chen et al. (2021) adopted adaptive scheduling to reduce waiting times.' });
  const names = suggestions.map(item => item.name);
  assert.ok(names.includes('patient-centered care'));
  assert.ok(names.includes('adaptive scheduling'));
  assert.ok(names.includes('waiting times'));
  assert.ok(names.every(name => !/Miller|Jones|Chen|cautioned|enhance|adopted/.test(name)));
});

test('enumeration boost keeps all literal examples available without borrowing title terms', () => {
  const suggestions = suggestConcepts({ quote: 'Many systems have adopted risk-aware measures such as redundancy, monitoring, or independent verification.', title: 'A taxonomy of resilient infrastructure' });
  for (const term of ['risk-aware measures', 'redundancy', 'monitoring', 'independent verification']) assert.ok(suggestions.some(item => item.name === term));
  assert.ok(!suggestions.some(item => /taxonomy|resilient|infrastructure/.test(item.name)));
});

test('orphan-modifier filtering preserves complete terms, confirmed terms, and standalone nouns', () => {
  const input = { quote: 'Paged attention improves speed and feed efficiency.' };
  assert.ok(suggestConcepts(input).some(item => item.name === 'Paged attention'));
  assert.ok(suggestConcepts(input).some(item => item.name === 'speed'));
  assert.ok(suggestConcepts(input).some(item => item.name === 'feed efficiency'));
  assert.ok(suggestConcepts({ quote: 'These paged or modular layouts help.', concepts: [{ id: 'paged', name: 'paged' }] }).some(item => item.existingId === 'paged'));
});

test('capitalized acronyms participate in title overlap without invented expansions', () => {
  const candidates = suggestConcepts({ quote: 'AI suggestions reduce independent reasoning.', title: 'Human-AI interaction' });
  assert.ok(candidates.some(item => item.name === 'AI suggestions' && item.reasons.includes('标题部分匹配')));
  assert.ok(candidates.every(item => !/artificial intelligence/i.test(item.name)));
});

test('single-author narrative citations require a following reporting verb before author removal', () => {
  const names = suggestConcepts({ quote: 'Sweller (2020) described cognitive architecture. Transformer (2017) and GPT-4 (2023) improve response quality.' }).map(item => item.name);
  assert.ok(names.includes('cognitive architecture'));
  assert.ok(names.includes('Transformer'));
  assert.ok(names.includes('GPT-4'));
  assert.ok(!names.includes('Sweller'));
});

const ordinaryTitle = 'Exploratory search with generative AI: An empirical study on the impact of interaction design strategies on information exploration and cognitive load';

test('an ordinary article with no quote offers bounded literal title concepts automatically', () => {
  const input = Object.freeze({ quote: '', title: ordinaryTitle });
  const suggestions = suggestConcepts(input);
  assert.deepEqual(suggestions.map(item => item.normalized), ['exploratory search', 'generative ai', 'interaction design', 'information exploration', 'cognitive load']);
  assert.ok(suggestions.every(item => item.reasons.includes('文章标题')));
  assert.ok(suggestions.every(item => !('selected' in item) && !('quote' in item)));
  assert.ok(suggestions.every(item => normalizeConceptName(ordinaryTitle).includes(item.normalized)));
  assert.ok(suggestions.every(item => item.normalized !== normalizeConceptName(ordinaryTitle)));
});

test('title fallback strips a generic opening frame without presenting an entire figurative title', () => {
  const suggestions = suggestConcepts({ title: 'Sowing the seeds of serendipity: Evaluating information discovery in exploratory search' });
  const names = suggestions.map(item => item.normalized);
  assert.ok(names.includes('serendipity')); assert.ok(names.includes('information discovery')); assert.ok(names.includes('exploratory search'));
  assert.ok(names.every(name => !/sowing|seeds|evaluating/.test(name)));
  const other = suggestConcepts({ title: 'Understanding the role of cognitive load in patient-centered care' });
  assert.ok(other.some(item => item.normalized === 'cognitive load'));
  assert.ok(other.some(item => item.normalized === 'patient centered care'));
});

test('article keyword metadata has priority and stays distinct from citation evidence', () => {
  const suggestions = suggestConcepts({ keywords: ['Serendipity', 'Cognitive load'], title: ordinaryTitle, abstract: 'We investigate independent reasoning.' });
  assert.equal(suggestions[0].name, 'Cognitive load');
  assert.equal(suggestions[1].name, 'Serendipity');
  assert.ok(suggestions[0].reasons.includes('文章关键词')); assert.ok(suggestions[0].reasons.includes('文章标题'));
  assert.ok(suggestions.every(item => !item.reasons.some(reason => reason.includes('引用句'))));
  assert.ok(suggestions.length <= 5);
});

test('delimited keyword strings are accepted and normalized duplicates merge evidence', () => {
  const suggestions = suggestConcepts({ keywords: 'Keywords: Retrieval-Augmented Generation; retrieval–augmented generation, AI\nCognitive load', title: 'Retrieval-augmented generation with cognitive load' });
  assert.equal(suggestions.filter(item => item.normalized === 'retrieval augmented generation').length, 1);
  assert.ok(suggestions.some(item => item.name === 'AI' && item.reasons.includes('文章关键词')));
  assert.ok(suggestions.find(item => item.normalized === 'cognitive load').reasons.includes('文章标题'));
});

test('actual abstract and extracted body have separate fallback evidence labels', () => {
  const suggestions = suggestConcepts({ title: 'Exploratory search', abstract: 'We investigate exploratory search and cognitive load.', excerpt: 'Independent reasoning can improve response quality.' });
  const search = suggestions.find(item => item.normalized === 'exploratory search');
  assert.ok(search.reasons.includes('文章标题')); assert.ok(search.reasons.includes('文章摘要'));
  assert.ok(suggestions.find(item => item.normalized === 'cognitive load').reasons.includes('文章摘要'));
  const reasoning = suggestions.find(item => item.normalized === 'independent reasoning');
  assert.deepEqual(reasoning.reasons, ['文章正文']);
  assert.ok(suggestions.every(item => !('quote' in item)));
});

test('citation and selected-quote suggestions remain unchanged when article metadata is available', () => {
  for (const fixture of articleCases) {
    const original = suggestConcepts(fixture);
    assert.deepEqual(suggestConcepts({ ...fixture, keywords: ['Unrelated metadata term'], abstract: 'Quantum entanglement enables teleportation.', excerpt: 'A completely different research direction.' }), original, fixture.id);
  }
});

test('fallback excludes generic academic framing, domains, DOI strings and explicit author bylines', () => {
  assert.deepEqual(suggestConcepts({ title: 'A Novel Empirical Study: Methods and Results', abstract: 'This paper presents a novel method and discusses results.' }), []);
  const suggestions = suggestConcepts({ title: 'Exploratory search | John Smith | example.org', keywords: ['https://example.org/paper', 'doi:10.1234/example', 'john@example.com', 'www.publisher.net', 'Study', '2024'], abstract: 'Authors: John Smith and Jane Doe\nWe investigate cognitive load.' });
  assert.deepEqual(new Set(suggestions.map(item => item.normalized)), new Set(['exploratory search', 'cognitive load']));
});

test('confirmed aliases still map canonically in fallback without invented expansions', () => {
  const concepts = Object.freeze([Object.freeze({ id: 'rag', name: 'Retrieval-augmented generation', aliases: Object.freeze(['RAG']) })]);
  const suggestions = suggestConcepts({ keywords: ['RAG'], concepts });
  assert.equal(suggestions[0].existingId, 'rag'); assert.equal(suggestions[0].name, 'Retrieval-augmented generation');
  assert.ok(suggestions[0].reasons.includes('文章关键词')); assert.ok(suggestions[0].reasons.includes('已确认别名'));
  assert.equal(suggestions.length, 1);
  assert.equal(suggestConcepts({ keywords: ['RAG'] })[0].name, 'RAG');
});

test('fallback is empty only without usable content and keeps short complete topic titles', () => {
  assert.deepEqual(suggestConcepts({}), []);
  assert.deepEqual(suggestConcepts({ title: null, abstract: null, keywords: [null, {}, 4], excerpt: '' }), []);
  assert.deepEqual(suggestConcepts({ title: ordinaryTitle }, 0), []);
  assert.equal(suggestConcepts({ title: 'Retrieval-Augmented Generation' })[0].normalized, 'retrieval augmented generation');
  assert.equal(suggestConcepts({ title: ordinaryTitle }, 2).length, 2);
});

test('fallback bounds input, does not mutate metadata, and treats source markup as data', () => {
  const input = Object.freeze({ title: ordinaryTitle, keywords: Object.freeze(['Cognitive load']), abstract: '<script>globalThis.__fallbackExecuted=true</script> We investigate exploratory search.' });
  globalThis.__fallbackExecuted = false;
  const before = JSON.stringify(input); const result = suggestConcepts(input);
  assert.equal(globalThis.__fallbackExecuted, false); assert.equal(JSON.stringify(input), before);
  assert.ok(result.every(item => !/script|fallbackExecuted/i.test(item.name)));
  const capped = suggestConcepts({ keywords: [...Array(50).fill('Study'), 'Outside metadata limit'], abstract: ' '.repeat(6000) + 'Beyond abstract limit' });
  assert.deepEqual(capped, []);
  delete globalThis.__fallbackExecuted;
});

test('exact interstitial/error titles do not turn page-status boilerplate into concepts', () => {
  for (const title of ['Checking your browser', 'Just a moment…', 'Access denied', '403 Forbidden', '404 Not Found', 'Attention Required! | Cloudflare', 'Verify you are human']) {
    assert.deepEqual(suggestConcepts({ title, abstract: 'Browser verification protects against automated requests.', keywords: ['Security check'] }), [], title);
  }
  assert.ok(suggestConcepts({ title: 'Checking your browser for privacy leaks' }).some(item => item.normalized === 'privacy leaks'));
  assert.ok(suggestConcepts({ title: 'Access Denied: An empirical study of information barriers' }).some(item => item.normalized === 'information barriers'));
});

test('article suggestions ignore index identifiers, author names and quantity phrases', () => {
  const names = suggestConcepts({ title: 'A new coronavirus associated with human respiratory disease in China', authors: ['Fan Wu', 'Su Zhao'], keywords: ['pmid:32015508', 'PMC7094943', 'doi:10.1038/x', 'Fan Wu', 'Case Reports', 'Humans', 'Betacoronavirus'], abstract: 'The vast majority of cases showed a wide range of symptoms caused by a betacoronavirus.' }).map(item => item.normalized);
  for (const unwanted of ['pmid 32015508', 'pmc7094943', 'fan wu', 'case reports', 'humans', 'vast majority', 'wide range']) assert.ok(!names.includes(unwanted), unwanted);
  assert.ok(names.includes('betacoronavirus'));
  assert.ok(names.includes('human respiratory disease'));
});

test('a long index-term list only contributes terms the title or abstract also uses', () => {
  const keywords = Array.from({ length: 20 }, (_, index) => `Index term ${index}`).concat('Dropout');
  const names = suggestConcepts({ title: 'Dropout: preventing overfitting in neural networks', keywords, abstract: 'Dropout randomly removes units.' }).map(item => item.normalized);
  assert.ok(names.includes('dropout'));
  assert.ok(names.every(name => !name.startsWith('index term')));
});

test('quote suggestions drop citation residue, trailing verbs and lone filler words', () => {
  const names = suggestConcepts({ quote: 'Despite this, Ishiguro et al. (39) reported that the human genome reported as interspersed repeats. They also make a strong improvement to graph neural networks, a strong baseline for molecular property prediction, simply by design.', title: 'Molecular representations' }).map(item => item.normalized);
  assert.ok(names.includes('graph neural networks'));
  assert.ok(names.includes('human genome'));
  for (const unwanted of ['ishiguro', 'despite', 'simply', 'human genome reported']) assert.ok(!names.includes(unwanted), unwanted);
});

test('two taggers vote on verbs: noun modifiers stay, real verbs end the phrase', () => {
  const names = quote => suggestConcepts({ quote }).map(item => item.normalized);
  const foraging = names('Prior work on exploratory search distinguishes lookup from learning, and argues that information foraging theory explains how people follow information scent.');
  assert.ok(foraging.includes('exploratory search')); assert.ok(foraging.includes('information foraging theory')); assert.ok(foraging.includes('information scent'));
  assert.ok(foraging.every(name => !/distinguishes|explains|follow/.test(name)), foraging.join(' | '));
  const modifiers = names('Users rely on prompt formulation, and others make a strong improvement to graph neural networks through reinforcement learning.');
  for (const expected of ['prompt formulation', 'graph neural networks', 'reinforcement learning']) assert.ok(modifiers.includes(expected), `${expected}: ${modifiers.join(' | ')}`);
  const tail = names('Split attention impairs learning when readers must integrate separated sources.');
  assert.ok(tail.includes('separated sources')); assert.ok(tail.includes('split attention'));
  assert.ok(tail.every(name => !/integrate|impairs/.test(name)), tail.join(' | '));
});

test('an -ing word after a noun is kept as part of a term but not as a participle clause', () => {
  const names = quote => suggestConcepts({ quote }, 8).map(item => item.normalized);
  const terms = names('We compare machine learning classifiers with protein folding and ecosystem functioning, including nutrient cycling.');
  for (const expected of ['machine learning classifiers', 'protein folding', 'ecosystem functioning', 'nutrient cycling']) assert.ok(terms.includes(expected), `${expected}: ${terms.join(' | ')}`);
  for (const [quote, fragment, kept] of [
    ['The term itself remains fluid, making an authoritative definition challenging, while readers disagree.', 'challenging', 'authoritative definition'],
    ['The authors describe errors resulting from noisy labels and the datasets remaining after filtering.', 'resulting', 'noisy labels'],
    ['Researchers observed users browsing the collection.', 'users browsing', 'collection'],
    ['The review covers factors affecting adoption.', 'factors affecting', 'adoption'],
  ]) { const found = names(quote); assert.ok(found.every(name => !name.includes(fragment)), `${fragment}: ${found.join(' | ')}`); assert.ok(found.includes(kept), `${kept}: ${found.join(' | ')}`); }
});

test('Chinese quotes are split into dictionary words, with function words, time words and lone verbs left out', () => {
  const names = suggestConcepts({ quote: '上周，Deno 宣布被 Cloudflare 收购，未来一年将只发布错误修复和安全更新，然后就彻底结束。' }).map(item => item.name);
  for (const wanted of ['错误修复', '安全更新', 'Deno', 'Cloudflare']) assert.ok(names.includes(wanted), wanted);
  for (const unwanted of ['然后就彻底结束', '宣布被', '上周', '宣布', '收购']) assert.ok(!names.includes(unwanted), unwanted);
  const affixes = suggestConcepts({ quote: '近几代 iPhone 的屏幕边缘也都带有一定的微曲面过渡。' }).map(item => item.name);
  assert.ok(affixes.includes('微曲面过渡')); assert.ok(affixes.includes('屏幕边缘')); assert.ok(!affixes.some(name => /带有|一定/.test(name)));
});

test('a work named in Chinese title marks is kept whole', () => {
  assert.equal(suggestConcepts({ quote: '四年前，我们发布了《少数派创作手册》。' })[0].name, '少数派创作手册');
});

test('a finite verb after its subject ends the term', () => {
  const names = suggestConcepts({ quote: 'The wharf sustained moderate damage during the January 2011 Brisbane floods.' }).map(item => item.normalized);
  assert.ok(names.includes('brisbane floods')); assert.ok(!names.some(name => name.includes('sustained')));
  const title = suggestConcepts({ title: 'Bacteroides–Escherichia interactions contribute to colonization resistance against Clostridioides difficile' }).map(item => item.normalized);
  assert.ok(title.includes('colonization resistance')); assert.ok(!title.some(name => name.endsWith('contribute')));
});

test('the page’s own links, emphasis and repetition lift the terms a reader would pick', () => {
  const quote = 'It is found in Baluchistan, Sind, the Punjab, Rajasthan and Bombay, where the female form flies in the dry season.';
  const context = { body: `${'The dry season shapes the flight period. '.repeat(4)}Punjab and Rajasthan are arid.`, links: ['Baluchistan', 'Punjab', 'Rajasthan', 'Bombay', 'on the page'], emphasis: [], headings: ['Distribution'] };
  const plain = suggestConcepts({ quote }).map(item => item.name);
  const read = suggestConcepts({ quote, context });
  assert.ok(read.slice(0, 5).some(item => item.name === 'dry season' && item.reasons.includes('正文反复出现')));
  assert.ok(read.find(item => item.name === 'Punjab').reasons.includes('页面链接或强调'));
  assert.ok(!read.some(item => item.name === 'on the page'), 'link text outside the sentence is not a candidate');
  assert.notDeepEqual(read.map(item => item.name), plain);
  // A linked term inside the sentence is offered as it is written there; edge punctuation and function words are cut.
  const trimmed = suggestConcepts({ quote: 'Data Availability is described in the supporting files.', context: { body: 'x '.repeat(200), links: ['Data Availability:'], emphasis: [], headings: [] } });
  assert.ok(trimmed.some(item => item.name === 'Data Availability'));
});

test('web-page body text adds article keywords only when the page links or repeats them', () => {
  const context = { body: `${'Conceptual integrity is what holds a design together. '.repeat(3)}Update runs daily. The Winchester Mystery House is a metaphor.`, links: ['Winchester Mystery House', 'Update'], emphasis: [], headings: [] };
  const names = suggestConcepts({ title: 'A podcast episode', context }).map(item => item.name);
  assert.ok(names.includes('Conceptual integrity')); assert.ok(names.includes('Winchester Mystery House'));
  assert.ok(!names.includes('runs') && !names.includes('daily'));
});
