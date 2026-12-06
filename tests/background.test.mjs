import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {parseReferenceText} from '../src/lib/pdf-references.js';

const clone = value => value === undefined ? value : structuredClone(value);
const log = { injections: [], openedPanels: [], openedTabs: [], localWrites: [], sessionWrites: [], menus: [], toolbarTitles: [] };
const events = {};
const event = name => (events[name] = { listeners: [], addListener(listener) { this.listeners.push(listener); }, async emit(...args) { await Promise.all(this.listeners.map(listener => listener(...args))); } });
const localData = {}, sessionData = {'wend.activeScope':{generation:'test-generation',baseRevision:0}};
let failSessionRemove = false, failLocalWrite = false, scriptFailure=null, scriptHold=null, allSiteAccess=false, currentSiteAccess=false;
const storage = (data, writes) => ({
  async get(key) { if (key === null) return clone(data); return Object.fromEntries((Array.isArray(key)?key:[key]).map(name=>[name,clone(data[name])])); },
  async set(value) { if(data===localData&&failLocalWrite){failLocalWrite=false;throw new Error('Simulated local write failure');}writes.push(clone(value)); Object.assign(data, clone(value)); },
  async remove(key) { if (failSessionRemove) { failSessionRemove = false; throw new Error('Simulated session cleanup failure'); } delete data[key]; },
  async setAccessLevel() {},
});
const selectedTab = { id: 12, windowId: 3, url: 'https://source.test/article' };
let captureResult = { mode: 'page', target: { url: 'https://source.test/article', title: 'A retained paper' }, source: null, quote: '', warnings: [] };
globalThis.chrome = {
  runtime: { id: 'test-reading-trail', onInstalled: event('installed'), onMessage: event('message'), onUpdateAvailable: event('updateAvailable'), onStartup: event('startup'), reload() { log.reloads=(log.reloads||0)+1; }, getURL: path => `chrome-extension://test-reading-trail/${path}` },
  i18n: { getUILanguage: () => 'zh-CN' },
  action: { onClicked: event('action'), async setTitle(value) { log.toolbarTitles.push(value.title); } },
  contextMenus: { onClicked: event('context'), async removeAll() { log.menus=[]; }, create(value) { log.menus.push(value); } },
  sidePanel: { async open(value) { log.openedPanels.push(value); } },
  permissions: { async contains({origins}) { return origins.length===2 ? allSiteAccess : (allSiteAccess||currentSiteAccess); } },
  storage: { local: storage(localData, log.localWrites), session: storage(sessionData, log.sessionWrites), onChanged: event('storage') },
  tabs: { onUpdated: event('tabUpdated'), async query() { return [clone(selectedTab)]; }, async create(value) { log.openedTabs.push(value); return { id: 99 }; } },
  scripting: { async executeScript(value) { log.injections.push(value); if(scriptHold)await scriptHold;if(scriptFailure)throw new Error(scriptFailure);return [{ result: clone(captureResult) }]; } },
};
await import('../src/background.js');
const message = (input,sender={id:chrome.runtime.id}) => new Promise(resolve => {
  const accepted = events.message.listeners[0](input, sender, resolve);
  assert.equal(accepted, true);
});
const drain = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
// Drafts live in the Draft module (IndexedDB), not in chrome.storage.session: read them through the background.
const currentDraft = async (windowId = 3) => (await message({ type: 'get-draft', windowId })).data;
const currentAction = async (windowId = 3) => (await message({ type: 'get-pending-action', windowId })).data;

// Merely starting the worker or opening the panel cannot read a page or save one.
assert.equal(log.injections.length, 0);
assert.equal(log.localWrites.length, 0);
assert.equal(log.sessionWrites.length, 0);
await events.action.emit(selectedTab);
assert.equal(log.openedPanels.length, 1);
assert.equal(log.injections.length, 0);
assert.equal(log.localWrites.length, 0);
assert.deepEqual((await message({ type: 'follow-status' })).data, { enabled: true, granted: false });
assert.equal((await message({ type: 'get-preview', windowId: 3 })).data, null);
await events.installed.emit();
assert.match(log.menus[0].title,/把这条引用/);
assert.equal(log.toolbarTitles.at(-1),'打开 Faino · 记下你的阅读路径');
localData['readingTrail.language']='en';
await events.storage.emit({'readingTrail.language':{newValue:'en'}},'local');
await drain();
assert.equal(log.menus[0].title,'Add this citation to Faino…');
assert.equal(log.toolbarTitles.at(-1),'Open Faino · Add steps to your reading path');
assert.equal((await message({type:'unknown'})).error,'Unknown action.');
assert.equal(log.localWrites.length,0,'Refreshing translated menus cannot save reading data.');
localData['readingTrail.language']='zh';
await events.storage.emit({'readingTrail.language':{newValue:'zh'}},'local');
await drain();
assert.equal(log.toolbarTitles.at(-1),'打开 Faino · 记下你的阅读路径');

