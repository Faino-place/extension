import test from 'node:test';
import assert from 'node:assert/strict';
import {createDOIService} from '../src/lib/doi-service.js';

const clone=value=>structuredClone(value);
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);},emit(...args){for(const fn of this.listeners)fn(...args);}});
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const drain=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
const matched={status:'matched',candidate:{doi:'10.1234/example',title:'Specific paper'},candidates:[]};
function environment({granted=true,lookupImpl}={}){
  const id='research-trail',url=`chrome-extension://${id}/index.html`,documentId=crypto.randomUUID(),draftId=crypto.randomUUID();
  const draft={id:draftId,windowId:10,target:{title:'Specific paper',url:'https://paper.test/one'},source:{quote:'PRIVATE CITATION'},quote:'PRIVATE QUOTE'};
  const session={'draft.10':clone(draft)},tabs=new Map([[10,{id:1,windowId:10,url:'https://paper.test/one'}]]),contexts=[{contextType:'SIDE_PANEL',windowId:10,documentId,documentUrl:url}];
  const calls=[],reads=[],writes=[];
  const api={runtime:{id,getURL:path=>`chrome-extension://${id}/${path}`,async getContexts(filter){return contexts.filter(c=>(!filter.documentIds||filter.documentIds.includes(c.documentId))&&(!filter.windowIds||filter.windowIds.includes(c.windowId))&&(!filter.contextTypes||filter.contextTypes.includes(c.contextType))).map(clone);}},
    storage:{session:{async get(key){reads.push(key);return {[key]:session[key]&&clone(session[key])};},async set(value){writes.push(value);},async remove(value){writes.push(value);}},local:{async get(){throw Error('Must not read the library');},async set(value){writes.push(value);}},onChanged:event()},
    permissions:{async contains(){return granted;},onRemoved:event()},tabs:{async query({windowId}){const tab=tabs.get(windowId);return tab?[clone(tab)]:[];},onActivated:event(),onUpdated:event(),onRemoved:event()},windows:{onRemoved:event()},sidePanel:{onClosed:event()}};
  // The Draft module's current capture for the window; the test keeps it in a map named like the old session key.
  const service=createDOIService(api,{readDraft:async windowId=>session[`draft.${windowId}`]&&clone(session[`draft.${windowId}`]),lookupImpl:async(input,options)=>{calls.push({input:clone(input),signal:options.signal});return lookupImpl?lookupImpl(input,options):clone(matched);}});
  const sender={id,url,documentId},message={windowId:10,draftId,input:{title:'Specific paper',authors:['Jane Smith'],year:'2024',url:'https://paper.test/one',doi:''}};
  return {service,api,sender,message,draft,session,tabs,contexts,calls,reads,writes,setGranted:value=>{granted=value;}};
}
const code=expected=>error=>error.code===expected;

test('a real native panel receives an ephemeral lookup result with no storage writes',async()=>{
  const e=environment(),before=clone(e.session);
  assert.deepEqual(await e.service.lookup(e.message,e.sender),matched);
  assert.equal(e.calls.length,1);assert.deepEqual(e.session,before);assert.deepEqual(e.writes,[]);
});

test('Chrome may report native window -1; authenticated document still requires a staged draft and an existing active tab',async()=>{
  const e=environment();e.contexts[0].windowId=-1;delete e.sender.documentId;
  assert.deepEqual(await e.service.lookup(e.message,e.sender),matched);assert.deepEqual(e.writes,[]);
  e.tabs.delete(10);await assert.rejects(e.service.lookup(e.message,e.sender),code('DOI_LOOKUP_STALE'));
  assert.equal(e.calls.length,1,'An unknown or closed window cannot start a network request.');
});

