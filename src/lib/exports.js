import {flattenTrail} from './trail-view.js';
import {createZip} from './zip.js';
import {validateLibrary} from './v2/contract.js';
import {projectLibrary} from './v2/projection.js';

import {localizeReason} from './reasons.js';
const LABELS={
  en:{project:'Project',research:'Research question',citation:'Citation',authors:'Authors',year:'Year',keywords:'Keywords',from:'From',source:'Source',sourceQuote:'Source quote',sourceSelection:'Source selection',reason:'Reading reason',question:'Open question',status:'Status',quote:'Selected quote',starting:'Starting point',visit:'Reading context',saved:'Saved',open:'Open',resolved:'Resolved',parked:'Continue later',index:'Project index',trail:'Reading path',usage:'Copy the entire Faino folder into the root of your Obsidian vault, then open this index. Internal links connect the notes. This export contains saved records only; it does not include PDF attachments. Use the JSON backup to restore Faino.'},
  zh:{project:'项目',research:'研究问题',citation:'作者年份',authors:'作者',year:'年份',keywords:'关键词',from:'来自',source:'来源',sourceQuote:'来源原句',sourceSelection:'来源选区',reason:'阅读理由',question:'待解问题',status:'状态',quote:'所选原文',starting:'起点',visit:'阅读语境',saved:'保存时间',open:'待弄清',resolved:'已解决',parked:'稍后继续',index:'项目索引',trail:'阅读路径',usage:'把整个 Faino 文件夹放进 Obsidian vault 根目录，再打开这个索引。内部链接把各条笔记连起来。只包含已保存的内容，不含 PDF 附件；恢复 Faino 请用 JSON 备份。'},
};
const encoder=new TextEncoder();
const html=value=>String(value).replace(/&/gu,'&amp;').replace(/</gu,'&lt;').replace(/>/gu,'&gt;');
const markdown=value=>html(value??'').replace(/[\\`*_\[\]#|]/gu,'\\$&');
const oneLine=value=>String(value??'').replace(/[\r\n\t]+/gu,' ').trim();
function hash(value){let result=0x811c9dc5;for(const byte of encoder.encode(value)){result^=byte;result=Math.imul(result,0x01000193);}return (result>>>0).toString(16).padStart(8,'0');}
function safeName(value){
  const clean=oneLine(value).normalize('NFC').replace(/[<>:"/\\|?*#^%\[\]\u0000-\u001f\u007f]/gu,' ').replace(/\.{2,}/gu,' ').replace(/\s+/gu,' ').replace(/^[. ]+|[. ]+$/gu,'');
  let name='',bytes=0;for(const character of clean){const length=encoder.encode(character).length;if(bytes+length>120)break;name+=character;bytes+=length;}
  name=name.trim()||'Untitled';return /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/iu.test(name)?`_${name}`:name;
}
const doiLink=document=>document.doi?`https://doi.org/${document.doi.split('/').map(encodeURIComponent).join('/')}`:document.url;
const external=(label,url)=>`[${markdown(label)}](<${url.replace(/[<>\s()]/gu,character=>encodeURIComponent(character))}>)`;
const sourceLink=source=>source.url+(source.anchor?.fragment||'');
const quoteBlock=text=>String(text).split(/\r?\n/u).map(line=>`> ${markdown(line)}`).join('\n');
function risAuthor(value){
  const name=oneLine(value);
  if(name.includes(',')||!/[\p{Script=Latin}]/u.test(name)||/\b(?:university|institute|consortium|committee|collaboration|organization|organisation|association|council|group|team|laboratory)\b/iu.test(name))return name;
  const words=name.split(' ');if(words.length<2)return name;
  let family=words.length-1;
  if(/^(?:jr\.?|sr\.?|II|III|IV)$/u.test(words[family])&&family>1)family--;
  while(family>1&&/^(?:van|von|de|del|da|di|der|den|du|le|la|al|bin)$/iu.test(words[family-1]))family--;
  return `${words.slice(family).join(' ')}, ${words.slice(0,family).join(' ')}`;
}

function selectData(library,{projectId,entryId,scope}){
  const formal=validateLibrary(library),data=projectLibrary(formal),project=data.projects.find(item=>item.id===projectId);
  if(!project)throw new Error('选择要导出的项目。');
  let entries=data.entries.filter(item=>item.projectId===projectId);
  if(scope==='entry'){
    entries=entries.filter(item=>item.id===entryId);
    if(!entries.length)throw new Error('先在当前项目中选择一篇已保存文献。');
  }
  if(!entries.length)throw new Error('当前项目没有已保存文献可导出。');
  const documents=new Map(data.documents.map(item=>[item.id,item])),concepts=new Map(data.concepts.map(item=>[item.id,item.name])),allEntries=new Map(data.entries.map(item=>[item.id,item]));
  const groups=new Map();
  for(const entry of entries){if(!groups.has(entry.documentId))groups.set(entry.documentId,{document:documents.get(entry.documentId),entries:[]});groups.get(entry.documentId).entries.push(entry);}
  return {formal,project,entries,groups,documents,allEntries,keywords:entry=>entry.conceptIds.map(id=>concepts.get(id)).filter(Boolean)};
}
function formalLines(entry,data){
 const record=data.formal.entries.find(e=>e.id===entry.id),source=data.formal.sources.find(s=>s.id===record.sourceId);
 const states={none:'No follow-up',later:'Explore later',resumed:'Continued',dismissed:'Dismissed'};
 const lines=[`Follow-up: ${states[record.followUpState]}`];if(source)lines.push(`Return address: ${source.url}`);if(record.context?.goal)lines.push(`Goal: ${record.context.goal}`);
 const title=id=>{const e=data.allEntries.get(id);return e?data.documents.get(e.documentId)?.title||'Untitled':'Unavailable step';};
 for(const excerpt of record.excerpts){if(excerpt.text!==entry.quote)lines.push(`${excerpt.role==='trigger'?'Trigger quotation':'Quotation'}: ${excerpt.text}`);if(excerpt.anchorId){const anchor=data.formal.anchors.find(a=>a.id===excerpt.anchorId),s=anchor.selector;const position=s.type==='media_time'?`${s.startSeconds}s${s.endSeconds===null?'':`–${s.endSeconds}s`}`:s.type==='fragment'?s.value:s.type==='image_region'?'Selected image region':s.exact;lines.push(`Position: ${position}${anchor.match.state==='unverified'?' (not verified)':''}`);}}
 for(const relation of data.formal.relations.filter(r=>r.state==='active'&&(r.fromEntryId===entry.id||r.toEntryId===entry.id)))lines.push(`${relation.role==='primary'?'Path':'Additional connection'}: ${title(relation.fromEntryId)} → ${title(relation.toEntryId)}${relation.note?` — ${relation.note}`:''}`);
 for(const capture of data.formal.captures.filter(c=>record.captureIds.includes(c.id))){const body=capture.content?.body;if(body?.text)lines.push(`Recognized text: ${body.text}`);if(Array.isArray(body?.segments))for(const segment of body.segments)lines.push(`${segment.startSeconds}s${segment.endSeconds===null?'':`–${segment.endSeconds}s`}: ${segment.text}`);if(body?.image)lines.push('Selected image evidence is included in the complete JSON backup.');}
 const summary=data.formal.resources.find(r=>r.id===record.resourceId)?.summary;if(summary)lines.push(`Overview: ${summary.text}`);
 return lines;
}
function contextLines(entry,data,labels){
  const parent=data.allEntries.get(entry.parentId),parentDocument=parent&&data.documents.get(parent.documentId);
  const lines=[`${labels.visit}: ${entry.id}`,`${labels.saved}: ${entry.createdAt}`,`${labels.from}: ${parentDocument?`${parentDocument.title}${parentDocument.citationLabel?` — ${parentDocument.citationLabel}`:''} (${doiLink(parentDocument)})`:labels.starting}`];
  if(entry.source){
    lines.push(`${labels.source}: ${entry.source.title||entry.source.url} (${sourceLink(entry.source)})`);
    if(entry.source.quote&&entry.source.quote!==entry.quote)lines.push(`${labels.sourceQuote}: ${entry.source.quote}`);
    if(entry.source.anchor?.exact&&entry.source.anchor.exact!==entry.quote&&entry.source.anchor.exact!==entry.source.quote)lines.push(`${labels.sourceSelection}: ${entry.source.anchor.exact}`);
  }
  if(entry.quote)lines.push(`${labels.quote}: ${entry.quote}`);
  if(entry.reason)lines.push(`${labels.reason}: ${localizeReason(entry.reason,(labels===LABELS.zh?'zh':'en'))}`);
  if(entry.question)lines.push(`${labels.question}: ${entry.question}`);
  if(data.keywords(entry).length)lines.push(`${labels.keywords}: ${data.keywords(entry).join('; ')}`);
  lines.push(`${labels.status}: ${labels[entry.status]}`);
  lines.push(...formalLines(entry,data));
  return lines;
}
function ris(data,target,labels){
  const field=(tag,value)=>value?`${tag}  - ${String(value).replace(/\r\n?/gu,'\n').split('\n').join('\r\n  ')}\r\n`:'';
  const meta=value=>target==='zotero'?html(oneLine(value)):oneLine(value);
  let content='';
  for(const {document,entries} of data.groups.values()){
    // The model has no reliable publication type; GEN avoids inventing one.
    content+=field('TY','GEN')+field('TI',meta(document.title));
    for(const author of document.authors||[])content+=field('AU',meta(risAuthor(author)));
    content+=field('PY',document.year)+field('DO',document.doi)+field('UR',meta(document.url));
    const keywords=[...new Set(entries.flatMap(data.keywords))];
    for(const keyword of keywords)content+=field('KW',meta(keyword));
    const notes=[`${labels.project}: ${data.project.name}`];
    if(data.project.question)notes.push(`${labels.research}: ${data.project.question}`);
    if(document.citationLabel)notes.push(`${labels.citation}: ${document.citationLabel}`);
    if(document.authors?.length)notes.push(`${labels.authors}: ${document.authors.join('; ')}`);
    for(const entry of entries)notes.push('',...contextLines(entry,data,labels));
    const text=notes.join('\n');
    content+=field('N1',target==='zotero'?`<p>${html(text).replace(/\r\n?|\n/gu,'<br/>')}</p>`:text);
    content+='ER  -\r\n\r\n';
  }
  return content;
}
function obsidian(data,labels){
  const root=`Faino/${safeName(data.project.name)}--${hash(data.project.id)}`,indexPath=`${root}/Index`,paths=new Map(),used=new Set();
  for(const {document} of data.groups.values()){
    const base=`${safeName(`${document.title}${document.citationLabel?` — ${document.citationLabel}`:''}`)}--${hash(document.id)}`;
    let name=base,suffix=1;while(used.has(name.toLowerCase()))name=`${base}-${++suffix}`;used.add(name.toLowerCase());paths.set(document.id,`${root}/Papers/${name}`);
  }
  const contexts=new Map();for(const {document,entries} of data.groups.values())entries.forEach((entry,index)=>contexts.set(entry.id,`${paths.get(document.id)}#${labels.visit} ${index+1}`));
  const wiki=(path,label)=>`[[${path}|${oneLine(label).replace(/[\[\]|<>]/gu,' ')}]]`;
  const paperLink=(document,entryId)=>wiki(contexts.get(entryId)||paths.get(document.id),`${document.title}${document.citationLabel?` — ${document.citationLabel}`:''}`);
  let index=`# ${markdown(data.project.name)}\n\n${markdown(data.project.question)}\n\n${labels.usage}\n\n## ${labels.trail}\n\n`;
  for(const {entry,depth} of flattenTrail(data.entries)){
    const document=data.documents.get(entry.documentId),trigger=[...data.keywords(entry),localizeReason(entry.reason,(labels===LABELS.zh?'zh':'en'))].filter(Boolean).join(' · ');
    index+=`${'  '.repeat(depth)}- ${paperLink(document,entry.id)}${trigger?` — ${markdown(oneLine(trigger))}`:''}\n`;
  }
  const files=[{name:`${indexPath}.md`,content:index}];
  for(const {document,entries} of data.groups.values()){
    const properties={type:'research-trail-paper',title:document.title,authors:document.authors||[],year:document.year||'',citation:document.citationLabel||'',doi:document.doi,url:document.url,keywords:[...new Set(entries.flatMap(data.keywords))],project:data.project.name,research_trail_document_id:document.id,research_trail_entry_ids:entries.map(item=>item.id),tags:['research-trail']};
    let note=`---\n${Object.entries(properties).map(([key,value])=>`${key}: ${JSON.stringify(value)}`).join('\n')}\n---\n\n# ${markdown(document.title)}\n\n${wiki(indexPath,labels.index)}\n\n`;
    if(document.citationLabel)note+=`${markdown(document.citationLabel)}\n\n`;
    if(document.authors?.length)note+=`${labels.authors}: ${document.authors.map(markdown).join('; ')}\n\n`;
    if(doiLink(document))note+=external(document.doi?`DOI: ${document.doi}`:document.url,doiLink(document))+'\n\n';
    if(document.doi&&document.url!==doiLink(document))note+=`${labels.source}: ${external(document.url,document.url)}\n\n`;
    entries.forEach((entry,index)=>{
      note+=`## ${labels.visit} ${index+1}\n\n`;
      const parent=data.allEntries.get(entry.parentId),parentDocument=parent&&data.documents.get(parent.documentId);
      note+=`${labels.from}: ${parentDocument?(contexts.has(parent.id)?paperLink(parentDocument,parent.id):external(`${parentDocument.title} — ${parentDocument.citationLabel||''}`,doiLink(parentDocument))):labels.starting}\n\n`;
      if(entry.source){note+=`${labels.source}: ${external(entry.source.title||entry.source.url,sourceLink(entry.source))}\n\n`;if(entry.source.quote&&entry.source.quote!==entry.quote)note+=`${labels.sourceQuote}:\n\n${quoteBlock(entry.source.quote)}\n\n`;if(entry.source.anchor?.exact&&entry.source.anchor.exact!==entry.quote&&entry.source.anchor.exact!==entry.source.quote)note+=`${labels.sourceSelection}:\n\n${quoteBlock(entry.source.anchor.exact)}\n\n`;}
      if(entry.quote)note+=`${labels.quote}:\n\n${quoteBlock(entry.quote)}\n\n`;
      const colon=labels===LABELS.zh?'：':': ';
      if(entry.reason)note+=`${labels.reason}${colon}${markdown(localizeReason(entry.reason,(labels===LABELS.zh?'zh':'en')))}\n\n`;
      if(entry.question)note+=`${labels.question}${colon}${markdown(entry.question)}\n\n`;
      if(data.keywords(entry).length)note+=`${labels.keywords}: ${data.keywords(entry).map(markdown).join('; ')}\n\n`;
      note+=`${labels.status}: ${labels[entry.status]}\n\n${labels.saved}: ${entry.createdAt}\n\n`;
      for(const line of formalLines(entry,data))note+=`${markdown(line)}\n\n`;
    });
    files.push({name:`${paths.get(document.id)}.md`,content:note});
  }
  return createZip(files);
}

/** Export saved project/entry data without mutating or persisting the library. */
export function createLibraryExport(library,{target,scope='project',projectId,entryId='',language='en',date=new Date().toISOString().slice(0,10)}={}){
  if(!['zotero','endnote','obsidian'].includes(target))throw new Error('不支持这种导出格式。');
  if(!['project','entry'].includes(scope))throw new Error('请选择当前项目或所选文献。');
  const data=selectData(library,{projectId,entryId,scope}),labels=LABELS[language==='zh'?'zh':'en'];
  const suffix=target==='obsidian'?'zip':'ris',name=`wend-${safeName(data.project.name)}-${safeName(date)}-${target}.${suffix}`;
  return {name,type:target==='obsidian'?'application/zip':'application/x-research-info-systems;charset=utf-8',content:target==='obsidian'?obsidian(data,labels):ris(data,target,labels),entryCount:data.entries.length,documentCount:data.groups.size};
}
