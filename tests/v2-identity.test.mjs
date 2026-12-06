import test from 'node:test';
import assert from 'node:assert/strict';
import {findSavedEntry} from '../src/lib/trail-view.js';
import {projectLibrary} from '../src/lib/v2/projection.js';
import {createFollowController,documentIdentity} from '../src/lib/follow.js';
const clone=value=>value===undefined?undefined:structuredClone(value);
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);},removeListener(fn){this.listeners=this.listeners.filter(item=>item!==fn);},emit(...args){for(const fn of this.listeners)fn(...args);}});
const drain=async()=>{for(let i=0;i<15;i++)await new Promise(resolve=>setImmediate(resolve));};
function projected(){return {documents:[{id:'r',url:'https://app.test/',doi:''}],entries:[{id:'root',projectId:'p',documentId:'r',accessUrl:'https://app.test/',createdAt:'2026-10-18T10:00:00.000Z'}]};}
test('v2 saved recognition never collapses an application route or an unknown meaningful hash into the root page',()=>{
 const library=projected();for(const url of ['https://app.test/#/document/2','https://app.test/#!/document/2','https://app.test/#workspace'])assert.equal(findSavedEntry(library,'p',{url}),null);
});
test('v2 saved recognition uses each Entry return Source and preserves exact routes and query parameters',()=>{
 const library=projected();library.documents[0].url='https://app.test/#/one';library.entries=[{id:'one',projectId:'p',documentId:'r',accessUrl:'https://app.test/#/one',createdAt:'2026-10-18T10:00:00.000Z'},{id:'two',projectId:'p',documentId:'r',accessUrl:'https://app.test/#/two',createdAt:'2026-10-18T11:00:00.000Z'}];
 assert.equal(findSavedEntry(library,'p',{url:'https://app.test/#/one'})?.id,'one');assert.equal(findSavedEntry(library,'p',{url:'https://app.test/#/two'})?.id,'two');assert.equal(findSavedEntry(library,'p',{url:'https://app.test/?id=2#/two'}),null);
});
test('v2 comparison ignores only recognized positions and honors conflicting known DOIs',()=>{
 const library=projected();library.documents[0].url='https://example.test/a.pdf#page=2';library.entries[0].accessUrl=library.documents[0].url;
 assert.equal(findSavedEntry(library,'p',{url:'https://example.test/a.pdf#page=7'})?.id,'root');library.entries[0].accessUrl='https://example.test/article#part:~:text=original';assert.equal(findSavedEntry(library,'p',{url:'https://example.test/article#part:~:text=different'})?.id,'root');assert.equal(findSavedEntry(library,'p',{url:'https://example.test/article#other'}),null);
 library.documents[0].doi='10.1000/one';assert.equal(findSavedEntry(library,'p',{doi:'10.1000/two',url:library.entries[0].accessUrl}),null);assert.equal(findSavedEntry(library,'p',{doi:'10.1000/ONE',url:'https://other.test/'})?.id,'root');
});
test('formal v2 records are recognized through their projection, which carries each Entry access URL and DOI',()=>{
 const library=projectLibrary({id:'l',generation:'g',revision:1,projects:[{id:'p',name:'P',context:{goal:'',question:''},createdAt:null}],resources:[{id:'r',createdAt:null,metadata:{doi:{selectedId:'d',values:[{id:'d',value:'10.1000/formal'}]}}}],sources:[{id:'s',resourceId:'r',url:'https://app.test/#/paper'}],anchors:[],relations:[],topics:[],entries:[{id:'e',projectId:'p',resourceId:'r',sourceId:'s',createdAt:null,context:null,reason:'',questionState:'open',followUpState:'none',topicIds:[],excerpts:[],captureIds:[]}]});
 assert.equal(findSavedEntry(library,'p',{url:'https://app.test/#/paper'})?.id,'e');assert.equal(findSavedEntry(library,'p',{doi:'10.1000/formal'})?.id,'e');
});
test('follow identity keeps application routes while ordinary citation positions stay in the existing document',()=>{
 assert.equal(documentIdentity('https://app.test/#/one'),'https://app.test/#/one');assert.equal(documentIdentity('https://app.test/#!/two'),'https://app.test/#!/two');assert.notEqual(documentIdentity('https://app.test/#/one'),documentIdentity('https://app.test/#/two'));assert.equal(documentIdentity('https://app.test/#bib.2'),'https://app.test/');assert.equal(documentIdentity('https://app.test/#workspace'),'https://app.test/#workspace');
});
test('follow carries the original concrete source URL through a citation preview',async()=>{
 const session={},local={},tabs=new Map([[1,{id:1,windowId:10,active:true,status:'complete',url:'https://source.test/paper#bib.2',title:'Source'}]]);
 const chrome={runtime:{id:'ext',onConnect:event()},permissions:{onAdded:event(),onRemoved:event(),async contains(){return true;}},storage:{session:{async get(key){return {[key]:clone(session[key])};},async set(value){Object.assign(session,clone(value));},async remove(key){delete session[key];}},local:{async get(){return clone(local);},async set(value){Object.assign(local,clone(value));}}},tabs:{onUpdated:event(),onActivated:event(),onCreated:event(),onRemoved:event(),async query({active,windowId}){return [...tabs.values()].filter(tab=>tab.windowId===windowId&&(!active||tab.active)).map(clone);},async sendMessage(){}},scripting:{async executeScript(){return [];}}};
 const controller=createFollowController(chrome,()=>{},{captureTabContext:async tab=>({mode:'page',target:{url:tab.url,title:tab.title},source:null,quote:'',warnings:[]})});const port={name:'research-trail-panel',sender:{id:'ext'},onMessage:event(),onDisconnect:event()};chrome.runtime.onConnect.emit(port);port.onMessage.emit({windowId:10});await drain();
 await controller.click({sourceUrl:'https://source.test/paper',source:{url:'https://source.test/paper#bib.2',title:'Source',quote:'Actual quoted source.',anchor:{exact:'Actual quoted source.'}},targets:['https://target.test/'],armed:true,newTab:true},{tab:clone(tabs.get(1)),url:tabs.get(1).url});tabs.get(1).active=false;tabs.set(2,{id:2,windowId:10,openerTabId:1,active:true,status:'complete',url:'https://target.test/',title:'Target'});chrome.tabs.onCreated.emit(clone(tabs.get(2)));chrome.tabs.onActivated.emit({tabId:2,windowId:10});await drain();assert.equal(session['preview.10'].source.url,'https://source.test/paper#bib.2');
});
