// Page capture 1/6: the shared namespace and helpers. The capture files are classic scripts that
// src/lib/capture.js injects together with chrome.scripting.executeScript({files: PAGE_CAPTURE_FILES}), only after an
// explicit capture action. They run in the extension's isolated world of the page and share only the page-global
// FainoCapture namespace. Each file is wrapped in a function, so injecting it again declares nothing twice.
(() => {
  const ns = globalThis.FainoCapture ||= {};
  // One set per capture: bounded() adds a warning to this capture for every value it shortens.
  ns.tools = () => {
    const warnings = [];
    const normalize = value => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    const bounded = (value, maximum, label) => {
      if (value.length <= maximum) return value;
      warnings.push(`${label}已截取至 ${maximum} 个字符，请在保存前检查。`);
      return value.slice(0, maximum).replace(/[\uD800-\uDBFF]$/, '');
    };
    const safeURL = (value, base = location.href) => {
      try { const url = new URL(value, base); return /^https?:$/.test(url.protocol) ? url.href : ''; }
      catch { return ''; }
    };
    const excludedArticleContent = 'aside, nav, [role="dialog"], [role="tooltip"], [role="doc-bibliography"], [role="doc-biblioentry"], .references, .reference, .Reference, .ReferenceLinks, .bibliography, .ref-list, .reference-list, #references, #bibliography, .reference-popup, .reference-card, .popover, .Popover, .recommendations, .recommended-articles, .related-articles, .related-content, [data-xocs-content-type="reference"]';
    const doiFrom = value => {
      let raw = String(value || '');
      try {
        if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(raw)) raw = decodeURIComponent(new URL(raw).pathname.slice(1));
      } catch { /* Keep literal DOI text when URL decoding is unavailable. */ }
      const match = raw.match(/\b10\.\d{4,9}\/[^\s<>"?#]+/i);
      if (!match) return '';
      let doi = match[0].replace(/[.,;]+$/, '');
      while (doi.endsWith(')') && (doi.match(/\)/g)?.length || 0) > (doi.match(/\(/g)?.length || 0)) doi = doi.slice(0, -1);
      return bounded(doi, 1000, 'DOI');
    };
    const citationLabelFrom = value => {
      const label = normalize(value);
      return /\p{L}/u.test(label) && /\b(?:1[5-9]|20|21)\d{2}[a-z]?\b/i.test(label)
        ? bounded(label, 200, '作者年份标注') : '';
    };
    return { warnings, normalize, bounded, safeURL, excludedArticleContent, doiFrom, citationLabelFrom };
  };
})();
