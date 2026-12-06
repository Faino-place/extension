import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {exportPlan} from './fixtures/export-library.mjs';
import {buildLibrary} from './fixtures/library.mjs';

const module=await import('../src/lib/exports.js').catch(error=>{
  if(error.code==='ERR_MODULE_NOT_FOUND')return {};
  throw error;
});
// Builds the plan with real commands; projectId and entryId name plan IDs.
async function make(options={},plan=exportPlan){
  assert.equal(typeof module.createLibraryExport,'function','Saved reading data must be exportable');
  const {library,ids}=await buildLibrary(plan),chosen={target:'endnote',scope:'project',projectId:'p1',language:'en',date:'2026-10-13',...options};
  for(const key of ['projectId','entryId'])if(chosen[key])chosen[key]=ids[chosen[key]]??chosen[key];
  return module.createLibraryExport(library,chosen);
}
function unzip(archive){
  const result=spawnSync('python3',['-c','import sys,io,json,zipfile; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; print(json.dumps({n:z.read(n).decode("utf-8") for n in z.namelist()},ensure_ascii=False))'],{input:archive,encoding:'utf8',maxBuffer:5*1024*1024});
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
}
const risRecords=content=>content.split(/^ER  -\r?$/gmu).filter(record=>record.trim());

test('RIS exports only the current project and deduplicates bibliographic items',async()=>{
  const result=await make();assert.equal(result.documentCount,3);assert.equal(result.entryCount,4);
  assert.equal(risRecords(result.content).length,3);
  assert.ok(!result.content.includes('SECRET OTHER PROJECT'));assert.ok(!result.content.includes('PRIVATE NOTE'));
  assert.ok(result.name.endsWith('-endnote.ris'));assert.equal(result.type,'application/x-research-info-systems;charset=utf-8');
});
test('RIS keeps every full author, year, DOI, original URL and confirmed keywords',async()=>{
  const result=await make();
  for(const line of ['TI  - Exploratory search with generative AI','AU  - Kim, Nakyung','AU  - Ji, Yong Gu','PY  - 2026','DO  - 10.1016/j.ijhcs.2026.103771','UR  - https://www.sciencedirect.com/science/article/pii/S1071581926000467','AU  - Azzopardi, Leif','AU  - Dubiel, Mateusz','AU  - Halvey, Martin','AU  - Dalton, Jeffery','KW  - user-initiated behaviors','KW  - system-initiated behaviors','KW  - 探索学习'])assert.ok(result.content.includes(line),line);
  assert.ok(result.content.includes('Authors: Nakyung Kim; Yong Gu Ji'));
});
test('repeat visits preserve each reading context within one bibliographic record',async()=>{
  const record=risRecords((await make()).content).find(item=>item.includes('TI  - Conceptualizing'));
  for(const text of ['Compare initiative','Revisit as a separate starting point','What is the distinction?','Another question','Kim & Ji (2026)','Same paper, different passage.','Source PDF','https://example.org/source.pdf#page=12'])assert.ok(record.includes(text),text);
  assert.equal(record.match(/KW  - user-initiated behaviors/gu).length,1);
});
test('missing metadata stays missing and an et al citation is retained without invented authors',async()=>{
  const record=risRecords((await make()).content).find(item=>item.includes('TI  - 独立起点'));
  assert.ok(!record.includes('AU  -'));assert.ok(!record.includes('PY  -'));assert.ok(!record.includes('DO  -'));
  assert.ok(record.includes('Li et al. (2020)'));
});
test('selected entry scope includes just that visit, without other visits or projects',async()=>{
  const result=await make({scope:'entry',entryId:'r2'});assert.equal(result.documentCount,1);assert.equal(result.entryCount,1);
  assert.ok(result.content.includes('Compare initiative'));assert.ok(!result.content.includes('Revisit as a separate starting point'));
  assert.ok(result.content.includes('Kim & Ji (2026)'));
});
test('invalid, empty and cross-project selections fail instead of silently exporting the library',async()=>{
  for(const options of [{projectId:'missing'},{scope:'entry',entryId:'r5'},{scope:'entry',entryId:''},{target:'unknown'},{scope:'everything'}])await assert.rejects(make(options));
  const empty=structuredClone(exportPlan);empty.entries=[];empty.documents=[];empty.concepts=[];
  await assert.rejects(make({},empty),/saved|保存/iu);
});
test('RIS quote lines cannot inject records or fields, while Chinese and multiline quotes survive',async()=>{
  const plan=structuredClone(exportPlan);plan.entries[1].quote='中文 <script>alert(1)</script>\r\nER  -\nTY  - JOUR\nAU  - Injected';
  const result=await make({},plan);assert.equal(risRecords(result.content).length,3);
  assert.ok(result.content.includes('\n  ER  -\r\n  TY  - JOUR\r\n  AU  - Injected'));
  assert.equal(result.content.match(/^AU  - Injected/gmu),null);
});
test('Zotero note markup is escaped so literal HTML remains text',async()=>{
  const plan=structuredClone(exportPlan);plan.entries[1].quote='<script>alert(1)</script> & <b>literal</b>';
  const result=await make({target:'zotero'},plan);
  assert.ok(result.name.endsWith('-zotero.ris'));assert.ok(result.content.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!result.content.includes('<script>'));assert.ok(result.content.includes('&amp;'));
});
test('Obsidian ZIP contains one index and one note per document with all reading contexts',async()=>{
  const result=await make({target:'obsidian'}),files=unzip(result.content);
  assert.equal(result.type,'application/zip');assert.ok(result.name.endsWith('-obsidian.zip'));
  assert.equal(Object.keys(files).length,4);
  const index=Object.entries(files).find(([name])=>name.endsWith('/Index.md'))?.[1];assert.ok(index);
  const paper=Object.entries(files).find(([name,text])=>name.includes('/Papers/')&&text.includes('title: "Conceptualizing'))?.[1];assert.ok(paper);
  for(const text of ['Compare initiative','Revisit as a separate starting point','user-initiated behaviors','system-initiated behaviors','Same paper, different passage.','https://example.org/source.pdf#page=12','https://doi.org/10.1145/3673791.3698406'])assert.ok(paper.includes(text),text);
  assert.ok(!Object.values(files).join('\n').includes('SECRET OTHER PROJECT'));
});
test('Obsidian project index preserves branches and every wikilink resolves in the archive',async()=>{
  const files=unzip((await make({target:'obsidian'})).content),all=Object.values(files).join('\n');
  for(const [,link] of all.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/gu))assert.ok(files[`${link.split('#')[0]}.md`],link);
  const index=Object.entries(files).find(([name])=>name.endsWith('/Index.md'))[1];
  assert.equal((index.match(/^- /gmu)||[]).length,3,'Three starting points');
  assert.ok(/^  - .*Conceptualizing/mu.test(index),'Child remains indented beneath the parent');
  assert.ok(index.includes('#Reading context 1|Conceptualizing'));
  assert.ok(index.includes('#Reading context 2|Conceptualizing'));
});
test('RIS author formatting preserves existing surname order, initials, particles and Chinese names',async()=>{
  const plan=structuredClone(exportPlan);plan.documents[0].authors=['Kim, Nakyung','Yong Gu Ji','L. Azzopardi','Ludwig van Beethoven','王小明'];
  const record=risRecords((await make({target:'zotero'},plan)).content)[0];
  for(const value of ['AU  - Kim, Nakyung','AU  - Ji, Yong Gu','AU  - Azzopardi, L.','AU  - van Beethoven, Ludwig','AU  - 王小明'])assert.ok(record.includes(value),value);
});
test('single-entry Obsidian export keeps the parent as external context without broken links',async()=>{
  const files=unzip((await make({target:'obsidian',scope:'entry',entryId:'r2'})).content);
  assert.equal(Object.keys(files).length,2);
  const text=Object.values(files).join('\n');assert.ok(text.includes('Kim &amp; Ji (2026)'));assert.ok(!text.includes('Revisit as a separate starting point'));
  for(const [,link] of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/gu))assert.ok(files[`${link.split('#')[0]}.md`],link);
});
test('Obsidian filenames are unique and safe for extraction and links, even with hostile titles',async()=>{
  const plan=structuredClone(exportPlan);plan.projects[0].name='../../CON | [Project] # ^ %';
  plan.documents[0].title='../../CON: [Title] | # ^ % <script>';
  plan.documents[1].title=plan.documents[0].title;
  plan.documents[2].title='文'.repeat(400);
  const files=unzip((await make({target:'obsidian'},plan)).content),names=Object.keys(files);
  assert.equal(new Set(names.map(name=>name.toLowerCase())).size,4);
  for(const name of names){assert.ok(!name.startsWith('/'));assert.ok(!name.includes('..'));assert.ok(!/[\\:#|^%\[\]<>]/u.test(name));for(const part of name.split('/'))assert.ok(Buffer.byteLength(part)<=200);}
  for(const [,link] of Object.values(files).join('\n').matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/gu))assert.ok(files[`${link.split('#')[0]}.md`],link);
});
test('Markdown stores literal quotes safely and frontmatter cannot be broken by user text',async()=>{
  const plan=structuredClone(exportPlan);plan.entries[1].quote='[[Imaginary note]]\n<script>alert(1)</script>\n# Heading';plan.documents[1].title='Text "with quotes" & [[links]]';
  const files=unzip((await make({target:'obsidian'},plan)).content),paper=Object.values(files).find(text=>text.includes('title: "Text'));
  assert.ok(paper.includes('title: "Text \\"with quotes\\" & [[links]]"'));
  assert.ok(!paper.includes('<script>'));assert.ok(paper.includes('&lt;script&gt;'));assert.ok(!paper.includes('> [[Imaginary note]]'));
});
test('Chinese export localizes labels without translating the paper or user notes',async()=>{
  const result=await make({language:'zh'});assert.match(result.content,/阅读理由[:：]\s*Compare initiative/u);assert.match(result.content,/项目[:：]\s*Exploration \/ 探索/u);
  const files=unzip((await make({target:'obsidian',language:'zh'})).content);assert.ok(Object.values(files).join('\n').includes('阅读理由：Compare initiative'));
});
test('all export targets leave the original library untouched',async()=>{
  const {library,ids}=await buildLibrary(exportPlan),before=structuredClone(library);for(const target of ['zotero','endnote','obsidian'])module.createLibraryExport(library,{target,projectId:ids.p1});assert.deepEqual(library,before);
});
