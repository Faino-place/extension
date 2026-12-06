import {t, getLanguage, initLanguage, setLanguage, errorMessage, LANGUAGE_KEY} from './lib/i18n.js';
import {createCapture,captureFailure,referenceCapture} from './lib/capture.js';
import {normalizeDOI} from './lib/paper-identity.js';
import {createBackend} from './lib/v2/backend.js';
import {projectLibrary} from './lib/v2/projection.js';
import {createContinuationController} from './lib/v2/continuation.js';
import {createProcessingJobs} from './lib/v2/jobs.js';
import {createFollowController,documentIdentity} from './lib/follow.js';
import {createLauncherController} from './lib/launcher.js';
import {createOffscreenDocument} from './lib/offscreen-document.js';
import {createDOIService} from './lib/doi-service.js';
import {createReferenceNavigation} from './lib/reference-navigation.js';
import {createReferencePDFReader} from './lib/reference-pdf.js';
import {parseReferenceText} from './lib/pdf-references.js';
import {installReferenceTools} from './lib/reference-tools.js';
import {recogniseCitation} from './lib/citation-recognise.js';
import {createDrafts} from './lib/draft/drafts.js';
import {createIndexedDBDraftStore} from './lib/draft/indexeddb-store.js';
import {createPanelHub} from './lib/panel-state.js';

const languageReady=initLanguage();
// The one offscreen document (PDF reading, local OCR) and the Capture module that reads tabs. The page names a post's
// author in the interface language ("Post by …" / "… 的帖子").
const offscreen=createOffscreenDocument(chrome);
const capture=createCapture(chrome,{offscreen,language:getLanguage});
const doiService=createDOIService(chrome,{readDraft:windowId=>currentDraft(windowId).then(draft=>draft?.capture||null)});
const following=createFollowController(chrome,null,{captureTabContext:capture});
const launcher=createLauncherController(chrome,{languageReady,onEarlyReady:tab=>installReferenceForTab(tab).catch(()=>{}),onCloseWindow:windowId=>{doiService.cancel(windowId);return following.closeWindow(windowId);}});
const references=createReferenceNavigation(chrome,{readReferencePages:createReferencePDFReader(chrome,offscreen),captureTabContext:capture,onChange:syncReferenceTools});
// Selected text as the reference matcher reads it: "[1," becomes "[1]", "(Smith et al., 2020)" becomes "Smith et al., 2020".
const citationQuery=text=>recogniseCitation({text})?.query||text;
async function startReferences(input,sender){
  const state=await references.start(input,sender);
  return state.status==='candidates'&&state.candidates.length===1?references.jump({windowId:state.windowId,candidateId:state.candidates[0].id}):state;
}

