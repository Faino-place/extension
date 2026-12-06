import {DOI_LOOKUP_ORIGINS} from './doi-lookup.js';

// DOI suggestions are form state. This controller never writes to the library.
export function createDOIFormController({getDraft,getWindowId,send,persistForm,refreshCitation,refreshConcepts,t}) {
  const $=id=>document.getElementById(id);
  const fields=['title','authors','year','url','doi'];
  let epoch=0,state={status:'idle'},attempted='',staging=null;
  const input=()=>({title:$('draft-title').value.trim(),authors:$('draft-authors').value.split(/[;；\n]/).map(s=>s.trim()).filter(Boolean),year:$('draft-year').value.trim(),url:$('draft-url').value.trim(),doi:$('draft-doi').value.trim()});
  const signature=()=>JSON.stringify(input());
  const append=(parent,tag,className,text)=>{const element=document.createElement(tag);element.className=className;element.textContent=text;parent.append(element);return element;};
  function reset({cancel=true}={}) {
    epoch++;
    if(cancel&&state.status==='loading')send('cancel-doi',{windowId:getWindowId()}).catch(()=>{});
    state={status:'idle'};attempted='';render();
  }
  async function cancel() {
    reset();
    // A manually entered form may still be acquiring its session draft ID.
    // Settle that work before closing/saving so it cannot reopen a cancelled form.
    await staging?.catch(()=>{});
  }
  function render() {
    const draft=getDraft(),filled=$('draft-doi').value.trim();
    const provenance=draft?.doiLookup?.doi===filled?draft.doiLookup:null;
    $('doi-lookup-area').hidden=!draft||Boolean(filled&&!provenance);
    const host=$('doi-lookup-candidates');host.replaceChildren();
    const status=$('doi-lookup-status'),button=$('lookup-doi');
    button.hidden=Boolean(filled);button.disabled=state.status==='loading';
    const messages={loading:'正在查询 DOI…',candidates:'请核对候选文献，再选择 DOI。','not-found':'未找到可靠匹配，可自行填写。',unavailable:'查询暂不可用，可重试或自行填写。',permission:'允许查询后，可自动补全 DOI。',title:'请先填写文献标题。',stale:'页面已切换，点击重新查询。'};
    status.textContent=provenance?t(provenance.preprint?'来自 {source} · 预印本 DOI':'来自 {source} · 请核对',{source:provenance.source}):t(messages[state.status]||'');
    if(filled||state.status!=='candidates')return;
    for(const candidate of state.candidates||[]) {
      const option=document.createElement('button');option.type='button';option.className='doi-candidate';
      append(option,'strong','doi-candidate-title',candidate.title);
      const authors=(candidate.authors||[]).slice(0,3).join('; ')+((candidate.authors||[]).length>3?' et al.':'');
      const type=candidate.identity==='arxiv'||/preprint|posted-content/i.test(candidate.type||'')?t('预印本'):candidate.type==='journal-article'?t('期刊文章'):candidate.type==='proceedings-article'?t('会议论文'):candidate.type||'';
      append(option,'span','doi-candidate-meta',[authors,candidate.year,type].filter(Boolean).join(' · '));
      append(option,'span','doi-candidate-meta',`${candidate.source} · ${candidate.doi}`);
      append(option,'span','doi-candidate-action',t('采用此 DOI'));
      const selectionEpoch=epoch,selectionSignature=signature();
      option.addEventListener('click',()=>{if(selectionEpoch===epoch&&selectionSignature===signature())apply(candidate);});
      host.append(option);
    }
  }
  function apply(candidate) {
    const draft=getDraft();
    if(!draft||$('draft-doi').value.trim())return;
    $('draft-doi').value=candidate.doi;
    if(!$('draft-authors').value.trim())$('draft-authors').value=(candidate.authors||[]).join('; ');
    if(!$('draft-year').value.trim())$('draft-year').value=candidate.year||'';
    // The lookup was checked against this exact form identity. Keep local keyword evidence attached.
    draft.target.doi=candidate.doi;
    draft.doiLookup={doi:candidate.doi,source:candidate.source,preprint:candidate.identity==='arxiv'||/preprint|posted-content/i.test(candidate.type||''),provenance:{service:candidate.source||'DOI registry',query:$('draft-title').value.trim(),observedAt:new Date().toISOString(),method:{name:'doi-lookup',version:'1'},recordId:candidate.doi,values:{doi:candidate.doi,...candidate.authors?.length?{authors:candidate.authors}:{},...candidate.year?{year:candidate.year}:{}}}};
    refreshCitation();state={status:'matched'};render();refreshConcepts();persistForm();
  }
  async function lookup(explicit=false) {
    const draft=getDraft(),query=input();
    if(!draft||query.doi||state.status==='loading')return;
    if(query.title.length<10){state={status:'title'};render();return;}
    const key=signature();
    if(!explicit&&(!draft.id||attempted===key))return;
    const token=++epoch,previousStage=staging;attempted=key;
    const current=()=>token===epoch&&draft===getDraft()&&key===signature();
    try {
      // Explicit permission requests run immediately within the button gesture.
      const granted=explicit?await chrome.permissions.request({origins:DOI_LOOKUP_ORIGINS}):await chrome.permissions.contains({origins:DOI_LOOKUP_ORIGINS});
      if(!current())return;
      if(!granted){state={status:'permission'};render();return;}
      state={status:'loading'};render();
      // A previous edited request must finish discarding its stale stage before
      // another request can acquire the same window's single draft slot.
      await previousStage?.catch(()=>{});
      if(!current())return;
      if(!draft.id) {
        const pending=(async()=>{
          const staged=await send('stage-draft',{windowId:getWindowId(),draft:{...draft,target:{...draft.target,...query}}});
          if(!current()){
            await send('discard-draft',{windowId:getWindowId(),id:staged.id});
            if(draft.id===staged.id){draft.id=null;persistForm();}
            return;
          }
          draft.id=staged.id;persistForm();
        })();
        staging=pending;
        try{await pending;}finally{if(staging===pending)staging=null;}
        if(!current())return;
      }
      const result=await send('lookup-doi',{windowId:getWindowId(),draftId:draft.id,input:query});
      if(!current())return;
      if(result.status==='matched'&&result.candidate){apply(result.candidate);return;}
      state=result.reason==='stale'||result.reason==='page-changed'?{status:'stale'}:result.reason==='permission-required'?{status:'permission'}:result;
      render();
    } catch(error) {
      if(current()){state={status:error.code==='DOI_LOOKUP_STALE'?'stale':error.code==='DOI_LOOKUP_PERMISSION'?'permission':'unavailable'};render();}
    }
  }
  for(const name of fields)$(`draft-${name}`).addEventListener('input',()=>reset());
  $('lookup-doi').addEventListener('click',()=>lookup(true));
  return {reset,cancel,render,lookup};
}
