// The four reasons offered when adding a step, and the optional detail each can carry ("Compare · with Kim & Ji (2026)").
// A saved reason is plain text in the language it was written in; these helpers re-express the
// fixed part in the interface language, so switching language never leaves half of it behind.
export const REASONS = [
  { key: '找灵感', en: 'Inspiration', link: { zh: '用于', en: 'for' }, hint: '用在哪里？可输入，或选已保存的来源', source: 'papers' },
  { key: '想弄懂', en: 'Understand', link: { zh: '关于', en: 'about' }, hint: '想弄懂什么？可输入，或选已有关键词', source: 'concepts' },
  { key: '找依据', en: 'Evidence', link: { zh: '支持', en: 'for' }, hint: '为哪个说法或哪个来源找依据？', source: 'papers' },
  { key: '换个角度', en: 'Compare', link: { zh: '对比', en: 'with' }, hint: '和谁对比？可输入，或选已保存的来源', source: 'papers' },
];
// Reasons offered by earlier versions. They are no longer offered, but steps saved with them still read in both languages.
const EARLIER = [
  { key: '追引用', en: 'Citation', link: { zh: '用于', en: 'for' }, hint: '为了什么？可输入，或选已保存的文献', source: 'papers' },
  { key: '理解概念', en: 'Concept', link: { zh: '关于', en: 'about' }, hint: '哪个概念？可输入，或选已有概念', source: 'concepts' },
  { key: '查证据', en: 'Evidence', link: { zh: '支持', en: 'for' }, hint: '为哪个论点或哪篇文献找证据？', source: 'papers' },
  { key: '对比观点', en: 'Compare', link: { zh: '对比', en: 'with' }, hint: '和谁对比？可输入，或选已保存的文献', source: 'papers' },
  { key: '追作者', en: 'Author', link: { zh: '作者是', en: 'by' }, hint: '作者姓名，可输入，或从已保存的文献中选', source: 'authors' },
];
/** Every reason a saved step may carry: the current four first, so "Evidence" and "Compare" in English read as the current ones. */
export const ALL_REASONS = [...REASONS, ...EARLIER];
const name = (reason, language) => language === 'en' ? reason.en : reason.key;

export function composeReason(key, detail, language) {
  const reason = ALL_REASONS.find(item => item.key === key);
  if (!reason) return '';
  const text = String(detail ?? '').trim(), lang = language === 'en' ? 'en' : 'zh';
  return text ? `${name(reason, lang)} · ${reason.link[lang]} ${text}` : name(reason, lang);
}

/** { key, detail } when the text is one of the reasons (in either language), otherwise null. */
export function parseReason(text) {
  const value = String(text ?? '').trim();
  for (const reason of ALL_REASONS) for (const lang of ['zh', 'en']) {
    const label = name(reason, lang), prefix = `${label} · ${reason.link[lang]} `;
    if (value === label) return { key: reason.key, detail: '' };
    if (value.startsWith(prefix)) return { key: reason.key, detail: value.slice(prefix.length) };
  }
  return null;
}

/** The same reason in the given language; free text is returned unchanged. */
export function localizeReason(text, language) {
  const parsed = parseReason(text);
  return parsed ? composeReason(parsed.key, parsed.detail, language) : String(text ?? '');
}
