import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {parseReferenceText} from '../src/lib/pdf-references.js';

const clone = value => value === undefined ? value : structuredClone(value);
const log = { injections: [], openedPanels: [], openedTabs: [], localWrites: [], sessionWrites: [], menus: [], toolbarTitles: [] };
const events = {};
const event = name => (events[name] = { listeners: [], addListener(listener) { this.listeners.push(listener); }, async emit(...args) { await Promise.all(this.listeners.map(listener => listener(...args))); } });
const localData = {}, sessionData = {'wend.activeScope':{generation:'test-generation',baseRevision:0}};
let failSessionRemove = false, scriptFailure=null, scriptHold=null, allSiteAccess=false, currentSiteAccess=false;
const storage = (data, writes) => ({
  async get(key) { return Object.fromEntries((Array.isArray(key)?key:[key]).map(name=>[name,clone(data[name])])); },
  async set(value) { writes.push(clone(value)); Object.assign(data, clone(value)); },
  async remove(key) { if (failSessionRemove) { failSessionRemove = false; throw new Error('Simulated session cleanup failure'); } delete data[key]; },
  async setAccessLevel() {},
});
const selectedTab = { id: 12, windowId: 3, url: 'https://source.test/article' };
let captureResult = { mode: 'page', target: { url: 'https://source.test/article', title: 'A retained paper' }, source: null, quote: '', warnings: [] };
globalThis.chrome = {
  runtime: { id: 'test-reading-trail', onInstalled: event('installed'), onMessage: event('message'), getURL: path => `chrome-extension://test-reading-trail/${path}` },
  i18n: { getUILanguage: () => 'zh-CN' },
  action: { onClicked: event('action'), async setTitle(value) { log.toolbarTitles.push(value.title); } },
  contextMenus: { onClicked: event('context'), async removeAll() { log.menus=[]; }, create(value) { log.menus.push(value); } },
  sidePanel: { async open(value) { log.openedPanels.push(value); } },
  permissions: { async contains({origins}) { return origins.length===2 ? allSiteAccess : (allSiteAccess||currentSiteAccess); } },
  storage: { local: storage(localData, log.localWrites), session: storage(sessionData, log.sessionWrites), onChanged: event('storage') },
  tabs: { async query() { return [clone(selectedTab)]; }, async create(value) { log.openedTabs.push(value); return { id: 99 }; } },
  scripting: { async executeScript(value) { log.injections.push(value); if(scriptHold)await scriptHold;if(scriptFailure)throw new Error(scriptFailure);return [{ result: clone(captureResult) }]; } },
};
const relayed=[];chrome.tabs.sendMessage=async(tabId,message,options)=>{relayed.push({tabId,message,options});};chrome.tabs.get=async()=>clone(selectedTab);
await import('../src/background.js');
const message = (input,sender={id:chrome.runtime.id}) => new Promise(resolve => {
  const accepted = events.message.listeners[0](input, sender, resolve);
  assert.equal(accepted, true);
});
const drain = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };


currentSiteAccess=true;
const sourceSender={id:chrome.runtime.id,tab:clone(selectedTab),frameId:7,url:'https://source.test/embedded',documentId:'frame-seven'};
const topSender={...sourceSender,frameId:0,url:selectedTab.url,documentId:'top-document'};
chrome.scripting.executeScript=async input=> input.target.documentIds?[{frameId:7,result:sourceSender.url}]:[{frameId:7,result:clone(captureResult)}];
const keywordRequest=text=>({type:'selection-keyword',selectionText:text,selectionFrameId:7,selectionFrameUrl:sourceSender.url,selectionDocumentId:sourceSender.documentId});
await message({type:'selection-observed',selectionText:'information seeking'},sourceSender);
const result=await message(keywordRequest('information seeking'),topSender);
assert.equal(result.ok,true,result.error);
assert.equal(result.data.keyword,'information seeking');assert.equal(result.data.mode,'keyword');
// The draft is kept by the Draft module, not in the session.
const currentDraft=async()=>(await message({type:'get-draft',windowId:3})).data;
assert.equal((await currentDraft()).keyword,'information seeking');
assert.equal(log.localWrites.length,0,'A selected phrase is staged, not automatically saved.');
const originalDraft=await currentDraft();
await message({type:'selection-observed',selectionText:'cognitive load'},sourceSender);
const second=await message(keywordRequest('cognitive load'),topSender);
assert.equal(second.ok,true);assert.equal(second.data.pendingAction.kind,'keyword');
assert.deepEqual(await currentDraft(),originalDraft,'A second selection preserves existing draft fields until accepted.');
const accepted=await message({type:'accept-pending-action',windowId:3,id:second.data.pendingAction.id,draftId:originalDraft.id,mode:'keyword'});
assert.equal(accepted.ok,true,accepted.error);assert.equal(accepted.data.draft.id,originalDraft.id);assert.equal(accepted.data.draft.keyword,'cognitive load');
assert.equal((await message(keywordRequest('forged text'),topSender)).ok,false);
// An in-page jump (#anchor) keeps the same document: the selection is still valid.
chrome.scripting.executeScript=async input=> input.target.documentIds?[{frameId:7,result:`${sourceSender.url}#section-2`}]:[{frameId:7,result:clone(captureResult)}];
await message({type:'dismiss-pending-action',windowId:3,id:(await message({type:'get-pending-action',windowId:3})).data?.id});
assert.equal((await message(keywordRequest('cognitive load'),topSender)).ok,true,'an in-page jump keeps the selection');
// A reload is a new document: the old selection no longer exists.
chrome.scripting.executeScript=async input=> input.target.documentIds?[]:[{frameId:7,result:clone(captureResult)}];
assert.equal((await message(keywordRequest('cognitive load'),topSender)).ok,false);
assert.equal(log.localWrites.length,0);
console.log('PASS selected keyword stages and merges only explicit matching-page selections, without library writes');