const pageSelections=new Map();
async function relayPageSelection(message,sender){
  const tab=sender.tab;
  if(!Number.isInteger(tab?.id)||!Number.isInteger(sender.frameId)||!sender.documentId||!/^https?:\/\//i.test(sender.url||''))throw new Error('Invalid selection source.');
  const active=(await chrome.tabs.query({active:true,windowId:tab.windowId}))[0];
  if(active?.id!==tab.id||!await chrome.permissions.contains({origins:[`${new URL(sender.url).origin}/*`]}))throw new Error('The active page changed or site access was removed.');
  const value=typeof message.selectionText==='string'?message.selectionText.trim().slice(0,2000):'';
  const key=`${tab.id}:${sender.frameId}`;
  const strings=(list,length)=>Array.isArray(list)?list.filter(item=>typeof item==='string').slice(0,8).map(item=>item.slice(0,length)):[];
  const citation=value?recogniseCitation({text:value,links:strings(message.links,200),before:typeof message.before==='string'?message.before.slice(-80):'',after:typeof message.after==='string'?message.after.slice(0,80):''}):null;
  const selection=value?{text:value,citation,frameId:sender.frameId,frameUrl:sender.url,documentId:sender.documentId}:null;
  if(selection)pageSelections.set(key,selection);else pageSelections.delete(key);
  await chrome.tabs.sendMessage(tab.id,{type:'selection-state',selection,sourceFrameId:sender.frameId},{frameId:0});
  return true;
}
async function validatePageSelection(message,sender){
  const frameId=message.selectionFrameId;
  let saved=pageSelections.get(`${sender.tab?.id}:${frameId}`);
  const text=message.selectionText??message.query;
  if(!saved&&sender.frameId===0&&typeof text==='string'&&text&&message.selectionDocumentId){
    // The service worker may have restarted since the selection was reported; confirm it against the live document.
    const live=await chrome.scripting.executeScript({target:{tabId:sender.tab.id,documentIds:[message.selectionDocumentId]},func:()=>({url:location.href,text:String(getSelection()||'').trim().slice(0,2000).replace(/[\uD800-\uDBFF]$/,'')})}).catch(()=>[]);
    if(live[0]?.frameId===frameId&&live[0].result?.text===text)saved={text,frameId,frameUrl:live[0].result.url,documentId:message.selectionDocumentId};
  }
  if(sender.frameId!==0||!saved||saved.text!==text||saved.documentId!==message.selectionDocumentId)throw new Error('Select the text again before continuing.');
  if(!await chrome.permissions.contains({origins:[`${new URL(saved.frameUrl).origin}/*`]}))throw new Error('Allow access to this site first.');
  // The document id is the identity; the URL may differ after an in-page jump (#anchor) or history.pushState.
  const current=await chrome.scripting.executeScript({target:{tabId:sender.tab.id,documentIds:[saved.documentId]},func:()=>location.href}).catch(()=>[]);
  if(typeof current[0]?.result!=='string'||current[0].frameId!==frameId||new URL(current[0].result).origin!==new URL(saved.frameUrl).origin)throw new Error('The selected document changed. Select the text again.');
  return {...saved,frameUrl:current[0].result};
}
// Reference tools go only into the tab the reader is on (C-05): a site-access or screen-reading grant
// must not put Faino code into every loaded background tab.
async function installReferenceForTab(tab){
  if(!tab?.id||!tab.active||!/^https?:\/\//i.test(tab.url||''))return;
  if(!await chrome.permissions.contains({origins:[`${new URL(tab.url).origin}/*`]}).catch(()=>false))return;
  await languageReady;
  await launcher.refreshActive();
  const visibility=await launcher.status(tab.windowId);
  const disabled=!visibility.enabled||visibility.hiddenForVisit||visibility.disabledDomains.includes(new URL(tab.url).hostname);
  const state=await references.get(tab.windowId),related=state&&(state.sourceTabId===tab.id||state.referenceTabId===tab.id);
  await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:installReferenceTools,args:[{disabled}]}).catch(()=>[]);
  await chrome.tabs.sendMessage(tab.id,{type:'reference-tools-state',state:{language:getLanguage(),canReturn:Boolean(related&&(state.status==='viewing'||state.returnPending)),busy:Boolean(related&&state.status==='searching')}},{frameId:0}).catch(()=>{});
}
async function syncReferenceTools(windowId,state){
  for(const tab of await chrome.tabs.query({windowId})){
    const related=state&&(state.sourceTabId===tab.id||state.referenceTabId===tab.id);
    await chrome.tabs.sendMessage(tab.id,{type:'reference-tools-state',state:{language:getLanguage(),busy:Boolean(related&&state.status==='searching'),canReturn:Boolean(related&&(state.status==='viewing'||state.returnPending))}}).catch(()=>{});
  }
}
chrome.tabs.onUpdated?.addListener((tabId,change,tab)=>{if(change.status==='loading'||change.url){for(const key of pageSelections.keys())if(key.startsWith(`${tabId}:`))pageSelections.delete(key);}if(change.status==='complete'){installReferenceForTab(tab).catch(()=>{});setTimeout(()=>chrome.tabs.get(tabId).then(installReferenceForTab).catch(()=>{}),1800);}});
chrome.tabs.onActivated?.addListener(({tabId})=>chrome.tabs.get(tabId).then(installReferenceForTab).catch(()=>{}));
chrome.permissions.onAdded?.addListener(()=>{panels.publish('*');chrome.tabs.query({active:true}).then(tabs=>Promise.allSettled(tabs.map(installReferenceForTab))).catch(()=>{});});
chrome.permissions.onRemoved?.addListener(()=>{panels.publish('*');pageSelections.clear();chrome.tabs.query({}).then(tabs=>Promise.allSettled(tabs.map(tab=>chrome.tabs.sendMessage(tab.id,{type:'selection-observers-remove'})))).catch(()=>{});});
chrome.tabs.onRemoved?.addListener(tabId=>{for(const key of pageSelections.keys())if(key.startsWith(`${tabId}:`))pageSelections.delete(key);});
languageReady.then(()=>chrome.tabs.query({active:true})).then(tabs=>Promise.allSettled(tabs.map(installReferenceForTab))).catch(()=>{});
chrome.storage.onChanged.addListener((changes,area)=>{
  if((area==='local'&&changes['readingTrail.launcher'])||(area==='session'&&changes['launcher.hiddenVisits'])){
    pageSelections.clear();chrome.tabs.query({active:true}).then(tabs=>Promise.allSettled(tabs.map(installReferenceForTab))).catch(()=>{});
  }
});

let backendInstance,continuationInstance,processingInstance;
// Restore, clear and purge hand the draft rules to the Draft module. The backend does not wait for it (a draft commit
// can be waiting for the backend); the message handlers below wait for draftInvalidation instead.
let draftInvalidation=null;
const backend=()=>backendInstance||(backendInstance=createBackend(chrome,{invalidateDrafts:event=>{draftInvalidation=drafts.invalidate(event).catch(()=>({windowIds:[]}));}}));
const continuation=()=>continuationInstance||(continuationInstance=createContinuationController(chrome,{readLibrary:()=>backend().read(),resumeEntry:({entryId,generation,expectedRevision,operationId})=>backend().execute('resume-entry',{entryId},{generation,expectedRevision,operationId})}));
const processing=()=>processingInstance||(processingInstance=createProcessingJobs(chrome,{readLibrary:()=>backend().read(),
  // The text goes to the panel for review; the screenshot crop stays here until a confirmed save takes it.
  onResult:({job,candidate})=>chrome.runtime.sendMessage({type:'ocr-result',windowId:job.windowId,jobId:job.id,draftId:job.draftId,text:candidate.text,lines:candidate.lines}).catch(()=>{}),
  readDraft:async windowId=>{const draft=await currentDraft(windowId);return draft?{draft:draft.capture,form:draft.form}:null;}}));
