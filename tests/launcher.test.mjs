import test from 'node:test';
import assert from 'node:assert/strict';
import {createLauncherController} from '../src/lib/launcher.js';
const clone=value=>value===undefined?value:structuredClone(value);
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);},emit(...args){for(const fn of this.listeners)fn(...args);}});
const drain=async()=>{for(let i=0;i<12;i++)await new Promise(resolve=>setImmediate(resolve));};
function environment({granted=false,local={},session={}}={}){
 const tabs=new Map([[1,{id:1,windowId:10,active:true,status:'complete',url:'https://paper.test/article'}]]);
 const visits=new Map([[1,crypto.randomUUID()]]),injections=[],localWrites=[],sessionWrites=[],nativeOpen=[],nativeClose=[],closedWindows=[],visibleBadges=new Map(),visiblePanels=new Map();
 const storage=(values,log)=>({async get(keys){return Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(key=>[key,clone(values[key])]));},async set(value){log.push(clone(value));Object.assign(values,clone(value));}});
 const api={runtime:{getURL:path=>`chrome-extension://research-trail/${path}`},storage:{local:storage(local,localWrites),session:storage(session,sessionWrites),onChanged:event()},permissions:{async contains(){return granted;},onAdded:event(),onRemoved:event()},sidePanel:{onOpened:event(),onClosed:event(),async open(value){nativeOpen.push(value);},async close(value){nativeClose.push(value);}},tabs:{onActivated:event(),onUpdated:event(),onRemoved:event(),onAttached:event(),async query({active,windowId}){return [...tabs.values()].filter(tab=>(!active||tab.active)&&(windowId===undefined||tab.windowId===windowId)).map(clone);},async get(id){if(!tabs.has(id))throw new Error('Missing tab');return clone(tabs.get(id));},async sendMessage(id,message){if(message.type==='launcher-remove')visibleBadges.set(id,false);if(message.type==='overlay-remove')visiblePanels.delete(id);}},scripting:{async executeScript(input){const id=input.target.tabId,name=input.func?.name||'';injections.push({id,name,args:clone(input.args),files:input.files});if(name==='floatingUIReady')return [{result:false}];if(input.files)return [];if(name==='installPageLauncher'){const config=input.args[0],visitId=visits.get(id);visibleBadges.set(id,!config.disabled&&config.hiddenVisit!==visitId);return [{result:{visitId,visible:visibleBadges.get(id),key:tabs.get(id).url}}];}if(name==='installPageOverlay'){visiblePanels.set(id,input.args[0]);return [{result:true}];}if(name==='removePageLauncher')visibleBadges.set(id,false);if(name==='removePageOverlay')visiblePanels.delete(id);return [{result:true}];}}};
 const controller=createLauncherController(api,{onCloseWindow:windowId=>closedWindows.push(windowId)});
 const sender=(id=1)=>({id:'research-trail',frameId:0,tab:clone(tabs.get(id)),url:tabs.get(id).url});
 const frame=(id=1,frameId=7)=>({id:'research-trail',frameId,documentId:`document-${id}`,tab:clone(tabs.get(id)),url:visiblePanels.get(id)?.url});
 const activate=id=>{for(const tab of tabs.values())if(tab.windowId===tabs.get(id).windowId)tab.active=tab.id===id;api.tabs.onActivated.emit({tabId:id,windowId:tabs.get(id).windowId});};
 return {controller,api,tabs,visits,local,session,injections,localWrites,sessionWrites,nativeOpen,nativeClose,closedWindows,visibleBadges,visiblePanels,sender,frame,activate,grant(value=true){granted=value;api.permissions[value?'onAdded':'onRemoved'].emit({origins:['https://*/*']});}};
}

test('without permission startup creates no badge, page reads, or storage writes',async()=>{
 const e=environment();await drain();assert.deepEqual(e.injections,[]);assert.deepEqual(e.localWrites,[]);assert.deepEqual(e.sessionWrites,[]);
 assert.deepEqual(await e.controller.status(10),{enabled:true,disabledDomains:[],domain:'paper.test',hiddenForVisit:false,panelOpen:false});
});

test('granted pages show only the badge until explicit opening, without reading or saving articles',async()=>{
 const e=environment({granted:true});await drain();assert.equal(e.visibleBadges.get(1),true);assert.equal(e.visiblePanels.size,0);assert.deepEqual(e.localWrites,[]);assert.deepEqual(e.sessionWrites,[]);
 // Besides the launcher, only the Floating UI library (placement of the selection panel) is injected; neither reads the article.
 assert.ok(e.injections.every(item=>item.name==='installPageLauncher'||item.name==='floatingUIReady'||item.files?.every(file=>file.startsWith('vendor/floating-ui/'))));
});

