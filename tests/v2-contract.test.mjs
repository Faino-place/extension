import test from 'node:test';
import assert from 'node:assert/strict';
import * as contract from '../src/lib/v2/contract.js';

const TIME = '2026-10-18T10:00:00.000Z';
const HASH = 'a'.repeat(64);
export function fixture() {
  const library = contract.createLibrary({id:'lib',generation:'generation',localActorId:'actor',deviceId:'device'});
  library.revision=1;
  const common = id=>({id,libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed'});
  library.projects.push({...common('project'),name:'Question',context:{goal:'',question:'Why?'}});
  library.resources.push({...common('resource'),kind:'webpage',metadata:{title:{selectedId:'title',values:[{id:'title',value:'An article',origin:{kind:'user',actorId:'actor'}}]},authors:{selectedId:null,values:[]},year:{selectedId:null,values:[]},doi:{selectedId:null,values:[]},citationLabel:{selectedId:null,values:[]}},summary:null});
  library.sources.push({...common('source'),resourceId:'resource',url:'https://example.test/?q=1#route',format:'html'});
  library.entries.push({...common('entry'),projectId:'project',resourceId:'resource',sourceId:'source',captureIds:[],shortTitle:null,context:null,reason:'',questionState:'open',followUpState:'none',topicIds:[],excerpts:[]});
  return library;
}
const invalid = value=>assert.throws(()=>contract.validateLibrary(value),error=>error.code==='INVALID_DATA');
test('v2 accepts isolated immutable library snapshots and rejects unknown fields',()=>{
  const library=fixture(), result=contract.validateLibrary(library);
  assert.deepEqual(result,library);
  result.projects[0].name='Changed';
  assert.equal(library.projects[0].name,'Question');
  library.accountId='injected';invalid(library);
});
test('HTTP normalization keeps routes and query semantics while comparison removes only known positions',()=>{
  assert.equal(contract.normalizeUrl('https://EXAMPLE.test:443/a?q=1#/workspace/2'),'https://example.test/a?q=1#/workspace/2');
  assert.equal(contract.comparisonUrl('https://example.test/a?q=1#page=12'),'https://example.test/a?q=1');
  assert.equal(contract.comparisonUrl('https://example.test/a#chapter:~:text=hello'),'https://example.test/a#chapter');
  assert.equal(contract.comparisonUrl('https://example.test/a#page=read'),'https://example.test/a#page=read');
  assert.throws(()=>contract.normalizeUrl('https://user:pass@example.test/'));
});
test('canonical hashes ignore object-key order but preserve array order and exact text',async()=>{
  assert.equal(await contract.hashValue({a:1,b:{y:2,x:3}}),await contract.hashValue({b:{x:3,y:2},a:1}));
  assert.notEqual(await contract.hashValue(['a','b']),await contract.hashValue(['b','a']));
  await assert.rejects(()=>contract.hashValue({x:undefined}));
});
test('references and source ownership reject corruption rather than silently dropping it',()=>{
  const library=fixture();library.entries[0].sourceId='missing';invalid(library);
  library.entries[0].sourceId='source';library.sources[0].resourceId='missing';invalid(library);
});
test('bibliographic-only material requires retained title and cannot pretend to have a return Source',()=>{
  const library=fixture();library.sources=[];library.entries[0].sourceId=null;assert.doesNotThrow(()=>contract.validateLibrary(library));
  library.resources[0].metadata.title={selectedId:null,values:[]};invalid(library);
});
test('selected metadata remains within its exact field and topics have unambiguous normalized ownership',()=>{
  const library=fixture();library.resources[0].metadata.authors.selectedId='title';invalid(library);
  library.resources[0].metadata.authors.selectedId=null;
  library.topics=[{id:'topic1',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',name:'Machine-learning',aliases:[]},{id:'topic2',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',name:'machine learning',aliases:[]}];invalid(library);
});
test('active primary relations form a project-local forest while related cycles remain valid',()=>{
  const library=fixture();library.entries.push({...structuredClone(library.entries[0]),id:'entry2'});
  const relation=(id,fromEntryId,toEntryId,role='primary')=>({id,libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',projectId:'project',fromEntryId,toEntryId,type:'unspecified',role,triggerAnchorIds:[],targetAnchorIds:[],note:'',state:'active'});
  library.relations=[relation('r1','entry','entry2'),relation('r2','entry2','entry')];invalid(library);
  library.relations[1].role='related';assert.doesNotThrow(()=>contract.validateLibrary(library));
  library.relations.push(relation('r3','entry','entry2'));invalid(library);
});
test('failed captures cannot retain successful content or invented coverage',()=>{
  const library=fixture();library.captures=[{id:'capture',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',inputCaptureIds:[],observedAt:TIME,result:'failed',method:{name:'dom',version:'1'},processedAt:null,coverage:[],content:null,errorCode:'DENIED'}];assert.doesNotThrow(()=>contract.validateLibrary(library));
  library.captures[0].content={kind:'extracted_text',mediaType:'text/plain',body:'text',hash:HASH};invalid(library);
});
test('capture dependencies cannot cycle and matched anchors need adequate retained basis',()=>{
  const library=fixture();const capture={id:'c1',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',inputCaptureIds:[],observedAt:TIME,result:'succeeded',method:{name:'selection',version:'1'},processedAt:TIME,coverage:[{component:'text',extent:'selection'}],content:{kind:'captured_fragment',mediaType:'text/plain',body:'quote',hash:HASH},errorCode:null};
  library.captures=[capture,{...structuredClone(capture),id:'c2',inputCaptureIds:['c1']}];capture.inputCaptureIds=['c2'];invalid(library);capture.inputCaptureIds=[];
  library.anchors=[{id:'a',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',captureId:'c1',selector:{type:'text_quote',exact:'quote',prefix:'',suffix:''},fallbackSelectors:[],match:{state:'matched',method:{name:'text',version:'1'},checkedAt:TIME}}];invalid(library);
  library.anchors[0].match={state:'unverified',method:null,checkedAt:null};assert.doesNotThrow(()=>contract.validateLibrary(library));
});
test('OCR evidence preserves the crop input, original text and normalized line boxes',()=>{
 const library=fixture(),common={libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',observedAt:TIME,result:'succeeded',method:{name:'local',version:'1'},processedAt:TIME,errorCode:null};
 library.captures=[{...common,id:'image',inputCaptureIds:[],coverage:[{component:'image',extent:'selection'}],content:{kind:'captured_fragment',mediaType:'application/json',hash:HASH,body:{image:{blobId:'blob',hash:HASH,mediaType:'image/png',width:100,height:80,byteSize:200},screenshot:{width:400,height:300,devicePixelRatio:2,url:'https://example.test/?q=1#route',capturedAt:TIME},selection:{x:10,y:20,width:100,height:80}}}},{...common,id:'ocr',inputCaptureIds:['image'],coverage:[{component:'text',extent:'selection'}],content:{kind:'extracted_data',mediaType:'application/json',hash:HASH,body:{language:'eng',modelId:'eng-v1',text:'Original',lines:[{text:'Original',region:{x:0,y:0,width:1,height:1}}]}}}];
 assert.doesNotThrow(()=>contract.validateLibrary(library));library.captures[1].inputCaptureIds=[];invalid(library);
 library.captures[1].inputCaptureIds=['image'];library.captures[0].content.body.selection.width=500;invalid(library);
});
test('caption retention rejects guessed timing and preserves unknown authorship',()=>{
 const library=fixture();library.captures=[{id:'captions',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',inputCaptureIds:[],observedAt:TIME,result:'succeeded',method:{name:'html5',version:'1'},processedAt:TIME,coverage:[{component:'text',extent:'partial'}],content:{kind:'captured_fragment',mediaType:'application/json',hash:HASH,body:{language:null,trackId:null,trackKind:'unknown',htmlKind:'subtitles',segments:[{startSeconds:2,endSeconds:null,text:'Actual words'}]}},errorCode:null}];
 assert.doesNotThrow(()=>contract.validateLibrary(library));library.captures[0].content.body.segments[0].endSeconds=1;invalid(library);
});
test('minimal intent hashes support replay without retaining command text',()=>{
 const library=fixture();library.commits=[{operationId:'op',libraryId:'lib',generation:'generation',actorId:'actor',actorKind:'user',deviceId:'device',operation:'save-entry',requestHash:HASH,intentHash:'b'.repeat(64),baseRevision:0,revision:1,committedAt:TIME,contractVersion:'wend-local/2.0',changes:[],transitions:[],resultRefs:[{type:'entries',id:'entry'}]}];assert.doesNotThrow(()=>contract.validateLibrary(library));library.commits[0].intentHash='not-a-hash';invalid(library);
});
test('unregistered operation names cannot enter the durable receipt vocabulary',()=>{
 const library=fixture();library.commits=[{operationId:'op',libraryId:'lib',generation:'generation',actorId:'actor',actorKind:'user',deviceId:'device',operation:'arbitrary-storage-write',requestHash:HASH,baseRevision:0,revision:1,committedAt:TIME,contractVersion:'wend-local/2.0',changes:[],transitions:[],resultRefs:[]}];invalid(library);
});
test('capture-origin excerpts cannot invent words absent from their retained representation',()=>{
 const library=fixture();library.captures=[{id:'capture',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',inputCaptureIds:[],observedAt:TIME,result:'succeeded',method:{name:'dom',version:'1'},processedAt:TIME,coverage:[{component:'text',extent:'partial'}],content:{kind:'extracted_text',mediaType:'text/plain',body:'Actual source text',hash:HASH},errorCode:null}];library.anchors=[{id:'anchor',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',captureId:'capture',selector:{type:'text_quote',exact:'Invented words',prefix:'',suffix:''},fallbackSelectors:[],match:{state:'unverified',method:null,checkedAt:null}}];library.entries[0].captureIds=['capture'];library.entries[0].excerpts=[{text:'Invented words',role:'resource',anchorId:'anchor',origin:{kind:'capture',captureId:'capture'}}];invalid(library);
});
test('a failed acquisition cannot supply a captured metadata value',()=>{
 const library=fixture();library.captures=[{id:'capture',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',inputCaptureIds:[],observedAt:TIME,result:'failed',method:{name:'dom',version:'1'},processedAt:null,coverage:[],content:null,errorCode:'DENIED'}];library.resources[0].metadata.title.values[0].origin={kind:'capture',captureId:'capture'};invalid(library);
});
test('sparse arrays have no canonical JSON digest',async()=>{await assert.rejects(()=>contract.hashValue(Array(2)));});
test('matched caption positions must overlap the retained timed evidence',()=>{
 const library=fixture();library.captures=[{id:'caption',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',inputCaptureIds:[],observedAt:TIME,result:'succeeded',method:{name:'html5',version:'1'},processedAt:TIME,coverage:[{component:'text',extent:'partial'}],content:{kind:'captured_fragment',mediaType:'application/json',hash:HASH,body:{language:null,trackId:null,trackKind:'unknown',htmlKind:'subtitles',segments:[{startSeconds:2,endSeconds:4,text:'Actual words'}]}},errorCode:null}];library.anchors=[{id:'anchor',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',captureId:'caption',selector:{type:'media_time',startSeconds:100,endSeconds:null},fallbackSelectors:[],match:{state:'matched',method:{name:'time',version:'1'},checkedAt:TIME}}];invalid(library);
});
test('saved screenshot provenance stays bound to its observed Source and capture time',()=>{
 const library=fixture();library.captures=[{id:'image',libraryId:'lib',revision:1,createdAt:TIME,recordOrigin:'user_confirmed',sourceId:'source',inputCaptureIds:[],observedAt:TIME,result:'succeeded',method:{name:'screenshot',version:'1'},processedAt:TIME,coverage:[{component:'image',extent:'selection'}],content:{kind:'captured_fragment',mediaType:'application/json',hash:HASH,body:{image:{blobId:'blob',hash:HASH,mediaType:'image/png',width:10,height:10,byteSize:20},screenshot:{width:100,height:100,devicePixelRatio:1,url:'https://wrong.test/',capturedAt:TIME},selection:{x:0,y:0,width:10,height:10}}},errorCode:null}];invalid(library);
});
test('receipt transition vocabulary preserves follow-up state rules and record ownership',()=>{
 const library=fixture();library.commits=[{operationId:'op',libraryId:'lib',generation:'generation',actorId:'actor',actorKind:'user',deviceId:'device',operation:'resume-entry',requestHash:HASH,baseRevision:0,revision:1,committedAt:TIME,contractVersion:'wend-local/2.0',changes:[{targetRef:{type:'entries',id:'entry'},beforeRevision:0,afterRevision:1}],transitions:[{targetRef:{type:'entries',id:'entry'},field:'followUpState',from:'resumed',to:'none'}],resultRefs:[{type:'entries',id:'entry'}]}];invalid(library);library.commits[0].transitions[0]={targetRef:{type:'projects',id:'project'},field:'questionState',from:'open',to:'resolved'};invalid(library);
});
test('malformed collection shapes always produce INVALID_DATA rather than runtime exceptions',()=>{
 for(const bad of [null,{},'sources',42]){const library=fixture();library.sources=bad;invalid(library);}
});
