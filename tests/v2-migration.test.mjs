import test from 'node:test';
import assert from 'node:assert/strict';
import {migrateV1,readBackup} from '../src/lib/v2/migration.js';
import {createLibrary,hashValue,validateLibrary} from '../src/lib/v2/contract.js';
const TIME='2026-10-18T10:00:00.000Z';
function legacy(){return {version:1,projects:[{id:'p',name:'Unnamed',untitled:true,question:'Why?',createdAt:TIME}],documents:[{id:'d1',url:'https://example.test/a#chapter',title:'First',createdAt:TIME},{id:'d2',url:'https://example.test/b?q=1#route',title:'Second',doi:'10.123/abc',authors:['Author'],year:'2025',createdAt:TIME}],concepts:['one','two','three'].map(id=>({id,name:id,aliases:[]})),entries:[{id:'e1',projectId:'p',documentId:'d1',parentId:null,source:null,quote:'Original target quote',reason:'Start',question:'?',status:'parked',conceptIds:['one','two','three'],createdAt:TIME},{id:'e2',projectId:'p',documentId:'d2',parentId:'e1',source:{url:'https://example.test/a#chapter',title:'First',quote:'upstream quotation',anchor:{exact:'upstream quotation',prefix:'before ',suffix:' after',fragment:'#actual-position'}},quote:'Edited separate quotation',reason:'Check',question:'How?',status:'open',conceptIds:[],createdAt:TIME}]};}
const options=()=>({library:createLibrary({id:'l',generation:'before',localActorId:'u',deviceId:'device'}),operationId:'migrate',now:TIME});
test('migration preserves old business IDs, all tags, uncertainty and separate quotations without invented Captures',async()=>{
 const value=legacy(),saved=structuredClone(value),result=await migrateV1(value,options());
 assert.deepEqual(value,saved);assert.equal(result.projects[0].id,'p');assert.equal(result.projects[0].name,null);assert.deepEqual(result.resources.slice(0,2).map(item=>item.id),['d1','d2']);assert.deepEqual(result.entries.map(item=>item.id),['e1','e2']);assert.deepEqual(result.entries[0].topicIds,['one','two','three']);assert.equal(result.entries[0].followUpState,'none');assert.equal(result.entries[0].questionState,'parked');assert.deepEqual(result.captures,[]);
 assert.deepEqual(result.entries[1].excerpts.map(item=>item.text),['Edited separate quotation','upstream quotation']);assert.equal(result.entries[1].excerpts[0].anchorId,null);assert.equal(result.entries[1].excerpts[1].role,'legacy_unknown');
 const anchor=result.anchors[0];assert.equal(anchor.selector.exact,'upstream quotation');assert.equal(anchor.selector.prefix,'before ');assert.deepEqual(anchor.fallbackSelectors,[{type:'fragment',value:'#actual-position'}]);assert.deepEqual(anchor.match,{state:'unverified',method:null,checkedAt:null});assert.equal(anchor.captureId,null);assert.deepEqual(result.relations[0].triggerAnchorIds,[anchor.id]);assert.equal(result.relations[0].type,'unspecified');assert.equal(result.sources.find(item=>item.resourceId==='d2').url,'https://example.test/b?q=1#route');assert.doesNotThrow(()=>validateLibrary(result));
});
test('migration ID maps and receipt hash are stable for identical legacy activation',async()=>{
 const value=legacy(),a=await migrateV1(value,options()),b=await migrateV1(value,options());assert.deepEqual(a,b);assert.notEqual(a.generation,'before');assert.equal(a.commits.length,1);assert.equal(a.commits[0].legacySourceHash,await hashValue(value));assert.equal(a.commits[0].requestHash,await hashValue({operationId:'migrate',libraryId:'l',generation:a.generation,actorId:'u',actorKind:'user',operation:'migrate-v1',contractVersion:'wend-local/2.0',baseRevision:0,preconditions:[],proposal:{legacySourceHash:await hashValue(value)}}));assert.equal(a.commits[0].operationId,'migrate');assert.equal(a.commits[0].revision,1);assert.equal(a.commits[0].changes.length,a.projects.length+a.resources.length+a.sources.length+a.anchors.length+a.entries.length+a.relations.length+a.topics.length);
});
test('unknown upstream location becomes a placeholder without invented Entry or observation time',async()=>{
 const value=legacy();value.entries[1].source.url='https://elsewhere.test/#page=5';const result=await migrateV1(value,options()),source=result.sources.find(item=>item.url==='https://elsewhere.test/#page=5'),resource=result.resources.find(item=>item.id===source.resourceId);assert.equal(resource.kind,'unknown');assert.equal(resource.createdAt,null);assert.equal(source.createdAt,null);assert.equal(resource.metadata.title.values[0].value,'First');assert.equal(result.entries.length,2);assert.deepEqual(result.relations[0].triggerAnchorIds,[]);assert.equal(result.entries[1].excerpts[1].anchorId,result.anchors[0].id);
});
test('invalid old trees and overlapping topic names fail before migration creates formal data',async()=>{
 const value=legacy();value.entries[0].parentId='e2';await assert.rejects(()=>migrateV1(value,options()),error=>error.code==='INVALID_DATA');
 value.entries[0].parentId=null;value.concepts[1].name='ONE';await assert.rejects(()=>migrateV1(value,options()),error=>error.code==='INVALID_DATA');
});
test('a retained upstream quote keeps its Source ownership when v1 has no explicit anchor',async()=>{
 const value=legacy();value.entries[1].source.anchor=null;const result=await migrateV1(value,options()),quote=result.entries[1].excerpts[1];assert.ok(quote.anchorId);const anchor=result.anchors.find(item=>item.id===quote.anchorId);assert.equal(anchor.selector.exact,'upstream quotation');assert.equal(anchor.match.state,'unverified');assert.equal(result.sources.find(item=>item.id===anchor.sourceId).resourceId,'d1');
});
test('upstream legacy titles survive identity reuse as separate unselected metadata values',async()=>{
 const value=legacy();value.entries[1].source.title='Alternate stored upstream title';const result=await migrateV1(value,options()),title=result.resources.find(item=>item.id==='d1').metadata.title;assert.deepEqual(title.values.map(item=>item.value),['First','Alternate stored upstream title']);assert.equal(title.selectedId,title.values[0].id);assert.equal(title.values[1].origin.originalField,'Entry.source.title');
});
test('every accepted backup format reads as a v2 library: v0.5.11 v1, a bare v2 library and a v0.9.0 wend-backup with blobs',async()=>{
 const fromV1=await readBackup(legacy(),options());assert.deepEqual(fromV1.library.entries.map(entry=>entry.id),['e1','e2']);assert.equal(fromV1.library.commits[0].operation,'migrate-v1');assert.deepEqual(fromV1.blobs,[]);
 const library=createLibrary(),blobs=[{id:'b',mediaType:'image/png',bytes:[1]}];
 assert.deepEqual((await readBackup(library)).library,validateLibrary(library));
 const backup=await readBackup({format:'wend-backup',version:2,library,blobs});assert.deepEqual(backup.library,validateLibrary(library));assert.deepEqual(backup.blobs,blobs);
 for(const value of [null,{},{version:3},{format:'wend-backup',version:1,library}])await assert.rejects(readBackup(value),error=>error.code==='INVALID_BACKUP');
});