// Drafts live in their own IndexedDB database (wend-drafts), so a reload or update of the extension keeps them.
// The Draft module is their only owner and the background its only caller. Panels get the change in their snapshot.
const drafts=createDrafts({store:createIndexedDBDraftStore(),clock:{now:()=>Date.now(),id:()=>crypto.randomUUID()},library:{hasReceipt:async requestId=>{await backend().read();return Boolean(await backend().store.getReceipt(requestId));}},sameTarget:(a,b)=>sameDraftTarget(a,b)});
const captures=new Map();
drafts.subscribe('*',async({windowId,draft})=>{
  // A DOI lookup belongs to one capture. Form edits do not change the capture and keep the lookup.
  const encoded=JSON.stringify(draft?.capture||null);
  if(captures.get(windowId)!==encoded){captures.set(windowId,encoded);doiService.cancel(windowId);}
  panels.publish(windowId);
});
drafts.subscribe('recoverable',async()=>{panels.publish('*');});
const currentDraft=async windowId=>(await drafts.snapshot(windowId)).draft;
// The panel's one channel (D-20261119-74, panel-state.js): the complete snapshot of its window, pushed again whenever
// a part changes. The panel never reads these session keys itself; library data stays out, only its version goes in.
const draftView=({draft,pending})=>({draft:draft?.capture||null,stale:Boolean(draft?.stale),pending:pendingView(pending)||null});
const recoverableView=draft=>({id:draft.id,title:draft.effective.title||'',url:draft.effective.url||'',editedAt:draft.editedAt});
async function panelSnapshot(windowId){
  const keys=[`notice.${windowId}`,`error.${windowId}`,`project.${windowId}`,`wend.work.${windowId}`,'wend.activeScope'];
  const [draft,recoverable,preview,follow,reference,session]=await Promise.all([drafts.snapshot(windowId),drafts.recoverable(),following.getPreview(windowId),following.status(),references.get(windowId),chrome.storage.session.get(keys)]);
  let scope=session['wend.activeScope'];if(!scope){const lib=await backend().read();scope={generation:lib.generation,baseRevision:lib.revision};}
  // The work state is read as stored: asking the continuation controller would write it again and loop.
  const work=session[`wend.work.${windowId}`];
  return {draft:draftView(draft),recoverable:recoverable.map(recoverableView),preview,follow,reference,work:{continuationEntryId:work?.generation===scope.generation&&work.continuationEntryId||null},projectId:session[`project.${windowId}`]||'',notice:session[`notice.${windowId}`]||null,error:session[`error.${windowId}`]||null,library:{generation:scope.generation,revision:scope.baseRevision}};
}
const panels=createPanelHub(chrome.runtime,{read:panelSnapshot});
const panelKey=/^(?:preview|referenceNav|notice|error|project|wend\.work)\.(\d+)$/;
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes['readingTrail.followEnabled'])panels.publish('*');
  if(area!=='session')return;
  for(const key of Object.keys(changes)){const match=key.match(panelKey);if(match)panels.publish(Number(match[1]));else if(key==='wend.activeScope'||key==='follow.enabled')panels.publish('*');}
});
// After a browser restart the window ids are new: a draft goes back to the one window that shows its page,
// or waits in the panel as a recoverable draft. Tab addresses are only known for sites Faino may read.
chrome.runtime.onStartup?.addListener(()=>chrome.windows.getAll({populate:true}).then(list=>drafts.recover(list.map(win=>({windowId:win.id,urls:(win.tabs||[]).map(tab=>tab.url||tab.pendingUrl).filter(Boolean)})))).catch(()=>{}));
// The user is told why a clear or purge removed the draft in their window.
async function afterDraftInvalidation(message){
  const result=await draftInvalidation;draftInvalidation=null;
  for(const windowId of result?.windowIds||[])await chrome.storage.session.set({[`notice.${windowId}`]:{message:t(message),at:Date.now()}});
}
const commandContext=message=>({...message.context,...message.blobs?{blobs:message.blobs}:{},operationId:message.operationId||message.requestId||crypto.randomUUID()});
async function draftScope(windowId){
  let scope=(await chrome.storage.session.get('wend.activeScope'))['wend.activeScope'];
  if(!scope){const lib=await backend().read();scope={generation:lib.generation,baseRevision:lib.revision};}
  const values=await chrome.storage.session.get([`wend.work.${windowId}`,`project.${windowId}`]),work=values[`wend.work.${windowId}`];
  const valid=work?.generation===scope.generation;
  return {writeContext:{...scope},projectId:valid?work.projectId||values[`project.${windowId}`]||'':values[`project.${windowId}`]||'',parentId:valid?work.continuationEntryId||null:null,parentFrom:'continuation'};
}
let writes=Promise.resolve();
const serialize=fn=>{const next=writes.then(fn);writes=next.catch(()=>{});return next;};
const library=()=>backend().view();

const refreshActionTitle=()=>chrome.action.setTitle({title:t('打开 Research Trail · 手动添加阅读记录')});
languageReady.then(refreshActionTitle).catch(()=>{});
async function refreshContextMenus(){
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({id:'citation',title:t('将这条引用加入 Research Trail…'),contexts:['link'],documentUrlPatterns:['http://*/*','https://*/*']});
  chrome.contextMenus.create({id:'selection',title:t('将选中文字加入 Research Trail…'),contexts:['selection'],documentUrlPatterns:['http://*/*','https://*/*']});
  chrome.contextMenus.create({id:'reference-find',title:t('查看这条引用的参考文献'),contexts:['selection'],documentUrlPatterns:['http://*/*','https://*/*']});
  chrome.contextMenus.create({id:'page',title:t('将当前文章加入 Research Trail…'),contexts:['page'],documentUrlPatterns:['http://*/*','https://*/*']});
  chrome.contextMenus.create({id:'image',title:t('把这张图片记到 Faino…'),contexts:['image'],documentUrlPatterns:['http://*/*','https://*/*']});
}
chrome.runtime.onInstalled.addListener(async details=>{
  // A fresh install opens the short welcome tour; updates do not.
  if(details?.reason==='install')chrome.tabs.create({url:chrome.runtime.getURL('welcome.html')}).catch(()=>{});
  await languageReady;
  await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  await refreshContextMenus();
});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local'||!changes[LANGUAGE_KEY])return;
  const value=changes[LANGUAGE_KEY].newValue;
  const update=value==='en'||value==='zh'?setLanguage(value,{persist:false}):initLanguage();
  update.then(async()=>{await refreshActionTitle();await refreshContextMenus();for(const tab of await chrome.tabs.query({active:true}))await installReferenceForTab(tab);}).catch(()=>{});
});