// Chrome 151 may omit tab.url when a side-panel button has no activeTab grant.
const missingHost='Cannot access contents of the page. Extension manifest must request permission to access the respective host.';
scriptFailure=missingHost;delete selectedTab.url;
const accessRequired=await message({type:'capture',windowId:3});
assert.equal(accessRequired.ok,false);
assert.equal(typeof accessRequired.error,'string','Existing clients retain the readable string error contract.');
assert.equal(accessRequired.code,'PAGE_ACCESS_REQUIRED');
assert.deepEqual(accessRequired.details,{tabId:12});
assert.equal(log.localWrites.length,0,'A missing host permission cannot save a reading record.');
assert.equal(Object.keys(sessionData).some(key=>key.startsWith('draft.')),false,'A failed injection cannot create a draft; opening the UI may retain session-only visibility intent.');

// Retrying is bound to the tab the user chose before granting permission.
allSiteAccess=true;scriptFailure=null;selectedTab.id=13;
const beforeChangedTab=log.injections.length;
const changedTab=await message({type:'capture',windowId:3,tabId:12});
assert.equal(changedTab.ok,false);assert.equal(changedTab.error,'页面已切换，请重新点「记下」。');
assert.equal(log.injections.length,beforeChangedTab);
selectedTab.id=12;
assert.equal((await message({type:'capture',windowId:3,tabId:'12'})).ok,false);
const repaired=await message({type:'capture',windowId:3,tabId:12});
assert.equal(repaired.ok,true);assert.equal(log.injections.at(-1).target.tabId,12);
assert.equal(log.localWrites.length,0,'Granting access and preparing a draft never save it.');
await message({type:'discard-draft',windowId:3,id:repaired.data.id});

// Do not offer the same permission again when permission already exists.
scriptFailure=missingHost;
assert.equal((await message({type:'capture',windowId:3})).code,'PAGE_UNREADABLE');
allSiteAccess=false;currentSiteAccess=true;selectedTab.url='https://source.test/article';
assert.equal((await message({type:'capture',windowId:3})).code,'PAGE_UNREADABLE');
currentSiteAccess=false;
for(const url of ['chrome://settings/','chrome-extension://pdf-viewer/index.html','file:///tmp/paper.pdf','https://chromewebstore.google.com/detail/example','https://chrome.google.com/webstore/detail/example']){
  selectedTab.url=url;
  const unsupported=await message({type:'capture',windowId:3});
  assert.equal(unsupported.ok,false);assert.equal(unsupported.code,'PAGE_UNREADABLE',`Unsupported page was mislabeled as repairable: ${url}`);
}
selectedTab.url='https://source.test/paper.PDF?download=1';
assert.equal((await message({type:'capture',windowId:3})).code,'PAGE_ACCESS_REQUIRED','Supported HTTP PDFs ask for site access before fetching.');
delete selectedTab.url;
for(const failure of ['Cannot access a chrome:// URL','The extensions gallery cannot be scripted.','Cannot access contents of the page.','No frame with id 0 in tab 12.']){
  scriptFailure=failure;
  assert.equal((await message({type:'capture',windowId:3})).code,'PAGE_UNREADABLE',`Non-permission failure was mislabeled: ${failure}`);
}
assert.equal(log.localWrites.length,0);
assert.equal((await message({type:'get-draft',windowId:3})).data,null);
selectedTab.url='https://source.test/article';scriptFailure=null;

// Simultaneous capture and panel initialization all receive the same draft.
let releaseCapture;
scriptHold=new Promise(resolve=>{releaseCapture=resolve;});
const beforeParallel=log.injections.length;
const firstCapture=message({type:'capture',windowId:3});await drain();
const secondCapture=message({type:'capture',windowId:3});
const initialDraftRead=message({type:'get-draft',windowId:3});await drain();
assert.equal(log.injections.length,beforeParallel+1);
releaseCapture();scriptHold=null;
const [parallelOne,parallelTwo,parallelRead]=await Promise.all([firstCapture,secondCapture,initialDraftRead]);
assert.equal(parallelOne.ok,true);assert.equal(parallelTwo.ok,true);assert.equal(parallelRead.ok,true);
assert.equal(parallelOne.data.id,parallelTwo.data.id);assert.equal(parallelOne.data.id,parallelRead.data.id);
assert.equal(log.injections.length,beforeParallel+2,'One page read: the capture files, then the call that reads the page.');assert.equal(log.localWrites.length,0);
await message({type:'discard-draft',windowId:3,id:parallelOne.data.id});

