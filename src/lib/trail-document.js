// A readable write-up of one trail, in reading order: Markdown or Word (DOCX).
// Built locally from saved records only; nothing is fetched or uploaded.
import { flattenTrail } from './trail-view.js';
import { createZip } from './zip.js';
import { localizeReason } from './reasons.js';
import {validateLibrary} from './v2/contract.js';
import {projectLibrary} from './v2/projection.js';

const LABELS = {
  zh: { untitled: '阅读路径', question: '想弄清的问题', papers: '步', starts: '个起点', start: '起点', from: '来自', quote: '原文', source: '出处', keywords: '概念', reason: '为什么来到这里', open: '想弄清的问题', status: '状态', link: '打开原页面', none: '未填写', states: { open: '待弄清', resolved: '已解决', parked: '稍后继续' }, exported: '导出自 Faino' },
  en: { untitled: 'Reading path', question: 'Question', papers: 'steps', starts: 'starting points', start: 'Starting point', from: 'Came from', quote: 'Quote', source: 'Source', keywords: 'Concepts', reason: 'Why I came here', open: 'Question to follow', status: 'Status', link: 'Open page', none: 'Not given', states: { open: 'Open', resolved: 'Resolved', parked: 'Parked' }, exported: 'Exported from Faino' },
};
const doiLink = document => document?.doi ? `https://doi.org/${document.doi.split('/').map(encodeURIComponent).join('/')}` : document?.url || '';
const fileSafe = value => String(value || '').normalize('NFKC').replace(/[\\/:*?"<>|\u0000-\u001f]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 60) || 'trail';

/** Plain structure shared by both formats. `library` is a v2 library. */
export function trailOutline(library, projectId, language = 'en') {
  library = projectLibrary(validateLibrary(library));
  const labels = LABELS[language === 'zh' ? 'zh' : 'en'];
  const project = library.projects.find(item => item.id === projectId);
  if (!project) throw new Error('Choose an existing reading project.');
  const entries = library.entries.filter(entry => entry.projectId === projectId);
  const documents = new Map(library.documents.map(document => [document.id, document]));
  const concepts = new Map(library.concepts.map(concept => [concept.id, concept.name]));
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const items = flattenTrail(entries).map(({ entry, depth, root }) => {
    const document = documents.get(entry.documentId) || { title: '' };
    const parent = entry.parentId ? documents.get(byId.get(entry.parentId)?.documentId) : null;
    return {
      depth, root, title: document.title || labels.untitled, citation: document.citationLabel || '', doi: document.doi || '', url: doiLink(document),
      from: parent ? (parent.citationLabel ? `${parent.citationLabel} — ${parent.title}` : parent.title) : '',
      quote: entry.quote || '', source: entry.source ? { title: entry.source.title || entry.source.url, url: entry.source.url } : null,
      keywords: entry.conceptIds.map(id => concepts.get(id)).filter(Boolean), reason: localizeReason(entry.reason, language === 'zh' ? 'zh' : 'en'), question: entry.question || '', status: labels.states[entry.status] || '',
      followUp:entry.followUpState||'',accessUrl:entry.accessUrl||'',
    };
  });
  return { labels, name: project.name, question: project.question || '', count: items.length, roots: items.filter(item => item.root).length, items };
}

export function trailMarkdown(outline) {
  const { labels } = outline;
  const escape = value => String(value ?? '').replace(/[\\`*_\[\]<>#|]/gu, '\\$&');
  const link = (text, url) => url ? `[${escape(text)}](<${url.replace(/[<>\s]/gu, character => encodeURIComponent(character))}>)` : escape(text);
  const lines = [`# ${escape(outline.name)}`, ''];
  if (outline.question) lines.push(`**${labels.question}:** ${escape(outline.question)}`, '');
  lines.push(`${outline.count} ${labels.papers} · ${outline.roots} ${labels.starts}`, '');
  for (const item of outline.items) {
    lines.push(`${'#'.repeat(Math.min(6, 2 + item.depth))} ${escape(item.title)}`, '');
    lines.push([item.citation && `**${escape(item.citation)}**`, item.doi && `DOI ${escape(item.doi)}`, item.url && link(labels.link, item.url)].filter(Boolean).join(' · '), '');
    lines.push(item.root ? `*${labels.start}*` : `*${labels.from}:* ${escape(item.from)}`, '');
    if (item.quote) lines.push(...item.quote.split(/\r?\n/u).map(line => `> ${escape(line)}`), '');
    if (item.source) lines.push(`${labels.source}: ${link(item.source.title, item.source.url)}`, '');
    lines.push(`- ${labels.reason}: ${escape(item.reason) || labels.none}`, `- ${labels.keywords}: ${item.keywords.map(escape).join(', ') || labels.none}`);
    if (item.question) lines.push(`- ${labels.open}: ${escape(item.question)}`);
    lines.push(`- ${labels.status}: ${item.status}`, '');
    if(item.followUp)lines.push(`- Follow-up: ${item.followUp}`, '');
    if(item.accessUrl)lines.push(`${labels.link}: ${link(item.accessUrl,item.accessUrl)}`, '');
  }
  lines.push('---', '', `${labels.exported} · ${new Date().toISOString().slice(0, 10)}`, '');
  return lines.join('\n');
}

export function trailDocx(outline) {
  const { labels } = outline;
  // XML 1.0 forbids most control characters; Word refuses the whole file if one slips in.
  const xml = value => String(value ?? '').replace(/[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu, '').replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
  const links = [];
  const run = (text, { bold = false, italic = false, color = '' } = {}) => `<w:r>${bold || italic || color ? `<w:rPr>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  const hyperlink = (text, url) => { if (!/^https?:\/\//iu.test(url || '')) return run(text); links.push(url); return `<w:hyperlink r:id="rLink${links.length}"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:hyperlink>`; };
  const paragraph = (content, style = '', indent = 0) => `<w:p>${style || indent ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${indent ? `<w:ind w:left="${indent}"/>` : ''}</w:pPr>` : ''}${content}</w:p>`;
  const field = (label, value, indent) => paragraph(run(`${label}: `, { bold: true }) + run(value), '', indent);
  const body = [paragraph(run(outline.name), 'Title')];
  if (outline.question) body.push(paragraph(run(`${labels.question}: `, { bold: true }) + run(outline.question)));
  body.push(paragraph(run(`${outline.count} ${labels.papers} · ${outline.roots} ${labels.starts}`, { color: '5D6B82' })));
  for (const item of outline.items) {
    const indent = Math.min(item.depth, 6) * 360;
    body.push(paragraph(run(item.title), `Heading${Math.min(3, 1 + item.depth)}`, indent));
    const identity = [item.citation && run(item.citation, { bold: true }), item.doi && run(`DOI ${item.doi}`), item.url && hyperlink(labels.link, item.url)].filter(Boolean);
    if (identity.length) body.push(paragraph(identity.join(run(' · ')), '', indent));
    body.push(paragraph(item.root ? run(labels.start, { italic: true, color: '2F55C8' }) : run(`${labels.from}: `, { italic: true }) + run(item.from), '', indent));
    if (item.quote) for (const line of item.quote.split(/\r?\n/u)) body.push(paragraph(run(line), 'Quote', indent + 360));
    if (item.source) body.push(paragraph(run(`${labels.source}: `, { bold: true }) + hyperlink(item.source.title, item.source.url), '', indent));
    body.push(field(labels.reason, item.reason || labels.none, indent), field(labels.keywords, item.keywords.join(', ') || labels.none, indent));
    if (item.question) body.push(field(labels.open, item.question, indent));
    body.push(field(labels.status, item.status, indent));
    if(item.followUp)body.push(field('Follow-up',item.followUp,indent));
    if(item.accessUrl)body.push(paragraph(hyperlink(labels.link,item.accessUrl),'',indent));
  }
  body.push(paragraph(run(`${labels.exported} · ${new Date().toISOString().slice(0, 10)}`, { color: '5D6B82' })));
  const namespaces = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const heading = (id, name, size, level) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${level ? 280 : 0}" w:after="80"/>${level ? `<w:outlineLvl w:val="${level - 1}"/>` : ''}</w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  const files = [
    { name: '[Content_Types].xml', content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>' },
    { name: '_rels/.rels', content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${namespaces}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>` },
    { name: 'word/styles.xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${namespaces}><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${heading('Title', 'Title', 40, 0)}${heading('Heading1', 'heading 1', 30, 1)}${heading('Heading2', 'heading 2', 26, 2)}${heading('Heading3', 'heading 3', 24, 3)}<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="2F55C8"/></w:pBdr></w:pPr><w:rPr><w:i/><w:color w:val="44546A"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="2F55C8"/><w:u w:val="single"/></w:rPr></w:style></w:styles>` },
    { name: 'word/_rels/document.xml.rels', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${links.map((url, index) => `<Relationship Id="rLink${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xml(url)}" TargetMode="External"/>`).join('')}</Relationships>` },
  ];
  return createZip(files);
}

/** { name, type, content } ready to download. format: 'markdown' | 'docx'. */
export function createTrailDocument(library, { projectId, format, language = 'en', date = new Date().toISOString().slice(0, 10) } = {}) {
  const outline = trailOutline(library, projectId, language);
  if (!outline.count) throw new Error('这个探索里还没有文献。');
  const base = `wend-${fileSafe(outline.name)}-${date}`;
  if (format === 'docx') return { name: `${base}.docx`, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', content: trailDocx(outline) };
  if (format === 'markdown') return { name: `${base}.md`, type: 'text/markdown;charset=utf-8', content: trailMarkdown(outline) };
  throw new Error('不支持这种导出格式。');
}
