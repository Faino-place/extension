// Keyword suggestions load on first use. Opening the panel does not load the taggers (wink, compromise)
// or the word lists; the first draft or page preview does, once per panel.
let loading = null;

/** Resolves to the concepts module with the Chinese lexicon and English frequency list set. */
export function loadConcepts(urlOf) {
  loading ||= (async () => {
    const [concepts, chinese, english] = await Promise.all([
      import('./concepts.js'),
      // Chinese part-of-speech and IDF data (jieba dictionary, bundled) and English word frequencies.
      fetch(urlOf('data/zh-lexicon.json')).then(response => response.json()).catch(() => null),
      fetch(urlOf('data/en-common.txt')).then(response => response.text()).catch(() => null),
    ]);
    if (chinese) concepts.setChineseLexicon(chinese);
    if (english) concepts.setEnglishFrequency(english);
    return concepts;
  })().catch(error => { loading = null; throw error; });
  return loading;
}
