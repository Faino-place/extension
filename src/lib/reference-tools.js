/** Observe readable selections in each permitted frame. The launcher owns all visible UI. */
export function installReferenceTools(options = {}) {
  window.__researchTrailReferenceTools?.destroy();
  if (options.disabled) return {installed:false};
  let previous='',destroyed=false;
  // What surrounds a selection, so the background can tell whether it is a citation: in-page links the selection
  // touches (citation markers such as "1" or "Smith et al., 2020") and a little text on either side ("[" … ", 2]").
  const surroundings=range=>{
    const block=(range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer:range.commonAncestorContainer.parentElement)?.closest('p,li,td,dd,figcaption,blockquote,div,section,article')||document.body;
    const side=(start)=>{const part=document.createRange();part.selectNodeContents(block);if(start)part.setEnd(range.startContainer,range.startOffset);else part.setStart(range.endContainer,range.endOffset);return part.toString();};
    const near=[range.startContainer,range.endContainer].map(node=>(node.nodeType===1?node:node.parentElement)?.closest('a[href]')).filter(Boolean);
    const links=[...new Set([...near,...block.querySelectorAll('a[href]')])].filter(a=>(a.getAttribute('href')||'').includes('#')&&range.intersectsNode(a)).slice(0,8).map(a=>a.textContent.trim().slice(0,200));
    return {links,before:side(true).slice(-80),after:side(false).slice(0,80)};
  };
  const observe=()=>{
    if(destroyed||document.visibilityState==='hidden')return;
    const selection=window.getSelection();
    let text='',context={};
    if(selection&&!selection.isCollapsed&&selection.rangeCount){
      const range=selection.getRangeAt(0),node=range.commonAncestorContainer,element=node.nodeType===1?node:node.parentElement;
      if(element?.closest?.('#research-trail-launcher,#research-trail-overlay,input,textarea,[contenteditable]:not([contenteditable="false"])'))return;
      const style=element&&getComputedStyle(element);
      if(style&&style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)!==0&&[...range.getClientRects()].some(r=>r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth)){
        text=selection.toString().trim().slice(0,2000).replace(/[\uD800-\uDBFF]$/,'');
        try{context=surroundings(range);}catch{}
      }
    }
    if(text===previous)return;
    previous=text;
    chrome.runtime.sendMessage({type:'selection-observed',selectionText:text,...context}).catch(()=>{});
  };
  const control=message=>{if(['selection-observers-remove','launcher-remove'].includes(message?.type))destroy();};
  function destroy(){destroyed=true;document.removeEventListener('selectionchange',observe);chrome.runtime.onMessage.removeListener(control);if(window.__researchTrailReferenceTools?.destroy===destroy)delete window.__researchTrailReferenceTools;}
  document.addEventListener('selectionchange',observe);chrome.runtime.onMessage.addListener(control);
  window.__researchTrailReferenceTools={destroy};observe();
  return {installed:true,observer:true};
}
