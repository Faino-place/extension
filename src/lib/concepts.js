// Deterministic, local suggestions. This module never reads or writes browser data.
// Two bundled, local taggers supply part-of-speech tags for phrase boundaries in English
// citation sentences: winkNLP (statistical) and compromise (rule-based) as a second opinion.
// Ranking and filtering below are this module's own rules.
import { nlp, its } from '../../vendor/wink/wink-pos.mjs';
import { compromise } from '../../vendor/compromise/compromise-two.mjs';
import { ING_NOUNS, ING_ADJECTIVES } from './ing-lexicon.js';
import { withoutByline } from './titles.js';
import { normalizeConceptName } from './concept-name.js';
export { normalizeConceptName };
const STOP_WORDS = new Set(`
a an the this that these those it its itself they them their themselves we us our
you your he she his her i me my is are was were be been being am do does did doing
has have had having will would shall should may might can could must not no nor
and or but if then else than when while where which who whom whose why how what
of for from to into onto on in at by with without as through over under between
among about against during within across around upon out up down off also very
more most less least much many few some any each every all both either neither
such only just even still yet however therefore thus hence here there
using used use uses utilize utilizes utilizing propose proposes proposed proposing
show shows showed shown showing demonstrate demonstrates demonstrated demonstrating
suggest suggests suggested suggesting find finds found finding present presents
presented presenting introduce introduces introduced introducing describe describes
described describing characterize characterizes characterized characterizing
characterise characterises characterised characterising
discuss discusses discussed discussing explore explores explored exploring various investigate investigates
investigated investigating study studies studied studying examine examines examined
examining evaluate evaluates evaluated evaluating compare compares compared comparing
employ employs employed employing apply applies applied applying provide provides
provided providing enable enables enabled enabling allow allows allowed allowing
focus focuses focused focusing selectively improve improves improved improving
reduce reduces reduced reducing increase increases increased increasing achieve
achieves achieved achieving address addresses addressed addressing consider considers
considered considering based including include includes included according
adopt adopts adopted adopting adapt adapts adapted adapting
reflect reflects reflected reflecting involve involves involved involving
understand understands understood understanding better actively thereby
drive drives drove driven driving engage engages engaged engaging
caution cautions cautioned cautioning warn warns warned warning
enhance enhances enhanced enhancing undermine undermines undermined undermining
reinforce reinforces reinforced reinforcing distract distracts distracted distracting
paper papers article articles author authors work works research result results approach approaches
method methods framework frameworks example examples previous prior recent new novel
important significant notably respectively respectively et al e g see figure fig
table section appendix doi https http www com org edu accessed copyright reserved
script alert javascript onclick onerror iframe img src div span console log
due owing despite given although though since because whereas via per above below able
easier simply generally recently particular contrary certain several other own along
well lesser additional subsequent later first second third one two three four five six
seven eight nine ten make makes made making take takes took taken give gives gave play
plays played contain contains contained containing require requires required requiring
report reports reported publish publishes published emerge emerges emerged suspect
suspects suspected notice notices noticed remain remains remained become becomes became
known called named termed whether whatever now often already further furthermore moreover
instead rather again once always never january february march april june july august
september october november december funded supported grant grants thank thanks
after before too last next monday tuesday wednesday thursday friday saturday sunday cent percent
`.trim().split(/\s+/u));

const CHINESE_GENERIC = new Set(['本文', '研究', '方法', '文章', '文献', '结果', '工作', '我们', '他们', '提出', '使用', '通过', '认为', '发现', '一种', '这个', '可以', '以及', '进行', '相关', '问题', '模型']);
// These words can be useful inside a term, but an isolated label is usually
// academic framing or an unnamed actor rather than the concept being discussed.
const GENERIC_STANDALONE = new Set('interest need needs pushing limits treat grow move way ways majority range fraction set variety number amount kind kinds part parts terms order means purpose purposes challenge challenges system systems strategy strategies user users extent perspective perspectives viewpoint viewpoints burden deeper continuous'.split(' '));
// Useful inside a term ("language models", "gradient problem") but not a concept on their own.
const WEAK_ALONE = new Set('type form forms progress period term definition build conduct rearrange exciting trends prospects observation brief simple reality conducting learn patients therapeutic function approximation model models improvement improvements discovery factors factor problem problems theoretical starting read educate try minimize contribute synthesizing available window datasets time large sets loss solution pathways publication efficient prominent unknown'.split(' '));
const HAN = /\p{Script=Han}/u;
// "vast majority", "wide range", "time period": the last word names a quantity, not a topic.
const QUANTITY_TAIL = new Set('majority range fraction set variety number amount period manner nature cases cause'.split(' '));
const NOUN_LY = new Set('family assembly anomaly supply reply monopoly butterfly rally ally italy elderly weekly monthly daily yearly quarterly scholarly friendly costly timely lonely lively deadly orderly early poly melancholy homily panoply'.split(' '));


function usefulToken(token) {
  const normalized = normalizeConceptName(token);
  if (!normalized || STOP_WORDS.has(normalized) || /^\d+$/u.test(normalized)) return false;
  if (HAN.test(normalized)) return normalized.length >= 2 && !CHINESE_GENERIC.has(normalized);
  if (/^[a-z]{4,}ly$/u.test(normalized) && !NOUN_LY.has(normalized)) return false;
  return normalized.replace(/\s/gu, '').length >= 3 || /^[A-Z][A-Z0-9]+$/u.test(token);
}

function includesPhrase(haystack, needle) {
  if (!needle) return false;
  if (HAN.test(needle)) return haystack.includes(needle);
  return ` ${haystack} `.includes(` ${needle} `);
}