// Explicitly preparing an automatic preview shares the same session draft slot.
const beforeStage=log.sessionWrites.length;
const previewSnapshot={target:{...captureResult.target,doi:'10.1000/STAGED',authors:['Jane Doe'],year:'2024'},source:null,quote:'Original preview context.',warnings:[],id:'untrusted-preview-id'};
const staged=await message({type:'stage-draft',windowId:3,draft:previewSnapshot});
assert.equal(staged.ok,true);assert.notEqual(staged.data.id,previewSnapshot.id);assert.equal(log.sessionWrites.length,beforeStage,'A draft is not written to the session.');
assert.deepEqual(staged.data.target.authors,['Jane Doe']);assert.equal(staged.data.quote,'Original preview context.');
const stagedResume=await message({type:'stage-draft',windowId:3,draft:{...previewSnapshot,quote:'Must not overwrite pending context.'}});
assert.deepEqual(stagedResume.data,staged.data);assert.equal(log.sessionWrites.length,beforeStage);
const explicitResume=await message({type:'capture',windowId:3});assert.deepEqual(explicitResume.data,staged.data);
const stagedAlias=await message({type:'stage-draft',windowId:3,draft:{target:{url:'https://doi.org/10.1000/staged',title:'Same DOI'}}});assert.deepEqual(stagedAlias.data,staged.data);
const otherPreview=await message({type:'stage-draft',windowId:3,draft:{target:{url:'https://other.test/new',title:'Other'}}});
// Another page while a draft is open becomes the pending action (D-20261119-12), not an error.
assert.equal(otherPreview.ok,true);assert.equal(otherPreview.data.pendingAction.previousDraftId,staged.data.id);assert.equal(otherPreview.data.pendingAction.draft.target.url,'https://other.test/new');
assert.deepEqual(await currentDraft(),staged.data);
assert.equal((await message({type:'dismiss-pending-action',windowId:3,id:otherPreview.data.pendingAction.id})).data,true);
assert.equal(log.localWrites.length,0);await message({type:'discard-draft',windowId:3,id:staged.data.id});
assert.equal((await message({type:'stage-draft',windowId:3,draft:{target:{title:'x'.repeat(512001)}}})).ok,false);

// Right-click selection is an explicit prepare action. Existing drafts must
// receive a reviewable pending action rather than silently losing the text.
const originalCapture=clone(captureResult),selectedQuote='A precise passage selected in the article.';
captureResult={mode:'selection',target:{url:selectedTab.url,title:'Original article title'},source:{url:'https://origin.test/article',title:'Earlier source',quote:'Earlier citation sentence'},quote:selectedQuote,warnings:[]};
await events.context.emit({menuItemId:'selection',selectionText:selectedQuote,frameId:7},selectedTab);
const selectionDraft=(await message({type:'get-draft',windowId:3})).data;
assert.equal(selectionDraft.quote,selectedQuote);assert.equal(selectionDraft.mode,'selection');assert.equal(log.injections.at(-1).target.frameIds[0],7);
assert.equal(sessionData['notice.3'].message,'选中的文字已放进表单，确认后保存。');assert.equal(log.localWrites.length,0);
// The panel's typed form reaches the background as an edit of the current draft.
const keptForm={draft:clone(selectionDraft),fields:{title:'My edited article title',url:selectedTab.url,doi:'',reason:'A reading reason I have not saved'},chosen:['custom-concept']};
assert.equal((await message({type:'edit-draft',windowId:3,draftId:selectionDraft.id,form:keptForm})).ok,true);
const keptDraft=await currentDraft(),savedForm=async()=>(await message({type:'get-form',windowId:3})).data;
captureResult={...captureResult,quote:'Newly selected text must be offered, not silently dropped.'};
await events.context.emit({menuItemId:'selection',selectionText:captureResult.quote,frameId:9},selectedTab);
const selectionAction=(await message({type:'get-pending-action',windowId:3})).data;
assert.equal(selectionAction.kind,'selection');assert.equal(selectionAction.sameTarget,true);assert.equal(selectionAction.previousDraftId,selectionDraft.id);assert.equal(selectionAction.draft.quote,captureResult.quote);
assert.deepEqual(await currentDraft(),keptDraft);assert.deepEqual(await savedForm(),keptForm);assert.equal(log.localWrites.length,0);
assert.equal((await message({type:'dismiss-pending-action',windowId:3,id:'old-action'})).data,false);
assert.equal((await message({type:'accept-pending-action',windowId:3,id:selectionAction.id,draftId:'wrong-draft',mode:'quote'})).ok,false);
const acceptedQuote=await message({type:'accept-pending-action',windowId:3,id:selectionAction.id,draftId:selectionDraft.id,mode:'quote'});
assert.equal(acceptedQuote.ok,true);assert.equal(acceptedQuote.data.mode,'quote');assert.equal(acceptedQuote.data.draft.id,selectionDraft.id);
assert.equal(acceptedQuote.data.draft.quote,captureResult.quote);assert.equal(acceptedQuote.data.draft.source,null,'A passage in the target paper cannot be attributed to the earlier source citation.');
assert.equal(acceptedQuote.data.draft.target.title,'My edited article title');assert.deepEqual(await savedForm(),keptForm,'Typed form fields remain under UI control.');
assert.equal((await message({type:'get-pending-action',windowId:3})).data,null);

