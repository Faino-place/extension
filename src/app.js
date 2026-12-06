import {t, getLanguage, initLanguage, setLanguage, translateStatic, translateError, errorMessage, LANGUAGE_KEY} from './lib/i18n.js';
import {normalizeConceptName} from './lib/concept-name.js';
import {loadConcepts} from './lib/concepts-loader.js';
import {emptyLibraryView} from './lib/v2/projection.js';
import {readBackup} from './lib/v2/migration.js';
import {exportBackupFile,restoreBackupFile} from './lib/v2/backup-transfer.js';
import {findSavedEntry, flattenTrail} from './lib/trail-view.js';
import {createTrailGraph} from './lib/graph.js';
import {createTrailDocument} from './lib/trail-document.js';
import {sendFeedback} from './lib/feedback.js';
import {ALL_REASONS,composeReason as composeReasonText,parseReason,localizeReason} from './lib/reasons.js';
import {shortPaperTitle} from './lib/titles.js';
import {createDOIFormController} from './lib/doi-form.js';
import {createReferenceUI} from './lib/reference-ui.js';
import {createLibraryExport} from './lib/exports.js';
import {FAINO_MARK} from './lib/brand.js';
import {siteURL, discoveryURL} from './lib/site.js';
import {comparisonUrl,MAX_ENTRY_KEYWORDS} from './lib/v2/contract.js';
import {createPanelState} from './lib/panel-state.js';

const $=selector=>document.querySelector(selector);
const node=(tag,className,text)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const button=(text,action,className='')=>{const b=node('button',className,text);b.type='button';b.addEventListener('click',guard(action));return b;};
const labels={open:'待弄清',resolved:'已解决',parked:'稍后继续'};
let state=emptyLibraryView(), projectId='', selectedEntryId='', mode='path', windowId, draft=null, candidates=[], chosen=new Set(), filterConcept=null;
let continuationParentId='',persistedProjectId='';
let busy=false,graph=null,graphSelectedId='',noticeTimer;
const detailEdits=new Map();
const formWriter=crypto.randomUUID(),formFields=['title','url','doi','citation-label','authors','year','short-title','quote','reason','reason-detail','question','parent','custom'];
let restoringForm=false,formWrites=Promise.resolve(),preparing=false;
const doiForm=createDOIFormController({getDraft:()=>draft,getWindowId:()=>windowId,send,persistForm,refreshCitation:refreshCitationFromAuthors,refreshConcepts,t});
const referenceHost=document.createElement('div');$('#capture-access').before(referenceHost);
const referenceUI=createReferenceUI({host:referenceHost,send,getWindowId:()=>windowId,notice,onPrepared:()=>resetUpper()});
const formInput=name=>name==='custom'?$('#custom-concept'):$(`#draft-${name}`);
// The background keeps the form with its draft (IndexedDB), so typing survives a reload or update of Faino.
// Edits are sent at most every 300 ms; flushForm sends the last one at once (before a save, when the panel closes).
let formTimer=null,formValue=null;
function persistForm(){
  if(restoringForm||!draft?.id||!Number.isInteger(windowId))return;
  formValue={draftId:draft.id||null,form:{writer:formWriter,draft:structuredClone(draft),fields:Object.fromEntries(formFields.map(name=>[name,formInput(name).value])),candidates:structuredClone(candidates),chosen:[...chosen],citationEdited,research:researchOpen}};
  clearTimeout(formTimer);formTimer=setTimeout(flushForm,300);
}
function flushForm(){
  clearTimeout(formTimer);formTimer=null;
  const value=formValue;formValue=null;
  if(value)formWrites=formWrites.catch(()=>{}).then(()=>send('edit-draft',{windowId,...value})).catch(error=>{
    // The draft was saved or closed in the meantime: there is nothing left to keep.
    if(error.code!=='STALE_DRAFT')notice(t('未能暂存输入，请在关闭面板前完成添加。'),true);
  });
  return formWrites;
}
// The form goes with its draft: saving or discarding the draft deletes it. Only the unsent edit is dropped here.
async function clearForm(){clearTimeout(formTimer);formTimer=null;formValue=null;await formWrites.catch(()=>{});}
function restoreForm(value){
  if(!value?.draft||!value.fields)return;
  if(state.entries.some(entry=>entry.id===value.draft.requestId))return;
  restoringForm=true;
  try{
    draft=null;projectId=state.projects.some(p=>p.id===value.draft.projectId)?value.draft.projectId:projectId;
    openDraft(structuredClone(value.draft));Object.assign(draft,value.draft);
    for(const name of formFields)if(typeof value.fields[name]==='string')formInput(name).value=value.fields[name];
    candidates=value.candidates||draftSuggestions().slice(0,5);chosen=new Set(value.chosen||[]);if(!candidates.length)candidates=draftSuggestions().slice(0,5);citationEdited=Boolean(value.citationEdited);setResearchLayer(typeof value.research==='boolean'?value.research:researchOpen);
    restoreReason();
    renderCandidates();render();
  }finally{restoringForm=false;doiForm.render();if(researchOpen)doiForm.lookup();}
}

