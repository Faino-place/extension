import {lookupDOI, DOI_LOOKUP_ORIGINS} from './doi-lookup.js';

const messages={
  unauthorized:'DOI lookup is only available in the open Faino side panel.',
  permission:'Allow access to Crossref and DataCite before looking up a DOI.',
  stale:'This DOI lookup is no longer current. Try again from the open draft.',
  input:'DOI lookup metadata is invalid.'
};
const failure=(kind)=>Object.assign(new Error(messages[kind]),{code:`DOI_LOOKUP_${kind.toUpperCase()}`});
const identity=value=>{try{const url=new URL(value);url.hash='';return url.href;}catch{return null;}};
function metadata(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw failure('input');
  const text=(key,max)=>{const item=value[key];if(item===undefined)return '';if(typeof item!=='string'||item.length>max)throw failure('input');return item.trim();};
  const result={title:text('title',500),url:text('url',8192),doi:text('doi',1000),year:text('year',4),authors:[]};
  if(result.year&&!/^\d{4}$/.test(result.year))throw failure('input');
  if(result.url){let url;try{url=new URL(result.url);}catch{throw failure('input');}if(!/^https?:$/.test(url.protocol)||url.username||url.password)throw failure('input');}
  if(value.authors!==undefined){
    if(!Array.isArray(value.authors)||value.authors.length>200)throw failure('input');
    for(const author of value.authors){if(typeof author!=='string'||author.length>200)throw failure('input');const name=author.trim();if(name&&!result.authors.includes(name))result.authors.push(name);}
  }
  if(!result.title&&!result.doi)throw failure('input');
  return result;
}

// This service reads only the currently staged draft. Results are temporary;
// applying a candidate and saving the article remain separate form actions.
// readDraft(windowId) gives the window's current draft capture (the Draft module in the extension). The owner of the
// drafts calls cancel(windowId) when that capture changes.
export function createDOIService(api,{lookupImpl=lookupDOI,readDraft}={}){
  if(typeof readDraft!=='function')throw new TypeError('readDraft is required.');
  const requests=new Map();
  function cancel(windowId){
    for(const [id,request] of requests)if(windowId===undefined||id===windowId){requests.delete(id);request.controller.abort();}
  }
  function nativeSender(message,sender){
    if(!Number.isInteger(message?.windowId)||message.windowId<0||sender?.id!==api.runtime.id||sender.tab||(Number.isInteger(sender.frameId)&&sender.frameId>0)||(sender.documentId!==undefined&&typeof sender.documentId!=='string')||sender.url!==api.runtime.getURL('index.html'))throw failure('unauthorized');
  }
  async function authorize(message,sender){
    nativeSender(message,sender);
    const contexts=await api.runtime.getContexts({contextTypes:['SIDE_PANEL'],...(sender.documentId?{documentIds:[sender.documentId]}:{})});
    // Chrome can report -1 for a genuine native sidebar's window. Its private
    // extension document is still authenticated; validate the supplied window
    // against the staged draft and active tab before performing any request.
    // Native Chrome messages can also omit documentId. This fallback is limited
    // to the private index page with no tab or child-frame sender, and still
    // requires a real SIDE_PANEL context. Ordinary extension tabs are rejected.
    if(!contexts.some(context=>context.contextType==='SIDE_PANEL'&&(!sender.documentId||context.documentId===sender.documentId)&&(context.windowId===-1||context.windowId===message.windowId)&&context.documentUrl===sender.url))throw failure('unauthorized');
  }
  async function cancelFromPanel(message,sender){await authorize(message,sender);cancel(message.windowId);return true;}
  function current(request){if(request.controller.signal.aborted||requests.get(request.windowId)!==request)throw failure('stale');}
  async function draft(request){
    const value=await readDraft(request.windowId);
    if(value?.id!==request.draftId||value.windowId!==request.windowId)throw failure('stale');
    return value;
  }
  async function active(windowId){const [tab]=await api.tabs.query({active:true,windowId});return tab;}
  async function allowed(){try{return await api.permissions.contains({origins:[...DOI_LOOKUP_ORIGINS]});}catch{return false;}}
  async function lookup(message,sender){
    nativeSender(message,sender);
    if(typeof message.draftId!=='string'||!/^[\da-f-]{36}$/i.test(message.draftId))throw failure('stale');
    const input=metadata(message.input);
    // A panel in another window must not be able to cancel this window's work.
    await authorize(message,sender);
    // A newer request replaces any earlier request in this window, including
    // requests still performing their draft/permission checks.
    cancel(message.windowId);
    const request={windowId:message.windowId,draftId:message.draftId,controller:new AbortController(),tabId:null,page:null};
    requests.set(message.windowId,request);
    let abortListener;
    try{
      const staged=await draft(request);current(request);
      request.draftSnapshot=JSON.stringify(staged);
      if(!await allowed())throw failure('permission');current(request);
      const tab=await active(message.windowId);current(request);
      if(!Number.isInteger(tab?.id))throw failure('stale');
      request.tabId=tab.id;request.page=identity(tab.url||tab.pendingUrl);
      const aborted=new Promise((_,reject)=>{abortListener=()=>reject(failure('stale'));request.controller.signal.addEventListener('abort',abortListener,{once:true});});
      const result=await Promise.race([lookupImpl(input,{signal:request.controller.signal}),aborted]);
      current(request);
      const [latest,currentTab,,permitted]=await Promise.all([draft(request),active(message.windowId),authorize(message,sender),allowed()]);
      current(request);
      if(!permitted)throw failure('permission');
      if(JSON.stringify(latest)!==request.draftSnapshot||currentTab?.id!==request.tabId||identity(currentTab.url||currentTab.pendingUrl)!==request.page)throw failure('stale');
      return result;
    }catch(error){
      if(request.controller.signal.aborted||requests.get(message.windowId)!==request)throw failure('stale');
      throw error;
    }finally{
      request.controller.signal.removeEventListener('abort',abortListener);
      if(requests.get(message.windowId)===request)requests.delete(message.windowId);
    }
  }
  api.tabs.onActivated?.addListener(({windowId})=>cancel(windowId));
  api.tabs.onUpdated?.addListener((tabId,change,tab)=>{
    for(const [windowId,request] of requests){
      if(request.tabId!==tabId&&!(request.tabId===null&&tab?.active&&tab.windowId===windowId))continue;
      if(change.status==='loading'||(change.url&&identity(change.url)!==request.page))cancel(windowId);
    }
  });
  api.tabs.onRemoved?.addListener(tabId=>{for(const [windowId,request] of requests)if(request.tabId===tabId)cancel(windowId);});
  api.windows?.onRemoved?.addListener(windowId=>cancel(windowId));
  api.sidePanel?.onClosed?.addListener(({windowId})=>cancel(windowId));
  api.permissions.onRemoved?.addListener(()=>cancel());
  return {lookup,cancel,cancelFromPanel};
}