// An incoming different article only replaces the current draft after an
// explicit acceptance with the still-current draft ID.
captureResult={mode:'selection',target:{url:'https://other.test/article',title:'Another article'},source:null,quote:'Passage from another paper.',warnings:[]};
const beforeOther=await currentDraft();
await events.context.emit({menuItemId:'selection',selectionText:captureResult.quote},selectedTab);
const otherAction=(await message({type:'get-pending-action',windowId:3})).data;
assert.equal(otherAction.sameTarget,false);assert.deepEqual(await currentDraft(),beforeOther);
assert.equal((await message({type:'accept-pending-action',windowId:3,id:otherAction.id,draftId:selectionDraft.id,mode:'quote'})).ok,false);
const replacement=await message({type:'accept-pending-action',windowId:3,id:otherAction.id,draftId:selectionDraft.id,mode:'replace'});
assert.equal(replacement.ok,true);assert.equal(replacement.data.mode,'replace');assert.equal(replacement.data.draft.target.url,captureResult.target.url);
assert.equal(replacement.data.draft.id,otherAction.draft.id);assert.equal(log.localWrites.length,0);
assert.equal((await message({type:'accept-pending-action',windowId:3,id:otherAction.id,draftId:replacement.data.draft.id,mode:'replace'})).ok,false);
captureResult={...captureResult,quote:'Keep this right-click request while I finish the previous form.'};
await events.context.emit({menuItemId:'selection',selectionText:captureResult.quote},selectedTab);
const retainedAction=(await message({type:'get-pending-action',windowId:3})).data;
await message({type:'discard-draft',windowId:3,id:replacement.data.draft.id});
assert.equal((await message({type:'accept-pending-action',windowId:3,id:retainedAction.id,draftId:null,mode:'quote'})).ok,false);
const resumedAction=await message({type:'accept-pending-action',windowId:3,id:retainedAction.id,draftId:null,mode:'replace'});
assert.equal(resumedAction.ok,true);assert.equal(resumedAction.data.draft.quote,captureResult.quote);assert.equal(log.localWrites.length,0);
await message({type:'discard-draft',windowId:3,id:resumedAction.data.draft.id});

// A manual form is a draft too, so its typed work is kept and a selection for the same page can go into it.
const manualDraft=(await message({type:'open-manual',windowId:3})).data;
assert.match(manualDraft.id,/^[\da-f-]{36}$/i);assert.equal((await message({type:'open-manual',windowId:3})).code,'DRAFT_PENDING');
const manualForm={draft:clone(manualDraft),fields:{title:'Manually entered paper',url:selectedTab.url,doi:'',reason:'Keep this manual note'},chosen:['manual-concept']};
assert.equal((await message({type:'edit-draft',windowId:3,draftId:manualDraft.id,form:manualForm})).ok,true);
captureResult={...originalCapture,mode:'selection',quote:'Selection for the manual draft.'};
await events.context.emit({menuItemId:'selection',selectionText:captureResult.quote},selectedTab);
const manualAction=await currentAction();
assert.equal(manualAction.previousDraftId,manualDraft.id);assert.equal(manualAction.sameTarget,true);assert.deepEqual(await savedForm(),manualForm);
const manualAccepted=await message({type:'accept-pending-action',windowId:3,id:manualAction.id,draftId:manualDraft.id,mode:'quote'});
assert.equal(manualAccepted.ok,true);assert.equal(manualAccepted.data.draft.id,manualDraft.id);assert.equal(manualAccepted.data.draft.target.title,'Manually entered paper');
assert.deepEqual(await savedForm(),manualForm);await message({type:'discard-draft',windowId:3,id:manualAccepted.data.draft.id});

