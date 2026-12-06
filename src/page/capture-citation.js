// Page capture 5/6: a citation link's target and the sentence that cites it (mode 'citation'), and finding a saved
// quote on the page again.
(() => {
  const ns = globalThis.FainoCapture ||= {};
  ns.citation = (options, { warnings, normalize, bounded, safeURL, doiFrom, citationLabelFrom, mode, currentURL, currentTitle, selection, selectedText }) => {
    const bibliographySelector = '[role="doc-bibliography"], [role="doc-biblioentry"], .bibliography, .references, .ref-list, .reference-list, .ltx_bibliography, .csl-bib-body, #references, #bibliography, #refs, .bibliolist, #references-list, #reference-list, .c-article-references, .References, section.ref-list';
    const isBibliography = element => Boolean(element?.closest(bibliographySelector)) || Boolean(element?.closest('li[id]')?.id.match(/^(?:ref|bib|b\d)/i));
    const fullURL = value => { try { return new URL(value, location.href); } catch { return null; } };
    const equalURL = (left, right) => {
      const a = fullURL(left), b = fullURL(right);
      return Boolean(a && b && a.href === b.href);
    };
    const allAnchors = Array.from(document.querySelectorAll('a[href]'));
    let requestedLink = String(options.linkUrl || '');
    if (!requestedLink && selection?.rangeCount) {
      const range = selection.getRangeAt(0);
      const anchors = allAnchors.filter(anchor => {
        try { return range.intersectsNode(anchor); } catch { return false; }
      });
      if (anchors.length === 1) requestedLink = anchors[0].href;
    }
    const result = { mode, target: { url: '', title: '' }, source: { url: currentURL, title: currentTitle, quote: '', anchor: { exact: '', prefix: '', suffix: '', fragment: '' } }, quote: '', warnings };
    if (!requestedLink) {
      warnings.push('未能识别引用链接，请选择引用链接，或手动填写目标网址。');
      return result;
    }

    const parsedLink = fullURL(requestedLink);
    if (!parsedLink || !/^https?:$/.test(parsedLink.protocol)) {
      warnings.push('这条引用不是 HTTP 或 HTTPS 网页链接，请手动填写目标网址。');
      return result;
    }
    const pageURL = fullURL(location.href);
    const isLocalReference = parsedLink.origin === pageURL.origin && parsedLink.pathname === pageURL.pathname && parsedLink.search === pageURL.search && Boolean(parsedLink.hash);
    let reference = null;
    let sourceAnchors = allAnchors.filter(anchor => equalURL(anchor.getAttribute('href'), requestedLink) && !isBibliography(anchor));
    if (isLocalReference) {
      let identifier = parsedLink.hash.slice(1);
      try { identifier = decodeURIComponent(identifier); } catch { /* Keep the original id. */ }
      reference = document.getElementById(identifier) || document.getElementsByName(identifier)[0] || null;
      if (reference) {
        // IDs are often on an empty span nested inside the bibliography entry.
        reference = reference.closest('[role="doc-biblioentry"], li, .ref, .reference, .bibitem, .bibentry, .ltx_bibitem, .csl-entry, .biblioentry, .circle-list__item') || reference;
        if (!normalize(reference.textContent) && reference.parentElement) reference = reference.parentElement;
      } else warnings.push('未能找到参考文献条目，请手动填写目标网址。');
    } else {
      result.target.url = parsedLink.href;
      // Right-clicking an external link inside a bibliography can still map back
      // to a unique body citation. Never use bibliography prose as source context.
      const bibliographyAnchor = allAnchors.find(anchor => equalURL(anchor.href, requestedLink) && isBibliography(anchor));
      if (!sourceAnchors.length && bibliographyAnchor) {
        reference = bibliographyAnchor.closest('[role="doc-biblioentry"], li, .ref, .reference, .bibitem, .bibentry, .ltx_bibitem, .csl-entry, .biblioentry, .circle-list__item') || bibliographyAnchor.parentElement;
        const ids = new Set([reference?.id, ...Array.from(reference?.querySelectorAll('[id]') || []).map(node => node.id)].filter(Boolean));
        sourceAnchors = allAnchors.filter(anchor => {
          if (isBibliography(anchor)) return false;
          const url = fullURL(anchor.href);
          if (!url || url.origin !== pageURL.origin || url.pathname !== pageURL.pathname || url.search !== pageURL.search) return false;
          let id = url.hash.slice(1);
          try { id = decodeURIComponent(id); } catch { /* Compare as given. */ }
          return ids.has(id);
        });
      }
    }

    // Buttons publishers attach to a reference ("Go to article", "CAS", "Google Scholar") are not its title.
    const genericLinkLabel = /^[\[(]?(?:\d+|doi|pdf|html|full[- ]?text(?: links?)?|view(?: article| record| in article)?|go to (?:article|reference|citation)|article|link|links|crossref|cross ref|google scholar|scholar|pubmed(?: central)?|pmc|pmc free article|free (?:pmc )?article|europe pmc|medline|cas|ads|isi|web of science|scopus|mathscinet|math|zbmath|open ?url|find it|publisher(?: site| full text)?|download|export citation|abstract|preprint|open access|reference|ref|https?:\/\/.*|10\.\d{4,9}\/.*|arxiv\s*:.*)[\])]?$/i;
    const descriptiveLinkTitle = anchor => {
      const explicitTitle = normalize(anchor?.getAttribute('title'));
      const title = explicitTitle || normalize(anchor?.textContent);
      if (!title || genericLinkLabel.test(title)) return '';
      if (!explicitTitle && citationLabelFrom(title)) return '';
      return bounded(title, 500, '文章标题');
    };
    if (reference) {
      const referenceLinks = [...(reference.matches('a[href]') ? [reference] : []), ...reference.querySelectorAll('a[href]')];
      const external = referenceLinks.map(anchor => ({ anchor, url: safeURL(anchor.href) })).filter(({ url }) => {
        if (!url) return false;
        const parsed = fullURL(url);
        return !(parsed.origin === pageURL.origin && parsed.pathname === pageURL.pathname && parsed.search === pageURL.search && parsed.hash);
      });
      const preferred = external.find(({ url }) => /^https?:\/\/(?:dx\.)?doi\.org\//i.test(url))
        || external.find(({ anchor }) => Boolean(anchor.querySelector('cite, .title, .article-title')) || /title|full.?text/i.test(anchor.className))
        || external.find(({ url }) => !/scholar\.google\.|google\.[^/]+\/search|search\?/i.test(url))
        || external[0];
      if (!result.target.url) result.target.url = preferred?.url || '';
      let referenceTitle = normalize(reference.querySelector('[itemprop="name"], .article-title, .ref-title, .citation-title, .title, cite')?.textContent);
      // LaTeXML (including arXiv HTML) often has authors, title, publication in
      // separate bibblocks, with no semantic title element or outbound link.
      if (!referenceTitle && reference.matches('.ltx_bibitem')) {
        const blocks = Array.from(reference.querySelectorAll(':scope > .ltx_bibblock'));
        const candidate = normalize(blocks[1]?.textContent);
        if (candidate.length > 8 && !/^(?:URL\b|https?:|doi\b|arxiv\s*:|10\.\d{4,9}\/)/i.test(candidate)) {
          referenceTitle = candidate.replace(/\.$/, '');
          warnings.push('文章标题从参考文献排版中提取，请确认准确性。');
        }
      }
      result.target.title = bounded(referenceTitle || descriptiveLinkTitle(preferred?.anchor), 500, '文章标题');
      const referenceText = normalize(reference.textContent);
      // The entry as printed, without the publisher's link buttons, for the form and for author/year parsing.
      const printed = reference.cloneNode(true);
      printed.querySelectorAll('a, button').forEach(node => { if (genericLinkLabel.test(normalize(node.textContent))) node.remove(); });
      printed.querySelectorAll('script, style, [aria-hidden="true"], .visually-hidden, .sr-only').forEach(node => node.remove());
      const printedText = normalize(printed.textContent);
      if (printedText.length >= 20) result.referenceText = bounded(printedText.slice(0, 2000), 2000, '参考文献');
      const doi = doiFrom(result.target.url) || doiFrom(referenceText);
      // Link templates such as {openurl} are not identifiers.
      if (doi && !/[{}]|%7b/i.test(doi)) result.target.doi = doi;
      if (/[{}]|%7b/i.test(result.target.url)) result.target.url = '';
      if (!result.target.url && result.target.doi && doi.length < 1000) result.target.url = `https://doi.org/${doi}`;
      if (!result.target.url) {
        const arxiv = referenceText.match(/\barxiv\s*:\s*((?:\d{4}\.\d{4,5}|[a-z][a-z.\-]+\/\d{7})(?:v\d+)?)/i);
        if (arxiv) result.target.url = `https://arxiv.org/abs/${arxiv[1]}`;
      }
      if (!result.target.url) warnings.push('这条参考文献中没有可用的文章链接，请手动填写目标网址。');
    }

    const blockFor = anchor => anchor.closest('p, li, blockquote, figcaption, td, dd, .para, .paragraph, [role="paragraph"]') || anchor.parentElement;
    // Selection can identify one of several citations, but text shared by two
    // contexts is not evidence for choosing one of them.
    let chosenAnchor = sourceAnchors.length === 1 ? sourceAnchors[0] : null;
    if (sourceAnchors.length > 1) {
      if (selection?.rangeCount && !selection.isCollapsed) {
        const range = selection.getRangeAt(0);
        const intersecting = sourceAnchors.filter(anchor => { try { return range.intersectsNode(anchor); } catch { return false; } });
        if (intersecting.length === 1) chosenAnchor = intersecting[0];
      }
      if (!chosenAnchor && selectedText) {
        const matching = sourceAnchors.filter(anchor => normalize(blockFor(anchor)?.textContent).includes(selectedText));
        if (matching.length === 1) chosenAnchor = matching[0];
      }
      if (!chosenAnchor) warnings.push('这篇文献被多次引用，无法确定具体语境。请选中所需引用句后再添加，或手动补充原文。');
    }
    // The literal in-text citation is more trustworthy than parsing authors out
    // of a bibliography paragraph. Identical repeated labels identify a paper
    // without pretending to identify which source sentence the user intended.
    const matchingLabels = [...new Set(sourceAnchors.map(anchor => citationLabelFrom(anchor.textContent)).filter(Boolean))];
    const chosenLabel = chosenAnchor ? citationLabelFrom(chosenAnchor.textContent) : matchingLabels.length === 1 ? matchingLabels[0] : '';
    if (chosenLabel) result.target.citationLabel = chosenLabel;
    if (!result.target.title && chosenAnchor && !isLocalReference) result.target.title = descriptiveLinkTitle(chosenAnchor);
    if (!result.target.doi) {
      const doi = doiFrom(result.target.url);
      // Link templates such as {openurl} are not identifiers.
      if (doi && !/[{}]|%7b/i.test(doi)) result.target.doi = doi;
      if (/[{}]|%7b/i.test(result.target.url)) result.target.url = '';
    }
    if (!chosenAnchor) {
      if (!sourceAnchors.length) warnings.push('未能识别正文中的引用句，请手动补充原文。');
      return result;
    }

    const block = blockFor(chosenAnchor);
    const blockText = normalize(block?.textContent);
    let quote = '';
    let offset = 0;
    try {
      const before = document.createRange();
      before.selectNodeContents(block);
      before.setEndBefore(chosenAnchor);
      // Trimming the prefix loses one trailing space, so restore that boundary.
      const prefix = before.toString().replace(/\s+/g, ' ').trimStart();
      offset = prefix.length;
    } catch { offset = Math.max(0, blockText.indexOf(normalize(chosenAnchor.textContent))); }
    const anchorLength = normalize(chosenAnchor.textContent).length;
    if (selectedText && blockText.includes(selectedText) && selectedText.length > anchorLength + 12) {
      const start = blockText.indexOf(selectedText);
      if (start <= offset && start + selectedText.length >= offset + anchorLength) quote = selectedText;
    }
    if (!quote && blockText) {
      // Sentence boundaries keep inline citations with the sentence before them.
      // Avoid splitting common academic abbreviations and decimal numbers.
      const boundaries = [0];
      const endings = /[.!?。！？](?:["”’')\]]*)\s+|[。！？]/g;
      let match;
      while ((match = endings.exec(blockText))) {
        const preceding = blockText.slice(Math.max(0, match.index - 12), match.index + 1);
        if (/(?:\b(?:et al|e\.g|i\.e|Dr|Mr|Mrs|Prof|Fig|Eq|vs|al)|\b[A-Z])\.$/i.test(preceding)) continue;
        boundaries.push(match.index + match[0].length);
      }
      boundaries.push(blockText.length);
      for (let i = 0; i < boundaries.length - 1; i++) {
        if (offset >= boundaries[i] && offset < boundaries[i + 1]) {
          quote = blockText.slice(boundaries[i], boundaries[i + 1]).trim();
          break;
        }
      }
      quote ||= blockText;
    }
    if (quote.length > 1800) {
      warnings.push('周围段落过长，请选中准确的引用句，或手动补充原文。');
      quote = '';
    }
    const quoteStart = quote ? blockText.indexOf(quote) : -1;
    const prefix = quoteStart >= 0 ? blockText.slice(Math.max(0, quoteStart - 64), quoteStart) : '';
    const suffix = quoteStart >= 0 ? blockText.slice(quoteStart + quote.length, quoteStart + quote.length + 64) : '';
    result.quote = quote;
    result.source.quote = quote;
    result.source.anchor = { exact: quote, prefix, suffix, fragment: quote ? `#:~:text=${encodeURIComponent(quote)}` : '' };
    return result;
  };

  /** Locate only after the user asks to revisit a saved quote. No persistent DOM state. */
  ns.locateQuote = (anchor = {}) => {
    const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
    const exact = normalize(anchor.exact);
    if (!exact) return { found: false, reason: '没有保存原文。' };
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.parentElement?.closest('script, style, noscript, template, [hidden], [aria-hidden="true"]')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    // Keep a normalized character-to-DOM map so inline links and whitespace do
    // not prevent an exact saved sentence from being found again.
    const positions = [];
    let text = '';
    let node;
    while ((node = walker.nextNode())) {
      for (let index = 0; index < node.nodeValue.length; index++) {
        const char = node.nodeValue[index];
        if (/\s/.test(char)) {
          if (text && !text.endsWith(' ')) { text += ' '; positions.push({ node, index }); }
        } else { text += char; positions.push({ node, index }); }
      }
    }
    const matches = [];
    let start = text.indexOf(exact);
    while (start !== -1) {
      matches.push(start);
      start = text.indexOf(exact, start + 1);
    }
    if (!matches.length) return { found: false, reason: '当前页面中没有找到保存的原文。' };
    const prefix = normalize(anchor.prefix), suffix = normalize(anchor.suffix);
    let candidates = matches;
    if (matches.length > 1 && (prefix || suffix)) {
      candidates = matches.filter(index => (!prefix || text.slice(Math.max(0, index - prefix.length - 1), index).trimEnd().endsWith(prefix)) && (!suffix || text.slice(index + exact.length, index + exact.length + suffix.length + 1).trimStart().startsWith(suffix)));
    }
    if (candidates.length !== 1) return { found: false, reason: '这段原文出现多次，无法唯一定位。' };
    const first = positions[candidates[0]], last = positions[candidates[0] + exact.length - 1];
    if (!first || !last) return { found: false, reason: '无法在当前页面定位这段原文。' };
    const range = document.createRange();
    range.setStart(first.node, first.index);
    range.setEnd(last.node, last.index + 1);
    first.node.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (globalThis.CSS?.highlights && typeof Highlight !== 'undefined') {
      const name = `reading-trail-${Date.now()}`;
      const style = document.createElement('style');
      style.textContent = `::highlight(${name}) { background: #f8d66d; color: #172322; }`;
      document.head.append(style);
      CSS.highlights.set(name, new Highlight(range));
      setTimeout(() => { CSS.highlights.delete(name); style.remove(); }, 4500);
    } else {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      setTimeout(() => {
        if (selection.rangeCount && selection.getRangeAt(0) === range) selection.removeAllRanges();
      }, 4500);
    }
    return { found: true };
  };
})();