let preview=null,showPreview=false,followEnabled=false,followIntent=true,followGranted=false,previewChosen=new Set(),previewCandidates=[],citationEdited=false,captureAccess=null,pendingAction=null,arrivalTimer;
const resetUpper=()=>{$('#upper-pane').scrollTop=0;};
// Keyword suggestions load on the first draft or preview (concepts-loader.js); until then there are none.
let keywordRules=null;
const suggestConcepts=(...args)=>keywordRules?keywordRules.suggestConcepts(...args):[],sharesWordWith=(...args)=>Boolean(keywordRules?.sharesWordWith(...args));
function useKeywordRules(){if(!keywordRules)loadConcepts(path=>chrome.runtime.getURL(path)).then(rules=>{if(keywordRules)return;keywordRules=rules;if(preview)applyPreview(preview);if(draft)scheduleSuggestions();}).catch(()=>{});}
function renderGraph(){graph?.update({entries:entries().map(entry=>entry.reason?{...entry,reason:shownReason(entry)}:entry),documents:state.documents,concepts:state.concepts,selectedEntryId:graphSelectedId||selectedEntryId,selectedConceptId:filterConcept});}
function notice(text,error=false){clearTimeout(noticeTimer);$('#notice').textContent=error?translateError(text):t(text);$('#notice').hidden=!text;$('#notice').classList.toggle('error',error);if(text&&!error)noticeTimer=setTimeout(()=>{$('#notice').hidden=true;},3500);}
function guard(fn){return async(...args)=>{try{await fn(...args);}catch(error){notice(error.message||String(error),true);}};}
const writeContext=()=>({generation:state.generation,baseRevision:state.revision,recordRevisions:state.recordRevisions||{}});
async function send(type,extra={}){const result=await chrome.runtime.sendMessage({type,context:writeContext(),...extra});if(!result?.ok){const error=new Error(errorMessage(result?.code)||result?.error||t('操作未完成，请重新打开插件后重试。'));error.code=result?.code;error.details=result?.details;throw error;}return result.data;}
// Unnamed wanders are told apart by the day they began (v2 keeps no placeholder name, only the creation time).
const untitledDay=project=>{const legacy=String(project.name||'').match(/\d{1,2}-\d{2}$/)?.[0];if(legacy)return legacy;const date=new Date(project.createdAt);return Number.isNaN(date.getTime())?'':`${date.getMonth()+1}-${String(date.getDate()).padStart(2,'0')}`;};
const projectLabel=project=>!project?'':project.untitled?`${t('未命名探索')} ${untitledDay(project)}`.trim():project.name;
const shownReason=entry=>localizeReason(entry.reason,getLanguage());
function currentProject(){return state.projects.find(p=>p.id===projectId);}
function entries(){return state.entries.filter(e=>e.projectId===projectId);}
function documentFor(entry){return state.documents.find(d=>d.id===entry.documentId);}
function namesFor(entry){return entry.conceptIds.map(id=>state.concepts.find(c=>c.id===id)?.name).filter(Boolean);}
function domain(url){try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}}
function doiURL(doi){return `https://doi.org/${doi.split('/').map(part=>encodeURIComponent(part)).join('/')}`;}
function sameURL(a,b){try{return comparisonUrl(a)===comparisonUrl(b);}catch{return false;}}
function projectOptions(){
  if(Number.isInteger(windowId)&&projectId!==persistedProjectId){persistedProjectId=projectId;send('set-project',{windowId,projectId}).catch(()=>{});}
  const select=$('#project-select');select.replaceChildren();
  if(!state.projects.length){const option=node('option','',t('尚未开始'));option.value='';select.append(option);}
  state.projects.forEach(p=>{const option=node('option','',projectLabel(p));option.value=p.id;select.append(option);});const create=node('option','',t('＋ 新探索'));create.value='__new__';select.append(create);select.value=projectId;
  $('#project-question').textContent=currentProject()?.question||'';select.title=currentProject()?.question||t('选择阅读任务');select.disabled=busy;$('#new-project').disabled=busy;
}
function render(){
  const liveIds=new Set(state.entries.map(e=>e.id));for(const id of detailEdits.keys())if(!liveIds.has(id))detailEdits.delete(id);
  if(!state.projects.some(p=>p.id===projectId))projectId=state.projects[0]?.id||'';
  projectOptions();
  $('#entry-count').textContent=entries().length;
  $('#concept-count').textContent=new Set(entries().flatMap(e=>e.conceptIds)).size;
  $('#path-tab').setAttribute('aria-selected',String(mode==='path'));$('#path-tab').tabIndex=mode==='path'?0:-1;
  $('#concept-tab').setAttribute('aria-selected',String(mode==='concept'));$('#concept-tab').tabIndex=mode==='concept'?0:-1;
  $('#path-view').hidden=mode!=='path';$('#concept-view').hidden=mode!=='concept';
  renderTrail();renderConcepts();renderDetail();renderGraph();
  $('#draft-screen').hidden=!draft;$('#library-screen').hidden=Boolean(draft);$('#preview-screen').hidden=Boolean(draft||!showPreview||!preview);
  if(showPreview&&preview&&!draft)renderPreview();
  renderReadingActions();
  renderFinish();
  renderNextPaper();
  renderPendingAction();renderStaleDraft();renderRecoverable();
  if(draft){fillParents($('#draft-parent').value);setResearchLayer(researchOpen);}
}
function matching(entry){
  const q=$('#search').value.trim().toLocaleLowerCase();
  if(filterConcept&&!entry.conceptIds.includes(filterConcept))return false;
  if(!q)return true;
  return [documentFor(entry)?.title,entry.quote,entry.reason,entry.question,...namesFor(entry)].join(' ').toLocaleLowerCase().includes(q);
}
function emptyView(){
  const box=node('div','empty');
  // The first sentence is the invitation; anything after it is a quiet aside.
  const text=t(currentProject()?'在正文引用上右键，或添加当前文章。':'打开一篇文献，点「添加当前文献」就可以开始。不用先起名字，保存时再命名。');
  const split=text.search(/[。；;]|\.\s/u)+1,lead=split>0&&split<text.length?text.slice(0,split).trim():text,rest=split>0&&split<text.length?text.slice(split).trim():'';
  box.append(node('p','',lead));if(rest)box.append(node('p','',rest));
  return box;
}
function renderTrail(){
  const host=$('#trail');host.replaceChildren();const all=entries();
  if(!all.length){host.append(emptyView());return;}
  if(filterConcept)host.append(button(t('清除概念筛选'),()=>{filterConcept=null;render();},'quiet small'));
  const rows=flattenTrail(all),matches=new Set(all.filter(matching).map(e=>e.id));
  if(!matches.size){host.append(node('p','hint',t('没有匹配的记录。')));return;}
  const visible=new Set(matches),byId=new Map(all.map(e=>[e.id,e]));
  for(const id of matches){let parent=byId.get(id)?.parentId;while(parent&&!visible.has(parent)){visible.add(parent);parent=byId.get(parent)?.parentId;}}
  const shown=rows.filter(row=>visible.has(row.entry.id));
  shown.forEach(({entry,depth,isLast,root,ancestorLast},index)=>{
    const doc=documentFor(entry),row=node('div','trail-row'),b=button('',()=>selectEntry(entry.id),'entry-node');
    row.dataset.entryId=entry.id;row.classList.toggle('is-new',entry.id===justAddedId);row.classList.toggle('mark-moved',entry.id===markMovedId);row.dataset.depth=depth;row.classList.toggle('trail-root',root);row.classList.toggle('context-only',!matches.has(entry.id));row.classList.toggle('has-children',(shown[index+1]?.depth||0)>depth);
    const rails=node('span','tree-rails');rails.setAttribute('aria-hidden','true');
    // Cap indentation, preserving readable titles even for long trails.
    for(const last of ancestorLast.slice(1).slice(-4)){const rail=node('i',last?'tree-space':'tree-line');rails.append(rail);}
    if(depth)rails.append(node('i',isLast?'tree-elbow last':'tree-elbow'));
    if(depth>5)rails.title=t('第 {depth} 层',{depth});
    b.title=doc?.title||'';b.setAttribute('aria-pressed',String(selectedEntryId===entry.id));
    b.append(node('div','node-title',entry.shortTitle||shortPaperTitle(doc?.title)||doc?.title||t('未命名文献')));if(depth)b.append(node('span','sr-only',t('第 {depth} 层',{depth})));
    const meta=node('div','node-meta');meta.append(node('span','node-reason',doc?.citationLabel||shownReason(entry)||entry.question||''));if(entry.followUpState==='later')meta.append(node('span','later-label',t('留待探索')));if(root)meta.append(node('span','root-label',t('起点')));b.append(meta);row.append(rails,b);host.append(row);
  });
}
function readingParent(){
  return entries().find(e=>e.id===continuationParentId)||null;
}
// A page reached from another page hangs from the step saved for that page (a link opened from the article, a
// citation found in it). "Continue here", chosen after that page was opened, takes precedence.
let explicitContinueAt=0;
function defaultParent(value){
  // A draft from a fresh capture (right-click) has no lineage of its own; the preview of the same page does.
  if(value&&!value.source&&!value.origin&&preview&&value!==preview&&sameURL(preview.target?.url,value.target?.url))value={...value,source:preview.source,origin:preview.origin};
  const originURL=value?.source?.url||value?.origin?.url;
  const fromOrigin=originURL&&findSavedEntry(state,projectId,{url:originURL});
  const continued=readingParent();
  if(fromOrigin&&!(continued&&explicitContinueAt>(value?.origin?.at||0)))return fromOrigin;
  return continued;
}
function renderReadingActions(){
  const host=$('#reading-actions');host.hidden=Boolean(draft);if(draft)return;
  const parent=defaultParent(preview),saved=preview&&findSavedEntry(state,projectId,preview.target,selectedEntryId);
  const ready=Boolean(preview),manual=ready&&!preview.target?.title?.trim();
  $('#prepare-preview').hidden=!ready;$('#capture-page').hidden=ready;
  $('#prepare-preview').textContent=t(manual?'手动添加':parent||saved?'接在所选文献之后':'添加到轨迹');
  // The page is still switching to new content (single-page apps): wait for its own title.
  $('#prepare-preview').disabled=Boolean(preparing||busy||saved||preview?.unsettled);
  $('#new-start').hidden=!entries().length;$('#new-start').disabled=busy;
  const context=$('#continuation-context');context.hidden=!parent&&!saved;
  context.textContent=saved?t('已保存；打开另一篇文献可继续。'):parent?t('接在 {title} 之后',{title:documentFor(parent)?.citationLabel||shortPaperTitle(documentFor(parent)?.title)}):'';
  $('#capture-page').textContent=t('添加当前文献');
}
function selectEntry(id){
  graphSelectedId=id;
  if(draft){renderGraph();notice(t('请先保存或取消当前添加。'));return;}
  // The marker moves once to the step picked here; later renders of the same selection stay still.
  if(id!==selectedEntryId){markMovedId=id;clearTimeout(markMovedTimer);markMovedTimer=setTimeout(()=>{markMovedId='';},400);}
  selectedEntryId=id;send('select-entry',{windowId,id}).catch(error=>notice(error.message,true));showPreview=Boolean(showPreview&&preview&&!findSavedEntry(state,projectId,preview.target,id));render();$(`#trail .trail-row[data-entry-id="${CSS.escape(id)}"]`)?.scrollIntoView({block:'nearest'});if(!showPreview)$('#entry-detail').focus({preventScroll:true});
}
function selectConcept(id){
  if(draft){notice(t('请先保存或取消当前添加。'));return;}
  showPreview=false;filterConcept=id;graphSelectedId='';selectedEntryId='';mode='concept';$('#search').value='';render();resetUpper();
}

function renderConcepts(){
  const host=$('#concept-list');host.replaceChildren();const used=new Set(entries().flatMap(e=>e.conceptIds));
  const q=$('#search').value.trim().toLocaleLowerCase();
  const concepts=state.concepts.filter(c=>used.has(c.id)&&(!filterConcept||c.id===filterConcept)&&(c.name.toLocaleLowerCase().includes(q)||entries().some(e=>e.conceptIds.includes(c.id)&&matching(e))));
  if(!concepts.length){host.append(node('div','empty',used.size?t('没有匹配的概念。'):t('添加文献时挑选概念，它们会在这里连接到原文与问题。')));return;}
  if(filterConcept)host.append(button(t('← 所有概念'),()=>{filterConcept=null;render();},'quiet small'));
  concepts.forEach(concept=>{
    const linked=entries().filter(e=>e.conceptIds.includes(concept.id));const box=node('div','concept-row'),heading=node('div','concept-heading');
    heading.append(node('strong','',concept.name),node('span','',t('{count} 篇 · {contexts} 条语境',{count:new Set(linked.map(e=>e.documentId)).size,contexts:linked.length})));box.append(heading);
    linked.forEach(entry=>{const b=button('',()=>selectEntry(entry.id),'concept-entry');b.append(node('div','',documentFor(entry)?.title),node('div','concept-quote',entry.quote||entry.reason||t('尚未记录原文')));box.append(b);});host.append(box);
  });
}
function renderDetail(){
  const host=$('#entry-detail'),entry=!showPreview&&entries().find(e=>e.id===selectedEntryId);
  const wasOpen=host.dataset.entryId===entry?.id&&host.querySelector('.detail-edit')?.open;
  host.replaceChildren();host.hidden=!entry;host.tabIndex=-1;host.dataset.entryId=entry?.id||'';
  $('.reading-layout').classList.toggle('has-detail',Boolean(entry));if(!entry)return;
  const doc=documentFor(entry),top=node('div','detail-top');
  top.append(button(mode==='concept'?t('← 概念'):t('← 文献'),()=>{selectedEntryId='';graphSelectedId='';render();resetUpper();},'quiet small back-path'),node('span',`status ${entry.status}`,t(labels[entry.status])));
  const title=node('h2','',doc.title);title.title=doc.title;host.append(top);if(doc.citationLabel)host.append(node('div','citation-label',doc.citationLabel));host.append(title);
  const actions=node('div','detail-actions');
  actions.append(button(t('从这里继续'),async()=>{
    // Permission request runs directly in this explicit click gesture.
    if(!await chrome.permissions.contains({permissions:['tabs']}))await chrome.permissions.request({permissions:['tabs']});
    const result=await send('continue-entry',{windowId,id:entry.id,requestId:crypto.randomUUID()});explicitContinueAt=Date.now();
    state=await send('library');const work=await send('work-state',{windowId});continuationParentId=work.continuationEntryId||'';
    render();notice(t(result.ok?'已回到这一步。':'页面已打开，继续状态未保存，请重试。'),!result.ok);
  },'quiet small continue-here'));
  actions.append(button(t(entry.followUpState==='later'?'取消待探索':'留待探索'),async()=>{state=await send(entry.followUpState==='later'?'dismiss-later':'mark-later',{id:entry.id});render();},'quiet small'));
  if(entry.source)actions.append(button(t('引用原文 ↗'),()=>send('open-url',{url:entry.source.url,quote:entry.source.quote||entry.quote}),'quiet small'));
  host.append(actions);
  if(doc.doi){const doi=node('a','doi-link',`DOI ${doc.doi}`);doi.href=doiURL(doc.doi);doi.target='_blank';doi.rel='noopener noreferrer';host.append(doi);}
  if(entry.reason)host.append(node('p','detail-reason',shownReason(entry)));
  if(entry.question)host.append(node('p','detail-question',t('待解 · {text}',{text:entry.question})));
  if(entry.quote||entry.source){
    const source=node('details','source-context'),quote=node('summary','quote-preview',entry.quote||t('引用来源'));
    source.append(quote,node('div','source-title',entry.source?t('来自 {title}',{title:entry.source.title||domain(entry.source.url)}):t('所选原文')));host.append(source);
  }
  const conceptChips=node('div','chips');entry.conceptIds.forEach(id=>{const c=state.concepts.find(c=>c.id===id);if(c)conceptChips.append(button(c.name,()=>selectConcept(id),'chip'));});host.append(conceptChips);
  const edit=node('details','detail-edit');edit.open=Boolean(wasOpen);edit.append(node('summary','',t('编辑笔记')));
  const form=node('form'),values=detailEdits.get(entry.id)||{reason:shownReason(entry),question:entry.question,concepts:namesFor(entry).join(', '),status:entry.status,shortTitle:entry.shortTitle||''};
  // Preserve the revision actually shown with the editable values. A later
  // Library notice may refresh the card while the user's input stays open.
  const editContext=values.writeContext||structuredClone(writeContext());
  if(!values.writeContext)editContext.recordRevisions[`entries:${entry.id}`]=entry.revision;
  const field=(text,id,value)=>{const label=node('label','sr-only',text);label.htmlFor=id;const input=node('input');input.id=id;input.placeholder=text;input.setAttribute('aria-label',text);input.value=value||'';input.maxLength=1000;form.append(label,input);return input;};
  const shortTitle=field(t('图中短标题（留空恢复自动）'),'edit-short-title',values.shortTitle);shortTitle.maxLength=160;shortTitle.placeholder=shortPaperTitle(doc.title);shortTitle.title=t('图中短标题；留空恢复自动');
  const reason=field(t('阅读理由'),'edit-reason',values.reason),question=field(t('待解问题'),'edit-question',values.question),conceptField=field(t('概念，用逗号分隔'),'edit-concepts',values.concepts);conceptField.maxLength=2000;conceptField.placeholder=t('最多 2 个关键词，用逗号分隔');
  const status=node('select');status.id='edit-status';status.setAttribute('aria-label',t('阅读状态'));Object.entries(labels).forEach(([value,text])=>{const o=node('option','',t(text));o.value=value;status.append(o);});status.value=values.status;form.append(status);
  form.addEventListener('input',()=>detailEdits.set(entry.id,{reason:reason.value,question:question.value,concepts:conceptField.value,status:status.value,shortTitle:shortTitle.value,writeContext:editContext}));
  const reload=button(getLanguage()==='zh'?'重新载入':'Reload',async()=>{const latest=await send('library');detailEdits.delete(entry.id);state=latest;render();notice('');},'quiet small');reload.id='reload-detail-edit';
  const editActions=node('div','edit-actions'),save=node('button','primary',t('保存修改'));save.type='submit';editActions.append(save,button(t('删除'),async()=>{
    if(!await confirmDialog(t('删除这条记录？'),t('子线索会保留为独立起点。'),t('删除')))return;
    state=await send('delete-entry',{id:entry.id,context:editContext});detailEdits.delete(entry.id);selectedEntryId='';graphSelectedId='';continuationParentId='';render();notice(t('已删除。'));
  },'quiet danger'),reload);form.append(editActions);
  form.addEventListener('submit',guard(async event=>{event.preventDefault();save.disabled=true;try{state=await send('update-entry',{id:entry.id,context:editContext,patch:{reason:reason.value,question:question.value,status:status.value,shortTitle:shortTitle.value,...(conceptField.value!==namesFor(entry).join(', ')?{conceptNames:conceptField.value.split(/[,，\n]/).map(v=>v.trim()).filter(Boolean)}:{})}});detailEdits.delete(entry.id);render();notice(t('已保存。'));}finally{save.disabled=false;}}));edit.append(form);host.append(edit);
}