// A native PDF selection uses the parent PDF URL even when the menu reports an
// inaccessible viewer-frame ID. No viewer scripting or durable write is needed.
allSiteAccess=true;selectedTab.url='https://source.test/selected-paper.pdf';
chrome.runtime.getContexts=async()=>[{contextType:'OFFSCREEN_DOCUMENT'}];
chrome.runtime.sendMessage=async()=>({ok:true,data:{mode:'page',target:{url:selectedTab.url,title:'Parsed native PDF'},source:null,quote:'',warnings:[],pdf:{textAvailable:true}}});
const beforePDF=log.injections.length,pdfQuote='A selected passage from the native PDF viewer.';
await events.context.emit({menuItemId:'selection',selectionText:pdfQuote,frameId:47,frameUrl:'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html'},selectedTab);
const pdfSelection=(await message({type:'get-draft',windowId:3})).data;
assert.equal(pdfSelection.quote,pdfQuote);assert.equal(pdfSelection.mode,'selection');assert.equal(pdfSelection.target.url,selectedTab.url);assert.equal(pdfSelection.target.title,'Parsed native PDF');
assert.equal(log.injections.length,beforePDF);assert.equal(log.localWrites.length,0);
await message({type:'discard-draft',windowId:3,id:pdfSelection.id});allSiteAccess=false;

// Chrome's explicit selection remains usable when metadata access is denied.
// This path preserves only already-provided text/URL/title, with no extra reads.
selectedTab.title='PDF title from browser';const fallbackQuote='Text Chrome already supplied to the context menu.';
const beforeDeniedPDF=log.injections.length;
await events.context.emit({menuItemId:'selection',selectionText:fallbackQuote,frameId:47},selectedTab);
const deniedPDF=(await message({type:'get-draft',windowId:3})).data;
assert.equal(deniedPDF.quote,fallbackQuote);assert.deepEqual(deniedPDF.target,{url:selectedTab.url,title:selectedTab.title});assert.equal(deniedPDF.source,null);
assert.deepEqual(deniedPDF.warnings,['已保留选中文字，文章信息请手动核对。']);assert.equal(log.injections.length,beforeDeniedPDF);assert.equal(log.localWrites.length,0);
await message({type:'discard-draft',windowId:3,id:deniedPDF.id});
selectedTab.url='https://source.test/article';scriptFailure=missingHost;
await events.context.emit({menuItemId:'selection',selectionText:fallbackQuote,frameId:7},selectedTab);
const deniedHTML=(await message({type:'get-draft',windowId:3})).data;
assert.equal(deniedHTML.quote,fallbackQuote);assert.equal(deniedHTML.target.url,selectedTab.url);assert.equal(deniedHTML.target.doi,undefined);assert.equal(deniedHTML.target.authors,undefined);
await message({type:'discard-draft',windowId:3,id:deniedHTML.id});
assert.equal((await message({type:'capture',windowId:3})).code,'PAGE_ACCESS_REQUIRED','Ordinary capture retains its existing permission repair behavior.');
scriptFailure=null;delete selectedTab.title;captureResult=originalCapture;

const initialWrites = log.localWrites.length;
const captured = await message({ type: 'capture', windowId: 3 });
assert.equal(captured.ok, true);
assert.deepEqual(log.injections.at(-1).target, { tabId: 12, frameIds: [0] });
assert.deepEqual(log.injections.at(-1).args, [{ mode: 'page', language: 'zh' }], 'The page reader gets the interface language for post titles.');
assert.equal(captured.data.source, null);
assert.equal(log.localWrites.length, initialWrites, 'Capturing a preview must not persist an article.');
// Formal persistence is exercised against real IndexedDB in v2-browser.mjs.
const beforeResume=log.injections.length,oldDraft=clone(captured.data);
selectedTab.url='https://source.test/article#citation';
const resumed=await message({type:'capture',windowId:3});
assert.equal(resumed.ok,true);assert.deepEqual(resumed.data,oldDraft);assert.equal(log.injections.length,beforeResume,'Resuming the same page cannot refresh or overwrite its pending draft.');
selectedTab.url='https://another.test/paper';
// The toolbar "add page" on another page with a draft open becomes the pending action (D-20261119-12).
captureResult={...originalCapture,target:{url:selectedTab.url,title:'Another paper'}};
const pendingOther=await message({type:'capture',windowId:3});captureResult=originalCapture;
assert.equal(pendingOther.ok,true);assert.equal(pendingOther.data.pendingAction.previousDraftId,oldDraft.id);assert.equal(pendingOther.data.pendingAction.kind,'page');
assert.equal(log.injections.length,beforeResume+2,'The other page is read once (capture files, then the read), to show it in the pending action.');assert.equal(log.localWrites.length,initialWrites);
assert.deepEqual((await message({type:'get-draft',windowId:3})).data,oldDraft);
await message({type:'dismiss-pending-action',windowId:3,id:pendingOther.data.pendingAction.id});
selectedTab.url='https://source.test/article';
await message({ type: 'discard-draft', windowId: 3, id: 'wrong-id' });
assert.equal((await message({ type: 'get-draft', windowId: 3 })).data.id, captured.data.id);
await message({ type: 'discard-draft', windowId: 3, id: captured.data.id });
assert.equal((await message({ type: 'get-draft', windowId: 3 })).data, null);