test('badge click opens the native sidebar synchronously without custom frames or storage writes',async()=>{
 const e=environment({granted:true});await drain();const opening=e.controller.open(e.sender());assert.equal(e.nativeOpen.length,1);await opening;
 assert.equal(e.visiblePanels.size,0);assert.deepEqual(e.localWrites,[]);assert.deepEqual(e.sessionWrites,[]);assert.equal((await e.controller.status(10)).panelOpen,true);
 assert.equal(e.nativeClose.length,0);
});

test('tab changes do not create custom overlays or reopen the native panel; native close clears following',async()=>{
 const e=environment({granted:true});await drain();await e.controller.open(e.sender());
 e.tabs.set(2,{id:2,windowId:10,active:false,status:'complete',url:'https://next.test/new-paper'});e.visits.set(2,crypto.randomUUID());e.activate(2);await drain();
 assert.equal(e.visiblePanels.size,0);assert.equal(e.nativeOpen.length,1);assert.equal(e.visibleBadges.get(2),true);
 e.api.sidePanel.onClosed.emit({windowId:10});await drain();assert.equal((await e.controller.status(10)).panelOpen,false);assert.deepEqual(e.closedWindows,[10]);
 await e.controller.openFromAction(e.tabs.get(2));await e.controller.close(10);assert.equal(e.nativeClose.length,1);assert.deepEqual(e.localWrites,[]);
});

test('hide until next visit persists only in session and resets for a genuinely new visit',async()=>{
 const e=environment({granted:true});await drain();const visit=e.visits.get(1);await e.controller.dismiss({choice:'visit',visitId:visit},e.sender());assert.equal(e.visibleBadges.get(1),false);assert.deepEqual(e.localWrites,[]);
 await e.controller.refreshActive();assert.equal(e.visibleBadges.get(1),false);assert.equal(e.session['launcher.hiddenVisits']['1'],visit);
 e.visits.set(1,crypto.randomUUID());await e.controller.refreshActive();assert.equal(e.visibleBadges.get(1),true);assert.deepEqual(e.session['launcher.hiddenVisits'],{});
});

test('domain and global badge preferences never modify notes; restore all removes every hide scope',async()=>{
 const notes={version:1,projects:[],entries:[{id:'existing-user-record'}]},e=environment({granted:true,local:{'readingTrail.v1':clone(notes)}});await drain();
 await e.controller.dismiss({choice:'domain'},e.sender());assert.deepEqual(e.local['readingTrail.launcher'],{enabled:true,disabledDomains:['paper.test']});assert.equal(e.visibleBadges.get(1),false);
 await e.controller.dismiss({choice:'all'},e.sender());assert.equal(e.local['readingTrail.launcher'].enabled,false);
 await e.controller.dismiss({choice:'visit',visitId:e.visits.get(1)},e.sender());
 const restored=await e.controller.enable({windowId:10,scope:'all'});assert.equal(restored.enabled,true);assert.deepEqual(restored.disabledDomains,[]);assert.equal(restored.hiddenForVisit,false);assert.equal(e.visibleBadges.get(1),true);assert.deepEqual(e.local['readingTrail.v1'],notes);
 assert.ok(e.localWrites.every(value=>Object.keys(value).length===1&&Object.hasOwn(value,'readingTrail.launcher')));
});

test('disabled badge still permits an explicit toolbar-opened panel',async()=>{
 const e=environment({granted:true,local:{'readingTrail.launcher':{enabled:false,disabledDomains:['paper.test']}}});await drain();assert.equal(e.visiblePanels.size,0);
 await e.controller.openFromAction(e.tabs.get(1));assert.equal(e.nativeOpen.length,1);assert.equal(e.visiblePanels.size,0);assert.equal(Boolean(e.visibleBadges.get(1)),false);await e.controller.close(10);
});

test('granting permission adds the badge but never converts the native sidebar into a custom overlay',async()=>{
 const e=environment();await drain();const opened=e.controller.openFromAction(e.tabs.get(1));assert.equal(e.nativeOpen.length,1);await opened;await drain();assert.equal(e.visiblePanels.size,0);assert.equal(e.session['launcher.openWindows'],undefined);
 e.grant();await drain();assert.equal(e.visibleBadges.get(1),true);assert.equal(e.visiblePanels.size,0);assert.equal(e.nativeClose.length,0);assert.deepEqual(e.localWrites,[]);await e.controller.close(10);
});

test('unsupported pages never receive injected badge or iframe',async()=>{
 for(const url of ['chrome://settings/','https://chromewebstore.google.com/detail/test']){
 const e=environment({granted:true});e.tabs.get(1).url=url;await drain();assert.deepEqual(e.injections,[]);await e.controller.openFromAction(e.tabs.get(1));await drain();assert.equal(e.nativeOpen.length,1);assert.equal(e.visiblePanels.size,0);
 }
});

