// Page capture 6/6, injected last: FainoCapture.capture(options) reads the page with the other five files.
// src/lib/capture.js calls it right after injecting them, with func: options => globalThis.FainoCapture.capture(options).
(() => {
  const ns = globalThis.FainoCapture ||= {};
  ns.capture = (options = {}) => {
    const mode = ['page', 'selection', 'citation'].includes(options.mode) ? options.mode : 'page';
    const tools = ns.tools();
    const { warnings, normalize, bounded, safeURL } = tools;
    if (mode !== 'citation') {
      const embedded = document.querySelector('embed[type="application/pdf" i], object[type="application/pdf" i]');
      const nativePDF = /application\/pdf/i.test(document.contentType || '');
      const primaryPDF = embedded && !document.querySelector('article, main h1, meta[name="citation_title" i]')
        && normalize(document.body?.innerText).length < 500 && (embedded.parentElement === document.body || embedded.id === 'plugin');
      if (nativePDF || primaryPDF) {
        const pdfURL = safeURL(nativePDF ? location.href : embedded.getAttribute('src') || embedded.getAttribute('data') || location.href);
        if (pdfURL) return {mode, target: {url: pdfURL, title: ''}, source: null, quote: '', warnings, pdfURL};
      }
    }
    const { currentURL, currentTitle, primaryRoot, scholarly, documentDOI, pageCitationLabel, authors, year, keywords, abstract, unsettled } = ns.pageMetadata(options, mode, tools);
    const selection = window.getSelection();
    const selectedText = bounded(normalize(options.selectionText || selection?.toString()), 6000, '选中文字');
    if (mode !== 'citation') {
      if (!currentURL) warnings.push('只能保存 HTTP 或 HTTPS 网页，请手动填写有效链接。');
      const citationLabel = pageCitationLabel();
      const readingContext = ns.readingContext(primaryRoot, tools.excludedArticleContent);
      const media = ns.media();
      const visual = ns.visual(options);
      if (media && media.kind === 'video') { const node = [...document.querySelectorAll('video')].sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0]; if (node) { const box = node.getBoundingClientRect(); media.region = { x: Math.max(0, box.left), y: Math.max(0, box.top), width: Math.min(innerWidth, box.right) - Math.max(0, box.left), height: Math.min(innerHeight, box.bottom) - Math.max(0, box.top) }; } }
      return { mode, ...(media ? { media } : {}), ...(visual ? { visual } : {}), target: { url: currentURL, title: currentTitle, ...(readingContext ? { context: readingContext } : {}), ...(scholarly ? { scholarly: true } : {}), ...(documentDOI ? { doi: documentDOI } : {}), ...(citationLabel ? { citationLabel } : {}), ...(authors.length ? { authors } : {}), ...(year ? { year } : {}), ...(keywords.length ? {keywords} : {}), ...(abstract ? {abstract} : {}) }, source: null, quote: selectedText, warnings, ...(unsettled() ? { unsettled: true } : {}) };
    }

    return ns.citation(options, { ...tools, mode, currentURL, currentTitle, selection, selectedText });
  };
})();