function cleanQuote(value) {
  return String(value ?? '').normalize('NFKC')
    .slice(0, 16000)
    .replace(/<[^>]*>/gu, ' ')
    .replace(/https?:\/\/\S+/giu, ' ')
    .replace(/\[\s*\d+(?:\s*[,;–-]\s*\d+)*\s*\]/gu, ' ')
    .replace(/(?:copyright\s*:?\s*)?©\s*(?:19|20)\d{2}[^.]{0,80}\./giu, ' ')
    .replace(/\(\s*\d{1,3}(?:\s*[,;–-]\s*\d{1,3})*\s*\)/gu, ' ')
    // Strip the author as well as the year for explicit narrative citations.
    // Requiring et al./a named pair avoids treating every capitalized term with
    // a parenthesized year as an author (e.g. a model or product release).
    .replace(/\b\p{Lu}[\p{L}’'-]*(?:\s+et\s+al\.?|\s+(?:and|&)\s+\p{Lu}[\p{L}’'-]*)\s*\(\s*(?:19|20)\d{2}[a-z]?\s*\)/gu, ' ')
    .replace(/\b\p{Lu}[\p{L}’'-]*\s*\(\s*(?:19|20)\d{2}[a-z]?\s*\)(?=\s+(?:reports?|reported|argues?|argued|finds?|found|suggests?|suggested|describes?|described|characterizes?|characterized|cautioned|warned|demonstrated|shows?|showed|proposed|introduced|adopted|observed|noted)\b)/gu, ' ')
    // In "from a ... perspective", retain only the literal inner phrase.
    .replace(/\b(?:from|within)\s+(?:an?\s+)?([^.!?;,]{1,120}?)\s+(?:perspective|viewpoint)\b/giu, ' $1 ')
    .replace(/\([^)]*(?:\bet al\.?|\b(?:19|20)\d{2})[^)]*\)/giu, ' ')
    .replace(/\b\p{Lu}[\p{L}’'-]+\s+et\s+al\.?/gu, ' , ');
}

function words(value) {
  return normalizeConceptName(value).split(' ').filter(Boolean);
}

function overlapFraction(phrase, title) {
  // Preserve original acronym casing while deciding which words are useful.
  const meaningful = (phrase.match(/[\p{L}\p{N}]+/gu) || []).filter(usefulToken).map(normalizeConceptName);
  if (!meaningful.length) return 0;
  return meaningful.filter(word => includesPhrase(title, word)).length / meaningful.length;
}

function phraseSize(value) {
  return HAN.test(value) ? Math.min(4, Math.ceil(value.length / 2)) : words(value).length;
}

function compoundWithHead(value) {
  // A hyphenated modifier followed by a content word is often a complete term
  // (e.g. a compound adjective and its head noun). This is a surface-form hint,
  // not a semantic or grammatical confidence estimate.
  const tokens = value.trim().split(/\s+/u);
  return tokens.length >= 2 && tokens.length <= 4
    && /^[\p{L}\p{N}]+(?:[\u2010-\u2013_-][\p{L}\p{N}]+)+$/u.test(tokens[0])
    && tokens.slice(1).every(usefulToken);
}

function extractChunks(quote) {
  // Stop words and common reporting verbs mark boundaries. Keep internal hyphens,
  // so technical expressions such as retrieval-augmented generation stay intact.
  const tokens = quote.match(/[\p{Script=Han}]+|[\p{Script=Latin}\p{N}]+(?:[’'\u2010-\u2013_-][\p{Script=Latin}\p{N}]+)*|[^\s]/gu) ?? [];
  const chunks = [];
  let current = [];
  const flush = () => {
    if (current.length) chunks.push(current);
    current = [];
  };
  for (const token of tokens) {
    if (HAN.test(token)) {
      flush();
      // Chinese has no spaces: split the run into dictionary words, then keep runs of content words.
      for (const run of chineseRuns(token)) chunks.push([run]);
    } else if (usefulToken(token)) {
      current.push(token);
    } else {
      flush();
    }
  }
  flush();
  return chunks;
}

// Function words, time words and adverbs that never name a topic, and verbs that do not name one on their own.
const CHINESE_FUNCTION = new Set('的 地 得 了 着 过 是 在 和 与 及 或 被 将 把 对 从 向 于 以 为 就 都 也 还 又 而 并 等 只 很 更 最 已 已经 正在 曾 曾经 然后 然后就 因为 所以 但是 但 而且 如果 虽然 可以 可能 能够 能 会 要 需要 应该 一个 一种 一些 这个 那个 这些 那些 这种 那种 这样 那样 我们 你们 他们 她们 它们 我 你 他 她 它 自己 大家 上周 本周 下周 今天 昨天 明天 今年 去年 明年 未来 现在 目前 当时 之后 之前 以后 以前 时候 一年 每年 其中 其他 其它 以及 不仅 不过 彻底 非常 完全 逐渐 不断 主要 基本 一直 尤其 特别 十分 比较 相当 已然 甚至 直接 同时 例如 比如 包括 通过 进行 没有 不是 就是 还是 只是 如何 什么 怎么 为什么 哪些 为了 关于 由于 根据 按照 随着 足够 一定 更加 是否 各类 各种 各 所有 任何 每 该 这篇 那篇 这块 那块 这位 那位 这次 那次 较 较高 不错 感兴趣 真诚 一般 通常 后续 近几代 近年 最近 如此 之类 类似 相似 相同 不同 一样 似的 这 那 哪 该 每 各 某 本 其 此 几 后 前 中 里 上 下 内 外 间 时 们 很 才 再 给 则 即 便 若 如 因 所 由 之 近 也能 也是 只有 只是 还有 另一位 另一个 有意思 有意思的是 看见 看到 满足 适用 一切 一起 一下 这里 那里 怎样 不少 很多 许多 的是 就是说 也就是 另一 另外 其中 兼 接着 接著 随后 其后'.split(' '));
const CHINESE_VERBS = new Set('宣布 发布 收购 修复 更新 结束 切换 漂流 支持 使用 提供 实现 认为 发现 提出 表示 成为 开始 继续 导致 影响 增加 减少 获得 进入 出现 利用 采用 帮助 允许 开发 推出 加入 完成 保持 建立 介绍 讨论 研究 分析 说明 指出 描述 解决 处理 考虑 选择 决定 希望 觉得 知道 看到 听到 告诉 联系 合作 位于 属于 称为 叫做 拥有 包含 具有 举行 担任 出生 去世 毕业 创立 成立 参加 获得 赢得 打开 关闭 下载 上传 安装 运行 相信 应对 完善 贴合 减少 带有 拥有 欢迎 阅读 考虑 生成 认识 理解 希望 显示 应该 继续 让'.split(' '));
// Verbs that report or link a clause and never end a term ("网友认为", "情况继续").
const CHINESE_CLAUSE_VERBS = new Set('认为 表示 指出 觉得 希望 知道 相信 看到 听到 告诉 继续 宣布 位于 属于 称为 叫做 拥有 包含 具有 带有 欢迎 阅读 考虑 利用 让 应该 满足 适用 说 说明 发现 提出 成为 导致'.split(' '));
// Single characters that form words with the word before them ("爱好者", "少数派", "阅读器", "入门款").
const CHINESE_SUFFIXES = new Set('者 派 性 化 型 式 类 率 器 机 屏 款 物 家 学 法 论 员 师 界 版 区 站 网 业 品 场 馆 院 所 室 局 部 会 厅 体 剂 素 质 量 度 力 感 观 层 级 制 期 线 带 圈 群 族 膜 壳 库 表 单 卡 码 键 车 船 店 课 题 案 史 学 图 书 词 语 文 片 剧 曲 节 展 赛 奖 主义 盒 包 袋 箱 灯 笔 本 册 簿 纸'.split(' '));
const CHINESE_PREFIXES = new Set('微 超 非 反 准 副 总 新 老 小 大 高 低 多 单 双 亚 泛 伪 半 全 无 次 子 母 原 元 类'.split(' '));
let chineseSegmenter;
// jieba's dictionary (MIT): the part of speech of non-noun words and the IDF of common words. Loaded by the panel;
// until then the short hand-written lists above apply. Absent words count as noun-like and rare.
let zhPos = null, zhIdf = null, zhSimple = null;
// Traditional characters (OpenCC) map to simplified ones so that jieba's simplified dictionary covers both scripts.
const simplify = word => zhSimple ? [...word].map(char => zhSimple.get(char) || char).join('') : word;
const zhLookup = (map, word) => map.get(word) ?? map.get(simplify(word));
export function setChineseLexicon(data) {
  const pos = new Map(), idf = new Map(), simple = new Map(), pairs = [...String(data?.t2s || '')];
  for (let index = 0; index + 1 < pairs.length; index += 2) simple.set(pairs[index], pairs[index + 1]);
  zhSimple = simple.size ? simple : null;
  for (const [tag, words] of Object.entries(data?.pos || {})) for (const word of String(words).split('|')) if (word) pos.set(word, tag);
  for (const [value, words] of Object.entries(data?.idf || {})) for (const word of String(words).split('|')) if (word) idf.set(word, Number(value));
  zhPos = pos.size ? pos : null; zhIdf = idf.size ? idf : null;
}
// One tag per word, whatever the context: only classes that never name a topic are boundaries; verbs, adverbs and
// adjectives are cut only at the start of a term ("修复" stays in "错误修复") and dropped when alone.
const ZH_BOUNDARY = /^(?:c|p|u[a-z]?|r[a-z]?|m[a-z]?|q|y|e|o|k|h|x|t[a-z]?|f|df|dg|zg|i|l|z)$/;
const zhFunction = word => CHINESE_FUNCTION.has(simplify(word)) || Boolean(zhPos && ZH_BOUNDARY.test(zhLookup(zhPos, word) || '-'));
const zhLeading = word => CHINESE_VERBS.has(simplify(word)) || Boolean(zhPos && /^(?:v[a-z]?|d|ad|a|ag)$/.test(zhLookup(zhPos, word) || '-'));
const zhVerb = word => CHINESE_VERBS.has(simplify(word)) || Boolean(zhPos && /^v[a-z]?$/.test(zhLookup(zhPos, word) || '-'));
const functionChar = char => CHINESE_FUNCTION.has(simplify(char)) || Boolean(zhPos && /^(?:u[a-z]?|p|c|r[a-z]?|y|e|o|d)$/.test(zhLookup(zhPos, char) || '-'));
const zhKnown = word => Boolean(zhPos && zhLookup(zhPos, word)) || Boolean(zhIdf && zhLookup(zhIdf, word) !== undefined);
/** How specific a Chinese term is: the rarest of its words by jieba's IDF (12 when unknown); 0 without the lexicon. */
function zhRarity(term) {
  if (!zhIdf || !HAN.test(term)) return 0;
  try { chineseSegmenter ||= new Intl.Segmenter('zh', { granularity: 'word' }); } catch { return 0; }
  let rarest = 0;
  for (const { segment, isWordLike } of chineseSegmenter.segment(term)) if (isWordLike && HAN.test(segment)) rarest = Math.max(rarest, zhLookup(zhIdf, segment) ?? 12);
  return rarest;
}
/** Content-word runs in a Han string: dictionary words (Intl.Segmenter), function words as boundaries, a leading verb trimmed. */
function chineseRuns(text) {
  try { chineseSegmenter ||= new Intl.Segmenter('zh', { granularity: 'word' }); }
  catch { return usefulToken(text) && text.length <= 12 ? [text] : []; }
  const runs = []; let run = [];
  const emit = words => {
    // A verb inside a run splits it: subject, verb and object are a clause, not a term ("细菌利用光能").
    const cut = words.findIndex((word, index) => index > 0 && index < words.length - 1 && zhVerb(word));
    if (cut > 0) { emit(words.slice(0, cut)); emit(words.slice(cut + 1)); return; }
    words = [...words];
    while (words.length > 1 && zhLeading(words[0])) words.shift();
    // Chinese puts the verb before its object: a run that ends in an everyday verb stops before it
    // ("网友认为"); a dictionary verb at the end is kept in short runs, where it is often a noun ("错误修复").
    while (words.length > 1 && (CHINESE_CLAUSE_VERBS.has(simplify(words.at(-1))) || words.length > 2 && zhVerb(words.at(-1)))) words.pop();
    const joined = words.join('');
    if (joined.length >= 2 && !(words.length === 1 && zhLeading(joined)) && !CHINESE_GENERIC.has(joined)) {
      if (joined.length <= 8) runs.push(joined);
      // A long run: its own words, rather than spans that may cross a word boundary.
      else for (const word of words) if (word.length >= 2 && !zhLeading(word) && !CHINESE_GENERIC.has(word)) runs.push(word);
    }
  };
  const flush = () => { if (run.length) emit(run); run = []; };
  // A single character that is a particle, preposition, conjunction, pronoun or adverb is a boundary; any other
  // single character is an affix of the word before ("有机" + "物", "入门" + "款", "爱好" + "者").
  for (let { segment, isWordLike } of chineseSegmenter.segment(text)) {
    // "发布了" → "发布"; "四年" and "十个" count time or things, not topics.
    if (segment.length >= 2 && /[了着过]$/u.test(segment) && !zhKnown(segment)) { segment = segment.slice(0, -1); if (segment.length < 2) { flush(); continue; } }
    // An unknown chunk with a function character inside ("夹在上有") is two pieces: split at it.
    if (zhPos && segment.length > 2 && !zhKnown(segment)) { const cut = [...segment].findIndex((char, index) => index > 0 && CHINESE_FUNCTION.has(simplify(char))); if (cut > 0) { const chars = [...segment], head = chars.slice(0, cut).join(''); if (head.length >= 2 && !zhFunction(head)) run.push(head); flush(); continue; } }
    if (!isWordLike || /^[一二三四五六七八九十百千万两几\d]+[年月日天周个次位种项]/u.test(segment) || /^第/u.test(segment)) { flush(); continue; }
    if (segment.length < 2) {
      if (functionChar(segment)) { flush(); continue; }
      if (run.length && CHINESE_SUFFIXES.has(simplify(segment))) run[run.length - 1] += segment; else if (!run.length && CHINESE_PREFIXES.has(simplify(segment))) run.push(segment); else flush();
      continue;
    }
    // An unknown word that opens with a pronoun, demonstrative or particle ("它是", "这篇") is not a term.
    if (zhFunction(segment) || zhPos && !zhKnown(segment) && segment.length <= 3 && functionChar([...segment][0])) { flush(); continue; }
    if (run.length && run.at(-1).length === 1) { run[run.length - 1] += segment; continue; }
    run.push(segment);
  }
  flush();
  return runs;
}

/** What the page marks and repeats: linked, emphasised and heading terms, and word counts in the body. */
// How common an English word is (FrequencyWords, OpenSubtitles 2018; CC BY-SA 4.0 data, bundled and loaded by the
// panel). A lowercase term made only of everyday words ("same thing", "today", "people") names no topic unless
// the page links, emphasises, repeats or titles it.
let enRank = null;
export function setEnglishFrequency(text) {
  const rank = new Map();
  String(text || '').split(/\s+/u).filter(Boolean).forEach((word, index) => { if (!rank.has(word)) rank.set(word, index + 1); });
  enRank = rank.size ? rank : null;
}
const EVERYDAY_RANK = 3000;
function everyday(name, limit = EVERYDAY_RANK) {
  if (!enRank || HAN.test(name) || !/^[a-z]/u.test(name.trim())) return false;
  const content = (name.toLowerCase().match(/[a-z]+/gu) || []).filter(word => !STOP_WORDS.has(word));
  return content.every(word => { const rank = enRank.get(word) || enRank.get(word.replace(/e?s$/u, '')); return rank && rank <= limit; });
}
function overused(page, name, frequency) {
  if (!page || !enRank || frequency < 3) return false;
  const words = page.words ||= page.body.split(' ').filter(Boolean).length;
  const rarest = Math.max(...(name.toLowerCase().match(/[a-z]+/gu) || []).filter(word => !STOP_WORDS.has(word)).map(word => enRank.get(word) || enRank.get(word.replace(/e?s$/u, '')) || EVERYDAY_RANK));
  return frequency >= 3 * Math.max(1, words * 0.1 / rarest);
}
// A gradable adjective (useful, long, leading) before an everyday noun gives a judgement, not a topic ("useful
// perspective", "leading role"); a relational adjective, formed from a noun (economic, global, spatial), classifies.
const adjectiveCache = new Map();
function adjective(word) {
  const key = word.toLowerCase();
  if (!adjectiveCache.has(key)) { let value = false; try { const tags = compromise(`${key} things`).json({ terms: { tags: true } })[0]?.terms[0]?.tags || []; value = tags.includes('Adjective') && !tags.includes('Noun'); } catch {} adjectiveCache.set(key, value); }
  return adjectiveCache.get(key);
}
const NOT_RELATIONAL = new Set('initial potential essential partial crucial trivial fundamental normal usual actual typical general special formal total final central ideal real equal vital brutal'.split(' '));
const relational = word => /(?:ic|al|ary|ian|an|ese)$/iu.test(word) && !NOT_RELATIONAL.has(word.toLowerCase());
// Shell nouns (Schmid 2000) are abstract containers whose content comes from elsewhere in the text
// ("this aspect", "a useful perspective"): alone or after a non-classifying modifier they name no topic.
const SHELL_NOUNS = new Set('aspect aspects perspective perspectives expectation expectations ability abilities achievement achievements attempt attempts idea ideas fact facts problem problems issue issues approach approaches way ways thing things matter matters point points case cases role roles sense kind kinds type types level levels extent view views effort efforts challenge challenges question questions reason reasons result results factor factors feature features element elements nature possibility possibilities tendency tendencies situation situations circumstance circumstances aim aims goal goals option options choice choices step steps stage stages part parts side sides area areas sort form forms manner fashion respect regard instance instances example examples consequence consequences outcome outcomes advantage advantages benefit benefits difficulty difficulties success failure attitude'.split(' '));
function judgement(name) {
  const words = name.split(/\s+/u), head = words.at(-1).toLowerCase().replace(/[’']s$/u, '');
  if (words.length === 1) return SHELL_NOUNS.has(head);
  if (words.length === 2 && SHELL_NOUNS.has(head) && !relational(words[0])) return true;
  return words.length === 2 && adjective(words[0]) && !relational(words[0]) && everyday(words[1].toLowerCase());
}
// Opinion and degree words that open a phrase without narrowing its topic ("best thing", "enormous pressure").
const OPINION_LEAD = new Set('best worst greatest same different various several certain whole entire particular striking enormous huge important significant major main'.split(' '));

const contextCache = new WeakMap();
function readingContext(context) {
  if (!context || typeof context !== 'object') return null;
  if (contextCache.has(context)) return contextCache.get(context);
  const list = value => (Array.isArray(value) ? value : []).filter(item => typeof item === 'string').slice(0, 400);
  const body = typeof context.body === 'string' ? context.body.slice(0, 20000) : '';
  const value = {
    marked: new Set([...list(context.links), ...list(context.emphasis), ...list(context.headings)].map(normalizeConceptName).filter(Boolean)),
    links: list(context.links), emphasis: list(context.emphasis),
    body: ` ${normalizeConceptName(body)} `, han: HAN.test(body),
  };
  contextCache.set(context, value);
  return value;
}
function bodyFrequency(page, normalized) {
  if (!page || !normalized) return 0;
  const variants = HAN.test(normalized) ? [normalized] : [normalized, normalized.endsWith('s') ? normalized.slice(0, -1) : `${normalized}s`];
  let count = 0;
  for (const variant of variants) { const needle = HAN.test(variant) ? variant : ` ${variant} `; let at = page.body.indexOf(needle); while (at !== -1) { count++; at = page.body.indexOf(needle, at + needle.length - 1); } }
  return count;
}
/** Page support for a term, YAKE / PositionRank style but from the page itself: marks, then recurrence. */
function salience(page, normalized) {
  if (!page) return { bonus: 0, marked: false, frequency: 0 };
  const marked = page.marked.has(normalized) || page.marked.has(normalized.endsWith('s') ? normalized.slice(0, -1) : `${normalized}s`);
  // A longer term built on a marked one ("Claire Giordano" around a link on "Claire") keeps most of the credit.
  const builtOnMarked = !marked && !HAN.test(normalized) && normalized.includes(' ') && [...page.marked].some(item => item.length >= 3 && item !== normalized && includesPhrase(normalized, item));
  const frequency = bodyFrequency(page, normalized);
  // Repetition is weighed by how specific the term is (the IDF half of TF-IDF): everyday words gain little from it.
  const specificity = everyday(normalized) ? 0.2 : 1;
  return { bonus: (marked ? 12 : builtOnMarked ? 10 : 0) + specificity * Math.min(9, 3 * Math.log2(1 + frequency)), marked: marked || builtOnMarked, frequency };
}

/** Part-of-speech lookup by character offset; null when the text cannot be aligned. */
function posLookup(source) {
  try {
    const spans = [];
    let offset = 0, aligned = true;
    nlp.readDoc(source).tokens().each(token => {
      offset += token.out(its.precedingSpaces).length;
      const value = token.out();
      if (source.slice(offset, offset + value.length) !== value) aligned = false;
      spans.push([offset, offset + value.length, token.out(its.pos)]);
      offset += value.length;
    });
    if (!aligned || offset !== source.length) return null;
    // A hyphenated compound takes the tag of its last part.
    return (start, end) => { let tag = ''; for (const [from, to, pos] of spans) { if (to <= start) continue; if (from >= end) break; if (pos !== 'PUNCT' && pos !== 'PART') tag = pos; } return tag; };
  } catch { return null; }
}

// -ing words WordNet lacks or lists only as adjectives, but which head terms in research writing; and ones that only ever link clauses.
const ING_HEADS = new Set('matching searching splitting probing twinning sequencing embedding sensemaking captioning rewriting'.split(' '));
const ING_VERBAL = new Set('owing resulting overlapping settling concerning regarding involving containing comprising depending according following leading'.split(' '));

/** A second, rule-based opinion on each word: 'noun', 'adjective', 'verb' or ''. */
function secondOpinion(source) {
  try {
    const spans = compromise(source).json({ offset: true, terms: { offset: true, tags: true } }).flatMap(sentence => sentence.terms)
      .map(term => [term.offset.start, term.offset.start + term.offset.length, term.tags.includes('Noun') ? 'noun' : term.tags.includes('Adjective') ? 'adjective' : term.tags.includes('Verb') ? 'verb' : '']);
    return (start, end) => { let tag = ''; for (const [from, to, kind] of spans) { if (to <= start) continue; if (from >= end) break; tag = kind; } return tag; };
  } catch { return () => ''; }
}

/** Token runs between stop words, cut again wherever the sentence grammar shows
 * a verb, adverb or preposition, so that a phrase ends on a noun. Returns
 * { refined, raw }: raw keeps the stop-word runs for title-confirmed spans. */
function nominalChunks(source) {
  const raw = extractChunks(source);
  if (HAN.test(source)) return { refined: raw, raw };
  const tag = posLookup(source);
  if (!tag) return { refined: raw, raw };
  const second = secondOpinion(source);
  const tokens = [...source.matchAll(/[\p{Script=Latin}\p{N}]+(?:[’'\u2010-\u2013_-][\p{Script=Latin}\p{N}]+)*|[^\s]/gu)]
    .map(match => ({ text: match[0], pos: tag(match.index, match.index + match[0].length), second: second(match.index, match.index + match[0].length) }))
    // Where the statistical tagger says "verb" but the rule-based one sees a noun or adjective
    // ("prompt formulation", "graph neural networks", "reinforcement learning"), trust the latter,
    // except for plainly finite forms ("impairs", "reduces").
    .map(token => { const finite = /[^su]s$/u.test(token.text) && !/(?:ics|sis)$/u.test(token.text); return token.pos !== 'VERB' || finite ? token : token.second === 'noun' ? { ...token, pos: 'NOUN' } : token.second === 'adjective' ? { ...token, pos: 'ADJ' } : token; });
  const compound = token => /[\u2010-\u2015_-]/u.test(token.text) || /^[A-Z][A-Z0-9]+$/u.test(token.text) || /\p{L}\p{N}|\p{Ll}\p{Lu}/u.test(token.text);
  const noun = token => token.pos === 'NOUN' || token.pos === 'PROPN' || compound(token);
  const refined = [];
  let run = [];
  const flush = () => {
    // A phrase ends on a noun; leading participles stay only as modifiers of what follows.
    while (run.length && !noun(run.at(-1)) && !(run.length > 1 && run.at(-1).pos === 'VERB' && /ing$/u.test(run.at(-1).text))) run.pop();
    if (run.length) refined.push(run.map(token => token.text));
    run = [];
  };
  tokens.forEach((token, index) => {
    if (!usefulToken(token.text) || /^like$/iu.test(token.text)) { flush(); return; }
    const next = tokens[index + 1];
    const nominalNext = next && usefulToken(next.text) && (noun(next) || next.pos === 'ADJ');
    // Both taggers agree it is a verb: only a participle directly before a noun stays, as its modifier ("retrieved passages").
    // …unless both taggers read it as the clause's verb right after its subject ("the wharf sustained moderate damage").
    const finiteAfterSubject = token.pos === 'VERB' && token.second === 'verb' && run.length > 0 && noun(run.at(-1)) && /ed$/u.test(token.text);
    const modifier = token.pos === 'ADJ' || (token.pos === 'VERB' && /(?:ed|en|ing)$/u.test(token.text) && nominalNext && !finiteAfterSubject);
    // An -ing form right after a noun is either part of the term ("reinforcement learning",
    // "machine learning methods") or starts a participle clause ("factors affecting adoption",
    // "definition challenging"). WordNet's noun/adjective senses and what follows decide.
    const objectNext = next && ['DET', 'PRON', 'NUM'].includes(next.pos);
    if (/^\p{Ll}+ing$/u.test(token.text) && run.length > 0 && noun(run.at(-1)) && (token.pos === 'VERB' || token.pos === 'ADJ' || (token.pos === 'NOUN' && objectNext))) {
      const word = token.text.toLowerCase(), nounSense = ING_NOUNS.has(word) || ING_HEADS.has(word), adjectiveSense = ING_ADJECTIVES.has(word) && !ING_HEADS.has(word);
      const objectFollows = objectNext;
      const term = !ING_VERBAL.has(word) && !objectFollows && (nominalNext
        ? (nounSense && !adjectiveSense) || ((nounSense === adjectiveSense) && token.second === 'noun')
        : nounSense ? !(adjectiveSense && token.second === 'adjective') : !adjectiveSense);
      // Kept words count as nouns from here on, whatever the tagger called them.
      if (term) run.push({ ...token, pos: 'NOUN' }); else flush();
      return;
    }
    const gerundHead = false;
    if (noun(token) || modifier || gerundHead) run.push(token); else flush();
  });
  flush();
  return { refined, raw };
}

function chineseSharedPhrases(quote, title) {
  const phrases = new Set();
  const quoteRuns = quote.match(/[\p{Script=Han}]+/gu) ?? [];
  const titleRuns = title.match(/[\p{Script=Han}]+/gu) ?? [];
  for (const source of quoteRuns) {
    for (const target of titleRuns) {
      for (let start = 0; start < source.length; start++) {
        let longest = '';
        for (let length = 2; length <= Math.min(12, source.length - start); length++) {
          const fragment = source.slice(start, start + length);
          if (target.includes(fragment)) longest = fragment;
        }
        // Strip conjunctions at the boundary; never infer Chinese synonyms.
        longest = longest.replace(/^[的与和及在对]|[的与和及在对]$/gu, '');
        if (longest.length >= 2 && !CHINESE_GENERIC.has(longest)) phrases.add(longest);
      }
    }
  }
  return [...phrases].filter(item => ![...phrases].some(other => other !== item && other.includes(item)));
}

const ARTICLE_FRAMING = new Set(`empirical systematic survey review reviews overview analysis analyses evaluation assessment investigation examination impact impacts effect effects role roles contribution contributions towards toward implications technique techniques tool tools findings conclusion conclusions objective objectives background purpose academic generic`.split(/\s+/u));
const DOMAIN_OR_EMAIL = /(?:https?:\/\/|www\.|\b[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|\b(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|edu|gov|io|ac|uk|de|cn)\b)/iu;
const INTERSTITIAL_TITLES = new Set(['just a moment', 'checking your browser', 'access denied', '403 forbidden', 'forbidden', 'error 403', '404 not found', 'page not found', 'not found', 'robot check', 'security check', 'attention required', 'verify you are human', 'are you a human', 'request rejected', 'service unavailable', 'internal server error', 'client challenge', 'verifying your browser', 'human verification', "let's confirm you are human", 'join linkedin', 'sign up', 'sign in', '403']);

function articleText(value, max) {
  if (typeof value !== 'string') return '';
  return cleanQuote(value.slice(0, max)
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/giu, ' ')
    .replace(/^\s*(?:authors?|by)\s*[:：]\s*.*$/gimu, ' ')
    .replace(/\b[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}\b/gu, ' ')
    .replace(/\b(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|edu|gov|io|ac|uk|de|cn)\b(?:\/[^\s]*)?/giu, ' ')
    .replace(/\b10\.\d{4,9}\/[^\s]+/gu, ' '));
}

function articleChunks(text) {
  // Additional boundaries apply only to article fallback, so established
  // citation-quote behavior remains unchanged.
  const bounded = text.replace(/[\p{L}]+/gu, token => ARTICLE_FRAMING.has(token.toLowerCase()) ? ',' : token);
  return extractChunks(bounded).map(chunk => {
    while (chunk.length && (GENERIC_STANDALONE.has(normalizeConceptName(chunk.at(-1))) || QUANTITY_TAIL.has(normalizeConceptName(chunk.at(-1))) || chunk.length > 1 && /^[a-z]{3,}ed$/u.test(chunk.at(-1)) && !/eed$/u.test(chunk.at(-1)))) chunk.pop();
    return chunk;
  }).filter(chunk => chunk.length);
}

/** Title phrases cut where the grammar shows a verb ("… interactions contribute to …"), then cleaned like other article text. */
const chunkCache = new Map();
function titleChunks(text) {
  // Page text is tagged once per page, not on every keystroke in the form.
  if (chunkCache.has(text)) return chunkCache.get(text).map(chunk => [...chunk]);
  const { refined } = nominalChunks(text);
  const chunks = refined.flatMap(chunk => articleChunks(chunk.join(' ')));
  if (chunkCache.size > 20) chunkCache.delete(chunkCache.keys().next().value);
  chunkCache.set(text, chunks);
  return chunks.map(chunk => [...chunk]);
}

function suggestArticleConcepts({ title, keywords, abstract, excerpt, concepts, authors, context }, count) {
  const page = readingContext(context);
  // Exact challenge/error titles are page status, not scholarly topics. Do not
  // turn their boilerplate into concepts; longer actual research titles remain
  // eligible, even if they discuss browser checks or access denial.
  const plainTitle = typeof title === 'string' ? normalizeConceptName(title.split('|')[0]) : '';
  if (INTERSTITIAL_TITLES.has(plainTitle)) return [];
  // A short label before a colon ("Release: llm-meta-ai 0.2", "Review: …") is not part of the topic.
  const titleText = articleText(typeof title === 'string' ? title.split('|')[0].replace(/^\s*[\p{L}]+(?:\s[\p{L}]+)?\s*[:：]\s+(?=\S)/u, '') : '', 2000)
    // Strip a generic leading title frame ("...ing the ... of"), while retaining
    // the literal topic that follows. This also avoids proposing the metaphor
    // itself as a concept when a title opens figuratively.
    .replace(/^\s*[\p{L}-]+ing\s+(?:the|an?)\s+[\p{L}-]+\s+of\s+/iu, '')
    // "Analyzing Learned Molecular Representations …": the opening verb is framing, the rest is the topic.
    .replace(/^\s*(?:analy[sz]ing|understanding|exploring|investigating|examining|evaluating|assessing|measuring|modell?ing|predicting|characteri[sz]ing|rethinking|revisiting|towards?|learning|building|designing|combining|overcoming)\s+(?=(?:[\p{L}-]+\s+){1,}[\p{L}-]+)/iu, '');
  const abstractText = articleText(abstract, 6000);
  // Web pages have no extracted excerpt; their reading body stands in, and page support decides what rises.
  const bodyFromPage = !excerpt && Boolean(page);
  const excerptText = articleText(excerpt || (typeof context?.body === 'string' ? context.body : ''), 6000);
  const normalizedTitle = normalizeConceptName(titleText);
  const JOURNAL_TAGS = /^(?:science|multidisciplinary|general|research|article|articles|humanities and social sciences|life sciences|medicine\/public health|case reports?|journal article|review|letter|editorial|comparative study|clinical trial|research support.*|humans?|male|female|adult|aged|middle aged|animals?|young adult|child|adolescent)$/iu;
  const IDENTIFIER = /^(?:pmid|pmcid|pmc|doi|issn|isbn|arxiv)\s*[:\d]|^PMC\d+$/iu;
  const authorNames = new Set((Array.isArray(authors) ? authors : []).filter(value => typeof value === 'string').slice(0, 200).flatMap(name => { const plain = normalizeConceptName(name); return [plain, plain.split(' ').reverse().join(' ')]; }));
  const keywordItems = (Array.isArray(keywords) ? keywords.slice(0, 50) : typeof keywords === 'string' ? keywords.slice(0, 10000).split(/[;,，；\n]+/u).slice(0, 50) : [])
    .filter(value => typeof value === 'string' && !DOMAIN_OR_EMAIL.test(value))
    .map(value => articleText(value, 200).replace(/^\s*(?:key\s*words?|keywords?)\s*[:：]\s*/iu, '').trim())
    .filter(value => value && !JOURNAL_TAGS.test(value) && !IDENTIFIER.test(value) && !authorNames.has(normalizeConceptName(value)) && !authorNames.has(normalizeConceptName(value.split(',').reverse().join(' '))));
  // A long index-term dump (PubMed MeSH) says less about this paper than its own title.
  const indexDump = keywordItems.length > 15, described = normalizeConceptName(`${titleText} ${abstractText}`);
  const keywordWeight = indexDump ? 45 : 120;
  const evidence = [
    ...keywordItems.filter(text => !indexDump || includesPhrase(described, normalizeConceptName(text))).map(text => ({ text, reason: '文章关键词', weight: keywordWeight, keyword: true })),
    { text: titleText, reason: '文章标题', weight: 60 },
    { text: abstractText, reason: '文章摘要', weight: 35 },
    { text: excerptText, reason: '文章正文', weight: 20 },
  ].filter(item => item.text);
  const known = (Array.isArray(concepts) ? concepts : []).filter(item => item && typeof item.id === 'string' && item.id && typeof item.name === 'string');
  const candidates = new Map(), aliases = new Set();
  const add = (name, item, existingId = null, alias = false) => {
    name = String(name).trim().replace(/\s+/gu, ' ');
    const normalized = normalizeConceptName(name), size = words(name).length;
    if (!normalized || normalized.length > 100 || DOMAIN_OR_EMAIL.test(name)) return;
    const meaningful = (name.match(/[\p{L}\p{N}]+/gu) || []).some(word => usefulToken(word) && !ARTICLE_FRAMING.has(normalizeConceptName(word)) && !GENERIC_STANDALONE.has(normalizeConceptName(word)));
    if (!existingId && (size > 5 || !meaningful)) return;
    if (!existingId && size === 1 && (ARTICLE_FRAMING.has(normalized) || GENERIC_STANDALONE.has(normalized) || WEAK_ALONE.has(normalized) || /^[a-z]{3,}ed$/u.test(name) && !/eed$/u.test(name))) return;
    const support = salience(page, normalized);
    // Body text alone is weak evidence: a body phrase needs the page to mark or repeat it.
    // A single common Chinese title word ("变化" in "顺应变化") is framing, not the topic.
    if (!existingId && item.reason === '文章标题' && HAN.test(name) && zhIdf && (zhRarity(name) || 12) <= 5) return;
    // Title words in title case still need to name something specific ("Initial impressions", "Bad teacher" do not).
    if (!existingId && item.reason === '文章标题' && name.split(/\s+/u).length <= 2 && !HAN.test(name) && (everyday(name.toLowerCase(), 1500) || judgement(name.toLowerCase()) || /^\p{L}+ing\s/u.test(name) && everyday(name.toLowerCase().replace(/^\p{L}+ing\s+/u, ''), 1500))) return;
    if (!existingId && item.reason === '文章正文' && bodyFromPage && (size === 1 && !HAN.test(name) ? !page.marked.has(normalized) || /^\p{Ll}/u.test(name) : !support.marked && support.frequency < 3)) return;
    const rarity = zhRarity(name);
    const score = item.weight + (existingId ? 75 : 0) + (size >= 2 && size <= 4 ? 8 : 0) + (compoundWithHead(name) ? 3 : 0) + support.bonus + (rarity ? Math.max(-9, Math.min(6, (rarity - 8) * 1.5)) : 0);
    const reasons = [item.reason, ...(existingId ? ['已有概念'] : []), ...(alias ? ['已确认别名'] : []), ...(support.marked ? ['页面链接或强调'] : []), ...(support.frequency >= 3 ? ['正文反复出现'] : [])];
    const prior = candidates.get(normalized);
    if (prior) {
      prior.reasons = [...new Set([...prior.reasons, ...reasons])];
      if (score > prior.score) Object.assign(prior, { name, normalized, existingId, score });
    } else candidates.set(normalized, { name, normalized, existingId, reasons, score });
  };
  for (const item of evidence) {
    const normalizedText = normalizeConceptName(item.text);
    for (const concept of known) {
      const variants = [concept.name, ...(Array.isArray(concept.aliases) ? concept.aliases.filter(value => typeof value === 'string') : [])];
      const matched = variants.find(value => includesPhrase(normalizedText, normalizeConceptName(value)));
      if (matched) {
        const alias = normalizeConceptName(matched) !== normalizeConceptName(concept.name);
        if (alias) aliases.add(normalizeConceptName(matched));
        add(concept.name, item, concept.id, alias);
      }
    }
    if (item.keyword) { add(item.text, item); continue; }
    for (const chunk of !HAN.test(item.text) && (item.reason === '文章标题' || item.reason === '文章正文' && bodyFromPage) ? titleChunks(item.text) : articleChunks(item.text)) {
      if (chunk.length <= 4) add(chunk.join(' '), item);
      else {
        // Long runs are not guessed noun phrases. Retain only bounded spans
        // corroborated by the title, or a literal compound plus its head word.
        for (let start = 0; start < chunk.length; start++) {
          for (let size = Math.min(4, chunk.length - start); size >= 2; size--) {
            const phrase = chunk.slice(start, start + size).join(' ');
            if (item.reason !== '文章标题' && includesPhrase(normalizedTitle, normalizeConceptName(phrase))) { add(phrase, item); break; }
          }
          const pair = chunk.slice(start, start + 2).join(' ');
          if (compoundWithHead(pair)) add(pair, item);
        }
      }
    }
  }
  const result = [];
  for (const item of [...candidates.values()].filter(item => item.existingId || !aliases.has(item.normalized)).sort((a, b) => b.score - a.score)) {
    if (result.some(kept => !(kept.existingId && item.existingId && kept.existingId !== item.existingId) && (includesPhrase(kept.normalized, item.normalized) || includesPhrase(item.normalized, kept.normalized)))) continue;
    result.push(item); if (result.length >= count) break;
  }
  return result;
}

/**
 * Prefer literal quote phrases. With no quote, suggest bounded article metadata
 * and title/abstract/excerpt phrases with explicit evidence labels.
 * reasons are display labels, score is an internal rank (not confidence).
 */
export function suggestConcepts({ quote = '', title = '', keywords = [], abstract = '', excerpt = '', concepts = [], authors = [], context = null } = {}, limit = 5) {
  title = withoutByline(title);
  const requested = Number(limit);
  const count = Number.isFinite(requested) ? Math.max(0, Math.min(20, Math.floor(requested))) : 5;
  if (!count) return [];
  if (!String(quote ?? '').trim()) return suggestArticleConcepts({ title, keywords, abstract, excerpt, concepts, authors, context }, count);
  const page = readingContext(context);
  const source = cleanQuote(quote);
  if (!source.trim()) return [];
  const normalizedQuote = normalizeConceptName(source);
  const normalizedTitle = normalizeConceptName(String(title ?? '').slice(0, 2000));
  const enumerations = [...source.matchAll(/\b(?:such as|including|includes?|included)\s+([^.!?;]+)/giu)].map(match => normalizeConceptName(match[1]));
  const candidates = new Map();

  const add = (name, existingId = null, isAlias = false) => {
    name = String(name ?? '').trim().replace(/\s+/gu, ' ');
    if (!existingId) {
      // A dangling possessive ("Gödel’s") names its owner; an -ing word before a name is a verb ("proving Khot").
      name = name.replace(/[’']s$/u, '');
      if (/^\p{Ll}+ing\s+\p{Lu}/u.test(name)) name = name.replace(/^\p{Ll}+ing\s+/u, '');
    }
    const normalized = normalizeConceptName(name);
    if (!normalized || normalized.length > 100) return;
    if (!existingId && !words(name).some(usefulToken)) return;
    const titleHit = includesPhrase(normalizedTitle, normalized);
    if (!existingId && (GENERIC_STANDALONE.has(normalized) || WEAK_ALONE.has(normalized))) return;
    if (!existingId && /^\d/u.test(name)) return;
    // A lone lowercase past participle is generally an incomplete modifier;
    // keep it when a title confirms the literal term, and never strip it from
    // complete phrases such as "paged attention" or user-confirmed concepts.
    if (!existingId && !titleHit && !name.includes(' ') && /^[a-z]{3,}ed$/u.test(name) && !/eed$/u.test(name)) return;
    const partial = overlapFraction(name, normalizedTitle);
    const size = phraseSize(name);
    const score = (existingId ? 100 : 0) + (titleHit ? 18 : partial * 7)
      + Math.min(size, 4) * 3 + (/[\u2010-\u2015_-]/u.test(name) ? 2 : 0)
      + (compoundWithHead(name) ? 10 : 0)
      + (enumerations.some(list => includesPhrase(list, normalized)) ? 3 : 0)
      + (/^[A-Z][A-Z0-9]{1,9}$/u.test(name) ? 2 : 0);
    const support = salience(page, normalized);
    // Everyday words recur in any text. They count when the page links, emphasises or titles them, or uses them far
    // more than ordinary English does (TF-IDF with a Zipf background: a word of rank r is expected ~N·0.1/r times).
    // A capital at the start of the sentence is not a name ("Reliance on GPS …").
    const plain = source.trimStart().startsWith(name) && /^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
    if (!existingId && !titleHit && !support.marked && (everyday(plain, 1500) && !overused(page, plain, support.frequency) || judgement(plain))) return;
    const reasons = [titleHit ? '引用句＋标题' : '仅引用句'];
    if (partial && !titleHit) reasons.push('标题部分匹配');
    if (existingId) reasons.push('已有概念');
    if (isAlias) reasons.push('已确认别名');
    if (support.marked) reasons.push('页面链接或强调');
    if (support.frequency >= 3) reasons.push('正文反复出现');
    // A lone common word is weak unless the page links, emphasises or repeats it.
    // A common Chinese word (low IDF in jieba's corpus: 时间, 目标, 服务) is weak in the same way, unless marked or titled.
    const zhCommon = HAN.test(name) && !existingId && !titleHit && !support.marked && zhIdf && (zhRarity(name) || 12) <= 5;
    // A lone lowercase word is weak unless the page links or emphasises it, or it is specific and recurs.
    const weak = zhCommon || !existingId && !titleHit && !partial && /^[a-z]+$/u.test(plain) && !enumerations.some(list => includesPhrase(list, normalized)) && !support.marked && (support.frequency < 3 || everyday(plain));
    const rarity = zhRarity(name);
    const candidate = { name, normalized, existingId, reasons, score: score + support.bonus + (rarity ? Math.max(-9, Math.min(6, (rarity - 8) * 1.5)) : 0), weak };
    const prior = candidates.get(normalized);
    if (!prior || candidate.score > prior.score) candidates.set(normalized, candidate);
  };

  // A confirmed alias is the only route by which a name absent from the quote
  // may appear. Never generate acronym expansions automatically.
  const aliasOwners = new Map();
  for (const concept of Array.isArray(concepts) ? concepts : []) {
    if (!concept || typeof concept.name !== 'string' || typeof concept.id !== 'string' || !concept.id) continue;
    const variants = [concept.name, ...(Array.isArray(concept.aliases) ? concept.aliases.filter(alias => typeof alias === 'string') : [])];
    const matched = variants.find(variant => includesPhrase(normalizedQuote, normalizeConceptName(variant)));
    if (!matched) continue;
    const key = normalizeConceptName(matched);
    // Ambiguous confirmed aliases remain separate suggestions for user choice.
    if (!aliasOwners.has(key)) aliasOwners.set(key, new Set());
    aliasOwners.get(key).add(normalizeConceptName(concept.name));
    add(concept.name, concept.id, key !== normalizeConceptName(concept.name));
  }

  // Terms the page itself links or emphasises inside this sentence (as Wikipedia links its concepts) are candidates as they stand.
  if (page) for (const raw of [...page.links, ...page.emphasis]) {
    // Link text as a term: no edge punctuation, no leading or trailing function word ("on /skills/…", "Data Availability:").
    // An unbalanced bracket ("… (MIT") is cut back to the words before it.
    const balanced = raw.replace(/\s*[(（[][^)）\]]*$/u, '').replace(/^[^(（[]*[)）\]]\s*/u, '');
    const parts = balanced.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').split(/\s+/u);
    while (parts.length && !HAN.test(parts[0]) && !usefulToken(parts[0])) parts.shift();
    while (parts.length && !HAN.test(parts.at(-1)) && !usefulToken(parts.at(-1))) parts.pop();
    const term = parts.join(' ');
    if (!term || /[/\\]/u.test(term)) continue;
    // Chinese link text counts only when it is one content term, not a clause ("发布了").
    if (HAN.test(term) && /^\p{Script=Han}+$/u.test(term) && !chineseRuns(term).includes(term)) continue;
    // A single linked or emphasised word counts only as a noun ("weaken", "paid" are not topics).
    if (!HAN.test(term) && !/\s/u.test(term) && /^\p{Ll}/u.test(term)) { let noun = false; try { noun = compromise(term).has('#Noun'); } catch {} if (!noun) continue; }
    const normalized = normalizeConceptName(term);
    if (!normalized || words(term).length > 5 || /^\d/u.test(normalized) || !includesPhrase(normalizedQuote, normalized)) continue;
    if (!HAN.test(term) && !(term.match(/[\p{L}\p{N}]+/gu) || []).some(usefulToken)) continue;
    const at = source.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
    add(at >= 0 ? source.slice(at, at + term.length) : term);
  }
  const { refined, raw } = nominalChunks(source);
  for (const chunk of refined) {
    while (chunk.length > 1 && OPINION_LEAD.has(chunk[0].toLowerCase())) chunk.shift();
    // "… genome reported", "… disease emerged": a trailing verb form is not part of the term.
    while (chunk.length > 1 && (/^[a-z]{3,}ed$/u.test(chunk.at(-1)) && !/eed$/u.test(chunk.at(-1)) || QUANTITY_TAIL.has(normalizeConceptName(chunk.at(-1))))) chunk.pop();
    if (chunk.length <= 5) add(chunk.join(' '));
    else {
      // With no language model, avoid claiming a long clause is a noun phrase.
      // Preserve a few short title-supported spans and hyphenated terms instead.
      for (const token of chunk) if (/[\u2010-\u2015_-]/u.test(token) || /^[A-Z][A-Z0-9]+$/u.test(token)) add(token);
    }
  }
  for (const chunk of raw) {
    // Preserve a compound plus its following head word even when the surrounding
    // sentence contains an unrecognized reporting word. Never borrow a head word
    // from the title or invent an acronym expansion.
    for (let index = 0; index < chunk.length - 1; index++) {
      if (compoundWithHead(chunk.slice(index, index + 2).join(' '))) {
        const suffix = chunk.slice(index);
        add((suffix.length <= 3 ? suffix : suffix.slice(0, 2)).join(' '));
      }
    }
    // Complete title-supported subphrases outrank a noisy surrounding clause.
    for (let start = 0; start < chunk.length; start++) {
      for (let end = Math.min(chunk.length, start + 5); end > start; end--) {
        const phrase = chunk.slice(start, end).join(' ');
        if ((end - start > 1 || chunk.length === 1) && includesPhrase(normalizedTitle, normalizeConceptName(phrase))) {
          add(phrase);
          break;
        }
      }
    }
  }
  // Shared with the title, and itself a clean term ("一个" or "他的" are not).
  for (const phrase of chineseSharedPhrases(source, String(title ?? '').slice(0, 2000))) {
    const chars = [...phrase];
    if (zhFunction(phrase) || zhLeading(phrase) || functionChar(chars[0]) || functionChar(chars.at(-1))) continue;
    add(phrase);
  }
  // A work named in 《》 or 「」 is one term, however the segmenter would split it; the author marked it.
  for (const match of source.matchAll(/[《「『]([^》」』]{2,16})[》」』]/gu)) { add(match[1]); const kept = candidates.get(normalizeConceptName(match[1])); if (kept) kept.score += 15; }

  const ordered = [...candidates.values()]
    .filter(candidate => candidate.existingId || !aliasOwners.has(candidate.normalized))
    // Stable sort retains quotation order among equally ranked phrases.
    .sort((a, b) => b.score - a.score);
  const result = [], strong = ordered.filter(candidate => !candidate.weak).length;
  for (const candidate of ordered) {
    // With three or more real phrases, a lone common word adds nothing.
    // With the page in hand, two real phrases are enough to leave out a lone unsupported word; without it, three.
    if (candidate.weak && strong >= (page ? 2 : 3)) continue;
    // Keep a single suggestion for overlapping text spans, unless separate
    // existing concepts require the user's choice.
    const redundant = result.some(kept => {
      if (kept.existingId && candidate.existingId && kept.existingId !== candidate.existingId) return false;
      return includesPhrase(kept.normalized, candidate.normalized) || includesPhrase(candidate.normalized, kept.normalized);
    });
    if (!redundant) { const { weak, ...kept } = candidate; result.push(kept); }
    if (result.length >= count) break;
  }
  return result;
}

/** Whether a page tag or keyword shares a word with the quote (an English word, or two Han characters in a row). */
export function sharesWordWith(term, quote) {
  const plain = normalizeConceptName(quote), name = normalizeConceptName(term);
  if (!name || !plain) return false;
  for (const word of name.split(' ')) {
    if (HAN.test(word)) { for (let index = 0; index + 1 < word.length; index++) if (plain.includes(word.slice(index, index + 2))) return true; }
    else if (word.length >= 3 && usefulToken(word) && includesPhrase(plain, word)) return true;
  }
  return false;
}
