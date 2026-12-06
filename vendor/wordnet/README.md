# WordNet (derived word lists)

`src/lib/ing-lexicon.js` contains two word lists extracted from [WordNet 3.0](https://wordnet.princeton.edu/):
single-word lemmas ending in "-ing" that have a noun sense, and those that have an adjective sense. Nothing else from
WordNet is included. The licence is alongside.

Regenerate with NLTK: iterate `wordnet.all_synsets()`, collect lower-case alphabetic lemma names of six or more
letters ending in "ing", by part of speech (`n` for nouns, `a`/`s` for adjectives).