const opened = await message({ type: 'open-url', url: 'https://source.test/article#reference', quote: 'retrieval-augmented, exact text' });
assert.equal(opened.ok, true);
assert.equal(log.openedTabs.at(-1).url, 'https://source.test/article#:~:text=retrieval%2Daugmented%2C%20exact%20text');
assert.equal((await message({ type: 'open-url', url: 'https://source.test/article', quote: 'x'.repeat(499) + '📚 trailing text' })).ok, true, 'Quote truncation cannot split an emoji and prevent opening the article.');
assert.equal((await message({ type: 'open-url', url: 'javascript:alert(1)' })).ok, false);
assert.equal(events.message.listeners[0]({ type: 'library' }, { id: 'another-extension' }, () => { throw new Error('Foreign sender received a response.'); }), false);
// A page or unregistered web-accessible iframe cannot read or mutate the library.
const beforeRejected=clone(localData),webSender={id:chrome.runtime.id,url:'https://source.test/article',frameId:0,tab:clone(selectedTab)};
assert.equal((await message({type:'library'},webSender)).ok,false);
assert.equal((await message({type:'create-project',input:{name:'Forbidden'}},webSender)).ok,false);
const fakeFrame={...webSender,frameId:8,documentId:'unregistered-document',url:chrome.runtime.getURL('index.html?embedded=1&token='+crypto.randomUUID())};
assert.equal((await message({type:'launcher-auth',token:new URL(fakeFrame.url).searchParams.get('token')},fakeFrame)).ok,false);
assert.equal((await message({type:'library'},fakeFrame)).ok,false);
assert.equal((await message({type:'get-draft',windowId:999},fakeFrame)).error,'Unauthorized embedded panel.');
assert.deepEqual(localData,beforeRejected);

// Reference navigation must not turn a later selection in the same tab into
// a citation from an article that the user has already left or reloaded.
const beforeReferences=clone(localData),referenceMessages=[];
chrome.tabs.get=async id=>{if(id!==selectedTab.id)throw new Error('Missing tab');return clone(selectedTab);};
chrome.tabs.sendMessage=async(tabId,value)=>{referenceMessages.push({tabId,value:clone(value)});return true;};
const baseScript=chrome.scripting.executeScript;
let referenceDocumentURL='https://source.test/article';
chrome.scripting.executeScript=async value=>value.target.documentIds?[{result:referenceDocumentURL}]:baseScript(value);
const bibliography='Smith, J. (2020). Cognitive load and exploratory search. Journal of Search, 2, 10–20. https://doi.org/10.1234/reference-test';
assert.equal(parseReferenceText(bibliography).isReference,true,'The stale-state regression must use a genuinely parseable bibliography entry.');
const referenceState={id:'reference-search-old',windowId:3,status:'viewing',sourceTabId:12,sourceURL:'https://source.test/article',sourceTitle:'Original source',frameURL:'https://source.test/article',documentId:'source-document-old',mode:'dom',query:'Smith (2020)',candidates:[{id:'reference-one',text:bibliography,title:'Cognitive load and exploratory search',doi:'10.1234/reference-test',authors:['Smith, J.'],year:'2020',pageNumber:4}]};
sessionData['referenceNav.3']=clone(referenceState);
selectedTab.url='https://unrelated.test/new-article';
captureResult={mode:'selection',target:{url:selectedTab.url,title:'The article currently open'},source:null,quote:bibliography,warnings:[]};
await events.context.emit({menuItemId:'selection',selectionText:bibliography,frameId:0},clone(selectedTab));
let referenceSelection=(await message({type:'get-draft',windowId:3})).data;
assert.equal(referenceSelection.mode,'selection');assert.equal(referenceSelection.target.url,selectedTab.url);assert.equal(referenceSelection.quote,bibliography);assert.equal(referenceSelection.source,null);
await message({type:'discard-draft',windowId:3,id:referenceSelection.id});
selectedTab.url=referenceState.sourceURL;referenceDocumentURL='https://source.test/reloaded-frame';
captureResult={...captureResult,target:{url:selectedTab.url,title:'Reloaded article'}};
await events.context.emit({menuItemId:'selection',selectionText:bibliography,frameId:0},clone(selectedTab));
referenceSelection=(await message({type:'get-draft',windowId:3})).data;
assert.equal(referenceSelection.mode,'selection');assert.equal(referenceSelection.source,null,'A stale frame document cannot supply an earlier source quote.');
await message({type:'discard-draft',windowId:3,id:referenceSelection.id});