test('permission removal clears existing website UI while preserving all saved notes',async()=>{
 const e=environment({granted:true});await drain();await e.controller.open(e.sender());e.grant(false);await drain();assert.equal(e.visiblePanels.size,0);assert.equal(e.visibleBadges.get(1),false);assert.deepEqual(e.localWrites,[]);
});

test('vertical launcher position writes only its independent preference and is reused by new pages',async()=>{
 const notes={version:1,entries:[{id:'retained'}]},e=environment({granted:true,local:{'readingTrail.v1':clone(notes)}});await drain();
 await e.controller.position({position:.83,visitId:e.visits.get(1)},e.sender());assert.equal(e.local['readingTrail.launcherPosition'],.83);assert.deepEqual(e.local['readingTrail.v1'],notes);
 assert.deepEqual(Object.keys(e.localWrites[0]),['readingTrail.launcherPosition']);assert.equal(e.visiblePanels.size,0);
 e.tabs.set(2,{id:2,windowId:10,active:false,status:'complete',url:'https://next.test/paper'});e.visits.set(2,crypto.randomUUID());e.activate(2);await drain();
 assert.equal(e.injections.filter(value=>value.id===2&&value.name==='installPageLauncher').at(-1).args[0].position,.83);
 const reopened=environment({granted:true,local:clone(e.local)});await drain();assert.equal(reopened.injections.at(-1).args[0].position,.83);assert.deepEqual(reopened.localWrites,[]);
});

test('launcher positioning rejects stale visits, frames, unavailable permission and invalid fractions',async()=>{
 const e=environment({granted:true});await drain();const good={position:.5,visitId:e.visits.get(1)};
 for(const position of [-1,1.001,NaN,Infinity,'0.5',null])await assert.rejects(e.controller.position({...good,position},e.sender()),/Invalid launcher position/);
 await assert.rejects(e.controller.position({...good,visitId:crypto.randomUUID()},e.sender()),/Invalid launcher position/);
 await assert.rejects(e.controller.position(good,{...e.sender(),frameId:2}),/Invalid launcher position/);
 e.grant(false);await drain();await assert.rejects(e.controller.position(good,e.sender()),/Invalid launcher position/);assert.deepEqual(e.localWrites,[]);
});

test('position defaults do not write; invalid saved preferences are safely ignored or clamped',async()=>{
 for(const [value,expected] of [['bad',.48],[null,.48],[-4,0],[7,1]]){const e=environment({granted:true,local:{'readingTrail.launcherPosition':value}});await drain();assert.equal(e.injections.at(-1).args[0].position,expected);assert.deepEqual(e.localWrites,[]);}
});


test('PDF and extensionless download pages can keep their small badge and open only the native sidebar',async()=>{
 for(const url of ['https://paper.test/file.PDF','https://paper.test/download?id=123']){
 const e=environment({granted:true});e.tabs.get(1).url=url;await drain();assert.equal(e.visibleBadges.get(1),true);
 await e.controller.open(e.sender());await drain();assert.equal(e.nativeOpen.length,1);assert.equal(e.visiblePanels.size,0);assert.deepEqual(e.localWrites,[]);
 }
});

test('startup clears saved open-panel intent without touching research records',async()=>{
 const legacy={'launcher.openWindows':[10]},notes={version:1,entries:[{id:'retained'}]};
 const e=environment({granted:true,session:legacy,local:{'readingTrail.v1':clone(notes)}});await drain();
 assert.deepEqual(e.session['launcher.openWindows'],[]);
 assert.deepEqual(e.local['readingTrail.v1'],notes);assert.deepEqual(e.localWrites,[]);assert.equal(e.visiblePanels.size,0);assert.equal(e.nativeOpen.length,0);
});

test('unavailable native close reports fallback and preserves the active panel state',async()=>{
 const e=environment({granted:true});await drain();await e.controller.open(e.sender());delete e.api.sidePanel.close;
 const result=await e.controller.close(10);assert.equal(result.supported,false);assert.equal(result.nativeSupported,false);assert.equal((await e.controller.status(10)).panelOpen,true);assert.deepEqual(e.closedWindows,[]);
});
test('rejected native close preserves following until the browser confirms closure',async()=>{
 const e=environment({granted:true});await drain();await e.controller.open(e.sender());e.api.sidePanel.close=async()=>{throw new Error('Native panel remains open');};
 const result=await e.controller.close(10);assert.equal(result.supported,false);assert.equal(result.nativeSupported,true);assert.equal((await e.controller.status(10)).panelOpen,true);assert.deepEqual(e.closedWindows,[]);
});