test('page frames, extension tabs, foreign senders, and mismatched panel windows cannot look up metadata',async()=>{
  for(const mutate of [e=>({...e.sender,id:'other'}),e=>({...e.sender,url:'https://paper.test/one'}),e=>({...e.sender,tab:{id:1,windowId:10}}),e=>({...e.sender,frameId:3,documentId:undefined}),e=>({...e.sender,documentId:42}),e=>({...e.sender,documentId:'another-document'}),e=>({...e.sender,url:e.sender.url+'?embedded=1'})]){
    const e=environment();await assert.rejects(e.service.lookup(e.message,mutate(e)),code('DOI_LOOKUP_UNAUTHORIZED'));assert.equal(e.calls.length,0);
  }
  const e=environment();e.contexts[0].contextType='TAB';await assert.rejects(e.service.lookup(e.message,e.sender),code('DOI_LOOKUP_UNAUTHORIZED'));
  e.contexts[0].contextType='SIDE_PANEL';e.contexts[0].windowId=99;await assert.rejects(e.service.lookup(e.message,e.sender),code('DOI_LOOKUP_UNAUTHORIZED'));assert.deepEqual(e.writes,[]);
  e.contexts.length=0;delete e.sender.documentId;await assert.rejects(e.service.lookup(e.message,e.sender),code('DOI_LOOKUP_UNAUTHORIZED'));
});

test('missing API permission never starts a lookup or requests broad website access',async()=>{
  const e=environment({granted:false});let requested;
  e.api.permissions.contains=async input=>{requested=input;return false;};
  await assert.rejects(e.service.lookup(e.message,e.sender),code('DOI_LOOKUP_PERMISSION'));
  assert.deepEqual(requested,{origins:['https://api.crossref.org/*','https://api.datacite.org/*']});assert.equal(e.calls.length,0);assert.deepEqual(e.writes,[]);
});

test('a request must match the staged draft and window',async()=>{
  for(const mutate of [e=>{delete e.session['draft.10'];},e=>{e.session['draft.10'].id=crypto.randomUUID();},e=>{e.session['draft.10'].windowId=11;}]){
    const e=environment();mutate(e);await assert.rejects(e.service.lookup(e.message,e.sender),code('DOI_LOOKUP_STALE'));assert.equal(e.calls.length,0);assert.deepEqual(e.writes,[]);
  }
});

test('only bounded bibliographic metadata reaches the lookup engine, never notes or citation text',async()=>{
  const e=environment();e.message.input={...e.message.input,title:'  Specific paper  ',authors:[' Jane Smith ','Jane Smith',''],quote:'SECRET',source:{quote:'SECRET'},reason:'PRIVATE NOTE',conceptNames:['private idea'],abstract:'PRIVATE FULL TEXT',__proto__:{extra:'forbidden'}};
  await e.service.lookup(e.message,e.sender);
  assert.deepEqual(e.calls[0].input,{title:'Specific paper',authors:['Jane Smith'],year:'2024',url:'https://paper.test/one',doi:''});assert.deepEqual(e.writes,[]);
});

test('invalid and oversized input fails before network access',async()=>{
  for(const patch of [{title:'x'.repeat(501)},{authors:['x'.repeat(201)]},{authors:Array(201).fill('Author')},{authors:[{}]},{year:'twenty'},{url:'javascript:alert(1)'},{url:'https://username:password@paper.test'},{doi:{}},{title:'',doi:''}]){
    const e=environment();Object.assign(e.message.input,patch);await assert.rejects(e.service.lookup(e.message,e.sender),code('DOI_LOOKUP_INPUT'));assert.equal(e.calls.length,0);assert.deepEqual(e.writes,[]);
  }
});

test('a newer request aborts the earlier one even if its engine ignores AbortSignal',async()=>{
  const hold=deferred(),e=environment({lookupImpl:()=>hold.promise});
  const first=e.service.lookup(e.message,e.sender),rejected=assert.rejects(first,code('DOI_LOOKUP_STALE'));await drain();
  const second=e.service.lookup({...e.message,input:{...e.message.input,title:'Revised paper'}},e.sender);await rejected;await drain();
  assert.equal(e.calls[0].signal.aborted,true);assert.equal(e.calls[1].signal.aborted,false);hold.resolve(matched);assert.deepEqual(await second,matched);assert.deepEqual(e.writes,[]);
});