function renderPreview(){
  if(!preview)return;
  const saved=findSavedEntry(state,projectId,preview.target,selectedEntryId);
  $('#preview-status').textContent=t(saved?'当前文献 · 已有记录':'当前文献 · 未添加');
  $('#preview-title').textContent=preview.target.title||t('未识别标题');$('#preview-title').title=preview.target.title||'';
  $('#preview-meta').textContent=[preview.target.citationLabel,preview.target.doi?`DOI ${preview.target.doi}`:''].filter(Boolean).join(' · ');
  $('#preview-context').hidden=!preview.quote;$('#preview-quote').textContent=preview.quote||'';
  $('#preview-source').textContent=preview.source?t('来自 {title}',{title:preview.source.title||domain(preview.source.url)}):t('当前文章');
  const host=$('#preview-candidates'),focused=focusedKeyword(host);host.replaceChildren();
  $('#preview-keyword-count').textContent=saved?'':t('最多 2 个');
  if(saved){
    for(const name of namesFor(saved))host.append(node('span','chip',name));
    if(!saved.conceptIds.length)host.append(node('span','hint',t('尚未添加关键词')));
    const edit=button(t('编辑'),()=>{showPreview=false;selectedEntryId=saved.id;render();const editor=$('#entry-detail .detail-edit');editor.open=true;$('#edit-concepts').focus();},'quiet small');edit.id='edit-preview-keywords';host.append(edit);return;
  }
  previewCandidates.forEach(candidate=>{
    const label=node('label','candidate');label.title=candidate.reasons.map(reason=>t(reason)).join(' · ');
    const check=node('input');check.type='checkbox';check.checked=previewChosen.has(candidate.normalized);check.disabled=!check.checked&&previewChosen.size>=MAX_ENTRY_KEYWORDS;check.dataset.keyword=candidate.normalized;
    check.addEventListener('change',()=>{check.checked?previewChosen.add(candidate.normalized):previewChosen.delete(candidate.normalized);renderPreview();});
    label.append(check,node('span','candidate-name',candidate.name));host.append(label);
  });
  if(!previewCandidates.length)host.append(node('span','hint',t('添加时可自行填写关键词。')));
  refocusKeyword(host,focused);
}
function applyPreview(value,activate=false){
  if(value)useKeywordRules();
  const identity=p=>[p?.tabId,p?.target?.url,p?.quote];
  const changed=JSON.stringify(identity(value))!==JSON.stringify(identity(preview));
  preview=value;
  if(changed&&value){$('#preview-status').classList.remove('new-arrival');void $('#preview-status').offsetWidth;$('#preview-status').classList.add('new-arrival');clearTimeout(arrivalTimer);arrivalTimer=setTimeout(()=>$('#preview-status').classList.remove('new-arrival'),8000);}
  if(changed){previewChosen.clear();}
  previewCandidates=preview?suggestConcepts({...preview.target,quote:preview.quote,concepts:state.concepts}):[];
  renderNextPaper();
  if(!draft){if(changed||activate){showPreview=Boolean(preview&&(followEnabled||preview.automatic===false));if(showPreview){selectedEntryId='';graphSelectedId='';}}render();if(changed)resetUpper();}
}
function applyFollow(status){
  followIntent=Boolean(status?.enabled);followGranted=Boolean(status?.granted);followEnabled=followIntent&&followGranted;
  $('#follow-toggle').setAttribute('aria-pressed',String(followEnabled));$('#follow-toggle').textContent=t('自动识别页面');
  if(!followEnabled){preview=null;showPreview=false;render();}
}
async function refreshFollow(){applyFollow(await send('follow-status'));}

