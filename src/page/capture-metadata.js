// Page capture 2/6: what the page says about itself (title, authors, year, DOI, keywords, abstract), from meta tags,
// JSON-LD and the visible header; and the reading context for keyword suggestions.
(() => {
  const ns = globalThis.FainoCapture ||= {};
  ns.pageMetadata = (options, mode, { warnings, normalize, bounded, safeURL, excludedArticleContent, doiFrom }) => {
    const cleanMetaKey = value => normalize(value).toLowerCase().replace(/[._:\s-]/g, '');
    const metadata = new Map();
    for (const meta of document.head?.querySelectorAll('meta[name], meta[property]') || []) {
      const key = cleanMetaKey(meta.getAttribute('name') || meta.getAttribute('property'));
      const value = normalize(meta.getAttribute('content'));
      if (value) metadata.set(key, [...(metadata.get(key) || []), value]);
    }
    const metaValues = (...names) => {
      for (const name of names) {
        const values = metadata.get(cleanMetaKey(name));
        if (values?.length) return values;
      }
      return [];
    };
    const firstMeta = (...names) => metaValues(...names)[0] || '';
    const allMetaValues = (...names) => names.flatMap(name => metadata.get(cleanMetaKey(name)) || []);
    const yearFrom = value => {
      const matches = normalize(value).match(/\b(?:1[5-9]|20|21)\d{2}\b/g);
      return matches?.at(-1) || '';
    };
    const authorNames = values => [...new Set(values.filter(value => typeof value === 'string').map(normalize)
      .filter(value => value && /\p{L}/u.test(value) && !/^https?:\/\//i.test(value)))].slice(0, 200)
      .map(value => bounded(value, 200, '作者姓名'));
    const primaryHeading = ['.content-meta-title-authors h1', 'h1 .title-text', 'main h1', '#main-content h1', 'article h1', '[role="main"] h1', 'h1']
      // Only headings a reader can see: pages keep hidden notices ("Cookies must be enabled") in <h1> too.
      .map(selector => [...document.querySelectorAll(selector)].find(node => !node.closest(excludedArticleContent) && !node.closest('noscript,[hidden],[aria-hidden="true"]') && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden')).find(Boolean);
    const primaryRoot = primaryHeading?.closest('article, main, #main-content, [role="main"]')
      || document.querySelector('main, #main-content, article, [role="main"]') || document.body;
    const bodyStart = primaryRoot?.querySelector('.article-body, .article__body, #body, .Body, section[id^="sec"], section[id^="s0"]');
    const isHeaderNode = node => Boolean(node && primaryRoot?.contains(node) && !node.closest(excludedArticleContent)
      && (!bodyStart || Boolean(node.compareDocumentPosition(bodyStart) & Node.DOCUMENT_POSITION_FOLLOWING)));
    // Headings can carry controls ("[编辑]" edit links on Chinese Wikipedia, buttons, hidden labels): read the title only.
    const headingText = node => { if (!node) return ''; const copy = node.cloneNode(true); copy.querySelectorAll('.mw-editsection, [class*="editsection"], .edit-link, button, [aria-hidden="true"], .sr-only, .visually-hidden, script, style').forEach(item => item.remove()); return normalize(copy.textContent); };
    const visibleTitle = headingText(primaryHeading);
    const scholarlyTitle = firstMeta('citation_title', 'dc.title', 'dcterms.title', 'prism.title');
    const metaDOI = allMetaValues('citation_doi', 'prism.doi', 'dc.identifier', 'dcterms.identifier').map(doiFrom).find(Boolean) || '';

    // Match structured Article metadata to this document. A first DOI or Author
    // anywhere on the page can belong to a reference or recommendation instead.
    const identityURL = value => {
      if (typeof value !== 'string') return '';
      try {
        const url = new URL(value, location.href);
        if (!/^https?:$/.test(url.protocol) || /(?:ref|bib|cite|recommend|related)/i.test(url.hash)) return '';
        url.hash = ''; return url.href;
      } catch { return ''; }
    };
    const pageIdentities = new Set([identityURL(location.href)]);
    const canonical = document.head?.querySelector('link[rel="canonical" i]')?.href;
    if (canonical) pageIdentities.add(identityURL(canonical));
    pageIdentities.delete('');
    const identitiesIn = value => Array.isArray(value) ? value.flatMap(identitiesIn) : typeof value === 'string' ? [identityURL(value)] : value && typeof value === 'object' ? [identityURL(value['@id']), identityURL(value.url)] : [];
    const matchesPage = value => identitiesIn(value).some(url => url && pageIdentities.has(url));
    const matchesWholePage = value => {
      if (typeof value !== 'string') return false;
      try { return !new URL(value, location.href).hash && matchesPage(value); }
      catch { return false; }
    };
    const articleTypes = new Set(['Article', 'ScholarlyArticle', 'TechArticle', 'NewsArticle', 'BlogPosting', 'MedicalScholarlyArticle']);
    const structuredNodes = [], nodesById = new Map(), explicitMainIds = new Set();
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      if (script.closest(excludedArticleContent) || script.textContent.length > 1000000) continue;
      try {
        const queue = [JSON.parse(script.textContent)];
        for (let cursor = 0; cursor < queue.length && cursor < 4000; cursor++) {
          const value = queue[cursor];
          if (!value || typeof value !== 'object') continue;
          if (Array.isArray(value)) { queue.push(...value); continue; }
          structuredNodes.push(value);
          // Later @id-only references must not replace the actual Person/Article.
          if (typeof value['@id'] === 'string' && Object.keys(value).length > Object.keys(nodesById.get(value['@id']) || {}).length) nodesById.set(value['@id'], value);
          const types = [].concat(value['@type'] || '');
          if (types.includes('WebPage') && (matchesPage(value.url) || matchesPage(value['@id']))) {
            for (const main of [].concat(value.mainEntity || [])) {
              if (typeof main === 'string') explicitMainIds.add(main);
              else if (main && typeof main === 'object') {
                if (main['@id']) explicitMainIds.add(main['@id']);
                if ([].concat(main['@type'] || '').some(type => articleTypes.has(type))) explicitMainIds.add(main);
              }
            }
          }
          for (const child of Object.values(value)) if (child && typeof child === 'object') queue.push(child);
        }
      } catch { /* Malformed publisher metadata does not prevent a manual add. */ }
    }
    const titleKey = value => normalize(value).toLocaleLowerCase();
    const titleIdentities = new Set([scholarlyTitle, visibleTitle].filter(Boolean).map(titleKey));
    const structuredDOI = item => {
      const identifiers = [item?.doi, item?.identifier, item?.sameAs, item?.url].flat(2);
      for (const identifier of identifiers) {
        const raw = typeof identifier === 'string' ? identifier : identifier && typeof identifier === 'object' && /doi/i.test(String(identifier.propertyID || identifier.name || '')) ? identifier.value : '';
        const doi = doiFrom(raw);
        if (doi) return doi;
      }
      return '';
    };
    const candidates = structuredNodes.filter(item => [].concat(item['@type'] || '').some(type => articleTypes.has(type))).map(item => {
      const title = normalize(item.headline || item.name);
      // An Article @id such as #card-2 only identifies a node in this JSON-LD
      // document. It does not establish that the node describes the main paper.
      let score = matchesWholePage(item.url) ? 10 : matchesWholePage(item['@id']) ? 4 : 0;
      if (matchesPage(item.mainEntityOfPage)) score += 10;
      if (explicitMainIds.has(item) || explicitMainIds.has(item['@id'])) score += 15;
      if (title && titleIdentities.has(titleKey(title))) score += 12;
      if (metaDOI && structuredDOI(item).toLowerCase() === metaDOI.toLowerCase()) score += 12;
      return { item, score };
    }).filter(candidate => candidate.score > 0).sort((a, b) => b.score - a.score);
    // Single-page sites change the address without updating <head>: when the declared canonical page is another page,
    // its og:title and structured data describe that page, not this one.
    const pageKey = value => { try { const url = new URL(value, location.href); url.hash = ''; for (const name of [...url.searchParams.keys()]) if (/^(utm_|t$|pp$|si$|feature$|ref$|fbclid$|gclid$)/.test(name)) url.searchParams.delete(name); return `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}?${url.searchParams}`; } catch { return ''; } };
    const declared = document.querySelector('meta[property="og:url"]')?.content || document.querySelector('link[rel="canonical"]')?.href || '';
    const staleHead = Boolean(declared && pageKey(declared) && pageKey(declared) !== pageKey(location.href) && new URL(declared, location.href).pathname === location.pathname && new URL(declared, location.href).search !== '' );
    const articleData = staleHead ? null : candidates.length && (candidates.length === 1 || candidates[0].score > candidates[1].score) ? candidates[0].item : null;
    const structuredAuthorName = (author, seen = new Set()) => {
      if (seen.has(author)) return '';
      seen.add(author);
      if (typeof author === 'string') return nodesById.has(author) ? structuredAuthorName(nodesById.get(author), seen) : author;
      if (!author || typeof author !== 'object') return '';
      const resolved = !author.name && !author.familyName && author['@id'] && nodesById.get(author['@id']);
      if (resolved && resolved !== author) return structuredAuthorName(resolved, seen);
      return typeof author.name === 'string' ? author.name : [author.givenName, author.familyName].filter(value => typeof value === 'string').join(' ');
    };
    // Organisations and collective credits are not authors: Wikipedia names "Contributors to Wikimedia projects".
    const personAuthor = author => !(author && typeof author === 'object' && /Organi[sz]ation|Corporation|NewsMediaOrganization/.test([].concat(author['@type'] || []).join(' ')));
    const collective = name => /^(contributors? to|the editors of|editors of|staff|team)\b/i.test(String(name || '').trim());
    const jsonAuthors = authorNames([].concat(articleData?.author || []).filter(personAuthor).map(author => structuredAuthorName(author)).filter(name => !collective(name)));
    const metaAuthors = authorNames(metaValues('citation_author', 'citation_authors', 'dc.creator', 'dcterms.creator', 'prism.author').flatMap(value => value.split(/\s*;\s*/)));
    const visibleAuthors = [];
    const authorGroups = [...(primaryRoot?.querySelectorAll('.content-meta-title-authors .author-group, #author-group, .article-header .author-group, header .author-group') || [])].filter(isHeaderNode);
    for (const group of authorGroups) {
      for (const author of group.querySelectorAll('[data-xocs-content-type="author"], .author, [itemprop="author"]')) {
        if (author.closest(excludedArticleContent)) continue;
        const given = normalize(author.querySelector('.given-name, [itemprop="givenName"]')?.textContent);
        const surname = normalize(author.querySelector('.surname, [itemprop="familyName"]')?.textContent);
        const explicit = normalize(author.querySelector('.author-name, [itemprop="name"]')?.textContent);
        const name = [given, surname].filter(Boolean).join(' ') || explicit;
        if (name) visibleAuthors.push(name);
      }
    }
    const headerAuthors = authorNames(visibleAuthors);
    const authors = metaAuthors.length ? metaAuthors : jsonAuthors.length ? jsonAuthors : headerAuthors.length ? headerAuthors : authorNames(metaValues('author').flatMap(value => value.split(/\s*;\s*/)));
    let year = allMetaValues('citation_publication_date', 'citation_date', 'citation_year', 'prism.publicationDate', 'dc.issued', 'dcterms.issued', 'dc.date').map(yearFrom).find(Boolean) || yearFrom(articleData?.datePublished);
    if (!year) {
      const dates = [...(primaryRoot?.querySelectorAll('[itemprop="datePublished"], time[datetime], .publication-date, .publication-volume, .vol-issue, #publication .vol-issue') || [])].filter(isHeaderNode);
      year = dates.map(node => yearFrom(node.getAttribute('datetime') || node.getAttribute('content') || node.textContent)).find(Boolean) || '';
    }
    let documentDOI = metaDOI || structuredDOI(articleData);
    if (!documentDOI) {
      const links = [...(primaryRoot?.querySelectorAll('a[aria-describedby="doi-link-tooltip"], #doi-link, a.doi, .doi a, .Doi a, .article-doi, [data-testid="doi-link"], [data-testid="article-doi"], header a[href*="doi.org/"], .article-header a[href*="doi.org/"]') || [])].filter(isHeaderNode);
      documentDOI = links.map(node => doiFrom(node.getAttribute('href') || node.textContent)).find(Boolean) || '';
    }
    const arxivId = (firstMeta('citation_arxiv_id') || (location.hostname.replace(/^(?:www|export)\./, '') === 'arxiv.org' ? location.pathname.match(/^\/(?:abs|html)\/((?:\d{4}\.\d{4,5})|(?:[a-z-]+(?:\.[A-Z]{2})?\/\d{7}))(?:v\d+)?\/?$/i)?.[1] : '') || '').replace(/v\d+$/i, '');
    if (arxivId) {
      const digits = arxivId.match(/(\d{2})\d{2}(?:\.\d{4,5}|\d{3})$/)?.[1];
      if (!year && digits) year = `${Number(digits) >= 91 ? 19 : 20}${digits}`;
      if (!authors.length) {
        const listed = [...document.querySelectorAll('.ltx_authors .ltx_personname')].flatMap(node => {
          const copy = node.cloneNode(true);
          copy.querySelectorAll('sup, .ltx_note, .ltx_contact, a').forEach(child => child.remove());
          copy.querySelectorAll('br').forEach(child => child.replaceWith('\n'));
          return copy.textContent.split(/\n|,|;|\band\b|&/);
        }).map(value => normalize(value).replace(/[\d*†‡§¶∗]+/g, '').trim())
          .filter(value => /^(?:\p{Lu}[\p{L}’'.-]*\s+){1,4}\p{Lu}[\p{L}’'.-]*$/u.test(value) && !/\b(?:university|institute|laborator|research|college|school|department|cent(?:er|re)|academy|inc|ltd|ai)\b/i.test(value));
        authors.push(...authorNames(listed));
      }
    }
    // ACM and other Atypon readers state authors as RDFa in the header, with the date beside them.
    if (!authors.length) {
      const people = [...document.querySelectorAll('.contributors [property="author"][typeof="Person"], header [property="author"][typeof="Person"]')].filter(node => !node.closest('.dropBlock__holder, [role="dialog"]') && !node.closest(excludedArticleContent));
      authors.push(...authorNames(people.map(node => [node.querySelector('[property="givenName"]')?.textContent, node.querySelector('[property="familyName"]')?.textContent].map(normalize).filter(Boolean).join(' ') || normalize(node.querySelector('[property="name"]')?.textContent))));
    }
    if (!year) year = yearFrom(document.querySelector('.core-date-published')?.textContent) || '';
    // IEEE Xplore keeps the record in a page script rather than in meta tags.
    if (location.hostname === 'ieeexplore.ieee.org' && (!authors.length || !documentDOI || !year)) {
      try {
        const source = [...document.scripts].map(script => script.textContent).find(text => /xplGlobal\.document\.metadata\s*=/.test(text)) || '';
        const record = JSON.parse(source.match(/xplGlobal\.document\.metadata\s*=\s*(\{[\s\S]*?\});\s*(?:\n|$)/)?.[1] || 'null');
        if (record) {
          if (!authors.length && Array.isArray(record.authors)) authors.push(...authorNames(record.authors.map(author => author?.name)));
          if (!documentDOI) documentDOI = doiFrom(String(record.doi || '')) || '';
          if (!year) year = yearFrom(String(record.publicationYear || record.chronOrPublicationDate || record.conferenceDate || '')) || '';
        }
      } catch { /* The visible page still supplies the title. */ }
    }
    // Some blogs put the site name in <h1> and the post title lower down. A heading that links home, matches
    // og:site_name, or is the site suffix of <title> names the site, not the page.
    const documentTitle = normalize(document.title);
    const headingLinksHome = (() => { const link = primaryHeading?.querySelector('a[href]'); if (!link) return false; try { const target = new URL(link.href, location.href); return target.origin === location.origin && /^\/?(?:index\.html?)?$/.test(target.pathname); } catch { return false; } })();
    const siteName = normalize(firstMeta('og:site_name', 'application-name'));
    const headingIsSite = Boolean(visibleTitle && (headingLinksHome || (siteName && titleKey(siteName) === titleKey(visibleTitle)) || (documentTitle && documentTitle !== visibleTitle && documentTitle.endsWith(visibleTitle))));
    const documentHead = documentTitle.split(/\s+[|·–—]\s+|\s+-\s+/)[0];
    const ogTitle = staleHead ? '' : normalize(firstMeta('og:title'));
    const pageHeading = () => headingIsSite ? (ogTitle && titleKey(ogTitle) !== titleKey(visibleTitle) ? ogTitle : documentHead || documentTitle) : visibleTitle;
    // Structured data is trusted only when it agrees with what the reader sees: Wikipedia's "headline" is a short
    // description ("Ghanaian footballer"), while "name" is the title.
    const agrees = (a, b) => { const x = titleKey(a), y = titleKey(b); return Boolean(x && y && (x.includes(y) || y.includes(x))); };
    const structuredTitle = () => {
      const headline = normalize(articleData?.headline), name = normalize(articleData?.name), seen = pageHeading() || documentHead;
      if (!seen) return headline || name;
      return [headline, name].find(value => value && agrees(value, seen)) || headline || name;
    };
    const pageTitle = () => scholarlyTitle || structuredTitle() || pageHeading() || ogTitle || documentTitle;
    // The address changed inside the page but the visible title is still the one the stale head describes: not settled yet.
    // Mid-switch only when the head names another item of the same kind: the same query keys with other values
    // (YouTube's ?v=). A head that merely adds a parameter (?page=1) describes this same page.
    const switching = (() => { try { const head = new URL(declared, location.href).searchParams, here = new URL(location.href).searchParams, keys = [...head.keys()]; return keys.length > 0 && keys.every(key => here.has(key)) && keys.some(key => head.get(key) !== here.get(key)); } catch { return false; } })();
    const staleOgTitle = staleHead && switching ? normalize(firstMeta('og:title')) : '';
    // A short-lived check or redirect page ("Preparing to download", "Just a moment…") is also not the page yet.
    const passing = /^(?:just a moment|checking your browser|preparing (?:to download|your download)|please wait|redirecting|one moment)\b/i;
    const unsettled = () => Boolean(staleOgTitle && titleKey(pageTitle()) === titleKey(staleOgTitle)) || passing.test(documentTitle) || passing.test(visibleTitle || '');
    const pageCitationLabel = () => {
      if (!authors.length || !year) return '';
      const familyName = value => {
        const author = normalize(value).replace(/,?\s+(?:Jr\.?|Sr\.?|II|III|IV)$/i, '');
        if (/\b(?:institute|university|research|team|laborator(?:y|ies)|corporation|collaboration|consortium|group|society|association|committee|network|initiative)\b/i.test(value)) return normalize(value);
        if (!/\p{L}/u.test(author) || /\band\b|&/i.test(author)) return '';
        // "Wu F" / "Zhang YZ" (PubMed, Vancouver): the family name comes first.
        const initialsLast = author.match(/^(.*\S)\s+\p{Lu}{1,3}$/u);
        if (initialsLast && !author.includes(',') && /\p{Ll}/u.test(initialsLast[1])) return initialsLast[1];
        if (author.includes(',')) return normalize(author.split(',')[0]);
        const parts = author.split(' ');
        let start = parts.length - 1;
        while (start > 0 && /^(?:de|del|della|di|da|dos|du|van|von|der|den|la|le)$/i.test(parts[start - 1])) start--;
        return parts.slice(start).join(' ');
      };
      const first = familyName(authors[0]);
      if (!first) return '';
      let names = first;
      if (authors.length === 2) {
        const second = familyName(authors[1]);
        if (!second) return '';
        names += ` & ${second}`;
      } else if (authors.length > 2) names += ' et al.';
      return bounded(`${names} (${year})`, 200, '作者年份标注');
    };
    const currentURL = safeURL(location.href);
    const wallTitle = /^(?:just a moment\.{0,3}|client challenge|verifying your browser|human verification|let[’']?s confirm you are human|attention required!?.*|access denied|are you a robot\??|40[34](?: forbidden| not found)?|join linkedin|sign up|sign in|log ?in)$/i;
    let currentTitle = bounded(pageTitle(), 500, '页面标题');
    if (wallTitle.test(currentTitle) || wallTitle.test(normalize(document.title))) { currentTitle = ''; warnings.push('这个页面是验证或登录页，未读取到文献信息。请在页面加载完成后刷新。'); }
    // A social post has no headline of its own; readers know it by who wrote it: "Post by Ada Lovelace | LinkedIn".
    // An article keeps its headline and names its author after it: "Advantages of monorepos · by Dan Luu".
    const zh = options.language === 'zh';
    const host = location.hostname.replace(/^(?:www|m|mobile)\./, '');
    const socialSite = /(?:^|\.)linkedin\.com$/.test(host) && /^\/(?:posts|feed\/update)\//.test(location.pathname) ? 'LinkedIn'
      : /^(?:x|twitter)\.com$/.test(host) && /^\/[^/]+\/status\/\d+/.test(location.pathname) ? 'X'
      : /^threads\.(?:net|com)$/.test(host) && /^\/@[^/]+\/post\//.test(location.pathname) ? 'Threads'
      : host === 'bsky.app' && /^\/profile\/[^/]+\/post\//.test(location.pathname) ? 'Bluesky'
      : /(?:^|\.)facebook\.com$/.test(host) && /\/(?:posts|permalink|story\.php)/.test(location.pathname) ? 'Facebook' : '';
    const personName = value => {
      const name = normalize(String(value || '').split(/\n|•|·|\|/)[0]).replace(/\s*(?:,?\s*(?:verified|premium)(?: profile)?|\(?(?:he|she|they)\/\w+\)?)$/i, '').trim();
      return name.length >= 2 && name.length <= 80 && /\p{L}/u.test(name) && !/^(?:linkedin|follow|feed post|post|sign in|join now)$/i.test(name) ? name : '';
    };
    const postAuthor = (() => {
      if (!socialSite) return '';
      const postTypes = /SocialMediaPosting|DiscussionForumPosting|Posting|Comment/;
      const posts = structuredNodes.filter(item => postTypes.test([].concat(item['@type'] || '').join(' ')) && item.author);
      const post = posts.find(item => matchesPage(item.url) || matchesPage(item['@id']) || matchesPage(item.mainEntityOfPage)) || posts[0];
      const fromData = personName(structuredAuthorName([].concat(post?.author || [])[0]));
      if (fromData) return fromData;
      // Signed-in pages draw the post's header in the page instead of describing it.
      const header = ['.update-components-actor__title span[aria-hidden="true"]', '.update-components-actor__name span[aria-hidden="true"]', '.update-components-actor__name', '.feed-shared-actor__name',
        'article[data-testid="tweet"] [data-testid="User-Name"] a span', '[data-testid="User-Name"] a span']
        .map(selector => [...document.querySelectorAll(selector)].find(node => !node.closest('aside, [role="dialog"], .comments-comment-item, .comments-comments-list') && node.getClientRects().length > 0)).find(Boolean);
      const fromPage = personName(header?.textContent);
      if (fromPage) return fromPage;
      // "Ada Lovelace on LinkedIn: …", "Ada Lovelace on X: …"; LinkedIn's public posts end with "| Ada Lovelace".
      const heads = [documentTitle, normalize(firstMeta('og:title', 'twitter:title'))];
      for (const head of heads) { const named = head.replace(/^\(\d+\)\s*/, '').match(/^(.+?) on (?:LinkedIn|X|Twitter|Threads|Bluesky|Facebook)\s*[:：(]/i)?.[1]; if (personName(named)) return personName(named); }
      if (socialSite === 'LinkedIn') for (const head of heads) { const parts = head.split(/\s+\|\s+/); if (parts.length > 1 && personName(parts.at(-1)) && !/^linkedin$/i.test(parts.at(-1))) return personName(parts.at(-1)); }
      return '';
    })();
    const scholarlyPage = Boolean(documentDOI || arxivId || scholarlyTitle || firstMeta('citation_journal_title', 'citation_conference_title'));
    if (socialSite) {
      const site = normalize(firstMeta('og:site_name')) || socialSite;
      if (postAuthor) {
        currentTitle = bounded(zh ? `${postAuthor} 的帖子 | ${site}` : `Post by ${postAuthor} | ${site}`, 500, '页面标题');
        if (!authors.length) authors.push(postAuthor);
      } else {
        // Without a name, the post's own words (the head of its share title) beat a heading from elsewhere on the page.
        const shared = normalize(firstMeta('og:title', 'twitter:title')).split(/\s+\|\s+/)[0];
        if (shared && !wallTitle.test(shared)) currentTitle = bounded(shared, 500, '页面标题');
      }
    } else if (currentTitle && !scholarlyPage && mode !== 'citation') {
      const byline = authors.length === 1 ? authors[0] : authors.length === 2 ? `${authors[0]} & ${authors[1]}` : authors.length > 2 ? `${authors[0]} et al.` : '';
      const name = personName(byline) ? byline : '';
      if (name && !titleKey(currentTitle).includes(titleKey(name))) currentTitle = bounded(zh ? `${currentTitle} · 作者：${name}` : `${currentTitle} · by ${name}`, 500, '页面标题');
    }
    const keywordValues = allMetaValues('citation_keywords', 'keywords', 'dc.subject', 'prism.keyword');
    if (articleData?.keywords) keywordValues.push(...[].concat(articleData.keywords).filter(value => typeof value === 'string'));
    const keywords = [...new Set(keywordValues.flatMap(value => value.split(/[;,，；]/)).map(normalize).filter(Boolean))].slice(0, 50).map(value => value.slice(0, 200));
    const abstractElement = [...(primaryRoot?.querySelectorAll('[itemprop="abstract"], #abstract, #abstracts .abstract, .article-abstract, .abstract.author, section.abstract') || [])].find(node => !node.closest(excludedArticleContent))
      || [...document.querySelectorAll('.ltx_abstract, #Abs1-content, .article-section__abstract, section[aria-labelledby*="abstract" i], [role="doc-abstract"], div.abstract, p.abstract, blockquote.abstract')].find(node => !node.closest(excludedArticleContent) && normalize(node.textContent).length >= 150);
    // Many publishers put the abstract only in a description tag; a short site blurb is not one.
    const describedAbstract = [firstMeta('dc.description', 'dcterms.description'), firstMeta('description'), firstMeta('og:description')].map(normalize).find(value => value.length >= 200 && !/cookies?|sign in|log in|subscribe|javascript/i.test(value.slice(0, 160))) || '';
    const abstract = normalize(firstMeta('citation_abstract', 'dcterms.abstract') || articleData?.abstract || abstractElement?.textContent || describedAbstract).replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/\s+/g, ' ').trim().replace(/^abstract\s*[:.—-]?\s*/i, '').slice(0, 6000);
    // Papers and scholarly pages carry citation metadata; the panel shows its research tools only for these.
    const scholarly = Boolean(documentDOI || arxivId || firstMeta('citation_title', 'citation_journal_title', 'citation_conference_title', 'prism.title'));
    return { currentURL, currentTitle, primaryRoot, scholarly, documentDOI, pageCitationLabel, authors, year, keywords, abstract, unsettled };
  };
  // Reading context for keyword suggestions only (linked and emphasised terms, headings, body text). It stays in the
  // draft and is never written to the library.
  ns.readingContext = (primaryRoot, excludedArticleContent) => {
    try {
      const root = primaryRoot || document.querySelector('#mw-content-text, article, main, [role="main"]') || document.body;
      const skip = `${excludedArticleContent}, header, footer, form, figure figcaption, sup, .navbox, .infobox, .hatnote, .mw-editsection, script, style, noscript, [hidden], [aria-hidden="true"]`;
      const blocks = [...root.querySelectorAll('p, li, dd, blockquote')].filter(node => !node.closest(skip) && !node.parentElement?.closest('p, li, dd, blockquote') && node.textContent.trim().length > 12).slice(0, 400);
      const clean = value => value.replace(/\s+/g, ' ').trim();
      const body = clean(blocks.map(node => node.textContent).join('\n')).slice(0, 20000);
      const usable = value => value.length >= 2 && value.length <= 80 && /\p{L}/u.test(value) && !/^\[?\d+\]?$|^(?:doi|pdf|here|link|this|source)$/i.test(value);
      const links = [...new Set(blocks.flatMap(node => [...node.querySelectorAll('a[href]')].map(anchor => clean(anchor.textContent))).filter(usable))].slice(0, 300);
      const emphasis = [...new Set(blocks.flatMap(node => [...node.querySelectorAll('b, strong, em, i, dfn')].map(item => clean(item.textContent))).filter(usable))].slice(0, 100);
      const headings = [...new Set([...root.querySelectorAll('h2, h3')].filter(node => !node.closest(skip)).map(node => clean(node.textContent).replace(/\[(?:edit|编辑)\]$/i, '').trim()).filter(usable))].slice(0, 40);
      return body.length >= 200 ? { body, links, emphasis, headings } : null;
    } catch { return null; }
  };
})();
