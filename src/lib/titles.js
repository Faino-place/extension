/** A display-only phrase extracted from an actual paper title, never a generated summary. */
export function shortPaperTitle(value) {
  if (typeof value !== 'string') return '';
  const title = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, '').replace(/\s+/gu, ' ').trim();
  if (!title) return '';

  const meaningful = text => {
    if (!/\p{L}/u.test(text)) return false;
    const plain = text.replace(/^(?:a|an|the)\s+/iu, '').trim();
    return !/^(?:abstract|introduction|background|motivation|discussion|conclusions?|results?|overview|notes?|study|survey|review|analysis|investigation|evaluation|approach|framework|method|model|experiments?|empirical study|empirical analysis|case study|towards?|understanding|conceptualizing|of|on|for)$/iu.test(plain);
  };
  const removeGenericPrefix = text => {
    const reduced = text.replace(/^(?:(?:a|an)\s+(?:empirical\s+)?study\s+of\s+|conceptualizing\s+|understanding\s+|towards?\s+)/iu, '').trim();
    return reduced && meaningful(reduced) ? reduced : text;
  };
  let result = removeGenericPrefix(title);

  // A named method or distinctive title before a subtitle often identifies the paper.
  // Generic headings such as "A Study:" are deliberately left intact.
  const colon = result.search(/:\s+|：/u);
  if (colon > 0) {
    const first = result.slice(0, colon).trim();
    if (first.length <= 90 && meaningful(first)) result = first;
  }

  // Keep a substantial main phrase; never trim to a lone article or modifier.
  const during = result.search(/\s+during\s+the\s+/iu);
  if (during > 0) {
    const first = result.slice(0, during).trim();
    const words = first.match(/[\p{L}\p{N}]+(?:[-–][\p{L}\p{N}]+)*/gu) || [];
    if (words.length >= 2 && meaningful(first)) result = first;
  }

  if (!meaningful(result)) return title;
  // Capitalize an ordinary lowercase first word while preserving eBPF/iPhone-style names.
  const firstWord = result.match(/^\p{L}+/u)?.[0] || '';
  if (/^[a-z]+$/u.test(firstWord)) result = result[0].toUpperCase() + result.slice(1);
  return result;
}

/** The page's own words in a title Faino composed: "Post by Ada | LinkedIn" has none, "Title · by Ada" keeps "Title".
 * Concept suggestions read these, so a name or "Post" is never offered as a topic. */
export function withoutByline(value) {
  const title = String(value ?? '');
  if (/^Post by .+ \| [^|]+$/u.test(title) || /^.+ 的帖子 \| [^|]+$/u.test(title)) return '';
  return title.replace(/ · (?:by |作者：)[^·]+$/u, '');
}