// A project starts without a name the moment a reader keeps something; it is named when they save.
function untitledProject(){const now=new Date();return {name:`${t('未命名探索')} ${now.getMonth()+1}-${String(now.getDate()).padStart(2,'0')}`,question:'',untitled:true};}
async function newUntitled(){
  const current=currentProject();
  if(current?.untitled&&!entries().length){notice(t('已经是一个新的空探索，添加文献即可开始。'));return;}
  const result=await send('create-project',{input:untitledProject()});
  state=result.library;projectId=result.project.id;selectedEntryId='';graphSelectedId='';continuationParentId='';filterConcept=null;
  if(draft){draft.projectId=projectId;fillParents('');persistForm();}
  render();notice(t('已开始一个新探索，保存时再命名。'));
}
function suggestedProjectName(){
  const first=flattenTrail(entries())[0]?.entry;
  return (first&&(first.shortTitle||shortPaperTitle(documentFor(first)?.title)||documentFor(first)?.title)||'').slice(0,120);
}
function openFinish(){
  const project=currentProject();if(!project)return;
  const count=entries().length,roots=entries().filter(entry=>!entry.parentId).length;
  $('#finish-summary').textContent=count?t('已记录 {count} 篇文献、{roots} 个起点。命名后可随时继续添加。',{count,roots}):t('还没有文献。可以先命名，也可以稍后再来。');
  $('#project-name').value=project.untitled?suggestedProjectName():project.name;$('#new-question').value=project.question||'';
  $('#project-dialog').showModal();$('#project-name').focus();$('#project-name').select();
}
function renderFinish(){
  const project=currentProject(),count=entries().length,control=$('#finish-trail');
  control.hidden=!project;
  $('#save-status').textContent=!project?t('手动保存 · 本机'):project.untitled?t('尚未命名 · 已记录 {count} 篇',{count}):t('已保存 · {count} 篇',{count});
  if(!project)return;
  control.textContent=t(project.untitled?'命名并保存':'保存 / 导出');
  control.classList.toggle('primary',Boolean(project.untitled&&count));
  document.querySelector('footer').classList.toggle('unsaved',Boolean(project.untitled&&count));
}
// Each reason can say what it is for; the detail is optional and may name a saved paper, concept or author.
const reasonDetails=Object.fromEntries(ALL_REASONS.map(reason=>[reason.key,{label:reason.link.zh,hint:reason.hint,source:reason.source}]));
let reasonPreset='',justAddedId='',justAddedTimer,markMovedId='',markMovedTimer;
function reasonChoices(source){
  const saved=entries().map(entry=>documentFor(entry)).filter(Boolean);
  const values=source==='authors'?[...saved.flatMap(doc=>doc.authors||[]),...$('#draft-authors').value.split(/[;；\n]/)]
    :source==='concepts'?[...new Set(entries().flatMap(entry=>entry.conceptIds))].map(id=>state.concepts.find(concept=>concept.id===id)?.name)
    :saved.map(doc=>doc.citationLabel||shortPaperTitle(doc.title)||doc.title);
  return [...new Set(values.map(value=>String(value||'').trim()).filter(Boolean))].slice(0,200);
}
function composeReason(){
  return reasonPreset?composeReasonText(reasonPreset,$('#draft-reason-detail').value,getLanguage()):$('#draft-reason').value;
}
function renderReason(){
  document.querySelectorAll('[data-reason]').forEach(control=>control.setAttribute('aria-pressed',String(control.dataset.reason===reasonPreset)));
  const config=reasonDetails[reasonPreset];
  $('#reason-detail-row').hidden=!config;$('#draft-reason').hidden=Boolean(config);
  if(!config)return;
  $('#reason-detail-label').textContent=t(config.label);$('#draft-reason-detail').placeholder=t(config.hint);$('#draft-reason-detail').setAttribute('aria-label',`${t(reasonPreset)} · ${t(config.label)}`);
  const options=$('#reason-detail-options');options.replaceChildren(...reasonChoices(config.source).map(value=>{const option=node('option');option.value=value;return option;}));
}
// Recover the chosen reason and its detail from the stored text (also after a language switch or a restored form).
function restoreReason(){
  const parsed=parseReason($('#draft-reason').value);reasonPreset=parsed?.key||'';
  if(parsed){$('#draft-reason-detail').value=parsed.detail;$('#draft-reason').value=composeReason();}
  renderReason();
}
function fillParents(value=''){
  const select=$('#draft-parent');select.replaceChildren();const first=node('option','',t('＋ 新起点'));first.value='';select.append(first);
  entries().forEach(e=>{const o=node('option','',documentFor(e)?.title||t('未命名文献'));o.value=e.id;select.append(o);});select.value=value;
}
// Research tools (author–year, DOI, DOI lookup) appear on papers and scholarly pages only, including PDFs and citations.
let researchOpen=false;
function isScholarly(value){
  const target=value?.target||{};
  return Boolean(target.scholarly||target.doi||value?.pdfURL||value?.mode==='reference'||value?.mode==='citation'||/\.pdf(?:$|[?#])/i.test(target.url||''));
}
function setResearchLayer(open){
  researchOpen=Boolean(open);
  $('#draft-form').dataset.layer=researchOpen?'research':'plain';
  const toggle=$('#research-toggle');toggle.setAttribute('aria-expanded',String(researchOpen));
  // Posts, blogs and videos are not papers: the switch is offered only where a paper was recognised.
  toggle.hidden=!researchOpen&&!isScholarly(draft);
  toggle.textContent=t(researchOpen?'收起论文信息':'这是一篇论文？添加作者、年份和 DOI');
}
function openDraft(value){
  if(draft){renderNextPaper();return;}
  clearCaptureAccess();
  showPreview=false;$('#preview-screen').hidden=true;
  draft=value||{id:null,target:{title:'',url:''},quote:'',source:null,warnings:[]};chosen.clear();
  // On a video page with no selected text, the captions on screen at that moment become the quote, with their time.
  if(!draft.quote&&draft.media?.kind==='captions'){
    const text=draft.media.segments.map(segment=>segment.text).join('\n').trim();
    if(text){draft.quote=text;draft.mode='selection';draft.captureEvidence={...(draft.captureEvidence||{}),quote:text,media:draft.media};draft.warnings=[...(draft.warnings||[]),t('已读取视频 {time} 处的字幕。',{time:clock(draft.media.time)})];}
  }else if(!draft.quote&&draft.media?.kind==='video')draft.warnings=[...(draft.warnings||[]),t(draft.media.captionsAvailable?'打开视频字幕后再记下，可以带上此刻的字幕。':'这个视频没有可读取的字幕。')];
  draft.requestId=draft.requestId||draft.id||crypto.randomUUID();draft.writeContext={...writeContext(),...draft.writeContext};draft.projectId=draft.projectId||projectId;citationEdited=false;projectOptions();
  $('#draft-context').open=!draft.target?.url||draft.mode==='selection'||draft.mode==='reference';$('#draft-extra').open=false;$('#draft-short-title').placeholder=shortPaperTitle(draft.target?.title)||t('图中短标题（可自定）');
  reasonPreset='';$('#draft-reason-detail').value='';renderReason();
  setResearchLayer(isScholarly(draft));
  $('#library-screen').hidden=true;$('#draft-screen').hidden=false;$('#draft-title').value=draft.target?.title||'';$('#draft-url').value=draft.target?.url||'';$('#draft-citation-label').value=draft.target?.citationLabel||'';$('#draft-doi').value=draft.target?.doi||'';$('#draft-authors').value=(draft.target?.authors||[]).join('; ');$('#draft-year').value=draft.target?.year||'';$('#draft-short-title').value='';$('#draft-quote').value=draft.quote||'';$('#draft-reason').value='';$('#draft-question').value='';$('#custom-concept').value='';
  const source=$('#draft-source');source.replaceChildren();source.hidden=!draft.source;if(draft.source){source.append(node('div','source-title',t('来自 {title}',{title:draft.source.title||domain(draft.source.url)})));}
  if(draft.referenceText){source.hidden=false;source.append(node('p','reference-text',draft.referenceText));}
  $('#draft-warning').textContent=(draft.warnings||[]).map(warning=>t(warning)).join('\n');$('#draft-warning').hidden=!draft.warnings?.length;
  // A parent copied from the window's continuation is a default, not a choice: the page's origin may override it.
  draft.parentId=Object.hasOwn(draft,'parentId')&&draft.parentFrom!=='continuation'?draft.parentId:defaultParent(draft)?.id||draft.parentId||null;delete draft.parentFrom;fillParents(draft.parentId||'');
  refreshConcepts();if(draft.keyword){addChosenKeyword(draft.keyword);draft.keyword=null;}renderNextPaper();renderReadingActions();notice('');resetUpper();persistForm();
  doiForm.reset();if(!restoringForm&&researchOpen)doiForm.lookup();
  renderScreenText();if(!restoringForm)readScreenFor(draft);
}
// Reading text from the screen (local OCR). It starts by itself when the page shows little text and a large picture
// (a chart, canvas, slide or video frame), for a right-clicked image, and for a PDF page without a text layer. The
// lines come back as choices; nothing is saved until the reader confirms.
let screenText=null;
function screenRegion(value){
  if(!value||value.quote)return null;
  const viewport=value.visual?.viewport;
  if(value.visual?.needsOcr&&value.visual.region)return {...value.visual.region,viewport};
  if(value.media?.kind==='video'&&value.media.region)return {...value.media.region,viewport};
  if(value.pdf&&value.pdf.textAvailable===false)return {x:0,y:0,width:viewport?.width||0,height:viewport?.height||0,viewport};
  return null;
}
function renderScreenText(){
  const box=$('#draft-ocr'),state=screenText&&draft&&screenText.draftId===draft.id?screenText:null;
  box.hidden=!state;if(!state)return;
  $('#draft-ocr-status').textContent=state.status||'';
  $('#draft-ocr-allow').hidden=state.phase!=='access';
  const lines=$('#draft-ocr-lines');lines.replaceChildren();
  const quote=$('#draft-quote').value;
  for(const line of state.lines||[]){const item=node('button','ocr-line',line.text);item.type='button';item.setAttribute('aria-pressed',String(quote.includes(line.text)));item.addEventListener('click',()=>pickScreenLine(line.text));lines.append(item);}
  $('#draft-ocr-all').hidden=!(state.lines||[]).length;
}
function pickScreenLine(text){
  const field=$('#draft-quote'),value=field.value;
  field.value=value.includes(text)?value.replace(text,'').replace(/\n{2,}/g,'\n').trim():[value.trim(),text].filter(Boolean).join('\n');
  field.dispatchEvent(new Event('input',{bubbles:true}));renderScreenText();
}
async function readScreenFor(value){
  const region=screenRegion(value);if(!region||!value?.id)return;
  screenText={draftId:value.id,phase:'running',status:t('正在读取画面中的文字…'),lines:[],region};renderScreenText();
  try{
    const {job}=await send('read-screen',{windowId,draftId:value.id,region});
    if(screenText?.draftId!==value.id)return;
    screenText.jobId=job.id;watchScreenJob(value.id,job.id);
  }catch(error){
    if(screenText?.draftId!==value.id)return;
    Object.assign(screenText,error.code==='SCREEN_ACCESS_REQUIRED'?{phase:'access',status:errorMessage(error.code)}:{phase:'failed',status:translateError(error.message)});renderScreenText();
  }
}
async function watchScreenJob(draftId,jobId){
  // Failures are reported by the job's state; text arrives by the ocr-result message.
  for(let tries=0;tries<120&&screenText?.jobId===jobId&&screenText.phase==='running';tries++){
    await new Promise(resolve=>setTimeout(resolve,2000));
    const jobs=await send('processing-status',{windowId}).catch(()=>[]);
    const job=(Array.isArray(jobs)?jobs:jobs?.jobs||[]).find(item=>item.id===jobId);
    if(job&&job.state==='failed'&&screenText?.jobId===jobId){Object.assign(screenText,{phase:'failed',status:job.resultCode==='NO_TEXT'?t('画面中没有读到文字。'):t('没能读取画面文字，可以手动填写。')});renderScreenText();return;}
  }
}
chrome.runtime.onMessage.addListener(message=>{
  if(message?.windowId!==windowId||!screenText)return;
  if(message.type==='ocr-progress'&&screenText.phase==='running'){
    const mb=value=>(value/1048576).toFixed(1);
    screenText.status=t('首次使用：正在下载本地文字识别模型（{loaded} / {total} MB），之后不再下载。',{loaded:mb(message.loaded),total:message.total?mb(message.total):'?'});renderScreenText();
  }
  if(message.type==='ocr-result'&&message.jobId===screenText.jobId){
    Object.assign(screenText,{phase:'done',text:message.text,lines:message.lines||[],status:(message.lines||[]).length?t('从画面读到这些文字，点选放入引用：'):t('画面中没有读到文字。')});renderScreenText();
  }
});
$('#draft-ocr-all').addEventListener('click',()=>{if(!screenText?.text)return;const field=$('#draft-quote');field.value=screenText.text;field.dispatchEvent(new Event('input',{bubbles:true}));renderScreenText();});
$('#draft-ocr-allow').addEventListener('click',guard(async()=>{
  // The permission request needs this click; afterwards reading starts again by itself.
  if(await chrome.permissions.request({origins:['<all_urls>']}))await readScreenFor(draft);
}));
// The page's reading context only feeds keyword suggestions; it is never sent for saving.
const readingFree=target=>{if(!target||typeof target!=='object')return target;const {context,...rest}=target;return rest;};
function draftSuggestions(){
  useKeywordRules();
  // Metadata belongs to the captured article, never to a manually substituted URL or DOI.
  const target=draft?.target||{};
  const sameTarget=sameURL($('#draft-url').value,target.url)||(!$('#draft-url').value&&!target.url);
  const sameDOI=$('#draft-doi').value.trim()===(target.doi||'');
  const article={...sameTarget&&sameDOI?target:{},title:$('#draft-title').value,concepts:state.concepts},quote=$('#draft-quote').value;
  // Everything the rules can offer, best first: phrases from the quoted sentence, then the article's own terms.
  const pool=suggestConcepts({...article,quote},20);
  // With a quote, the list is filled only with the article's own topics: its title, its author keywords on scholarly
  // pages, and elsewhere only the site's tags that share a word with the quote.
  const scholarly=isScholarly({target:article});
  if(quote.trim())for(const item of suggestConcepts(article,20))if(item.reasons.some(reason=>reason==='文章标题'||reason==='已有概念'||reason==='文章关键词'&&(scholarly||sharesWordWith(item.name,quote)))&&!pool.some(known=>known.normalized===item.normalized))pool.push(item);
  return pool;
}
const SUGGESTION_PAGE=5;let suggestionPage=0,suggestionKey='';
function refreshConcepts(advance=false){
  const selected=candidates.filter(candidate=>chosen.has(candidate.normalized));
  const pool=draftSuggestions(),key=pool.map(item=>item.normalized).join('|'),pages=Math.max(1,Math.ceil(pool.length/SUGGESTION_PAGE));
  // New input starts from the best suggestions again; the Suggest button moves on to the next ones.
  if(key!==suggestionKey){suggestionKey=key;suggestionPage=0;}
  else if(advance===true){
    if(pages<2){notice(t('没有更多建议了，可在下方自行添加关键词。'));return;}
    suggestionPage=(suggestionPage+1)%pages;
  }
  if(suggestionPage>=pages)suggestionPage=0;
  candidates=pool.slice(suggestionPage*SUGGESTION_PAGE,(suggestionPage+1)*SUGGESTION_PAGE);
  for(const candidate of selected)if(!candidates.some(item=>item.normalized===candidate.normalized))candidates.push(candidate);
  renderCandidates();
}
let suggestionTimer;
function scheduleSuggestions(){
  clearTimeout(suggestionTimer);const activeDraft=draft;
  suggestionTimer=setTimeout(()=>{if(draft&&draft===activeDraft)refreshConcepts();},220);
}
// A list drawn again keeps the keyboard on the same keyword (Q-07).
const focusedKeyword=host=>host.contains(document.activeElement)?document.activeElement.dataset.keyword:undefined;
const refocusKeyword=(host,keyword)=>{if(keyword!==undefined)[...host.querySelectorAll('input[data-keyword]')].find(input=>input.dataset.keyword===keyword)?.focus();};
function renderCandidates(){
  const host=$('#candidate-list'),focused=focusedKeyword(host);host.replaceChildren();
  candidates.forEach(candidate=>{
    const label=node('label','candidate');label.title=candidate.reasons.map(reason=>t(reason)).join(' · ');const check=node('input');check.type='checkbox';check.checked=chosen.has(candidate.normalized);check.disabled=!check.checked&&chosen.size>=MAX_ENTRY_KEYWORDS;check.dataset.keyword=candidate.normalized;check.addEventListener('change',()=>{check.checked?chosen.add(candidate.normalized):chosen.delete(candidate.normalized);renderCandidates();});
    const text=node('span','candidate-name',candidate.name);label.append(check,text);host.append(label);
  });
  if(!candidates.length)host.append(node('p','hint',t('暂未找到关键词，可自行添加。')));
  refocusKeyword(host,focused);selectionCount();
}
function selectionCount(){$('#selected-count').textContent=t('已选 {count}/2',{count:chosen.size});persistForm();}
// When the form closes, the keyboard goes to the step just saved, or after a cancel to the add button (Q-07).
function restoreFocus(saved){
  const active=document.activeElement;if(active&&active!==document.body&&active.offsetParent!==null)return;
  const order=saved?['#entry-detail','#prepare-preview','#capture-page']:['#prepare-preview','#capture-page','#entry-detail'];
  for(const id of [...order,'#search']){const target=$(id);if(target&&target.offsetParent!==null&&!target.disabled){target.focus({preventScroll:true});return;}}
}
async function closeDraft(discard=true){
  if(discard&&busy)return;
  await doiForm.cancel();
  if(discard&&draft?.id)await send('discard-draft',{windowId,id:draft.id});
  const changed=preview&&!sameURL(preview.target?.url,draft?.target?.url);draft=null;showPreview=Boolean((discard||changed)&&preview&&followEnabled);candidates=[];chosen.clear();$('#draft-screen').hidden=true;$('#library-screen').hidden=false;await clearForm();render();resetUpper();
  await pendingDraft();
  if(!draft)restoreFocus(!discard);
}
async function receiveDraft(value){
  const saved=value.mode==='keyword'&&findSavedEntry(state,projectId,value.target,selectedEntryId);
  if(!saved){openDraft(value);return;}
  showPreview=false;selectedEntryId=saved.id;
  const values=detailEdits.get(saved.id)||{reason:shownReason(saved),question:saved.question,status:saved.status,shortTitle:saved.shortTitle||'',concepts:namesFor(saved).join(', ')};
  const keyword=value.keyword,existing=values.concepts.split(/[,，\n]/).map(v=>v.trim()).filter(Boolean),normalized=normalizeConceptName(keyword);
  const hasKeyword=existing.some(name=>normalizeConceptName(name)===normalized),full=!hasKeyword&&existing.length>=MAX_ENTRY_KEYWORDS;
  if(!hasKeyword&&!full)detailEdits.set(saved.id,{...values,concepts:[...existing,keyword].join(', ')});
  render();$('#entry-detail .detail-edit').open=true;$('#edit-concepts').focus();
  await send('discard-draft',{windowId,id:value.id});
  notice(t(full?'每篇文献最多 2 个关键词，请先取消一个。':'关键词已放入编辑框，保存修改后生效。'),full);
}
async function pendingDraft(){
  if(preparing)return;
  const value=await send('get-draft',{windowId});
  if(preparing)return;
  if(value&&draft){if(!draft.id&&sameURL(value.target?.url,draft.target?.url)){draft.id=value.id;persistForm();}return;}
  if(value&&!draft)await receiveDraft(value);
}
function clearCaptureAccess(){captureAccess=null;$('#capture-access').hidden=true;}
function captureAccessMessage(key){$('#capture-access-message').dataset.i18n=key;$('#capture-access-message').textContent=t(key);}
// A form filled in by hand is a draft in the background too, so its typing is kept.
async function openManual(){
  if(draft)return;
  try{const value=await send('open-manual',{windowId});if(!draft)openDraft(value);}
  catch(error){if(error.code==='DRAFT_PENDING'&&error.details?.draft){if(!draft)openDraft(error.details.draft);return;}throw error;}
}
async function captureCurrent(tabId,carry={}){
  try{
    const captured=await send('capture',{windowId,...(Number.isInteger(tabId)?{tabId}:{})});
    // Another draft is open in this window: the capture waits as the pending action (shown by syncDraft).
    if(captured.pendingAction)return;
    const value={...carry,...captured};if(!value.source&&carry.source)value.source=carry.source;
    const parent=defaultParent(value);
    if(!draft)openDraft(parent?{...value,parentId:parent.id}:value);
  }catch(error){
    if(error.code==='DRAFT_PENDING'&&error.details?.draft){if(!draft)openDraft(error.details.draft);return;}
    if(error.code!=='PAGE_ACCESS_REQUIRED'||!Number.isInteger(error.details?.tabId)){await openManual();notice(t('未能自动读取，可在表单中填写。'));return;}
    captureAccess={tabId:error.details.tabId};
    captureAccessMessage('Chrome 需要你允许网站访问。授权后继续添加，确认后才保存。');
    $('#capture-access').hidden=false;notice('');resetUpper();
  }
}
function confirmDialog(title,text,yes=t('确认')){
  $('#confirm-title').textContent=title;$('#confirm-text').textContent=text;$('#confirm-yes').textContent=yes;
  return new Promise(resolve=>{const dialog=$('#confirm-dialog');let answer=false;$('#confirm-yes').onclick=()=>{answer=true;dialog.close();};$('#confirm-no').onclick=()=>dialog.close();dialog.addEventListener('close',()=>resolve(answer),{once:true});dialog.showModal();});
}
function download(text,name,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
let exportTarget='',exportSelection=null;
const exportNames={zotero:'Zotero',endnote:'EndNote',obsidian:'Obsidian'};
const exportInstructions={zotero:'Zotero：在「文件 → 导入」中选择下载的 RIS 文件。阅读语境保存在文献笔记中。',endnote:'EndNote：导入下载的 RIS 文件，选择 Reference Manager (RIS) 和 UTF-8。阅读语境保存在 Notes 中。',obsidian:'Obsidian：解压 ZIP，将整个 Research Trail 文件夹放入 vault 根目录，打开项目中的 Index.md。'};
function renderExportScope(){
  const project=state.projects.find(item=>item.id===exportSelection?.projectId);
  const records=state.entries.filter(item=>item.projectId===project?.id&&($('#export-scope').value==='project'||item.id===exportSelection?.entryId));
  $('#export-context').textContent=t('{project} · {papers} 篇文献 · {entries} 条阅读语境',{project:projectLabel(project),papers:new Set(records.map(item=>item.documentId)).size,entries:records.length});
  $('#download-export').disabled=!records.length;$('#export-error').hidden=true;
}
function openExport(target){
  $('.data-menu').open=false;
  if(!currentProject())throw new Error(t('选择要导出的项目。'));
  if(!entries().length)throw new Error(t('当前项目没有已保存文献可导出。'));
  exportTarget=target;exportSelection={projectId,entryId:selectedEntryId};
  $('#export-title').textContent=t('导出到 {target}',{target:exportNames[target]});
  $('#export-instructions').textContent=t(exportInstructions[target]);
  $('#export-scope option[value="entry"]').disabled=!entries().some(item=>item.id===selectedEntryId);
  $('#export-scope').value='project';renderExportScope();$('#export-dialog').showModal();
}
function applyLanguage(){
  const upperScroll=$('#upper-pane').scrollTop;
  notice('');
  translateStatic();
  $('#language-toggle').textContent=getLanguage()==='zh'?'EN':'ZH';
  $('#follow-toggle').textContent=t('自动识别页面');
  render();
  referenceUI.render();
  if(draft){
    $('#draft-short-title').placeholder=shortPaperTitle($('#draft-title').value)||t('图中短标题（可自定）');
    $('#draft-warning').textContent=(draft.warnings||[]).map(warning=>t(warning)).join('\n');
    if(draft.source)$('#draft-source .source-title').textContent=t('来自 {title}',{title:draft.source.title||domain(draft.source.url)});
    renderCandidates();doiForm.render();
  }
  if(reasonPreset){$('#draft-reason').value=composeReason();renderReason();}else restoreReason();
  $('#upper-pane').scrollTop=upperScroll;
}
$('#language-toggle').addEventListener('click',guard(async()=>{
  const control=$('#language-toggle');control.disabled=true;
  try{await setLanguage(getLanguage()==='zh'?'en':'zh');applyLanguage();}finally{control.disabled=false;}
}));

$('#follow-toggle').addEventListener('click',guard(async()=>{
  const b=$('#follow-toggle');b.disabled=true;
  try{
    if(!followEnabled){const granted=await chrome.permissions.request({origins:['http://*/*','https://*/*']});if(!granted){notice(t('未启用跟随，仍可手动添加。'));return;}}
    await send('set-follow',{enabled:!followEnabled});await refreshFollow();
    if(followEnabled)applyPreview(await send('get-preview',{windowId}),true);
  }finally{b.disabled=false;}
}));
$('#preview-library').addEventListener('click',()=>{showPreview=false;render();resetUpper();});
const clock=seconds=>{const value=Math.max(0,Math.floor(Number(seconds)||0)),h=Math.floor(value/3600),m=Math.floor(value%3600/60),sec=String(value%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${sec}`:`${m}:${sec}`;};
async function preparePreview(parentOverride){
  if(!preview||draft||preparing)return;
  // A video changes from second to second: read it again now rather than reuse the earlier preview.
  if(preview.media){const origin=preview.origin,source=preview.source;await captureCurrent(undefined,{origin,source});if(parentOverride!==undefined&&draft){draft.parentId=parentOverride;fillParents(parentOverride||'');persistForm();}return;}
  preparing=true;$('#prepare-preview').disabled=true;
  try{
    const picked=new Set(previewChosen),snapshot=structuredClone(preview);
    const value=await send('stage-draft',{windowId,draft:snapshot});
    if(value.pendingAction)return;
    openDraft({...value,parentId:parentOverride===undefined?defaultParent(snapshot)?.id||null:parentOverride});chosen=new Set(candidates.filter(c=>picked.has(c.normalized)).map(c=>c.normalized));renderCandidates();
  }catch(error){if(error.code==='DRAFT_PENDING'&&error.details?.draft)openDraft(error.details.draft);else throw error;}
  finally{preparing=false;$('#prepare-preview').disabled=false;}
}
$('#prepare-preview').addEventListener('click',guard(()=>preparePreview()));
$('#new-start').addEventListener('click',guard(async()=>{if(preview)await preparePreview(null);else{await captureCurrent();if(draft){fillParents('');persistForm();}}}));
$('#refresh-page').addEventListener('click',guard(async()=>{const b=$('#refresh-page');b.disabled=true;b.classList.add('refreshing');try{if(!followGranted){const granted=await chrome.permissions.request({origins:['http://*/*','https://*/*']});if(!granted)return;await refreshFollow();}const value=await send('refresh-preview',{windowId});if(value)applyPreview({...value,automatic:false},true);else notice(t('页面暂不可读，请稍后刷新或手动添加。'),true);}finally{b.disabled=false;b.classList.remove('refreshing');}}));
function attentionVisibility(){$('#attention-stack').hidden=['#next-paper','#pending-action','#stale-draft','#recoverable-draft'].every(id=>$(id).hidden);}
function renderNextPaper(){
  const host=$('#next-paper'),visible=Boolean(!pendingAction&&draft&&preview&&!sameURL(draft.target?.url,preview.target?.url));
  const title=preview?.target?.title||t('未识别标题');
  const changed=host.hidden===visible||$('#next-paper-title').textContent!==title;
  host.hidden=!visible;$('#next-paper-title').textContent=title;
  if(visible&&changed){host.classList.remove('attention-arrival');void host.offsetWidth;host.classList.add('attention-arrival');}
  attentionVisibility();
}
function renderPendingAction(){
  $('#pending-action').hidden=!pendingAction;
  if(pendingAction){
    const keyword=pendingAction.kind==='keyword',quote=pendingAction.kind==='selection',same=(quote||keyword)&&pendingAction.sameTarget&&Boolean(draft);
    $('#pending-action-title').textContent=t(keyword?'已收到关键词':quote?'已收到选中文字':'新的添加请求');
    $('#pending-action-quote').textContent=pendingAction.draft?.keyword||pendingAction.draft?.quote||pendingAction.draft?.target?.title||'';
    $('#pending-action-quote').title=pendingAction.draft?.target?.title||'';
    $('#pending-action-note').textContent=t(!draft?'确认添加后才保存。':same?(keyword?'加入草稿的关键词，其余填写内容保留。':'替换草稿中的原文，其余填写内容保留。'):'当前草稿仍保留；切换会放弃其中未保存的内容。');
    $('#accept-pending-action').textContent=t(!draft?(quote?'使用这段文字':'打开待确认表单'):same?(keyword?'添加为关键词':'使用这段文字'):quote?'放弃草稿并使用选文':'放弃草稿并切换');
  }
  renderNextPaper();
}
$('#dismiss-pending-action').addEventListener('click',guard(async()=>{
  if(!pendingAction)return;
  await send('dismiss-pending-action',{windowId,id:pendingAction.id});pendingAction=null;renderPendingAction();
}));
$('#accept-pending-action').addEventListener('click',guard(async()=>{
  if(!pendingAction||busy)return;
  const action=pendingAction,mode=action.sameTarget&&draft?(action.kind==='keyword'?'keyword':action.kind==='selection'?'quote':'replace'):'replace';
  if(mode==='keyword'&&!chosen.has(normalizeConceptName(action.draft.keyword))&&chosen.size>=MAX_ENTRY_KEYWORDS){notice(t('每篇文献最多 2 个关键词，请先取消一个。'),true);return;}
  const control=$('#accept-pending-action');control.disabled=true;
  try{
    await doiForm.cancel();await flushForm();
    const result=await send('accept-pending-action',{windowId,id:action.id,draftId:draft?.id||null,mode});
    pendingAction=null;
    if(result.mode==='keyword'&&draft){draft.id=result.draft.id;addChosenKeyword(result.draft.keyword);persistForm();renderPendingAction();notice(t('关键词已放入表单，确认后保存。'));
    }else if(result.mode==='quote'&&draft){
      draft.id=result.draft.id;draft.mode='selection';draft.source=null;draft.quote=result.draft.quote;$('#draft-quote').value=result.draft.quote;
      $('#draft-context').open=true;$('#draft-source').replaceChildren();$('#draft-source').hidden=true;
      refreshConcepts();persistForm();renderPendingAction();
      $('#draft-quote').scrollIntoView({block:'center'});notice(t('选中文字已放入表单，确认添加后保存。'));
    }else{
      draft=null;await clearForm();await receiveDraft(result.draft);renderPendingAction();
    }
  }finally{control.disabled=false;}
}));
// The background owns drafts. Whenever this window's draft changes, its snapshot brings the draft part again.
let staleDraft=false,recoverable=[];
async function syncDraft(value){
  pendingAction=value.pending;staleDraft=Boolean(value.stale);
  // A snapshot can be older than a draft this form opened a moment ago: ask once more before closing the form.
  if(!value.draft&&draft?.id&&!busy&&!(await send('draft-state',{windowId})).draft&&draft?.id&&!busy){
    // Saved, discarded or deleted outside this form; a clear or purge says why in a notice.
    draft=null;candidates=[];chosen.clear();$('#draft-screen').hidden=true;showPreview=Boolean(preview&&(followEnabled||preview.automatic===false));render();
  }
  renderPendingAction();renderStaleDraft();
  if(value.draft&&!draft)await pendingDraft();
}
// After a restore: the open draft is kept but must be matched to the current data before it can be saved.
function renderStaleDraft(){$('#stale-draft').hidden=!(staleDraft&&draft);attentionVisibility();}
$('#rematch-draft').addEventListener('click',guard(async()=>{
  if(!draft?.id||busy)return;
  const result=await send('rematch-draft',{windowId,draftId:draft.id});
  state=await send('library');
  draft.writeContext={...writeContext(),...result.writeContext};
  if(!state.projects.some(p=>p.id===draft.projectId))draft.projectId=state.projects.some(p=>p.id===projectId)?projectId:'';
  staleDraft=false;projectOptions();render();persistForm();
}));
$('#discard-stale-draft').addEventListener('click',guard(()=>closeDraft()));
// After a browser restart: a draft no window took back automatically, offered to this window.
async function refreshRecoverable(){recoverable=await send('get-recoverable');renderRecoverable();}
function renderRecoverable(){
  const item=!draft&&recoverable[0];$('#recoverable-draft').hidden=!item;
  if(item){
    $('#recoverable-draft-title').textContent=recoverable.length>1?t('有 {count} 条未保存的草稿',{count:recoverable.length}):t('有一条未保存的草稿');
    $('#recoverable-draft-paper').textContent=item.title||item.url||t('未识别标题');
  }
  attentionVisibility();
}
$('#claim-draft').addEventListener('click',guard(async()=>{
  const item=recoverable[0];if(!item||draft)return;
  const value=await send('claim-draft',{windowId,draftId:item.id}),form=await send('get-form',{windowId});
  if(form?.draft&&form.fields)restoreForm({...form,draft:{...form.draft,id:value.id}});else if(!draft)await receiveDraft(value);
  await refreshRecoverable();
}));
$('#discard-recoverable').addEventListener('click',guard(async()=>{
  const item=recoverable[0];if(!item)return;
  await send('discard-recoverable',{draftId:item.id});await refreshRecoverable();
}));
$('#switch-paper').addEventListener('click',guard(async()=>{if(!preview||busy)return;await closeDraft();await preparePreview();}));
$('#reason-presets').addEventListener('click',event=>{const b=event.target.closest('[data-reason]');if(!b)return;reasonPreset=reasonPreset===b.dataset.reason?'':b.dataset.reason;$('#draft-reason-detail').value='';$('#draft-reason').value=reasonPreset?composeReason():'';renderReason();persistForm();if(reasonPreset)$('#draft-reason-detail').focus({preventScroll:true});});
$('#draft-reason-detail').addEventListener('input',()=>{$('#draft-reason').value=composeReason();});
$('#draft-citation-label').addEventListener('input',()=>{citationEdited=true;});
const fitTitle=()=>{const field=$('#draft-title');if(CSS.supports('field-sizing','content'))return;field.style.height='auto';field.style.height=`${field.scrollHeight+2}px`;};
$('#draft-title').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();$('#draft-form').requestSubmit($('#save-draft'));}});
$('#draft-title').addEventListener('input',()=>{$('#draft-title').value=$('#draft-title').value.replace(/[\r\n]+/g,' ');fitTitle();$('#draft-short-title').placeholder=shortPaperTitle($('#draft-title').value)||t('图中短标题（可自定）');});
function refreshCitationFromAuthors(){
  if(citationEdited)return;
  const names=$('#draft-authors').value.split(/[;；\n]/).map(value=>value.trim()).filter(Boolean);
  const surname=value=>value.includes(',')?value.split(',')[0].trim():value.split(/\s+/).at(-1);
  const author=names.length>2?`${surname(names[0])} et al.`:names.map(surname).join(' & ');
  $('#draft-citation-label').value=author?`${author}${$('#draft-year').value?` (${$('#draft-year').value})`:''}`:'';
}
$('#draft-authors').addEventListener('input',refreshCitationFromAuthors);$('#draft-year').addEventListener('input',refreshCitationFromAuthors);
$('#draft-reason').addEventListener('input',()=>{if(reasonPreset){reasonPreset='';renderReason();}});
$('#research-toggle').addEventListener('click',()=>{setResearchLayer(!researchOpen);if(researchOpen){doiForm.render();doiForm.lookup();$('#draft-citation-label').focus();}else $('#draft-title').focus();persistForm();});
$('#draft-form').addEventListener('input',persistForm);$('#draft-form').addEventListener('change',persistForm);
$('#draft-form').addEventListener('invalid',event=>{event.target.closest('details')?.setAttribute('open','');},true);
$('#new-project').addEventListener('click',guard(newUntitled));$('#finish-trail').addEventListener('click',openFinish);$('#cancel-project').addEventListener('click',()=>$('#project-dialog').close());
$('#project-form').addEventListener('submit',guard(async event=>{
  event.preventDefault();const b=event.submitter;b.disabled=true;
  try{
    const result=await send('update-project',{id:projectId,patch:{name:$('#project-name').value,question:$('#new-question').value}});
    state=result.library;$('#project-dialog').close();render();notice(t('已保存：{name}',{name:result.project.name}));
    // Saving and exporting are one closing step; the export keeps its own scope dialog.
    const target=b.dataset.finishExport;
    if(target==='markdown'||target==='docx')await exportDocument(target);else if(target)openExport(target);
  }finally{b.disabled=false;}
}));
$('#project-select').addEventListener('change',()=>{const value=$('#project-select').value;if(value==='__new__'){projectOptions();guard(newUntitled)();return;}graphSelectedId='';continuationParentId='';projectId=value;if(draft){draft.projectId=projectId;fillParents('');}selectedEntryId='';filterConcept=null;render();persistForm();});
$('#path-tab').addEventListener('click',()=>{mode='path';selectedEntryId='';graphSelectedId='';filterConcept=null;render();});$('#concept-tab').addEventListener('click',()=>{mode='concept';selectedEntryId='';graphSelectedId='';filterConcept=null;render();});
// Arrow keys move between the two tabs without switching (one Tab stop); Enter or Space switches, like a click.
$('.view-nav').addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const other=document.activeElement===$('#path-tab')?$('#concept-tab'):$('#path-tab');const target=e.key==='Home'?$('#path-tab'):e.key==='End'?$('#concept-tab'):other;$('#path-tab').tabIndex=target===$('#path-tab')?0:-1;$('#concept-tab').tabIndex=target===$('#concept-tab')?0:-1;target.focus();}});
$('#search').addEventListener('input',()=>{selectedEntryId='';graphSelectedId='';filterConcept=null;render();});
$('#capture-page').addEventListener('click',guard(async()=>{
  if(draft)return;const b=$('#capture-page');b.disabled=true;
  try{
    // Keep the native permission request within this user gesture.
    if(followIntent&&!followGranted){await chrome.permissions.request({origins:['http://*/*','https://*/*']});await refreshFollow();}
    clearCaptureAccess();
    if(preview&&followEnabled)await preparePreview();else await captureCurrent();
  }finally{b.disabled=false;}
}));
$('#authorize-capture').addEventListener('click',guard(async()=>{
  const pending=captureAccess;if(!pending||draft)return;
  const b=$('#authorize-capture');b.disabled=true;
  try{
    // Request directly within this click so Chrome can show its native permission prompt.
    const granted=await chrome.permissions.request({origins:['http://*/*','https://*/*']});
    if(captureAccess!==pending||draft)return;
    if(!granted){captureAccessMessage('未获授权。可重新授权，或手动填写。');return;}
    clearCaptureAccess();await captureCurrent(pending.tabId);
  }finally{b.disabled=false;}
}));
$('#capture-access-manual').addEventListener('click',guard(openManual));
$('#cancel-draft').addEventListener('click',guard(()=>closeDraft()));$('#refresh-concepts').addEventListener('click',()=>refreshConcepts(true));
for(const id of ['#draft-title','#draft-quote','#draft-url','#draft-doi'])$(id).addEventListener('input',scheduleSuggestions);
function addChosenKeyword(name){
  name=name.trim();if(!name)return false;const normalized=normalizeConceptName(name);
  if(!chosen.has(normalized)&&chosen.size>=MAX_ENTRY_KEYWORDS){notice(t('每篇文献最多 2 个关键词，请先取消一个。'),true);return false;}
  if(!candidates.some(c=>c.normalized===normalized))candidates.push({name,normalized,reasons:['手动补充']});chosen.add(normalized);renderCandidates();return true;
}
$('#add-concept').addEventListener('click',()=>{if(addChosenKeyword($('#custom-concept').value))$('#custom-concept').value='';});
$('#custom-concept').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('#add-concept').click();}});
$('#draft-title').required=false;
function validDraft(){
  if(!$('#draft-title').value.trim()&&!$('#draft-url').value.trim()){notice(t('请填写标题或链接。'),true);return false;}
  if(!$('#draft-form').reportValidity())return false;
  if(chosen.size>MAX_ENTRY_KEYWORDS){notice(t('每篇文献最多 2 个关键词，请先取消一个。'),true);return false;}
  return true;
}
async function commitDraft(newProject,deferred=false){
  if(!draft||busy)return;
  busy=true;projectOptions();$('#save-draft').disabled=true;$('#cancel-draft').disabled=true;
  try{
    await doiForm.cancel();await flushForm();
    const quote=$('#draft-quote').value.trim();const source=draft.source?{...draft.source,quote,anchor:quote===(draft.source.quote||'')?draft.source.anchor:{exact:quote,prefix:'',suffix:'',fragment:''}}:null;
    const result=await send(deferred?'defer-entry':'save-entry',{windowId,context:draft.writeContext,draftId:draft.id,requestId:draft.requestId,...(screenText?.draftId===draft.id&&screenText.jobId&&screenText.text&&$('#draft-quote').value.trim()&&screenText.text.includes($('#draft-quote').value.trim())?{ocrJobId:screenText.jobId}:{}),...(newProject?{newProject}:{}),input:{evidence:draft.captureEvidence?{...draft.captureEvidence,original:readingFree(draft.captureEvidence.original)}:null,doiLookup:draft.doiLookup?.provenance||null,projectId:draft.projectId||projectId,shortTitle:$('#draft-short-title').value.trim(),target:{...readingFree(draft.target),title:$('#draft-title').value.trim(),citationLabel:$('#draft-citation-label').value.trim(),url:$('#draft-url').value.trim(),doi:$('#draft-doi').value.trim(),authors:$('#draft-authors').value.split(/[;；\n]/).map(value=>value.trim()).filter(Boolean),year:$('#draft-year').value.trim()},source,quote,parentId:newProject?null:$('#draft-parent').value||null,reason:$('#draft-reason').value,question:$('#draft-question').value,conceptNames:candidates.filter(c=>chosen.has(c.normalized)).map(c=>c.name)}});
    state=result.library;if(!result.entry){await closeDraft(false);render();notice(t('这条记录已移除。'));return;}
    projectId=result.entry.projectId;selectedEntryId=result.entry.id;graphSelectedId=result.entry.id;if(!deferred)continuationParentId=result.entry.id;justAddedId=result.entry.id;clearTimeout(justAddedTimer);justAddedTimer=setTimeout(()=>{justAddedId='';},1600);await closeDraft(false);notice(t(deferred?'已留待探索。':'已添加。'));
  }finally{busy=false;projectOptions();$('#save-draft').disabled=false;$('#cancel-draft').disabled=false;}
}
$('#draft-form').addEventListener('submit',guard(async event=>{event.preventDefault();if(busy||!validDraft())return;await commitDraft(projectId?undefined:untitledProject());}));
const deferDraft=button(t('留待探索'),async()=>{if(busy||!validDraft())return;if(!projectId){notice(t('先选择一次探索。'),true);return;}await commitDraft(undefined,true);},'quiet');deferDraft.id='defer-draft';deferDraft.dataset.i18n='留待探索';$('#save-draft').after(deferDraft);
$('#export-json').addEventListener('click',guard(async()=>{const file=await exportBackupFile(send);download(file,`wend-${new Date().toISOString().slice(0,10)}.json`,'application/json');$('.data-menu').open=false;}));
// A readable write-up of the current trail, in reading order.
async function exportDocument(format){
  $('.data-menu').open=false;
  if(!currentProject()||!entries().length){notice(t('这个探索里还没有文献。'),true);return;}
  const result=createTrailDocument(await send('library-v2'),{projectId,format,language:getLanguage()});
  download(result.content,result.name,result.type);notice(t('导出文件已准备下载。'));
}
$('#export-markdown').addEventListener('click',guard(()=>exportDocument('markdown')));
$('#export-docx').addEventListener('click',guard(()=>exportDocument('docx')));
for(const target of Object.keys(exportNames))$(`#export-${target}`).addEventListener('click',guard(()=>openExport(target)));
$('#cancel-export').addEventListener('click',()=>$('#export-dialog').close());
$('#export-scope').addEventListener('change',renderExportScope);
$('#export-form').addEventListener('submit',async event=>{
  event.preventDefault();if($('#download-export').disabled)return;
  const options={target:exportTarget,scope:$('#export-scope').value,...exportSelection,language:getLanguage()};
  $('#download-export').disabled=true;$('#export-scope').disabled=true;$('#export-error').hidden=true;
  try{
    const latest=await send('library-v2');
    const result=createLibraryExport(latest,options);
    download(result.content,result.name,result.type);$('#export-dialog').close();notice(t('导出文件已准备下载。'));
  }catch(error){$('#export-error').textContent=translateError(error.message||String(error));$('#export-error').hidden=false;}
  finally{$('#download-export').disabled=false;$('#export-scope').disabled=false;}
});
$('#import-json').addEventListener('click',()=>{if(draft){notice(t('请先保存或取消当前添加。'),true);return;}$('#import-file').value='';$('#import-file').click();$('.data-menu').open=false;});
$('#import-file').addEventListener('change',guard(async()=>{
  if(draft){notice(t('请先保存或取消当前添加。'),true);return;}
  const file=$('#import-file').files[0];if(!file)return;
  let parsed;try{parsed=JSON.parse(await file.text());}catch{throw new Error(t('这个文件不是 Faino 备份。'));}
  const {library:data}=await readBackup(parsed);
  const context=writeContext();
  if(!await confirmDialog(t('用备份替换当前资料库？'),t('备份包含 {projects} 个任务、{entries} 条记录。当前资料库将被替换。替换前会自动保留一份，之后可在“…”菜单中撤销恢复。',{projects:data.projects.length,entries:data.entries.length}),t('替换并恢复')))return;
  // Each image travels in its own message; the worker restores them together with the library.
  showLibrary(await restoreBackupFile((type,extra)=>send(type,{...extra,context}),parsed));notice(t('备份已恢复。'));
}));
function showLibrary(library){state=library;projectId=state.projects[0]?.id||'';selectedEntryId='';graphSelectedId='';continuationParentId='';filterConcept=null;detailEdits.clear();render();}
// Recovery entries in the data menu appear only while there is something to recover.
async function refreshRecovery(){
  const [safety,migration]=await Promise.all([send('restore-safety'),send('migration-status')]);
  $('#undo-restore').hidden=!safety;$('#download-legacy').hidden=!migration?.legacyRetained;
  return {safety,migration};
}
$('.data-menu').addEventListener('toggle',()=>{if($('.data-menu').open)refreshRecovery().catch(()=>{});});
$('#undo-restore').addEventListener('click',guard(async()=>{
  $('.data-menu').open=false;if(draft){notice(t('请先保存或取消当前添加。'),true);return;}
  const context=writeContext(),{safety}=await refreshRecovery();if(!safety)return;
  if(!await confirmDialog(t('回到恢复之前？'),t('资料库将回到上次恢复之前的状态（{projects} 个任务、{entries} 条记录）。恢复之后记下的内容也会被替换。',{projects:safety.projects,entries:safety.entries}),t('撤销恢复')))return;
  showLibrary(await send('undo-restore',{context}));notice(t('已回到恢复之前。'));
}));
async function downloadLegacy(){download(JSON.stringify(await send('legacy-data')),`research-trail-original-${new Date().toISOString().slice(0,10)}.json`,'application/json');}
$('#download-legacy').addEventListener('click',guard(async()=>{$('.data-menu').open=false;await downloadLegacy();}));
// A v1 library that could not be migrated: say so once, keep the panel usable, offer the original data.
async function noticeMigrationFailure(){
  const migration=await send('migration-status');if(!migration||migration.noticeSeen||!migration.legacyRetained)return;
  const wanted=await confirmDialog(t('旧版资料未能升级'),t('旧版 Research Trail 的资料没能转换。原始资料仍完整保存在本机，你可以继续使用 Faino。建议下载一份原始资料，并发送反馈。'),t('下载原始资料'));
  await send('migration-notice-seen');if(wanted)await downloadLegacy();
}
$('#restore-launcher-footer').addEventListener('click',guard(async()=>{await send('launcher-enable',{windowId,scope:'all'});$('.data-menu').open=false;notice(t('页面标识已恢复。'));}));
$('#show-feedback').addEventListener('click',()=>{$('.data-menu').open=false;$('#feedback-error').hidden=true;$('#feedback-dialog').showModal();$('#feedback-message').focus();});
$('#cancel-feedback').addEventListener('click',()=>$('#feedback-dialog').close());
$('#feedback-form').addEventListener('submit',async event=>{
  event.preventDefault();const control=$('#send-feedback');if(control.disabled)return;control.disabled=true;$('#feedback-message').disabled=true;$('#feedback-email').disabled=true;$('#feedback-error').hidden=true;control.textContent=t('正在发送…');
  try{
    await sendFeedback({message:$('#feedback-message').value,email:$('#feedback-email').value,version:chrome.runtime.getManifest().version,language:getLanguage(),sourceURL:chrome.runtime.getURL('index.html')});
    // The text is cleared only after the relay accepted it.
    $('#feedback-message').value='';$('#feedback-dialog').close();notice(t('反馈已发送，谢谢。'));
  }catch(error){$('#feedback-error').textContent=translateError(error.message||String(error));$('#feedback-error').hidden=false;}
  finally{control.disabled=false;$('#feedback-message').disabled=false;$('#feedback-email').disabled=false;control.textContent=t('发送');}
});
$('#show-help').addEventListener('click',()=>{$('.data-menu').open=false;$('#help-dialog').showModal();});$('#close-help').addEventListener('click',()=>$('#help-dialog').close());
// About and privacy: what stays on this device, and the few moments Faino goes online.
function showAbout(){$('.data-menu').open=false;$('#about-mark').innerHTML=FAINO_MARK;$('#about-version').textContent=t('版本 {version}',{version:chrome.runtime.getManifest().version});$('#about-dialog').showModal();}
$('#show-about').addEventListener('click',showAbout);
$('#close-about').addEventListener('click',()=>$('#about-dialog').close());
const openSite=page=>guard(()=>chrome.tabs.create({url:siteURL(page,getLanguage())}));
$('#open-privacy').addEventListener('click',openSite('privacy'));
// The discovery website.
const openDiscovery=path=>guard(()=>{$('.data-menu').open=false;chrome.tabs.create({url:discoveryURL(path)});});
$('#open-site').addEventListener('click',openDiscovery(''));$('#menu-site').addEventListener('click',openDiscovery(''));
$('#help-guide').addEventListener('click',openSite('guide'));
$('#help-feedback').addEventListener('click',()=>{$('#help-dialog').close();$('#show-feedback').click();});
document.addEventListener('click',event=>{if(!event.target.closest('.data-menu'))$('.data-menu').open=false;});
// The data menu closes on Escape (focus back on its button) and when Tab leaves it (Q-16).
$('.data-menu').addEventListener('keydown',event=>{if(event.key==='Escape'&&$('.data-menu').open){event.preventDefault();$('.data-menu').open=false;$('.data-menu summary').focus();}});
$('.data-menu').addEventListener('focusout',event=>{if(event.relatedTarget&&!$('.data-menu').contains(event.relatedTarget))$('.data-menu').open=false;});

const splitter=$('#pane-splitter'),splitMain=$('.split-main'),SPLIT_KEY='researchTrail.split';let splitRatio=.55;
try{const stored=Number(localStorage.getItem(SPLIT_KEY));if(stored>.1&&stored<.9)splitRatio=stored;}catch{}
const rememberSplit=()=>{try{localStorage.setItem(SPLIT_KEY,splitRatio.toFixed(3));}catch{}};
function applySplit(value){
  const height=splitMain.clientHeight-8;if(height<=0)return;
  const minimum=Math.min(130,height*.3),maximum=height-Math.min(150,height*.3);
  const top=Math.max(minimum,Math.min(maximum,height*value));splitRatio=top/height;
  splitMain.style.gridTemplateRows=`${top}px 8px minmax(0,1fr)`;
  splitter.setAttribute('aria-valuemin',String(Math.round(minimum/height*100)));splitter.setAttribute('aria-valuemax',String(Math.round(maximum/height*100)));splitter.setAttribute('aria-valuenow',String(Math.round(splitRatio*100)));
}
splitter.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();splitter.setPointerCapture(event.pointerId);});
splitter.addEventListener('pointermove',event=>{if(!splitter.hasPointerCapture(event.pointerId))return;applySplit((event.clientY-splitMain.getBoundingClientRect().top)/(splitMain.clientHeight-8));});
splitter.addEventListener('pointerup',event=>{if(splitter.hasPointerCapture(event.pointerId)){splitter.releasePointerCapture(event.pointerId);rememberSplit();}});
splitter.addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown','Home'].includes(event.key)){event.preventDefault();applySplit(event.key==='Home'?.55:splitRatio+(event.key==='ArrowUp'?-.05:.05));rememberSplit();}});
new ResizeObserver(()=>applySplit(splitRatio)).observe(splitMain);

// Files replaced in place (an unpacked update) are not used by the running background until Faino reloads.
async function updatedOnDisk(){
  let disk;try{disk=await (await fetch(chrome.runtime.getURL('manifest.json'),{cache:'no-store'})).json();}catch{return false;}
  const running=chrome.runtime.getManifest().version;if(!disk?.version||disk.version===running)return false;
  // The background keeps drafts and forms through the reload.
  if(await confirmDialog(t('Faino 已更新'),t('新版本 {version} 已就位，重新加载后生效。资料保存在本地，不受影响。',{version:disk.version}),t('重新加载'))){await flushForm();await send('reload-extension').catch(()=>chrome.runtime.reload());}
  return true;
}
// Everything the background knows about this window arrives in one snapshot (panel-state.js); a part is applied when
// it changed. A notice or error is shown when it was given after this panel opened.
const openedAt=Date.now();
async function applySnapshot(snapshot,changed){
  if(changed.has('library')){
    const {generation,revision}=snapshot.library;
    if(generation!==state.generation||revision>state.revision){const value=await send('library');if(value.generation!==state.generation||value.revision>=state.revision){state=value;render();}}
  }
  if(changed.has('work'))continuationParentId=snapshot.work.continuationEntryId||'';
  if(changed.has('follow'))applyFollow(snapshot.follow);
  if(changed.has('preview'))applyPreview(snapshot.preview||null);
  if(changed.has('reference'))referenceUI.set(snapshot.reference||null);
  if(changed.has('notice')&&snapshot.notice?.at>openedAt){notice(snapshot.notice.message);resetUpper();}
  if(changed.has('error')&&snapshot.error?.at>openedAt)notice(errorMessage(snapshot.error.code)||snapshot.error.message,true);
  if(changed.has('recoverable')){recoverable=snapshot.recoverable||[];renderRecoverable();}
  if(changed.has('draft'))await syncDraft(snapshot.draft);
}
async function init(){
  await initLanguage();translateStatic();$('#language-toggle').textContent=getLanguage()==='zh'?'EN':'ZH';
  if(await updatedOnDisk())return;
  graph=createTrailGraph($('#trail-graph'),{onSelectEntry:selectEntry,onSelectConcept:selectConcept});
  windowId=(await chrome.windows.getCurrent()).id;
  const panel=createPanelState({runtime:chrome.runtime,windowId}),first=await panel.read();
  state=await send('library');projectId=first.projectId||'';persistedProjectId=projectId;continuationParentId=first.work?.continuationEntryId||'';render();
  const temporary=await send('get-form',{windowId});if(temporary){const accepted=temporary.draft?.requestId&&await send('operation-status',{requestId:temporary.draft.requestId});if(accepted){if(temporary.draft.id)await send('discard-draft',{windowId,id:temporary.draft.id});await clearForm();}else restoreForm(temporary);}
  addEventListener('pagehide',()=>{flushForm();});
  const apply=guard(applySnapshot);
  await new Promise(resolve=>{let waiting=true;panel.subscribe(async(snapshot,changed)=>{await apply(snapshot,changed);if(waiting){waiting=false;resolve();}});});
  chrome.storage.onChanged.addListener(guard(async(changes,area)=>{if(area==='local'&&changes[LANGUAGE_KEY]){await initLanguage();applyLanguage();}}));
  // The switch for previewing the current page is hidden in this version ("auto" is reserved for a later feature),
  // so an earlier "off" choice would leave no way back: previewing is simply on whenever the site allows it.
  if(!followIntent){await send('set-follow',{enabled:true});await refreshFollow();}
  noticeMigrationFailure().catch(error=>notice(error.message,true));
}
init().catch(error=>notice(error.message,true));