// A prepare request can wait behind capture. Validate its search again inside
// that queue, rather than writing an old reference after a newer search starts.
referenceDocumentURL=referenceState.sourceURL;sessionData['referenceNav.3']=clone(referenceState);
captureResult={mode:'page',target:{url:selectedTab.url,title:'Current source paper'},source:null,quote:'',warnings:[]};
let releaseReferenceCapture;scriptHold=new Promise(resolve=>{releaseReferenceCapture=resolve;});
const queuedCapture=message({type:'capture',windowId:3});await drain();
const queuedReference=message({type:'reference-prepare',windowId:3,searchId:referenceState.id,candidateId:'reference-one'});await drain();
sessionData['referenceNav.3']={...clone(referenceState),id:'reference-search-new'};
releaseReferenceCapture();scriptHold=null;
const [captureAfterWait,staleReference]=await Promise.all([queuedCapture,queuedReference]);
assert.equal(captureAfterWait.ok,true);assert.equal(staleReference.ok,false);assert.match(staleReference.error,/expired|失效/);
assert.equal((await currentDraft()).id,captureAfterWait.data.id);assert.equal(await currentAction(),null);
await message({type:'discard-draft',windowId:3,id:captureAfterWait.data.id});

// The same freshness check is needed after asynchronous document validation,
// because a new search does not share the draft-capture queue.
sessionData['referenceNav.3']=clone(referenceState);
const ordinaryTabGet=chrome.tabs.get;let releaseReferenceSource;
const referenceSourceWait=new Promise(resolve=>{releaseReferenceSource=resolve;});
chrome.tabs.get=async id=>{await referenceSourceWait;return ordinaryTabGet(id);};
const sourceWaitingPrepare=message({type:'reference-prepare',windowId:3,searchId:referenceState.id,candidateId:'reference-one'});await drain();
sessionData['referenceNav.3']={...clone(referenceState),id:'reference-search-replaced-during-source-check'};
releaseReferenceSource();chrome.tabs.get=ordinaryTabGet;
const sourceCheckedPrepare=await sourceWaitingPrepare;
assert.equal(sourceCheckedPrepare.ok,false,'A search replaced during source validation must not stage its old candidate.');
assert.equal(await currentDraft(),null);assert.equal(await currentAction(),null);

// Ending a search must also reset the already-mounted floating Return button.
sessionData['referenceNav.3']=clone(referenceState);
const endedReference=await message({type:'reference-dismiss',windowId:3});
assert.equal(endedReference.ok,true);assert.equal(sessionData['referenceNav.3'],undefined);
assert.deepEqual(referenceMessages.at(-1),{tabId:12,value:{type:'reference-tools-state',state:{language:'zh',busy:false,canReturn:false}}});
assert.deepEqual(localData,beforeReferences,'Reference preparation, rejection and dismissal never save library data.');
// C-05: with site access granted, reference tools go into the tab the reader is on, never into background tabs.
allSiteAccess=true;
const referenceInjections=()=>log.injections.filter(value=>value.func?.name==='installReferenceTools').map(value=>value.target.tabId);
const beforeTabs=referenceInjections().length;
await events.tabUpdated.emit(41,{status:'complete'},{id:41,windowId:3,active:false,status:'complete',url:'https://background.test/page'});await drain();
assert.deepEqual(referenceInjections().slice(beforeTabs),[],'A background tab that finishes loading gets no Faino page code.');
await events.tabUpdated.emit(42,{status:'complete'},{id:42,windowId:3,active:true,status:'complete',url:'https://reading.test/page'});await drain();
assert.deepEqual(referenceInjections().slice(beforeTabs),[42],'The tab the reader is on gets the reference tools.');
allSiteAccess=false;