test('native close cancels a lookup immediately while retaining the draft',async()=>{
  const hold=deferred(),e=environment({lookupImpl:()=>hold.promise}),before=clone(e.session),pending=e.service.lookup(e.message,e.sender),rejected=assert.rejects(pending,code('DOI_LOOKUP_STALE'));await drain();
  e.api.sidePanel.onClosed.emit({windowId:10});await rejected;assert.equal(e.calls[0].signal.aborted,true);assert.deepEqual(e.session,before);assert.deepEqual(e.writes,[]);
});

test('a tab switch cancels only the request, keeping the staged draft unchanged',async()=>{
  const hold=deferred(),e=environment({lookupImpl:()=>hold.promise}),before=clone(e.session),pending=e.service.lookup(e.message,e.sender),rejected=assert.rejects(pending,code('DOI_LOOKUP_STALE'));await drain();
  e.api.tabs.onActivated.emit({windowId:10,tabId:2});await rejected;assert.deepEqual(e.session,before);assert.deepEqual(e.writes,[]);
});

test('citation hashes keep a lookup valid, but real navigation or reload cancels it',async()=>{
  const hold=deferred(),e=environment({lookupImpl:()=>hold.promise}),pending=e.service.lookup(e.message,e.sender);await drain();
  e.tabs.get(10).url+='\u0023bib1';e.api.tabs.onUpdated.emit(1,{url:e.tabs.get(10).url},e.tabs.get(10));assert.equal(e.calls[0].signal.aborted,false);hold.resolve(matched);assert.deepEqual(await pending,matched);
  for(const change of [{status:'loading'},{url:'https://paper.test/two'}]){
    const slow=deferred(),next=environment({lookupImpl:()=>slow.promise}),lookup=next.service.lookup(next.message,next.sender),rejected=assert.rejects(lookup,code('DOI_LOOKUP_STALE'));await drain();next.api.tabs.onUpdated.emit(1,change,next.tabs.get(10));await rejected;
  }
});

test('late results recheck active page, draft contents, permission and sidebar context without relying on events',async()=>{
  for(const mutate of [e=>{e.tabs.get(10).id=2;},e=>{e.tabs.get(10).url='https://paper.test/two';},e=>{e.session['draft.10'].target.title='Changed';},e=>{e.contexts.length=0;},e=>{e.setGranted(false);}]){
    const hold=deferred(),e=environment({lookupImpl:()=>hold.promise}),pending=e.service.lookup(e.message,e.sender),rejected=assert.rejects(pending);await drain();mutate(e);hold.resolve(matched);await rejected;assert.deepEqual(e.writes,[]);
  }
});

test('draft removal, permission revocation, closed tabs and closed windows abort pending requests',async()=>{
  for(const cancel of [e=>e.service.cancel(10),e=>e.api.permissions.onRemoved.emit({origins:['https://api.crossref.org/*']}),e=>e.api.tabs.onRemoved.emit(1),e=>e.api.windows.onRemoved.emit(10)]){
    const hold=deferred(),e=environment({lookupImpl:()=>hold.promise}),pending=e.service.lookup(e.message,e.sender),rejected=assert.rejects(pending,code('DOI_LOOKUP_STALE'));await drain();cancel(e);await rejected;assert.deepEqual(e.writes,[]);
  }
});

test('explicit cancellation authenticates its panel and unrelated windows cannot cancel the request',async()=>{
  const hold=deferred(),e=environment({lookupImpl:()=>hold.promise}),pending=e.service.lookup(e.message,e.sender),rejected=assert.rejects(pending,code('DOI_LOOKUP_STALE'));await drain();
  await assert.rejects(e.service.cancelFromPanel({windowId:10},{...e.sender,url:'https://paper.test'}),code('DOI_LOOKUP_UNAUTHORIZED'));
  const otherDocument=crypto.randomUUID();e.contexts.push({...e.contexts[0],documentId:otherDocument,windowId:11});
  await assert.rejects(e.service.lookup(e.message,{...e.sender,documentId:otherDocument}),code('DOI_LOOKUP_UNAUTHORIZED'));
  e.service.cancel(11);e.api.tabs.onActivated.emit({windowId:11,tabId:2});assert.equal(e.calls[0].signal.aborted,false);
  assert.equal(await e.service.cancelFromPanel({windowId:10},e.sender),true);await rejected;
});
