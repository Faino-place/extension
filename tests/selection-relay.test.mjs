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

// Catches silent missing relay and frame identity supplied by page payload instead of sender.
currentSiteAccess=true;
const sender={id:chrome.runtime.id,tab:clone(selectedTab),frameId:7,url:'https://source.test/embedded',documentId:'frame-seven'};
const result=await message({type:'selection-observed',selectionText:'information seeking',selectionFrameId:999},sender);
assert.equal(result.ok,true,'Permitted readable-frame selection must be relayed.');
assert.deepEqual(relayed.at(-1),{tabId:12,message:{type:'selection-state',sourceFrameId:7,selection:{text:'information seeking',citation:null,frameId:7,frameUrl:'https://source.test/embedded',documentId:'frame-seven'}},options:{frameId:0}});
// Catches a citation selected without its brackets ("1" from "[1, 2]") not being recognised from the page context.
await message({type:'selection-observed',selectionText:'1',links:['1'],before:'patient-centred care [',after:', 2]. PROs'},sender);
assert.deepEqual(relayed.at(-1).message.selection.citation,{label:'[1]',query:'[1]'});
const count=relayed.length;currentSiteAccess=false;
assert.equal((await message({type:'selection-observed',selectionText:'private'},sender)).ok,false);assert.equal(relayed.length,count);
console.log('PASS selection relay derives frame identity from sender and rejects revoked access');
