// Is the reader's selection an in-text citation, and which one? Used for the launcher's "Show reference" action and
// for the right-click menu. The page reports what it can see around the selection: the in-page citation links the
// selection touches and a little text before and after it, because readers rarely select a citation exactly
// ("[1," from "[1, 2]", or "Smith et al." without the year).
// Returns {label, query} — label for the button, query for the reference matcher — or null.

const SUPERSCRIPT = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-'};
const NUMBERS = /^\d{1,4}(?:\s*[,;–—-]\s*\d{1,4})*$/;
const YEAR = /^(?:18|19|20)\d{2}$/;
// Capitalised words that start sentences or name months, not authors: "In 2020", "Since 1998", "March 2021".
const NOT_AUTHOR = new Set('a an and as at after before between by during for from in into of on over since the this these those through to under until up when where while with within without january february march april may june july august september october november december figure fig table section chapter page vol volume see eg cf'.split(' '));
const SURNAME = String.raw`\p{Lu}[\p{L}\p{M}'’-]+(?:\s+(?:van|von|de|der|den|du|da|di|le|la)\s+\p{Lu}[\p{L}\p{M}'’-]+)?`;
const AUTHOR_YEAR = new RegExp(String.raw`(${SURNAME})(\s+et\s+al\.?|\s+(?:and|&)\s+${SURNAME})?\s*,?\s*\(?\s*((?:18|19|20)\d{2}[a-z]?)\b`, 'gu');
const HAN_AUTHOR_YEAR = /(\p{Script=Han}{1,4}(?:等人?)?)\s*[，,]\s*((?:18|19|20)\d{2}[a-z]?)/gu;
const AUTHOR_ONLY = new RegExp(String.raw`^\(?(${SURNAME})(\s+et\s+al\.?|\s+(?:and|&)\s+${SURNAME})?[,(\s]*$`, 'u');

const clean = value => String(value ?? '').replace(/[⁰-⁹¹²³⁻]/g, c => SUPERSCRIPT[c] ?? c).replace(/\s+/g, ' ').trim();
const core = text => text.replace(/^[\s[(,;.]+|[\s\]),;.]+$/g, '');

/** A run of citation numbers ("1", "1, 3", "2–5") when something shows it is a citation, not a quantity. */
function numeric(text, {links, before, after, superscript}) {
  const value = core(text);
  if (!NUMBERS.test(value)) return null;
  const bracketed = /[[(]/.test(text) || /[\])]/.test(text) || /[[(][\d\s,;–—-]*$/.test(before) && /^[\d\s,;–—-]*[\])]/.test(after);
  const round = /\(/.test(text) || /\($/.test(before.replace(/[\d\s,;–—-]*$/, '')) && !/\[/.test(text);
  const linked = links.some(link => core(link) && NUMBERS.test(core(link)) && (value.includes(core(link)) || core(link).includes(value)));
  if (!bracketed && !linked && !superscript) return null;
  // "(2020)" is a year, not reference 2020.
  if (round && !linked && YEAR.test(value)) return null;
  if (!linked && !superscript && !/[[\]]/.test(text) && !/\[[\d\s,;–—-]*$/.test(before) && YEAR.test(value)) return null;
  const label = `[${value.replace(/\s*([,;])\s*/g, '$1 ').replace(/\s*([–—-])\s*/g, '–')}]`;
  return {label, query: label};
}

/** Author–year citations in the text: "Smith et al., 2020", "(Smith 2020; Jones & Lee 2019)", "张三，2020". */
function authorYear(text) {
  const found = [];
  for (const match of text.matchAll(AUTHOR_YEAR)) {
    if (NOT_AUTHOR.has(match[1].toLowerCase())) continue;
    const second = match[2]?.replace(/^\s+(?:and|&)\s+/, '').trim();
    if (second && NOT_AUTHOR.has(second.toLowerCase())) continue;
    found.push(`${match[1]}${match[2] ? match[2].replace(/\s+/g, ' ') : ''}, ${match[3]}`);
  }
  for (const match of text.matchAll(HAN_AUTHOR_YEAR)) found.push(`${match[1]}，${match[2]}`);
  return found;
}

export function recogniseCitation({text, links = [], before = '', after = ''} = {}) {
  const raw = String(text ?? '');
  const superscript = /[⁰-⁹¹²³]/.test(raw);
  const selected = clean(raw);
  if (!selected || selected.length > 400) return null;
  const context = {links: links.map(clean).filter(Boolean).slice(0, 8), before: clean(before).slice(-60), after: clean(after).slice(0, 60), superscript};
  const number = numeric(selected, context);
  if (number) return number;
  let names = authorYear(selected);
  // Only the author was selected: the year follows on the page ("Smith et al." + ", 2020)").
  if (!names.length && AUTHOR_ONLY.test(selected) && !NOT_AUTHOR.has(AUTHOR_ONLY.exec(selected)[1].toLowerCase())) names = authorYear(`${selected} ${context.after}`).slice(0, 1);
  // A selection inside a citation link ("Smith" in a linked "Smith et al., 2020", or "1" in a linked "[1]").
  if (!names.length) for (const link of context.links) {
    if (!link.includes(core(selected)) && !core(selected).includes(link)) continue;
    const fromLink = numeric(link, {...context, links: [link]});
    if (fromLink) return fromLink;
    names = authorYear(link).slice(0, 1);
    if (names.length) break;
  }
  if (!names.length) return null;
  return {label: names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0], query: names.join('; ')};
}
