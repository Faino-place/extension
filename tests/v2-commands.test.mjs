import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCommand, applyCommand, purgeScope} from '../src/lib/v2/commands.js';
const empty=()=>({id:'lib',generation:'g1',localActorId:'u',deviceId:'d',schemaVersion:2,contractVersion:'wend-local/2.0',revision:0,visibility:'local_private',projects:[],resources:[],sources:[],captures:[],anchors:[],entries:[],relations:[],topics:[],commits:[]});
async function run(lib,op,input,id=crypto.randomUUID()){const c=await createCommand(lib,op,input,{operationId:id});const out=structuredClone(lib);applyCommand(out,{...c,actorId:'u'});return out;}
test('save-defer produces one project and distinct personal records without claiming reading',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const projectId=lib.projects[0].id;
 lib=await run(lib,'save-entry',{projectId,target:{title:'A',url:'https://a.test/#/route'},conceptNames:['sound']});
 const a=lib.entries[0];
 lib=await run(lib,'defer-entry',{projectId,parentId:a.id,target:{title:'B',url:'https://b.test/'},reason:'Try later'});
 assert.equal(lib.entries.length,2);assert.equal(lib.entries[1].followUpState,'later');assert.equal(lib.entries[1].questionState,'open');assert.equal(lib.captures.length,0);assert.equal(lib.relations[0].fromEntryId,a.id);assert.equal(lib.sources[0].url,'https://a.test/#/route');
});
test('identity reuse retains HTML and PDF addresses without merging contexts or overwriting a title',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const projectId=lib.projects[0].id;
 lib=await run(lib,'save-entry',{projectId,target:{title:'Original',doi:'10.1000/test',url:'https://a.test/a'}});
 lib=await run(lib,'save-entry',{projectId,target:{title:'New extraction',doi:'10.1000/test',url:'https://a.test/a.pdf'},question:'Another use'});
 assert.equal(lib.resources.length,1);assert.equal(lib.sources.length,2);assert.notEqual(lib.entries[0].sourceId,lib.entries[1].sourceId);assert.equal(lib.resources[0].metadata.title.values[0].value,'Original');assert.equal(lib.resources[0].metadata.title.selectedId,lib.resources[0].metadata.title.values[0].id);
});
test('bibliographic-only save needs no fabricated URL or capture',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});lib=await run(lib,'save-entry',{projectId:lib.projects[0].id,target:{title:'Printed book'}});
 assert.equal(lib.entries[0].sourceId,null);assert.equal(lib.sources.length,0);assert.equal(lib.captures.length,0);
});
test('a first known address for a bibliographic-only resource makes existing uses returnable without duplicating identity',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const projectId=lib.projects[0].id;
 lib=await run(lib,'save-entry',{projectId,target:{title:'Printed book',doi:'10.1000/book'}});const entryId=lib.entries[0].id;
 lib=await run(lib,'save-entry',{projectId,target:{title:'Printed book',doi:'10.1000/book',url:'https://a.test/book'}});
 assert.equal(lib.resources.length,1);assert.equal(lib.sources.length,1);assert.equal(lib.entries.find(e=>e.id===entryId).sourceId,lib.sources[0].id);
});
test('removing a parent keeps children and shared resources while purge checks the complete affected scope',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const p=lib.projects[0].id;
 lib=await run(lib,'save-entry',{projectId:p,target:{title:'A',url:'https://a.test/'}});const a=lib.entries[0];
 lib=await run(lib,'save-entry',{projectId:p,parentId:a.id,target:{title:'B',url:'https://b.test/'}});
 const result=await run(lib,'remove-entry',{entryId:a.id});assert.equal(result.entries.length,1);assert.equal(result.relations.length,0);assert.equal(result.resources.length,2);
 const resourceId=lib.resources[0].id;
 await assert.rejects(run(lib,'purge-resource',{resourceId,scope:{entries:[],relations:[]}}),/scope/i);
 const deleted=await run(lib,'purge-resource',{resourceId,scope:purgeScope(lib,resourceId)});assert.equal(deleted.resources.length,1);assert.equal(deleted.entries.length,1);assert.equal(deleted.relations.length,0);
});
test('identical operation IDs generate identical proposals, while explicit keyword edits enforce two labels',async()=>{
 const a=await createCommand(empty(),'create-project',{name:'Study'},{operationId:'stable'}),b=await createCommand(empty(),'create-project',{name:'Study'},{operationId:'stable'});assert.deepEqual(a,b);
 let lib=await run(empty(),'create-project',{name:'Study'});await assert.rejects(run(lib,'save-entry',{projectId:lib.projects[0].id,target:{title:'A'},conceptNames:['a','b','c']}),/two|2/);
});
test('purging upstream evidence repairs surviving excerpts without deleting their unrelated outgoing path',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const p=lib.projects[0].id;
 lib=await run(lib,'save-entry',{projectId:p,target:{title:'A',url:'https://a.test/'}});const a=lib.entries[0];
 lib=await run(lib,'save-entry',{projectId:p,parentId:a.id,target:{title:'B',url:'https://b.test/'},source:{url:'https://a.test/',quote:'A triggered B'},quote:'A triggered B'});const b=lib.entries[1];
 lib=await run(lib,'save-entry',{projectId:p,parentId:b.id,target:{title:'C',url:'https://c.test/'}});const c=lib.entries[2];
 lib=await run(lib,'purge-resource',{resourceId:a.resourceId,scope:purgeScope(lib,a.resourceId)});
 assert.equal(lib.entries.length,2);assert.equal(lib.entries.find(e=>e.id===b.id).excerpts.length,0);assert.ok(lib.relations.some(r=>r.fromEntryId===b.id&&r.toEntryId===c.id));
});
test('unchanged captured selections retain source evidence while an edited quote is user-authored',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const projectId=lib.projects[0].id;
 const evidence={original:{title:'A',url:'https://a.test/'},quote:'Actual words',source:null,observedAt:'2026-10-18T10:00:00.000Z',method:{name:'page-selection',version:'1'}};
 lib=await run(lib,'save-entry',{projectId,target:{title:'A',url:'https://a.test/'},quote:'Actual words',evidence});
 const e=lib.entries[0],x=e.excerpts[0];assert.equal(x.origin.kind,'capture');assert.equal(lib.captures.find(c=>c.id===x.origin.captureId).content.body,'Actual words');assert.equal(lib.anchors.find(a=>a.id===x.anchorId).match.state,'unverified');
 lib=await run(lib,'save-entry',{projectId,target:{title:'A',url:'https://a.test/'},quote:'My paraphrase',evidence});assert.equal(lib.entries[1].excerpts[0].origin.kind,'user');
});
test('a bibliography position retains its exact Source while sharing the parent Resource and trigger',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const p=lib.projects[0].id;
 lib=await run(lib,'save-entry',{projectId:p,target:{title:'A',url:'https://a.test/paper'}});const a=lib.entries[0];
 lib=await run(lib,'save-entry',{projectId:p,parentId:a.id,target:{title:'B',url:'https://b.test/'},source:{url:'https://a.test/paper#bib.2',quote:'Why B'},quote:'Why B'});
 assert.equal(lib.resources.length,2);assert.ok(lib.sources.some(s=>s.url==='https://a.test/paper#bib.2'&&s.resourceId===a.resourceId));assert.equal(lib.relations[0].triggerAnchorIds.length,1);
});
test('an arXiv abstract page and its PDF, with no DOI given, are one paper with two addresses',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const projectId=lib.projects[0].id;
 lib=await run(lib,'save-entry',{projectId,target:{title:'A paper',url:'https://arxiv.org/abs/2410.01234'}});
 lib=await run(lib,'save-entry',{projectId,target:{title:'A paper (PDF)',url:'https://arxiv.org/pdf/2410.01234v2'},quote:'A line from the PDF.'});
 assert.equal(lib.resources.length,1);assert.equal(lib.sources.length,2);assert.equal(lib.entries[0].resourceId,lib.entries[1].resourceId);
 lib=await run(lib,'save-entry',{projectId,target:{title:'Another paper',url:'https://arxiv.org/pdf/2410.09999'}});
 assert.equal(lib.resources.length,2,'a different paper stays separate');
});
test('text read by local OCR keeps its screenshot crop, the recognised lines and a region anchor',async()=>{
 let lib=await run(empty(),'create-project',{name:'Study'});const projectId=lib.projects[0].id;
 const observedAt='2026-10-19T08:00:00.000Z',url='https://charts.test/life-expectancy';
 const lines=[{text:'Life expectancy, 1950 to 2023',region:{x:0.05,y:0.04,width:0.6,height:0.08}},{text:'Japan',region:{x:0.8,y:0.3,width:0.1,height:0.05}}];
 const media={kind:'ocr',modelId:'PP-OCRv5_mobile',text:lines.map(l=>l.text).join('\n'),lines,image:{blobId:'blob-1',hash:'a'.repeat(64),width:400,height:200,byteSize:1234},screenshot:{width:1600,height:1000,devicePixelRatio:2,url},selection:{x:100,y:50,width:400,height:200},processedAt:observedAt};
 const quote='Life expectancy, 1950 to 2023';
 lib=await run(lib,'save-entry',{projectId,target:{title:'Chart',url},quote,evidence:{original:{url,title:'Chart'},quote,source:null,observedAt,method:{name:'page-metadata',version:'1'},media}});
 const image=lib.captures.find(c=>c.method.name==='screenshot-crop'),read=lib.captures.find(c=>c.method.name==='local-ocr'),anchor=lib.anchors[0];
 assert.ok(image&&read);assert.deepEqual(read.inputCaptureIds,[image.id]);assert.equal(read.content.body.modelId,'PP-OCRv5_mobile');
 assert.equal(anchor.selector.type,'text_quote');assert.equal(anchor.captureId,read.id);assert.equal(anchor.fallbackSelectors[0].type,'image_region');assert.ok(Math.abs(anchor.fallbackSelectors[0].width-0.6)<1e-9);
 assert.equal(lib.entries[0].excerpts[0].origin.captureId,read.id);
 // A quote the OCR did not produce is saved as the reader's own text, without OCR provenance.
 lib=await run(lib,'save-entry',{projectId,target:{title:'Chart',url},quote:'Something else',evidence:{original:{url,title:'Chart'},quote:'Something else',source:null,observedAt,method:{name:'page-metadata',version:'1'},media}});
 assert.equal(lib.captures.filter(c=>c.method.name==='local-ocr').length,1);
});
