import {getLanguage,LANGUAGE_KEY} from './i18n.js';
import {FAINO_MARK} from './brand.js';

const SETTINGS_KEY='readingTrail.launcher';
const VISITS_KEY='launcher.hiddenVisits';
export const LAUNCHER_POSITION_KEY='readingTrail.launcherPosition';
const localLabels=()=>getLanguage()==='zh'?{
  open:'打开 Faino',move:'上下拖动或用方向键移动；Enter 打开面板。',menu:'隐藏页面入口',visit:'下次访问前隐藏',domain:'在此网站禁用',all:'在所有网站禁用',error:'暂时无法打开，请使用浏览器工具栏。'
}:{open:'Open Faino',move:'Drag vertically or use arrow keys to move. Enter opens the panel.',menu:'Hide page launcher',visit:'Hide until next visit',domain:'Disable on this domain',all:'Disable everywhere',error:'Unable to open. Use the browser toolbar.'};

/** Whether the page's isolated world already has the Floating UI library used to place the selection panel. */
export function floatingUIReady(){return Boolean(globalThis.FloatingUICore);}

/** Self-contained isolated-world injection; does not inspect the article or save reading data. */
export function installPageLauncher(configuration={}){
  if(window!==window.top||!/^https?:$/.test(location.protocol))return {visible:false};
  const pageURL=new URL(location.href);pageURL.hash='';
  let visit=window.__researchTrailLauncherVisit;
  if(!visit||visit.key!==pageURL.href){visit={id:crypto.randomUUID(),key:pageURL.href};window.__researchTrailLauncherVisit=visit;}
  if(configuration.disabled||configuration.hiddenVisit===visit.id){window.__researchTrailLauncher?.destroy();return {visible:false,visitId:visit.id,key:visit.key};}
  const prior=window.__researchTrailLauncher;
  if(prior?.host?.isConnected){prior.update(configuration);return {visible:true,visitId:visit.id,key:visit.key};}
  prior?.destroy();
  const host=document.createElement('div');host.id='research-trail-launcher';
  host.style.cssText='all:initial!important;position:fixed!important;right:0!important;top:48%!important;z-index:2147483646!important;display:block!important;width:44px!important;height:44px!important;pointer-events:auto!important;';
  const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style');
  // The Faino system in miniature: ink, violet for actions and the mark, hairlines, one soft shadow. Light on any page.
  style.textContent=`:host{color-scheme:light;--ink:#1C201F;--muted:#5F6461;--blue:#55389E;--wash:#EFEBF8;--line:#E1E3E0;--surface:#fff;--amber:#3A2470;--dot:#55389E;--shadow:0 6px 20px -4px #1C201F2E,0 1px 3px #1C201F14}*{box-sizing:border-box}button{font:13px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;color:var(--ink);cursor:pointer;appearance:none}button:focus-visible{outline:2px solid var(--blue);outline-offset:-3px}::selection{background:#55389E33}.shell{position:relative;width:44px;height:44px}.badge{display:grid;place-items:center;width:44px;height:44px;color:var(--blue);border:1px solid var(--line);border-right:0;border-radius:12px 0 0 12px;background:var(--surface);box-shadow:var(--shadow);transition:background-color .16s ease-out;padding:0;touch-action:none;user-select:none;cursor:grab}.badge:active{cursor:grabbing}.badge svg{width:26px;height:26px;overflow:visible;pointer-events:none;transition:transform .2s cubic-bezier(.16,1,.3,1)}.shell:hover .badge{background:#F7F8F7}.badge svg .faino-dot{fill:var(--dot)}.shell:hover .badge svg{transform:scale(1.06)}.badge svg .moving{transform-box:fill-box;transform-origin:center}.shell:hover svg .moving{animation:trail-pulse .32s cubic-bezier(.16,1,.3,1) both}.dismiss{position:absolute;left:-8px;top:-8px;width:20px;height:20px;border-radius:50%;border:1px solid var(--line);background:var(--surface);color:var(--muted);display:grid;place-items:center;padding:0;opacity:0;pointer-events:none;transition:opacity .14s ease-out,color .14s ease-out;box-shadow:0 1px 3px #1C201F14}.dismiss svg{width:10px;height:10px;pointer-events:none}.dismiss:hover{color:var(--ink)}.shell:hover .dismiss,.shell:focus-within .dismiss{opacity:1;pointer-events:auto}.menu,.selection-actions{position:absolute;right:52px;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);transition:opacity .16s ease-out,transform .2s cubic-bezier(.16,1,.3,1)}@starting-style{.menu,.selection-actions{opacity:0;transform:translateX(6px)}}.menu{top:-5px;min-width:200px;max-width:calc(100vw - 64px);max-height:calc(100vh - 16px);overflow:auto;padding:5px}.menu[hidden]{display:none}.menu button{display:block;width:100%;border:0;background:transparent;text-align:left;border-radius:8px;padding:8px 10px;transition:background-color .12s ease-out}.menu button:hover,.menu button:focus-visible{background:var(--wash)}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}@keyframes trail-pulse{from{transform:scale(1)}to{transform:scale(1.18)}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
  const shell=document.createElement('div');shell.className='shell';
  const badge=document.createElement('button');badge.type='button';badge.className='badge';
  badge.innerHTML=configuration.logoSVG||'';
  const instructions=document.createElement('span');instructions.id='launcher-move-help';instructions.className='sr-only';badge.setAttribute('aria-describedby',instructions.id);badge.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown Home End');
  const positionStatus=document.createElement('span');positionStatus.className='sr-only';positionStatus.setAttribute('role','status');positionStatus.setAttribute('aria-live','polite');
  const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='dismiss';dismiss.innerHTML='<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6"/></svg>';dismiss.setAttribute('aria-haspopup','menu');dismiss.setAttribute('aria-expanded','false');
  const menu=document.createElement('div');menu.className='menu';menu.setAttribute('role','menu');menu.hidden=true;
  const choices={};let labels={},position=.48,pointer=null,suppressClick=false;
  let hoverTimer;
  let selection=null,referenceState={language:'en',busy:false,canReturn:false},pending=false,actionError='';
  const actions=document.createElement('div');actions.className='selection-actions';actions.hidden=true;actions.setAttribute('role','group');
  const preview=document.createElement('p');preview.className='selection-preview';
  const hint=document.createElement('p');hint.className='selection-hint';hint.setAttribute('role','status');
  const actionButtons={};
  for(const key of ['keyword','find','back','manual']){const button=document.createElement('button');button.type='button';button.dataset.selectionAction=key;actions.append(button);actionButtons[key]=button;}
  actions.prepend(preview,hint);
  // What was selected, then what can be done with it: each action is a labelled row, not a bare icon.
  style.textContent+=`.selection-actions{top:0;width:236px;max-width:calc(100vw - 68px);padding:10px 6px 6px;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;color:var(--ink)}.selection-actions[hidden]{display:none}.selection-preview{margin:0 6px 6px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;font-weight:600}.selection-preview[hidden]{display:none}.selection-hint[hidden]{display:none}.selection-hint{margin:0 6px 6px;color:var(--muted);font-size:11px;line-height:1.4}.selection-actions button{display:flex;align-items:center;gap:9px;width:100%;min-height:32px;border:0;background:transparent;color:var(--blue);font-weight:500;text-align:left;border-radius:8px;padding:6px 8px;transition:background-color .12s ease-out}.selection-actions button:hover:not(:disabled),.selection-actions button:focus-visible{background:var(--wash)}.selection-actions button svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}.selection-actions button span{pointer-events:none}.selection-actions button:disabled{color:var(--muted);opacity:.6;cursor:default}.selection-actions button[hidden]{display:none}`;
  // The background recognises citations (src/lib/citation-recognise.js) and sends {label, query} with the selection.
  const citationOf=value=>value?.citation?.label&&value.citation.query?value.citation:null;
  // While the reader drags to select, the panel stays out of the way; afterwards it sits beside the selection
  // (Floating UI: above it, flipping or shifting to stay on screen) rather than over the text at the page edge.
  let selecting=false;
  const placeBySelection=()=>{
    const floating=globalThis.FloatingUICore,range=selection&&!actions.hidden&&getSelection().rangeCount?getSelection().getRangeAt(0):null,box=range?.getBoundingClientRect();
    if(!floating||!box||!box.width||!box.height){actions.style.position='';actions.style.left='';actions.style.right='';return;}
    // The launcher lives in the top layer and the panel is fixed to the viewport, so Floating UI's core runs on a
    // platform that measures plain viewport rectangles.
    const rect=value=>({x:value.left,y:value.top,width:value.width,height:value.height});
    const platform={getElementRects:({reference})=>({reference:rect(reference.getBoundingClientRect()),floating:{x:0,y:0,width:actions.offsetWidth,height:actions.offsetHeight}}),getDimensions:element=>({width:element.offsetWidth,height:element.offsetHeight}),getClippingRect:()=>({x:0,y:0,width:innerWidth,height:innerHeight})};
    const reference={getBoundingClientRect:()=>range.getBoundingClientRect()};
    floating.computePosition(reference,actions,{platform,strategy:'fixed',placement:'top-start',middleware:[floating.offset(10),floating.flip({fallbackPlacements:['bottom-start','left-start','right-start']}),floating.shift({padding:8})]})
      .then(({x,y})=>{actions.style.position='fixed';actions.style.left=`${x}px`;actions.style.top=`${y}px`;actions.style.right='auto';}).catch(()=>{});
  };
  document.addEventListener('pointerdown',event=>{if(!host.isConnected||event.composedPath().includes(host))return;selecting=true;renderActions();},true);
  // A press on a link can become a drag, which ends in pointercancel or dragend rather than pointerup.
  let selectingTimer;
  const doneSelecting=()=>{clearTimeout(selectingTimer);if(!selecting||!host.isConnected)return;selecting=false;setTimeout(renderActions,0);};
  for(const type of ['pointerup','pointercancel','mouseup','dragend'])document.addEventListener(type,doneSelecting,true);
  document.addEventListener('pointerdown',()=>{clearTimeout(selectingTimer);selectingTimer=setTimeout(doneSelecting,4000);},true);
  addEventListener('scroll',()=>{if(!actions.hidden)placeBySelection();},{passive:true,capture:true});
  const renderActions=()=>{
    const zh=referenceState.language==='zh',busy=pending||referenceState.busy;
    actions.hidden=selecting||!menu.hidden||Boolean(pointer?.dragged)||(!selection&&!referenceState.canReturn&&!referenceState.manual);
    preview.textContent=selection?.text||'';preview.hidden=!selection;
    // With nothing selected, say what selecting does. A selected citation is named on its own button.
    const citation=citationOf(selection);
    hint.textContent=actionError||(selection?'':(zh?'选中文字可添加为关键词；选中文中的引用（如 [12]、Smith 2020）可查看它的参考文献。':'Select text to add it as a keyword. Select a citation such as [12] or Smith 2020 to see its reference.'));hint.hidden=!hint.textContent;
    const actionLabels=zh?{keyword:'添加为关键词',find:`查看参考文献 ${citation?.label||''}`.trim(),back:'返回阅读位置',manual:'输入引用…'}:{keyword:'Add as concept',find:`Show reference ${citation?.label||''}`.trim(),back:'Return to reading position',manual:'Enter citation…'};
    const icons={keyword:'M2.5 8.3V3.5a1 1 0 0 1 1-1h4.8l5.3 5.3a1 1 0 0 1 0 1.4l-4.4 4.4a1 1 0 0 1-1.4 0zM5.6 5.6v.01',find:'M2.5 4h7M2.5 8h3.5M2.5 12h2.5M13.2 13.2l-1.8-1.8M12.2 9.4a2.8 2.8 0 1 1-5.6 0a2.8 2.8 0 0 1 5.6 0',back:'M5.5 3.5l-3 3l3 3M2.5 6.5h7a3.5 3.5 0 0 1 0 7H7'};
    for(const [key,button] of Object.entries(actionButtons)){button.setAttribute('aria-label',actionLabels[key]);button.title=actionLabels[key];if(!button.firstChild)button.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="'+icons[key==='manual'?'find':key]+'"/></svg><span></span>';button.lastChild.textContent=actionLabels[key];}

    actionButtons.keyword.hidden=!selection;actionButtons.find.hidden=!citation;actionButtons.manual.hidden=Boolean(selection);actionButtons.back.hidden=!referenceState.canReturn;
    actionButtons.keyword.disabled=busy;actionButtons.find.disabled=busy||!citation;actionButtons.find.title=zh?`在参考文献列表中找到 ${citation?.label||''}，看完可返回阅读位置。`:`Find ${citation?.label||''} in the reference list, then return to where you were reading.`;actionButtons.back.disabled=busy||!referenceState.canReturn;actionButtons.manual.disabled=busy;
    const top=host.getBoundingClientRect().top;actions.style.top=`${Math.max(8-top,Math.min(0,innerHeight-top-actions.offsetHeight-8))}px`;
    placeBySelection();
  };
  const runSelectionAction=async key=>{
    if(pending||referenceState.busy)return;
    const selected=selection;
    if(['keyword','find'].includes(key)&&(!selected||(key==='find'&&!citationOf(selected))))return;
    const identity=selected?{selectionFrameId:selected.frameId,selectionFrameUrl:selected.frameUrl,selectionDocumentId:selected.documentId}:{};
    pending=true;actionError='';renderActions();
    try{await send(key==='keyword'?{type:'selection-keyword',selectionText:selected.text,...identity}:key==='back'?{type:'reference-back'}:{type:'reference-find',query:key==='find'?citationOf(selected).query:'',...(key==='find'?{selectionText:selected.text}:{}),...identity});}
    catch(error){actionError=error.message;}
    finally{pending=false;renderActions();}
  };
  for(const [key,button] of Object.entries(actionButtons)){button.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();});button.addEventListener('click',event=>{if(!event.isTrusted)return;event.preventDefault();event.stopPropagation();void runSelectionAction(key);});}
  host.addEventListener('pointerenter',()=>{clearTimeout(hoverTimer);referenceState.manual=true;renderActions();});
  host.addEventListener('pointerleave',()=>{hoverTimer=setTimeout(()=>{referenceState.manual=false;renderActions();},180);});
  badge.addEventListener('focus',()=>{referenceState.manual=true;renderActions();});
  const bounds=()=>({min:Math.min(8,Math.max(0,(innerHeight-44)/2)),max:Math.max(8,innerHeight-44-8)});
  const menuPosition=()=>{if(!menu.hidden){const top=host.getBoundingClientRect().top;menu.style.top=`${Math.max(8-top,Math.min(-5,innerHeight-top-menu.offsetHeight-8))}px`;}};
  const renderPosition=()=>{const {min,max}=bounds();host.style.setProperty('top',`${min+(max-min)*position}px`,'important');menuPosition();renderActions();};
  const closeMenu=()=>{menu.hidden=true;dismiss.setAttribute('aria-expanded','false');};
  const send=message=>chrome.runtime.sendMessage(message).then(result=>{if(!result?.ok)throw new Error(result?.error||labels.error);return result.data;});
  const persist=()=>{positionStatus.textContent=`${Math.round(position*100)}%`;send({type:'launcher-position',position,visitId:visit.id}).catch(()=>{badge.title=labels.error;});};
  const moveTo=top=>{const {min,max}=bounds();position=max>min?Math.max(0,Math.min(1,(top-min)/(max-min))):0;renderPosition();};
  badge.addEventListener('pointerdown',event=>{if(!event.isTrusted||event.button!==0||pointer)return;event.stopPropagation();suppressClick=false;pointer={id:event.pointerId,y:event.clientY,x:event.clientX,top:host.getBoundingClientRect().top,start:position,dragged:false};badge.setPointerCapture(event.pointerId);badge.focus({preventScroll:true});});
  badge.addEventListener('pointermove',event=>{if(!event.isTrusted||pointer?.id!==event.pointerId)return;const delta=event.clientY-pointer.y;if(Math.hypot(delta,event.clientX-pointer.x)>6)pointer.dragged=true;if(pointer.dragged){event.preventDefault();event.stopPropagation();suppressClick=true;closeMenu();moveTo(pointer.top+delta);}});
  badge.addEventListener('pointerup',event=>{if(pointer?.id!==event.pointerId)return;const dragged=pointer.dragged;pointer=null;if(badge.hasPointerCapture(event.pointerId))badge.releasePointerCapture(event.pointerId);if(dragged){event.preventDefault();event.stopPropagation();suppressClick=true;persist();}});
  const cancelPointer=()=>{if(!pointer)return;position=pointer.start;pointer=null;suppressClick=true;renderPosition();};
  badge.addEventListener('pointercancel',cancelPointer);badge.addEventListener('lostpointercapture',cancelPointer);
  badge.addEventListener('keydown',event=>{if(!event.isTrusted||!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();const {min,max}=bounds();moveTo(event.key==='Home'?min:event.key==='End'?max:host.getBoundingClientRect().top+(event.key==='ArrowUp'?-1:1)*(event.shiftKey?40:12));persist();});
  badge.addEventListener('click',event=>{if(!event.isTrusted)return;event.preventDefault();event.stopPropagation();if(suppressClick&&event.detail!==0){suppressClick=false;return;}closeMenu();send({type:'launcher-open'}).catch(()=>{badge.title=labels.error;});});
  dismiss.addEventListener('click',event=>{if(!event.isTrusted)return;event.preventDefault();event.stopPropagation();menu.hidden=!menu.hidden;dismiss.setAttribute('aria-expanded',String(!menu.hidden));if(!menu.hidden){menuPosition();choices.visit.focus();}renderActions();});
  for(const choice of ['visit','domain','all']){
    const item=document.createElement('button');item.type='button';item.dataset.choice=choice;item.setAttribute('role','menuitem');choices[choice]=item;
    item.addEventListener('click',event=>{if(!event.isTrusted)return;event.preventDefault();event.stopPropagation();send({type:'launcher-dismiss',choice,visitId:visit.id}).then(()=>destroy()).catch(()=>{item.title=labels.error;});});menu.append(item);
  }
  const outside=event=>{if(!event.composedPath().includes(host))closeMenu();};
  // In the open menu: Escape closes it, arrow keys (and Home/End) move between its items.
  const keyboard=event=>{
    if(menu.hidden)return;
    if(event.key==='Escape'){event.preventDefault();closeMenu();dismiss.focus();return;}
    const items=[...menu.querySelectorAll('[role="menuitem"]')],index=items.indexOf(shadow.activeElement),steps={ArrowDown:1,ArrowUp:-1};
    if(!items.length||!(event.key in steps||event.key==='Home'||event.key==='End'))return;
    event.preventDefault();event.stopPropagation();
    items[event.key==='Home'?0:event.key==='End'?items.length-1:(index+steps[event.key]+items.length)%items.length].focus();
  };
  const control=message=>{if(message?.type==='launcher-remove')destroy();if(message?.type==='selection-state'){if(!message.selection&&message.sourceFrameId!==undefined&&selection?.frameId!==message.sourceFrameId)return;if(message.selection?.text!==selection?.text)actionError='';selection=message.selection;renderActions();}if(message?.type==='reference-tools-state'){referenceState={...referenceState,...message.state};renderActions();}};
  const update=next=>{labels=next.labels||{};if(next.language)referenceState.language=next.language;if(!pointer&&typeof next.position==='number'&&Number.isFinite(next.position))position=Math.max(0,Math.min(1,next.position));badge.title=labels.open||'Faino';badge.setAttribute('aria-label',badge.title);instructions.textContent=labels.move||'Drag vertically or use arrow keys to move. Enter opens the panel.';dismiss.title=labels.menu||'';dismiss.setAttribute('aria-label',dismiss.title);for(const key of Object.keys(choices))choices[key].textContent=labels[key]||key;renderPosition();};
  function destroy(){clearTimeout(hoverTimer);document.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',renderPosition);shadow.removeEventListener('keydown',keyboard);chrome.runtime.onMessage.removeListener(control);host.remove();if(window.__researchTrailLauncher?.host===host)delete window.__researchTrailLauncher;}
  shell.append(badge,dismiss,menu,actions,instructions,positionStatus);shadow.append(style,shell);document.documentElement.append(host);
  // The top layer sits above every z-index on the page, so cookie banners and sticky bars cannot cover the launcher.
  try{host.popover='manual';host.showPopover();}catch{}
  update(configuration);
  document.addEventListener('pointerdown',outside,true);window.addEventListener('resize',renderPosition);shadow.addEventListener('keydown',keyboard);chrome.runtime.onMessage.addListener(control);
  window.__researchTrailLauncher={host,update,destroy};
  return {visible:true,visitId:visit.id,key:visit.key};
}
export function removePageLauncher(){window.__researchTrailLauncher?.destroy();}

export function createLauncherController(api,{languageReady=Promise.resolve(),onCloseWindow,onEarlyReady}={}){
  const OPEN_KEY='launcher.openWindows';
  let settings={enabled:true,disabledDomains:[]},position=.48,writes=Promise.resolve(),allAccess=false;
  const hiddenVisits=new Map(),knownTabs=new Map(),tabTasks=new Map(),openWindows=new Set(),access=new Map(),blockedVisits=new Map();
  const site=value=>{try{const url=new URL(value);if(!/^https?:$/.test(url.protocol)||url.username||url.password)return null;if(url.hostname==='chromewebstore.google.com'||(url.hostname==='chrome.google.com'&&/^\/webstore(?:\/|$)/i.test(url.pathname)))return null;return url;}catch{return null;}};
  const cleanSettings=value=>({enabled:value?.enabled!==false,disabledDomains:Array.isArray(value?.disabledDomains)?[...new Set(value.disabledDomains.filter(domain=>typeof domain==='string'&&/^[a-z0-9.-]{1,253}$/i.test(domain)).map(domain=>domain.toLowerCase()))].slice(0,500):[]});
  const ready=Promise.all([languageReady,api.storage.local.get([SETTINGS_KEY,LAUNCHER_POSITION_KEY]),api.storage.session.get([VISITS_KEY,OPEN_KEY]),api.permissions.contains({origins:['http://*/*','https://*/*']}).catch(()=>false)]).then(async([,local,session,granted])=>{
    settings=cleanSettings(local[SETTINGS_KEY]);allAccess=granted;
    if(typeof local[LAUNCHER_POSITION_KEY]==='number'&&Number.isFinite(local[LAUNCHER_POSITION_KEY]))position=Math.max(0,Math.min(1,local[LAUNCHER_POSITION_KEY]));
    const hidden=session[VISITS_KEY];if(hidden&&typeof hidden==='object'&&!Array.isArray(hidden))for(const [tab,value] of Object.entries(hidden).slice(0,500))if(/^\d+$/.test(tab)&&typeof value==='string'&&/^[\da-f-]{36}$/i.test(value))hiddenVisits.set(Number(tab),value);
    if(Array.isArray(session[OPEN_KEY])&&session[OPEN_KEY].length)await saveOpen();
  });
  const queue=operation=>{const next=writes.then(operation);writes=next.catch(()=>{});return next;};
  const saveVisits=()=>api.storage.session.set({[VISITS_KEY]:Object.fromEntries(hiddenVisits)});
  const saveOpen=()=>api.storage.session.set({[OPEN_KEY]:[...openWindows]});
  const permitted=async url=>{try{const allowed=await api.permissions.contains({origins:[`${url.protocol}//${url.hostname}/*`]});access.set(url.origin,allowed);return allowed;}catch{return false;}};
  async function removeBadge(tabId){try{await api.tabs.sendMessage?.(tabId,{type:'launcher-remove'});}catch{}try{await api.scripting.executeScript({target:{tabId},func:removePageLauncher});}catch{}}
  async function refreshNow(tab){
    await ready;if(!Number.isInteger(tab?.id))return;
    const url=site(tab.url),badgeEnabled=Boolean(url&&settings.enabled&&!settings.disabledDomains.includes(url.hostname));
    if(!url||!await permitted(url)){
      if(knownTabs.has(tab.id)){await removeBadge(tab.id);knownTabs.delete(tab.id);}return;
    }
    if(tab.status==='loading')return;
    if(!badgeEnabled){if(knownTabs.has(tab.id))await removeBadge(tab.id);return;}
    try{
      const hasFloating=(await api.scripting.executeScript({target:{tabId:tab.id},func:floatingUIReady}).catch(()=>[]))?.[0]?.result;
      if(hasFloating===false)await api.scripting.executeScript({target:{tabId:tab.id},files:['vendor/floating-ui/floating-ui.core.umd.js']}).catch(()=>{});
      const results=await api.scripting.executeScript({target:{tabId:tab.id},func:installPageLauncher,args:[{labels:localLabels(),language:getLanguage(),logoSVG:FAINO_MARK,position,disabled:!badgeEnabled,hiddenVisit:hiddenVisits.get(tab.id)||''}]});
      const result=results?.[0]?.result;
      if(result?.nativePdf){knownTabs.set(tab.id,{...tab,nativePdf:true});return;}
      if(result?.visitId){
        knownTabs.set(tab.id,{...tab,visitId:result.visitId});
        if(blockedVisits.has(tab.id)&&blockedVisits.get(tab.id)!==result.visitId)blockedVisits.delete(tab.id);
        if(hiddenVisits.has(tab.id)&&hiddenVisits.get(tab.id)!==result.visitId){hiddenVisits.delete(tab.id);await saveVisits();}
      }
    }catch{}
  }
  function refreshTab(tab){
    if(!Number.isInteger(tab?.id))return Promise.resolve();
    const previous=tabTasks.get(tab.id)||Promise.resolve(),next=previous.catch(()=>{}).then(()=>refreshNow(tab));tabTasks.set(tab.id,next);
    return next.finally(()=>{if(tabTasks.get(tab.id)===next)tabTasks.delete(tab.id);});
  }
  async function refreshActive(){await ready;const tabs=await api.tabs.query({active:true});await Promise.all(tabs.map(refreshTab));}
  async function refreshKnown(){
    const ids=[...knownTabs.keys()];
    await Promise.all(ids.map(async id=>{let tab;try{tab=await api.tabs.get(id);}catch{tab=knownTabs.get(id);}if(tab)await refreshTab(tab);}));await refreshActive();
  }
  async function active(windowId){const [tab]=await api.tabs.query({active:true,...(Number.isInteger(windowId)?{windowId}:{currentWindow:true})});return tab;}
  async function status(windowId){await ready;const tab=await active(windowId),url=site(tab?.url);return {enabled:settings.enabled,disabledDomains:[...settings.disabledDomains],domain:url?.hostname||null,hiddenForVisit:Boolean(tab&&hiddenVisits.has(tab.id)),panelOpen:openWindows.has(windowId)};}
  async function dismiss(message,sender){
    await ready;const tab=sender?.tab,url=site(tab?.url||sender?.url);
    if(!Number.isInteger(tab?.id)||!url||!['visit','domain','all'].includes(message.choice))throw new Error('Invalid launcher action.');
    return queue(async()=>{
      if(message.choice==='visit'){
        if(typeof message.visitId!=='string'||!/^[\da-f-]{36}$/i.test(message.visitId))throw new Error('Invalid launcher visit.');
        hiddenVisits.set(tab.id,message.visitId);await saveVisits();await removeBadge(tab.id);
      }else{
        const next={...settings,disabledDomains:[...settings.disabledDomains]};if(message.choice==='all')next.enabled=false;else if(!next.disabledDomains.includes(url.hostname))next.disabledDomains.push(url.hostname);
        if(next.disabledDomains.length>500)throw new Error('Too many disabled launcher domains.');
        await api.storage.local.set({[SETTINGS_KEY]:next});settings=next;await removeBadge(tab.id);await refreshKnown();
      }return true;
    });
  }
  async function setPosition(message,sender){
    await ready;const tab=sender?.tab,url=site(tab?.url||sender?.url);
    if(!Number.isInteger(tab?.id)||!url||(sender.frameId!==undefined&&sender.frameId!==0)||typeof message.position!=='number'||!Number.isFinite(message.position)||message.position<0||message.position>1||knownTabs.get(tab.id)?.visitId!==message.visitId||!await permitted(url))throw new Error('Invalid launcher position.');
    return queue(async()=>{position=message.position;await api.storage.local.set({[LAUNCHER_POSITION_KEY]:position});await refreshKnown();return {position};});
  }
  async function enable({windowId,scope}){
    await ready;if(!['site','all'].includes(scope))throw new Error('Invalid launcher scope.');const tab=await active(windowId),url=site(tab?.url);if(scope==='site'&&!url)throw new Error('Open a regular webpage first.');
    await queue(async()=>{
      const next={enabled:true,disabledDomains:scope==='all'?[]:settings.disabledDomains.filter(domain=>domain!==url.hostname)};
      await api.storage.local.set({[SETTINGS_KEY]:next});settings=next;
      if(scope==='all'){if(hiddenVisits.size){hiddenVisits.clear();await saveVisits();}}else if(tab&&hiddenVisits.has(tab.id)){hiddenVisits.delete(tab.id);await saveVisits();}
      await refreshKnown();
    });return status(windowId);
  }
  function nativeOpen(tab){
    if(!Number.isInteger(tab?.windowId))return Promise.reject(new Error('Invalid panel window.'));
    // Call before awaiting anything: Chrome requires this user gesture.
    return api.sidePanel.open({windowId:tab.windowId}).then(()=>{openWindows.add(tab.windowId);return {native:true};});
  }
  function open(sender){
    const tab=sender?.tab;if(!Number.isInteger(tab?.windowId)||!site(tab.url||sender?.url)||(sender.frameId!==undefined&&sender.frameId!==0))return Promise.reject(new Error('Invalid launcher page.'));
    return nativeOpen(tab);
  }
  function openFromAction(tab){return nativeOpen(tab);}
  function openNative(sender){const tab=sender?.tab;if(!Number.isInteger(tab?.windowId)||(sender.frameId!==undefined&&sender.frameId!==0))return Promise.reject(new Error('Invalid launcher page.'));return nativeOpen(tab);}
  async function close(windowId){
    await ready;if(!Number.isInteger(windowId))throw new Error('Invalid panel window.');
    if(typeof api.sidePanel.close!=='function')return {supported:false,nativeSupported:false};
    try{await api.sidePanel.close({windowId});}catch{return {supported:false,nativeSupported:true};}
    openWindows.delete(windowId);
    await onCloseWindow?.(windowId);
    await refreshActive();return {supported:true,nativeSupported:true};
  }

  api.sidePanel.onOpened?.addListener(({windowId})=>{if(Number.isInteger(windowId))openWindows.add(windowId);});
  api.sidePanel.onClosed?.addListener(({windowId})=>{if(!Number.isInteger(windowId))return;openWindows.delete(windowId);Promise.resolve(onCloseWindow?.(windowId)).catch(()=>{});});
  // Heavy pages stay "loading" for many seconds after their text is readable.
  // Once the committed document is interactive, show the launcher without waiting.
  const earlyTimers=new Map();
  function early(tabId){
    clearTimeout(earlyTimers.get(tabId));let attempts=0;
    const plain=value=>{try{const url=new URL(value);url.hash='';return url.href;}catch{return '';}};
    const tick=async()=>{
      earlyTimers.delete(tabId);let tab;
      try{tab=await api.tabs.get(tabId);}catch{return;}
      if(!tab?.active||tab.status!=='loading')return;
      let interactive=false;
      try{const probe=(await api.scripting.executeScript({target:{tabId},func:()=>({state:document.readyState,href:location.href})}))?.[0]?.result;interactive=probe?.state==='interactive'&&Boolean(plain(tab.url))&&plain(probe.href)===plain(tab.url);}catch{}
      if(interactive){await refreshTab({...tab,status:'interactive'}).catch(()=>{});await onEarlyReady?.(tab);}
      else if(++attempts<8)schedule(1000);
    };
    const schedule=delay=>{const timer=setTimeout(()=>tick().catch(()=>{}),delay);timer?.unref?.();earlyTimers.set(tabId,timer);};
    schedule(700);
  }
  api.tabs.onActivated?.addListener(({tabId})=>{api.tabs.get(tabId).then(tab=>{if(tab?.status==='loading')early(tabId);return refreshTab(tab);}).catch(()=>{});});
  api.tabs.onUpdated?.addListener((tabId,change,tab)=>{if(tab.active&&change.status==='loading')early(tabId);if(change.status==='complete'){clearTimeout(earlyTimers.get(tabId));earlyTimers.delete(tabId);}if(tab.active&&(change.status==='complete'||change.url))refreshTab(tab).catch(()=>{});});
  api.tabs.onRemoved?.addListener(tabId=>{clearTimeout(earlyTimers.get(tabId));earlyTimers.delete(tabId);});
  api.tabs.onAttached?.addListener(tabId=>{api.tabs.get(tabId).then(refreshTab).catch(()=>{});});
  api.tabs.onRemoved?.addListener(tabId=>{knownTabs.delete(tabId);tabTasks.delete(tabId);blockedVisits.delete(tabId);if(hiddenVisits.delete(tabId))saveVisits().catch(()=>{});});
  const permissionChange=()=>{api.permissions.contains({origins:['http://*/*','https://*/*']}).then(granted=>{allAccess=granted;access.clear();return refreshKnown();}).catch(()=>{});};
  api.permissions.onAdded?.addListener(permissionChange);api.permissions.onRemoved?.addListener(permissionChange);
  api.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes[SETTINGS_KEY]){settings=cleanSettings(changes[SETTINGS_KEY].newValue);refreshKnown().catch(()=>{});}if(area==='local'&&changes[LAUNCHER_POSITION_KEY]){const value=changes[LAUNCHER_POSITION_KEY].newValue;if(typeof value==='number'&&Number.isFinite(value)){position=Math.max(0,Math.min(1,value));refreshKnown().catch(()=>{});}}if(area==='local'&&changes[LANGUAGE_KEY])languageReady.then(refreshKnown).catch(()=>{});});
  ready.then(refreshActive).catch(()=>{});
  return {status,dismiss,enable,position:setPosition,open,openFromAction,openNative,close,refreshActive};
}
