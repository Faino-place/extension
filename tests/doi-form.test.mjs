import test from 'node:test';
import assert from 'node:assert/strict';
import {createDOIFormController} from '../src/lib/doi-form.js';

class Element {
  constructor(){this.value='';this.hidden=false;this.disabled=false;this.children=[];this.listeners=new Map();this.textContent='';}
  addEventListener(type,listener){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(listener);}
  emit(type){for(const listener of this.listeners.get(type)||[])listener({target:this});}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
}
const clone=value=>structuredClone(value);
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const drain=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
const candidate={doi:'10.1234/matched',title:'Reliable paper title',authors:['Jane Smith'],year:'2024',source:'Crossref',type:'journal-article'};
const matched={status:'matched',candidate,candidates:[candidate]};

function environment({manual=false,stageHold,lookupHold,granted=true}={}){
  const elements=new Map(),calls=[],persisted=[],counters={citation:0,concepts:0,reopened:0};
  globalThis.document={getElementById(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement(){return new Element();}};
  globalThis.chrome={permissions:{async request(){return granted;},async contains(){return granted;}}};
  const e={draft:{id:manual?null:crypto.randomUUID(),target:{title:'Reliable paper title',url:'https://paper.test/article'},source:null},staged:null,elements,calls,persisted,counters};
  const field=name=>document.getElementById(`draft-${name}`);
  field('title').value=e.draft.target.title;field('url').value=e.draft.target.url;field('authors').value='Jane Smith';field('year').value='2024';
  const send=async(type,message)=>{
    calls.push({type,message:clone(message)});
    if(type==='stage-draft'){
      if(stageHold)await stageHold.promise;
      e.staged={...clone(message.draft),id:crypto.randomUUID(),windowId:message.windowId};
      // Simulate the app's session listener adopting the backend draft ID.
      if(e.draft&&!e.draft.id)e.draft.id=e.staged.id;
      else if(!e.draft){counters.reopened++;e.draft=clone(e.staged);}
      return clone(e.staged);
    }
    if(type==='discard-draft'){if(e.staged?.id===message.id)e.staged=null;return true;}
    if(type==='cancel-doi')return true;
    if(type==='lookup-doi')return lookupHold?await lookupHold.promise:clone(matched);
    throw Error(`Unexpected message ${type}`);
  };
  e.controller=createDOIFormController({getDraft:()=>e.draft,getWindowId:()=>10,send,persistForm:()=>persisted.push(e.draft&&clone(e.draft)),refreshCitation:()=>counters.citation++,refreshConcepts:()=>counters.concepts++,t:value=>value});
  e.field=field;return e;
}

test('cancel waits for delayed manual staging and removes the late draft without reopening the form',async()=>{
  const stageHold=deferred(),e=environment({manual:true,stageHold});
  const lookup=e.controller.lookup(true);await drain();assert.equal(e.calls.at(-1).type,'stage-draft');
  let closed=false;const cancel=e.controller.cancel().then(()=>{e.draft=null;closed=true;});await drain();assert.equal(closed,false,'Close must wait for the acquired session draft to be cleaned up.');
  stageHold.resolve();await Promise.all([lookup,cancel]);
  assert.equal(e.staged,null);assert.equal(e.draft,null);assert.equal(e.counters.reopened,0);assert.equal(e.calls.some(call=>call.type==='lookup-doi'),false);
  assert.equal(e.calls.filter(call=>call.type==='discard-draft').length,1);
});

test('editing DOI, title, author, year or URL invalidates a late match and preserves the typed value',async()=>{
  for(const [name,value] of [['doi','10.5555/manual'],['title','A newly chosen article title'],['authors','Another Researcher'],['year','2025'],['url','https://different.test/paper']]){
    const lookupHold=deferred(),e=environment({lookupHold}),lookup=e.controller.lookup(true);await drain();
    e.field(name).value=value;e.field(name).emit('input');lookupHold.resolve(matched);await lookup;
    assert.equal(e.field(name).value,value);assert.equal(e.field('doi').value,name==='doi'?value:'');assert.equal(e.draft.target.doi,undefined);assert.equal(e.counters.citation,0);assert.equal(e.counters.concepts,0);
    assert.ok(e.calls.some(call=>call.type==='cancel-doi'));
  }
});

test('submit-side cancellation settles manual staging before creating the saved payload',async()=>{
  const stageHold=deferred(),e=environment({manual:true,stageHold}),lookup=e.controller.lookup(true);await drain();
  let payload;const submit=(async()=>{await e.controller.cancel();payload={id:e.draft.id,doi:e.field('doi').value,title:e.field('title').value};})();await drain();assert.equal(payload,undefined);
  stageHold.resolve();await Promise.all([lookup,submit]);assert.equal(e.staged,null);assert.equal(payload.id,null);assert.equal(payload.doi,'');assert.equal(e.calls.some(call=>call.type==='lookup-doi'),false);
});

test('cancel before reading a save payload prevents an in-flight lookup from filling it afterward',async()=>{
  const lookupHold=deferred(),e=environment({lookupHold}),lookup=e.controller.lookup(true);await drain();
  await e.controller.cancel();const payload={doi:e.field('doi').value,title:e.field('title').value};
  lookupHold.resolve(matched);await lookup;
  assert.equal(payload.doi,'');assert.equal(e.field('doi').value,'');assert.equal(e.draft.target.doi,undefined);assert.equal(e.persisted.length,0);
});

test('candidate buttons become inert when the form identity changes',async()=>{
  const lookupHold=deferred(),e=environment({lookupHold}),lookup=e.controller.lookup(true);await drain();lookupHold.resolve({status:'candidates',candidates:[candidate]});await lookup;
  const button=e.elements.get('doi-lookup-candidates').children[0];assert.ok(button);
  e.field('title').value='Another reading target entirely';e.field('title').emit('input');button.emit('click');
  assert.equal(e.field('doi').value,'');assert.equal(e.draft.target.doi,undefined);
});

test('permission denial leaves a manually entered draft entirely local and unchanged',async()=>{
  const e=environment({manual:true,granted:false}),before=clone(e.draft);await e.controller.lookup(true);
  assert.deepEqual(e.draft,before);assert.deepEqual(e.calls,[]);assert.equal(e.staged,null);assert.equal(e.field('doi').value,'');
});

test('an edited manual lookup waits for the previous stage cleanup before acquiring its own draft',async()=>{
  const stageHold=deferred(),lookupHold=deferred(),e=environment({manual:true,stageHold,lookupHold});
  const first=e.controller.lookup(true);await drain();
  e.field('title').value='Updated reliable paper title';e.field('title').emit('input');
  const second=e.controller.lookup(true);await drain();
  assert.equal(e.calls.filter(call=>call.type==='stage-draft').length,1,'A second stage must wait until the first can be discarded.');
  stageHold.resolve();await drain();
  const stages=e.calls.map((call,index)=>({type:call.type,index})).filter(call=>call.type==='stage-draft');
  const discarded=e.calls.findIndex(call=>call.type==='discard-draft');
  assert.equal(stages.length,2);assert.ok(discarded>stages[0].index&&discarded<stages[1].index);
  const requests=e.calls.filter(call=>call.type==='lookup-doi');assert.equal(requests.length,1);assert.equal(requests[0].message.input.title,'Updated reliable paper title');
  assert.equal(e.staged.id,e.draft.id);assert.equal(e.staged.target.title,'Updated reliable paper title');
  lookupHold.resolve(matched);await Promise.all([first,second]);assert.equal(e.field('doi').value,candidate.doi);assert.equal(e.staged.id,e.draft.id);
});
