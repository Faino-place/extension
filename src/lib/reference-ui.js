import {getLanguage,translateError} from './i18n.js';

const labels={zh:{heading:'文内引用',find:'查看参考文献',back:'返回原段落',placeholder:'作者与年份，或 [12]',needs:'输入引用；在 PDF 中可选中引用后右键“查看这条引用的参考文献”。',searching:'正在查找参考文献…',none:'未找到匹配，可试作者姓氏 + 年份或引用编号。',candidates:'选择对应的参考文献',viewing:'已定位；返回可回到刚才的段落。',native:'参考页在临时标签页打开，原段落保留。',page:'第 {n} 页',entry:'跳到这条参考文献',prepare:'添加到轨迹…',suffix:'原文未标 a/b，请核对标题。',close:'结束查找',fold:'展开 / 收起引用',partial:'仅检索最后 40 页。',error:'无法定位这条引用。'},en:{heading:'References',find:'Show reference',back:'Return to paragraph',placeholder:'Author and year, or [12]',needs:'Enter a citation. In a PDF, select it and right-click “Show the reference for this citation”.',searching:'Finding the reference…',none:'No match. Try the author surname and year, or reference number.',candidates:'Choose the matching reference',viewing:'Reference located. Return to your previous paragraph.',native:'The reference is in a temporary tab; your paragraph is kept.',page:'Page {n}',entry:'Go to this reference',prepare:'Add to trail…',suffix:'No a/b labels in the bibliography. Check the titles.',close:'End search',fold:'Expand / collapse references',partial:'Only the last 40 pages were searched.',error:'This reference could not be located.'}};
const paths={find:'M2.5 4h7M2.5 8h3.5M2.5 12h2.5M13.2 13.2l-1.8-1.8M12.2 9.4a2.8 2.8 0 1 1-5.6 0a2.8 2.8 0 0 1 5.6 0',back:'M5.5 3.5l-3 3l3 3M2.5 6.5h7a3.5 3.5 0 0 1 0 7H7'};
export function createReferenceUI({host,send,getWindowId,notice,onPrepared}){
  let state=null,folded=false,lastID='',pending=false;
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
  const card=el('section','reference-card');card.id='reference-card';card.hidden=true;
  const header=el('div','reference-heading'),heading=el('button','quiet reference-toggle'),tools=el('div','reference-controls');heading.type='button';
  const icon=(name,id)=>{const button=el('button','quiet reference-icon');button.id=id;button.type='button';button.innerHTML=`<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;return button;};
  const find=icon('find','reference-find'),back=icon('back','reference-back'),close=el('button','quiet small','×');close.type='button';close.id='reference-dismiss';tools.append(back,close);header.append(heading,tools);
  const body=el('div','reference-body'),form=el('form','reference-search'),query=el('input');query.id='reference-query';query.maxLength=2000;query.autocomplete='off';find.type='submit';form.append(query,find);
  const status=el('p','hint');status.id='reference-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const candidates=el('div','reference-candidates');candidates.id='reference-candidates';body.append(form,status,candidates);card.append(header,body);host.append(card);
  const strings=()=>labels[getLanguage()==='en'?'en':'zh'];
  const errorText=value=>translateError(value);
  const run=async action=>{if(pending)return;pending=true;render();try{await action();}catch(error){notice(errorText(error.message),true);}finally{pending=false;render();}};
  const set=next=>{state=next;if(next?.id!==lastID){folded=false;query.value=next?.query||'';lastID=next?.id||'';}render();};
  form.addEventListener('submit',event=>{event.preventDefault();run(async()=>set(await send('reference-start',{windowId:getWindowId(),query:query.value})));});
  back.addEventListener('click',()=>run(async()=>set(await send('reference-back',{windowId:getWindowId()}))));
  close.addEventListener('click',()=>run(async()=>{await send('reference-dismiss',{windowId:getWindowId()});set(null);}));
  heading.addEventListener('click',()=>{folded=!folded;render();});
  function render(){
    card.hidden=!state;if(!state)return;const l=strings(),busy=pending||state.status==='searching';
    heading.textContent=l.heading;heading.title=l.fold;heading.setAttribute('aria-expanded',String(!folded));body.hidden=folded;
    find.title=l.find;find.setAttribute('aria-label',l.find);back.title=l.back;back.setAttribute('aria-label',l.back);close.title=l.close;close.setAttribute('aria-label',l.close);
    query.placeholder=l.placeholder;query.setAttribute('aria-label',l.placeholder);query.disabled=busy;find.disabled=busy;back.disabled=busy||!(state.status==='viewing'||state.returnPending);close.disabled=busy;
    const message=state.status==='needs-query'?l.needs:state.status==='searching'?l.searching:state.status==='not-found'?l.none:state.status==='error'?errorText(state.error)||l.error:state.status==='viewing'?(state.mode==='native'?l.native:l.viewing):l.candidates;
    status.textContent=message+(state.warning?' '+errorText(state.warning):state.scannedFrom>1?' '+l.partial:'');candidates.replaceChildren();
    for(const entry of state.candidates||[]){
      const item=el('article','reference-result'),raw=el('p','reference-text',entry.text);item.dataset.id=entry.id;
      if(entry.id===state.selectedId)item.classList.add('selected');
      const actions=el('div','reference-result-actions'),jump=el('button','quiet small reference-jump',state.mode==='html'?l.entry:l.page.replace('{n}',entry.pageNumber)),prepare=el('button','quiet small reference-prepare',l.prepare);jump.type=prepare.type='button';jump.disabled=prepare.disabled=busy;
      jump.addEventListener('click',()=>run(async()=>set(await send('reference-jump',{windowId:getWindowId(),candidateId:entry.id}))));
      prepare.addEventListener('click',()=>run(async()=>{await send('reference-prepare',{windowId:getWindowId(),searchId:state.id,candidateId:entry.id});folded=true;onPrepared?.();}));
      actions.append(jump,prepare);item.append(raw);if(entry.match==='author-year-suffix-unavailable')item.append(el('p','hint',l.suffix));item.append(actions);candidates.append(item);
    }
  }
  return {set,render};
}
