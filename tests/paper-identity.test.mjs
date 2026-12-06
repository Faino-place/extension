import test from 'node:test';
import assert from 'node:assert/strict';
import { paperKeys, samePaper } from '../src/lib/paper-identity.js';

const same = (a, b) => samePaper(paperKeys(a), paperKeys(b));

test('an article page and its PDF name the same paper', () => {
  assert.ok(same('https://arxiv.org/abs/2410.01234', 'https://arxiv.org/pdf/2410.01234v3'));
  assert.ok(same('https://aclanthology.org/2024.acl-long.12/', 'https://aclanthology.org/2024.acl-long.12.pdf'));
  assert.ok(same('https://pmc.ncbi.nlm.nih.gov/articles/PMC6342234/', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6342234/pdf/APS3-7-e01211.pdf'));
  assert.ok(same('https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0313946', 'https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0313946&type=printable'));
  assert.ok(same('https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2024.1234567/full', 'https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2024.1234567/pdf'));
  assert.ok(same('https://www.nature.com/articles/s41467-024-51234-x', 'https://www.nature.com/articles/s41467-024-51234-x.pdf'));
  assert.ok(same('https://www.biorxiv.org/content/10.1101/2024.01.02.573000v2', 'https://www.biorxiv.org/content/10.1101/2024.01.02.573000v1.full.pdf'));
  assert.ok(samePaper(paperKeys('https://arxiv.org/pdf/2410.01234', ''), paperKeys('https://example.org/x', '10.48550/arXiv.2410.01234')));
});

test('different papers and ordinary pages do not match', () => {
  assert.ok(!same('https://arxiv.org/abs/2410.01234', 'https://arxiv.org/abs/2410.01235'));
  assert.ok(!same('https://aclanthology.org/2024.acl-long.12/', 'https://aclanthology.org/2024.acl-long.13.pdf'));
  assert.equal(paperKeys('https://paulgraham.com/vb.html').size, 0);
  assert.equal(paperKeys('https://en.wikipedia.org/wiki/Monotyping').size, 0);
});