// Opening the UI does not save; optional reading previews are separately enabled.
chrome.action.onClicked.addListener(tab=>{
  launcher.openFromAction(tab).catch(()=>{});
  installReferenceForTab(tab).catch(()=>{});
});
// A store update is applied when Chrome has it ready. Drafts, their forms and reading data live in IndexedDB and
// survive the reload.
chrome.runtime.onUpdateAvailable?.addListener(()=>chrome.runtime.reload());
chrome.contextMenus.onClicked.addListener((info,tab)=>{
  if(!tab?.id)return;
  launcher.openFromAction(tab).catch(()=>{});
  const contextTab={...tab,...(!tab.url&&/^https?:\/\//i.test(info.pageUrl||'')?{url:info.pageUrl}:{})};
  if(info.menuItemId==='reference-find')return startReferences({windowId:tab.windowId,tabId:tab.id,query:citationQuery(info.selectionText),frameId:info.frameId,frameUrl:info.frameUrl}).catch(error=>chrome.storage.session.set({[`error.${tab.windowId}`]:failureNotice(error)}));
  // A right-clicked image: the page is captured with that image as the region to read with local OCR.
  return captureFromMenu(contextTab,info.menuItemId,{mode:info.menuItemId==='image'?'page':info.menuItemId,linkUrl:info.linkUrl,selectionText:info.selectionText,...(info.menuItemId==='image'&&info.srcUrl?{srcUrl:info.srcUrl}:{})},info.frameId).then(async result=>{
    if(info.menuItemId==='selection'&&!result?.pendingAction)await chrome.storage.session.set({[`notice.${tab.windowId}`]:{message:t('选中文字已放入表单，确认添加后保存。'),at:Date.now()}});
  }).catch(async error=>{
    await chrome.storage.session.set({[`error.${tab.windowId}`]:failureNotice(error)});
  });
});

// Local OCR of what is on screen: a screenshot of the visible tab, cropped to the region the page reported (in CSS
// pixels), read in the offscreen page. Runs as a processing job tied to the open draft and the page it came from.
async function readScreen({windowId,draftId,region}){
  if(!Number.isInteger(windowId))throw new Error('Invalid window.');
  const [tab]=await chrome.tabs.query({active:true,windowId});
  if(!tab?.id||!/^https?:/i.test(tab.url||''))throw captureFailure('SCREEN_UNSUPPORTED');
  let shot;
  // Without the screen-reading grant (or a fresh activeTab), Chrome refuses the screenshot.
  try{shot=await chrome.tabs.captureVisibleTab(windowId,{format:'png'});}
  catch(error){if(!await chrome.permissions.contains({origins:['<all_urls>']}).catch(()=>false))throw captureFailure('SCREEN_ACCESS_REQUIRED');throw error;}
  const capturedAt=new Date().toISOString();
  const job=await processing().start({kind:'image_ocr',windowId,tabId:tab.id,sourceUrl:tab.url,draftId,run:async({signal})=>{
    const size=await createImageBitmap(await (await fetch(shot)).blob());
    const scale=region?.viewport?.width?size.width/region.viewport.width:1;
    const crop=region&&region.width>0&&region.height>0?{x:Math.round(region.x*scale),y:Math.round(region.y*scale),width:Math.round(region.width*scale),height:Math.round(region.height*scale)}:null;
    let data;
    try{data=await offscreen.request({target:'ocr-offscreen',type:'ocr-recognise',image:shot,crop,windowId});}
    catch(error){if(signal.aborted)throw Object.assign(new Error('Cancelled.'),{code:'CANCELLED'});throw error;}
    if(signal.aborted)throw Object.assign(new Error('Cancelled.'),{code:'CANCELLED'});
    const image=await (await fetch(data.png)).blob();
    return {text:data.text,lines:data.lines,image,modelId:data.modelId,processedAt:new Date().toISOString(),screenshot:{width:size.width,height:size.height,devicePixelRatio:scale||1,url:tab.url,capturedAt},selection:{x:data.crop.x,y:data.crop.y,width:data.crop.width,height:data.crop.height}};
  }});
  return {job,capturedAt};
}
/** OCR evidence and the retained crop for a confirmed save; only when the quote is text the OCR produced. */
async function ocrEvidence(message){
  if(!message.ocrJobId||!Number.isInteger(message.windowId))return null;
  const candidate=await processing().takeCandidate({windowId:message.windowId,jobId:message.ocrJobId,forSave:true});
  // The crop is kept only as evidence for a quote the OCR actually produced; otherwise nothing is attached.
  const quote=message.input?.quote;
  if(!candidate?.image||typeof quote!=='string'||!quote.trim()||!String(candidate.text||'').includes(quote))return null;
  const bytes=await candidate.image.arrayBuffer(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join(''),blobId=crypto.randomUUID();
  return {blob:{id:blobId,blob:new Blob([bytes],{type:'image/png'})},media:{kind:'ocr',modelId:candidate.modelId,text:candidate.text,lines:candidate.lines,processedAt:candidate.processedAt,image:{blobId,hash,width:candidate.selection.width,height:candidate.selection.height,byteSize:bytes.byteLength},screenshot:{width:candidate.screenshot.width,height:candidate.screenshot.height,devicePixelRatio:candidate.screenshot.devicePixelRatio,url:candidate.screenshot.url},selection:candidate.selection,observedAt:candidate.screenshot.capturedAt}};
}
// The text for an error: by its code when the code has one (i18n.js), otherwise its own message.
function readable(error){
  if(error?.name==='QuotaExceededError')return errorMessage('STORAGE_FULL');
  return errorMessage(error?.code)||t(error?.message||String(error));
}
const failureNotice=error=>({message:readable(error),...typeof error?.code==='string'?{code:error.code}:{},at:Date.now()});
function sameDraftTarget(a,b){
  const doi=value=>{try{return normalizeDOI(value?.doi||value?.url);}catch{return '';}};
  const firstDOI=doi(a),secondDOI=doi(b);
  if(firstDOI&&secondDOI)return firstDOI===secondDOI;
  const first=documentIdentity(a?.url);return Boolean(first&&first===documentIdentity(b?.url));
}
function pendingDraftError(existing){
  const error=new Error(t('还有一条待确认的添加。请先保存或取消，再添加下一条。'));
  error.code='DRAFT_PENDING';error.details={draft:existing};return error;
}
function staleAction(){return new Error(t('这条右键操作已失效，请重新选择文字或引用。'));}
function changedDraft(){return new Error(t('当前草稿已变化，请重新选择如何使用这条内容。'));}
// Every capture entry point calls drafts.propose and answers with the draft, or with the window's one pending action
// when a draft is already open (the Draft module decides; the panel offers the choice).
const pendingView=pending=>pending&&{id:pending.id,kind:pending.kind,draft:pending.capture,previousDraftId:pending.previousDraftId,sameTarget:pending.sameTarget};
const proposed=({status,snapshot})=>status==='pending'?{pendingAction:pendingView(snapshot.pending)}:snapshot.draft.capture;
async function acceptPendingAction(message){
  if(!Number.isInteger(message.windowId)||!['quote','replace','keyword'].includes(message.mode))throw staleAction();
  try{
    const {draft}=await drafts.accept(message.windowId,{pendingId:message.id,draftId:message.draftId||null,mode:message.mode});
    return {mode:message.mode,draft:{...draft.capture,target:draft.effective}};
  }catch(error){
    if(['STALE_ACTION','ILLEGAL_TRANSITION'].includes(error.code))throw staleAction();
    if(error.code==='DRAFT_CHANGED')throw changedDraft();
    throw error;
  }
}
function stageDraft(windowId,value){
  if(!Number.isInteger(windowId)||!value||typeof value!=='object'||Array.isArray(value)||!value.target||typeof value.target!=='object'||Array.isArray(value.target))throw new Error('Invalid draft preview.');
  const encoded=JSON.stringify(value);if(encoded.length>512000)throw new Error('Draft preview is too large.');
  const snapshot=JSON.parse(encoded),target={};
  for(const key of ['url','title','doi','authors','year','citationLabel','keywords','abstract','excerpt','context'])if(Object.hasOwn(snapshot.target,key))target[key]=snapshot.target[key];
  // Whether the page is a paper decides if the form offers paper details.
  if(snapshot.target.scholarly===true)target.scholarly=true;
  return drafts.propose(windowId,{kind:'page',targetUrl:typeof target.url==='string'?target.url:'',read:async()=>{
    const scope=await draftScope(windowId),preview=(await chrome.storage.session.get(`preview.${windowId}`))[`preview.${windowId}`];
    const observed=preview?.id===snapshot.id&&Number.isFinite(preview?.createdAt)?preview:null;
    const captureEvidence=observed?{original:structuredClone(observed.target),quote:observed.quote||'',source:observed.source||null,observedAt:new Date(observed.createdAt).toISOString(),method:{name:observed.pdf?'pdf-metadata':'page-metadata',version:'1'}}:null;
    return {mode:snapshot.mode||'page',target,source:snapshot.source||null,quote:snapshot.quote||'',warnings:Array.isArray(snapshot.warnings)?snapshot.warnings.filter(warning=>typeof warning==='string').slice(0,20):[],...scope,captureEvidence};
  }}).then(proposed);
}
// The page read shared by the toolbar path and the context menu. It makes no draft decision.
async function readCapture(tab,options,frameId,contextAction){
  const scope=await draftScope(tab.windowId);
  // A selection inside the reference finder's view is that reference; anything else is read by the Capture module.
  const referenceState=options.mode==='selection'?await references.get(tab.windowId):null;
  const parsed=referenceState?.status==='viewing'&&await selectionMatchesReference(referenceState,tab)?parseReferenceText(options.selectionText):null;
  const result=parsed?.isReference?referenceCapture(referenceState,parsed):await capture(tab,{...options,frameId,keepSelection:contextAction});
  if(result.pdf){
    const [active]=await chrome.tabs.query({active:true,windowId:tab.windowId});
    if(active?.id!==tab.id||documentIdentity(active.url)!==documentIdentity(tab.url))throw captureFailure('PAGE_SWITCHED');
  }
  return {...result,...scope,captureEvidence:result.mode==='page'||result.mode==='selection'||result.mode==='citation'?{original:structuredClone(result.target),quote:result.quote||'',source:result.source||null,observedAt:new Date().toISOString(),method:{name:result.pdf?'pdf-metadata':'page-metadata',version:'1'}}:null};
}
// Toolbar and panel "add current page". With another page's draft open it becomes the pending action.
async function capturePage(tab){
  await languageReady;
  return proposed(await drafts.propose(tab.windowId,{kind:'page',targetUrl:tab.url||tab.pendingUrl||'',read:()=>readCapture(tab,{mode:'page'},0,false)}));
}
// Context menu: selection, citation, page, image (the image is read with local OCR in the panel).
async function captureFromMenu(tab,item,options,frameId=0){
  await languageReady;
  const kind=item==='image'?'image':options.mode;
  return proposed(await drafts.propose(tab.windowId,{kind,...kind==='page'?{targetUrl:tab.url||tab.pendingUrl||''}:{},read:()=>readCapture(tab,options,frameId,true)}));
}
// A form the user fills in by hand is a draft too, so its typing is kept like any other draft's.
async function openManualDraft(windowId){
  try{
    const {snapshot}=await drafts.propose(windowId,{kind:'manual',whenOpen:'refuse',read:async()=>({mode:'page',target:{title:'',url:''},source:null,quote:'',warnings:[],...await draftScope(windowId)})});
    return snapshot.draft.capture;
  }catch(error){if(error.code==='DRAFT_PENDING')throw pendingDraftError(error.details.draft);throw error;}
}
async function stageSelectedKeyword(message,sender){
  const selection=await validatePageSelection(message,sender);
  const keyword=selection.text.trim().replace(/\s+/g,' ');
  if(!keyword||keyword.length>120)throw new Error(t('请选择不超过 120 个字符的词组作为关键词。'));
  return proposed(await drafts.propose(sender.tab.windowId,{kind:'keyword',read:async()=>{
    const scope=await draftScope(sender.tab.windowId);
    const [active]=await chrome.tabs.query({active:true,windowId:sender.tab.windowId});
    if(active?.id!==sender.tab.id)throw new Error(t('页面已切换，请重新选择文字。'));
    const result=await capture(active,{mode:'page',frameId:selection.frameId});
    await validatePageSelection(message,sender);
    const [stillActive]=await chrome.tabs.query({active:true,windowId:sender.tab.windowId});
    if(stillActive?.id!==active.id||documentIdentity(stillActive.url)!==documentIdentity(active.url))throw new Error(t('页面已切换，请重新选择文字。'));
    if(!result?.target)throw captureFailure('CAPTURE_EMPTY');
    return {...result,mode:'keyword',keyword,source:null,quote:'',...scope,captureEvidence:{original:structuredClone(result.target),quote:'',source:null,observedAt:new Date().toISOString(),method:{name:'page-metadata',version:'1'}}};
  }}));
}
async function selectionMatchesReference(state,tab){
  const expected=tab.id===state.sourceTabId?state.sourceURL:tab.id===state.referenceTabId?state.pdfURL:'';
  if(!expected||documentIdentity(tab.url)!==documentIdentity(expected))return false;
  const source=await chrome.tabs.get(state.sourceTabId).catch(()=>null);
  if(!source||documentIdentity(source.url)!==documentIdentity(state.sourceURL))return false;
  if(state.documentId){
    const result=await chrome.scripting.executeScript({target:{tabId:state.sourceTabId,documentIds:[state.documentId]},func:()=>location.href}).catch(()=>[]);
    if(documentIdentity(result[0]?.result)!==documentIdentity(state.frameURL||state.sourceURL))return false;
  }
  return true;
}
async function prepareReference(message){
  const result=proposed(await drafts.propose(message.windowId,{kind:'reference',read:async()=>{
    const scope=await draftScope(message.windowId);
    const state=await references.get(message.windowId),entry=state?.candidates?.find(value=>value.id===message.candidateId);
    if(!entry||state.id!==message.searchId)throw new Error('This reference search expired. Select the citation again.');
    const source=await chrome.tabs.get(state.sourceTabId).catch(()=>null);
    if(!source||!await selectionMatchesReference(state,source))throw new Error('The original article has been closed or changed.');
    const draft={...referenceCapture(state,entry),...scope};
    if((await references.get(message.windowId))?.id!==message.searchId)throw new Error('This reference search expired. Select the citation again.');
    return draft;
  }}));
  return result.pendingAction?result:{draft:result};
}
async function saveEntry(message,operationId){
  const withProject=Object.hasOwn(message,'newProject');
  const ocr=await ocrEvidence(message);
  const input={...message.input,...withProject?{newProject:message.newProject}:{}};
  // The OCR observation time is the screenshot's, so the image's provenance matches its capture.
  if(ocr)input.evidence={...(input.evidence||{original:{url:ocr.media.screenshot.url}}),quote:input.quote,observedAt:ocr.media.observedAt,media:ocr.media};
  const committed=await backend().execute(message.type,input,{...commandContext(message),...operationId?{operationId}:{},...ocr?{blobs:[ocr.blob]}:{}});
  const view=projectLibrary(committed.library),entryId=committed.resultRefs.find(r=>r.type==='entries')?.id,entry=view.entries.find(e=>e.id===entryId);
  const result={library:view,entry,replayed:committed.replayed,removed:!entry,...withProject?{project:view.projects.find(p=>p.id===entry?.projectId)}:{}};
  doiService.cancel(message.windowId);
  if(entry&&Number.isInteger(message.windowId))try{await continuation().afterSave({windowId:message.windowId,entryId:entry.id,deferred:message.type==='defer-entry'});}catch(error){result.workStateError=error.message;}
  return result;
}
async function handle(message,sender){
  await languageReady;
  switch(message.type){
    case 'reference-status': return references.get(message.windowId);
    case 'reference-start': return startReferences(message);
    case 'reference-jump': return references.jump(message);
    case 'reference-back': return references.back(message.windowId);
    case 'reference-dismiss': return references.dismiss(message.windowId);
    case 'reference-prepare': return prepareReference(message);
    case 'launcher-status': return launcher.status(message.windowId);
    case 'launcher-enable': return launcher.enable(message);
    case 'launcher-dismiss': return launcher.dismiss(message,sender);
    case 'launcher-position': return launcher.position(message,sender);
    case 'close-panel': return launcher.close(message.windowId);
    case 'follow-status': return following.status();
    case 'set-follow': return following.setEnabled(message.enabled);
    case 'get-preview': return following.getPreview(message.windowId);
    case 'refresh-preview': return following.refreshCurrent(message.windowId);
    case 'follow-click': return following.click(message.data,sender);
    case 'lookup-doi': return doiService.lookup(message,sender);
    case 'cancel-doi': return doiService.cancelFromPanel(message,sender);
    case 'stage-draft': return stageDraft(message.windowId,message.draft);
    case 'get-pending-action': return pendingView((await drafts.snapshot(message.windowId)).pending);
    case 'accept-pending-action': return acceptPendingAction(message);
    case 'dismiss-pending-action': return drafts.dismiss(message.windowId,message.id);
    // What the panel shows for its window: the draft (and whether a restore made it stale) and the pending action.
    case 'draft-state': return draftView(await drafts.snapshot(message.windowId));
    case 'open-manual': return openManualDraft(message.windowId);
    case 'rematch-draft': {
      const {writeContext}=await draftScope(message.windowId);
      await drafts.rematch(message.windowId,message.draftId,{writeContext});return {writeContext};
    }
    case 'get-recoverable': return (await drafts.recoverable()).map(recoverableView);
    case 'claim-draft': return (await drafts.claim(message.windowId,message.draftId)).draft.capture;
    case 'discard-recoverable': return drafts.discardRecoverable(message.draftId);
    case 'library-changed': return true;
    case 'library': return await library();
    case 'library-v2': return backend().read();
    // A backup crosses as one message for the library and one per image (Chrome caps a message at 64 MiB).
    case 'backup-v2': return backend().backup({blobData:false});
    case 'backup-blob': return backend().backupBlob(message.id);
    case 'restore-blob': return backend().stageRestoreBlob(message.stagingId,message.blob);
    case 'restore-safety': return backend().restoreSafety();
    case 'undo-restore': return serialize(async()=>{
      draftInvalidation=null;const result=await backend().undoRestore(message.context||{});await draftInvalidation;draftInvalidation=null;await continuation().invalidate();await processingInstance?.invalidate();return projectLibrary(result);
    });
    case 'migration-status': return backend().migrationStatus();
    case 'migration-notice-seen': return backend().markMigrationNoticeSeen();
    case 'legacy-data': return backend().legacyData();
    case 'operation-status': {await backend().read();return backend().store.getReceipt(message.requestId);}
    case 'purge-preview': return backend().purgeScope(message.resourceId);
    case 'clear-library': {draftInvalidation=null;const result=await backend().clear(message.context||{});await afterDraftInvalidation('资料库已清空，未保存的草稿也一并删除。');await continuation().invalidate();await processingInstance?.invalidate();return projectLibrary(result);}
    case 'work-state': return continuation().get(message.windowId);
    // The panel's chosen project for its window; new drafts start in it (draftScope).
    case 'set-project': {if(!Number.isInteger(message.windowId)||typeof message.projectId!=='string')throw new Error(t('未知操作。'));await chrome.storage.session.set({[`project.${message.windowId}`]:message.projectId});return true;}
    case 'read-screen': return readScreen(message);
    case 'processing-status': return processing().get(message.windowId);
    case 'processing-cancel': return processing().cancel({windowId:message.windowId,jobId:message.jobId});
    case 'storage-info': {const lib=await backend().read();return {estimate:await navigator.storage.estimate(),counts:Object.fromEntries(['projects','resources','sources','captures','anchors','entries','relations','topics'].map(k=>[k,lib[k].length]))};}
    case 'select-entry': return continuation().select({windowId:message.windowId,entryId:message.id});
    case 'continue-entry': return continuation().continueFrom({entryId:message.id,windowId:message.windowId,requestId:message.requestId});
    case 'create-project': return serialize(async()=>{
      const result=await backend().execute('create-project',message.input,commandContext(message)),view=projectLibrary(result.library),id=result.resultRefs.find(r=>r.type==='projects')?.id;
      return {library:view,project:view.projects.find(p=>p.id===id)};
    });
    case 'update-project': return serialize(async()=>{
      const result=await backend().execute('update-project',{projectId:message.id,patch:message.patch},commandContext(message)),view=projectLibrary(result.library);
      return {library:view,project:view.projects.find(p=>p.id===message.id)};
    });
    case 'save-entry':case 'defer-entry': {
      // Persistence only happens after the user presses the commit button.
      const requestId=message.requestId||message.draftId;
      if(requestId&&!/^[0-9a-f-]{36}$/i.test(requestId))throw new Error(t('添加请求已失效，请重新打开预览。'));
      // A manual form has no draft and saves directly. A draft saves through the Draft module, which keeps one
      // request id per draft (a retry or double click replays the receipt) and deletes the draft after the save.
      if(!message.draftId)return serialize(()=>saveEntry(message));
      return drafts.commit(message.windowId,message.draftId,c=>serialize(()=>saveEntry(message,c.requestId)),{requestId}).catch(error=>{
        if(error.code==='STALE_DRAFT')throw new Error(t('这条预览已在其他窗口保存或取消，请关闭后重新添加。'));
        if(error.code==='DRAFT_RESTORED')throw Object.assign(new Error(t('资料已恢复，请先重新对上这条草稿，或者放弃它。')),{code:error.code});
        throw error;
      });
    }
    case 'update-entry': return serialize(async()=>{
      return projectLibrary((await backend().execute('update-entry',{entryId:message.id,patch:message.patch},commandContext(message))).library);
    });
    case 'delete-entry': return serialize(async()=>{
      return projectLibrary((await backend().execute('remove-entry',{entryId:message.id},commandContext(message))).library);
    });
    case 'mark-later':case 'dismiss-later': return projectLibrary((await backend().execute(message.type,{entryId:message.id},commandContext(message))).library);
    case 'add-relation':case 'withdraw-relation':case 'update-resource': return backend().execute(message.type,message.input,commandContext(message));
    case 'purge-resource': {draftInvalidation=null;const result=await backend().execute(message.type,message.input,commandContext(message));await afterDraftInvalidation('草稿提到了已清除的资料，已一并删除。');await processingInstance?.invalidate();return result;}
    case 'import': return serialize(async()=>{
      draftInvalidation=null;const result=await backend().restore(message.data,{...message.context,stagingId:message.stagingId});await draftInvalidation;draftInvalidation=null;await continuation().invalidate();await processingInstance?.invalidate();return projectLibrary(result);
    });
    case 'capture': {
      const [tab]=await chrome.tabs.query({active:true,windowId:message.windowId});
      if(message.tabId!==undefined&&(!Number.isInteger(message.tabId)||tab?.id!==message.tabId))throw captureFailure('PAGE_SWITCHED');
      if(!tab)throw new Error(t('请先打开要添加的网页。'));
      return await capturePage(tab);
    }
    case 'get-draft': return (await currentDraft(message.windowId))?.capture||null;
    case 'discard-draft': return serialize(async()=>{
      if(await drafts.discard(message.windowId,message.id))doiService.cancel(message.windowId);return true;
    });
    // The panel's form state goes to the Draft module with its draft (the panel debounces the edits).
    case 'edit-draft': return drafts.edit(message.windowId,{draftId:message.draftId,form:message.form});
    case 'get-form': return (await currentDraft(message.windowId))?.form||null;
    case 'reload-extension': {chrome.runtime.reload();return true;}
    case 'open-url': {
      const u=new URL(message.url);if(!['http:','https:'].includes(u.protocol))throw new Error(t('只能打开普通网页链接。'));
      // Text fragments are a best-effort browser-native locator; stored quote remains visible.
      if(message.quote?.trim()){const q=message.quote.trim().slice(0,500).replace(/[\uD800-\uDBFF]$/,'');u.hash=`:~:text=${encodeURIComponent(q).replace(/-/g,'%2D')}`;}
      await chrome.tabs.create({url:u.href});return true;
    }
    default: throw new Error(t('未知操作。'));
  }
}
function route(message,sender){
  // The panel is Chrome's native side panel. Extension pages framed inside a tab are never a panel.
  if(sender.frameId>0&&typeof sender.url==='string'&&sender.url.startsWith(chrome.runtime.getURL('')))return Promise.reject(new Error('Unauthorized embedded panel.'));
  const webSender=/^https?:/i.test(sender.url||sender.tab?.url||'');
  if(webSender&&!['follow-click','launcher-open','launcher-open-native','launcher-dismiss','launcher-position','reference-find','reference-back','selection-observed','selection-keyword'].includes(message.type))return Promise.reject(new Error('Unauthorized page request.'));
  if(webSender&&message.type==='selection-observed')return relayPageSelection(message,sender);
  if(webSender&&message.type==='selection-keyword'){const opened=launcher.openFromAction(sender.tab);return opened.then(()=>stageSelectedKeyword(message,sender));}
  if(webSender&&message.type==='reference-find'){
    const opened=launcher.openFromAction(sender.tab);
    return opened.then(async()=>{
      const selected=message.selectionDocumentId?await validatePageSelection(message,sender):null;
      const query=selected?.citation?.query||citationQuery(message.query);
      return startReferences({windowId:sender.tab?.windowId,query,frameId:selected?.frameId??sender.frameId,frameUrl:selected?.frameUrl??sender.url},sender);
    });
  }
  if(webSender&&message.type==='reference-back')return references.back(sender.tab?.windowId);
  // Dispatch native fallback before an asynchronous call can lose the user gesture.
  if(message.type==='launcher-open')return launcher.open(sender);
  if(message.type==='launcher-open-native')return launcher.openNative(sender);
  return handle(message,sender);
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.target==='pdf-offscreen')return false;
  if(sender.id!==chrome.runtime.id)return false;
  route(message,sender).then(data=>respond({ok:true,data})).catch(async error=>{
    if(/^reference-/.test(message.type)&&Number.isInteger(sender.tab?.windowId))await chrome.storage.session.set({[`error.${sender.tab.windowId}`]:failureNotice(error)}).catch(()=>{});
    const response={ok:false,error:readable(error)};
    if(error?.code==='PAGE_ACCESS_REQUIRED'&&Number.isInteger(error.details?.tabId)){response.code=error.code;response.details={tabId:error.details.tabId};}
    if(error?.code==='DRAFT_PENDING'&&error.details?.draft?.id){response.code=error.code;response.details={draft:error.details.draft};}
    if(typeof error?.code==='string')response.code=error.code;
    respond(response);
  });
  return true;
});