// FAI-63: the toolbar draft and its typed form are kept in the Draft module (IndexedDB), and saved through commit.
captureResult=clone(originalCapture);
const toolbarDraft=(await message({type:'capture',windowId:3})).data;
const typed={draft:clone(toolbarDraft),fields:{title:'Typed title',url:toolbarDraft.target.url,doi:''},chosen:[]};
assert.equal((await message({type:'edit-draft',windowId:3,draftId:toolbarDraft.id,form:typed})).ok,true);
assert.equal(sessionData['form.3'],undefined,'A draft form is no longer kept in chrome.storage.session.');
assert.deepEqual((await message({type:'get-form',windowId:3})).data,typed);
assert.equal((await message({type:'edit-draft',windowId:3,draftId:'not-the-draft',form:typed})).code,'STALE_DRAFT');
const staleSave=await message({type:'save-entry',windowId:3,draftId:crypto.randomUUID(),requestId:crypto.randomUUID(),input:{}});
assert.equal(staleSave.ok,false);assert.equal(staleSave.error,'这条预览已在其他窗口保存或取消，请关闭后重新添加。');
assert.equal((await message({type:'get-draft',windowId:3})).data.id,toolbarDraft.id,'A refused save leaves the draft.');
await message({type:'discard-draft',windowId:3,id:toolbarDraft.id});
assert.equal((await message({type:'get-form',windowId:3})).data,null);
// An update reloads the extension. The draft and its form are in IndexedDB and stay.
const beforeUpdate=(await message({type:'open-manual',windowId:4})).data;
await message({type:'edit-draft',windowId:4,draftId:beforeUpdate.id,form:{draft:clone(beforeUpdate),fields:{title:'Typed before the update',url:'',doi:''},chosen:[]}});
await events.updateAvailable.emit();await drain();
assert.equal(log.reloads,1);
assert.equal((await message({type:'get-form',windowId:4})).data.fields.title,'Typed before the update');assert.equal((await currentDraft(4)).id,beforeUpdate.id);
assert.equal(Object.keys(sessionData).some(key=>/^(?:draft|form|pendingAction)\./.test(key)),false,'No draft, form or pending action is kept in the session.');

// FAI-64: after a browser restart a draft goes back to the one window that shows its page and has no draft;
// otherwise it waits as a recoverable draft that a window can claim or discard.
captureResult=clone(originalCapture);
const beforeRestart=(await message({type:'capture',windowId:3})).data;
chrome.windows={getAll:async()=>[{id:21,tabs:[{url:'https://source.test/article#citation'}]},{id:22,tabs:[{url:'https://elsewhere.test/'}]}]};
await events.startup.emit();await drain();
assert.equal((await currentDraft(21)).id,beforeRestart.id,'Reattached to the only window that shows the page.');assert.equal((await currentDraft(21)).windowId,21);
assert.equal(await currentDraft(3),null);assert.equal(await currentDraft(4),null);
const recoverable=(await message({type:'get-recoverable'})).data;
assert.deepEqual(recoverable.map(item=>item.id),[beforeUpdate.id],'The manual form has no page open anywhere: it waits to be claimed.');
assert.equal((await message({type:'claim-draft',windowId:21,draftId:beforeUpdate.id})).code,'DRAFT_PENDING','A window with a draft cannot claim another.');
const claimed=await message({type:'claim-draft',windowId:22,draftId:beforeUpdate.id});
assert.equal(claimed.ok,true);assert.equal(claimed.data.id,beforeUpdate.id);assert.equal((await message({type:'get-form',windowId:22})).data.fields.title,'Typed before the update');
assert.deepEqual((await message({type:'get-recoverable'})).data,[]);
await message({type:'discard-draft',windowId:22,id:beforeUpdate.id});

// FAI-64: clearing the library deletes the drafts and tells the window why.
const lib=(await message({type:'library-v2'})).data;
const cleared=await message({type:'clear-library',context:{generation:lib.generation,baseRevision:lib.revision}});
assert.equal(cleared.ok,true,cleared.error);
assert.equal(await currentDraft(21),null);
assert.equal(sessionData['notice.21'].message,'资料库已清空，未保存的草稿也一并删除。');

console.log('Background capture/auth/reference regressions passed. Durable saves, recovery and atomicity run in v2-browser.mjs and v2-commit.test.mjs.');
