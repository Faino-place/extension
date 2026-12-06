import {normalizeDOI,paperKeys,samePaper} from '../paper-identity.js';
import {hashValue, normalizeUrl, comparisonUrl, normalizeTopic, MAX_ENTRY_KEYWORDS} from './contract.js';
import {buildMetadataEvidence} from './provenance.js';

export const OPERATIONS=Object.freeze(['create-project','update-project','save-entry','defer-entry','update-entry','remove-entry','mark-later','dismiss-later','resume-entry','add-relation','withdraw-relation','update-resource','purge-resource']);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
// The quote must be text the OCR produced (whitespace aside), and its anchor covers the lines it came from.
const squash=value=>String(value||'').replace(/\s+/g,'');
// The contract keeps a captured excerpt only when it occurs exactly in the retained text.
function ocrContains(text,quote){return Boolean(String(quote||'').trim())&&String(text).includes(quote);}
function ocrRegion(lines,quote){const q=squash(quote),used=lines.filter(line=>line.region&&squash(line.text)&&q.includes(squash(line.text))),pick=used.length?used:lines.filter(line=>line.region);if(!pick.length)return {x:0,y:0,width:1,height:1};const x=Math.min(...pick.map(l=>l.region.x)),y=Math.min(...pick.map(l=>l.region.y)),r=Math.max(...pick.map(l=>l.region.x+l.region.width)),b=Math.max(...pick.map(l=>l.region.y+l.region.height));return {x,y,width:Math.max(1e-6,Math.min(1,r)-x),height:Math.max(1e-6,Math.min(1,b)-y)};}
const find=(lib,type,id)=>lib[type].find(record=>record.id===id)||fail('NOT_FOUND',`${type} record was not found.`);
const own=(value,key)=>Object.hasOwn(value,key);
const pick=(resource,key)=>{const field=resource.metadata[key];return field.values.find(v=>v.id===field.selectedId)?.value;};
const common=(lib,id)=>({id,libraryId:lib.id,revision:lib.revision,createdAt:null,recordOrigin:'user_confirmed'});
const userOrigin=lib=>({kind:'user',actorId:lib.localActorId});
const allowed=(input,names)=>{if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_COMMAND','Expected command input.');for(const key of Object.keys(input))if(!names.includes(key))fail('INVALID_COMMAND',`Unsupported field: ${key}`);};

/** Generate all IDs outside the transaction. They are stable across unchanged retries. */
export async function createCommand(library,operation,input={},context={}){
 if(!OPERATIONS.includes(operation))fail('INVALID_COMMAND','Unsupported operation.');
 const operationId=context.operationId||crypto.randomUUID();
 const ids={};
 for(const label of ['project','resource','source','entry','relation','upstreamResource','upstreamSource','anchor','metadataCapture','quoteCapture','imageCapture',...['title','authors','year','doi','citationLabel'].map(f=>`metadata.${f}`)]){
  const h=await hashValue({operationId,label});const hex=h.replace(/^sha256:/,'');ids[label]=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
 }
 for(const name of input.conceptNames||input.patch?.conceptNames||[]){const key=normalizeTopic(name);ids[`topic.${key}`]=`${ids.entry}:topic:${(await hashValue(key)).slice(-16)}`;}
 const preconditions=[];
 const expect=(type,id)=>{if(!id)return;const record=find(library,type,id);preconditions.push({targetRef:{type,id},expectedRevision:context.expectedRevision??record.revision,expectedState:null});};
 if(operation==='update-project')expect('projects',input.projectId);
 if(['update-entry','remove-entry','mark-later','dismiss-later','resume-entry'].includes(operation))expect('entries',input.entryId);
 if(['save-entry','defer-entry'].includes(operation)){if(!input.newProject)expect('projects',input.projectId);expect('entries',input.parentId);}
 if(operation==='add-relation'){expect('entries',input.fromEntryId);expect('entries',input.toEntryId);}
 if(operation==='withdraw-relation')expect('relations',input.relationId);
 if(['purge-resource','update-resource'].includes(operation))expect('resources',input.resourceId);
 if(operation==='purge-resource')for(const type of ['entries','relations'])for(const id of input.scope?.[type]||[])expect(type,id);
 const enriched=structuredClone(input);
 if(['save-entry','defer-entry'].includes(operation)&&(input.evidence||input.doiLookup)){
  const preview=structuredClone(library),{source}=material(preview,input.target||{},ids);
  const evidence=input.evidence;
  const compatible=source&&evidence?.original?.url&&comparisonUrl(evidence.original.url)===comparisonUrl(source.url);
  const result=await buildMetadataEvidence({libraryId:library.id,actorId:library.localActorId,target:input.target,sourceId:source?.id,captureId:ids.metadataCapture,original:compatible?evidence.original:null,observedAt:evidence?.observedAt,method:evidence?.method,doiLookup:input.doiLookup});
  enriched.metadataOrigins=result.metadataOrigins;
  if(result.capture)enriched.captures=[...(enriched.captures||[]),result.capture];
  if(input.quote&&input.quote===evidence?.quote&&compatible){
   const originalSource=evidence.source?.url;
   const matchesSource=input.source?.url?originalSource&&comparisonUrl(originalSource)===comparisonUrl(input.source.url):!originalSource;
   if(matchesSource){const basis=input.source?.url?material(preview,{url:input.source.url,title:input.source.title||''},{...ids,resource:ids.upstreamResource,source:ids.upstreamSource,'metadata.title':`${ids.upstreamResource}:title`}):{source};
    // Captions read from a video keep their timed segments; a selection keeps its text.
    const media=evidence.media,segments=media?.kind==='captions'&&Array.isArray(media.segments)?media.segments.filter(x=>x&&typeof x.text==='string'&&x.text.trim()&&Number.isFinite(x.startSeconds)&&x.startSeconds>=0).map(x=>({startSeconds:x.startSeconds,endSeconds:Number.isFinite(x.endSeconds)&&x.endSeconds>x.startSeconds?x.endSeconds:null,text:x.text.slice(0,60000)})).sort((a,b)=>a.startSeconds-b.startSeconds).slice(0,500):[];
    const captionBody=segments.length?{language:typeof media.language==='string'?media.language.slice(0,500):null,trackId:typeof media.trackId==='string'?media.trackId.slice(0,500):null,trackKind:'unknown',htmlKind:typeof media.htmlKind==='string'?media.htmlKind.slice(0,500):null,segments}:null;
    // Text read from the screen by local OCR keeps the screenshot crop it came from (retained as a blob) and the
    // recognised lines; the quote then points at the crop. Only when the quote is text the OCR actually produced.
    const ocr=media?.kind==='ocr'&&media.image&&typeof media.text==='string'&&ocrContains(media.text,input.quote)?media:null;
    if(ocr){
     const imageBody={image:{blobId:ocr.image.blobId,hash:ocr.image.hash,mediaType:'image/png',width:ocr.image.width,height:ocr.image.height,byteSize:ocr.image.byteSize},screenshot:{...ocr.screenshot,capturedAt:evidence.observedAt},selection:ocr.selection};
     const image={...common(library,ids.imageCapture),sourceId:basis.source.id,inputCaptureIds:[],observedAt:evidence.observedAt,result:'succeeded',method:{name:'screenshot-crop',version:'1'},processedAt:evidence.observedAt,coverage:[{component:'image',extent:'selection'}],content:{kind:'captured_fragment',mediaType:'application/json',body:imageBody,hash:await hashValue(imageBody)},errorCode:null};
     const lines=(Array.isArray(ocr.lines)?ocr.lines:[]).filter(line=>typeof line?.text==='string').slice(0,2000).map(line=>({text:line.text.slice(0,60000),region:line.region&&[line.region.x,line.region.y,line.region.width,line.region.height].every(Number.isFinite)?{x:line.region.x,y:line.region.y,width:line.region.width,height:line.region.height}:null}));
     const ocrBody={language:null,modelId:typeof ocr.modelId==='string'?ocr.modelId.slice(0,500):null,text:ocr.text,lines};
     const read={...common(library,ids.quoteCapture),sourceId:basis.source.id,inputCaptureIds:[image.id],observedAt:evidence.observedAt,result:'succeeded',method:{name:'local-ocr',version:'1'},processedAt:typeof ocr.processedAt==='string'?ocr.processedAt:evidence.observedAt,coverage:[{component:'text',extent:'selection'}],content:{kind:'extracted_data',mediaType:'application/json',body:ocrBody,hash:await hashValue(ocrBody)},errorCode:null};
     enriched.imageCapture=image;enriched.quoteCapture=read;enriched.captures=[...(enriched.captures||[]),image,read];
     if(basis.source.resourceId===source.resourceId)enriched.captureIds=[...new Set([...(enriched.captureIds||[]),image.id,read.id])];
    }else{
    const capture={...common(library,ids.quoteCapture),sourceId:basis.source.id,inputCaptureIds:[],observedAt:evidence.observedAt,result:'succeeded',method:{name:captionBody?(media.method==='text-track'?'caption-track':'visible-captions'):'selected-text',version:'1'},processedAt:evidence.observedAt,coverage:[{component:'text',extent:captionBody?'partial':'selection'}],content:captionBody?{kind:'captured_fragment',mediaType:'application/json',body:captionBody,hash:await hashValue(captionBody)}:{kind:'captured_fragment',mediaType:'text/plain',body:input.quote,hash:await hashValue(input.quote)},errorCode:null};
    enriched.quoteCapture=capture;enriched.captures=[...(enriched.captures||[]),capture];
    if(basis.source.resourceId===source.resourceId)enriched.captureIds=[...new Set([...(enriched.captureIds||[]),capture.id])];
    }
   }
  }
 }
 const command={operationId,operation,proposal:{input:enriched,ids},preconditions};
 // Capture every changed/deleted existing record, including dependency repairs.
 const proposed=structuredClone(library);applyCommand(proposed,command);
 for(const type of ['projects','resources','sources','captures','anchors','entries','relations','topics']){const next=new Map(proposed[type].map(r=>[r.id,r]));for(const record of library[type]){
  const after=next.get(record.id);
  if(JSON.stringify(record)!==JSON.stringify(after)&&!preconditions.some(p=>p.targetRef.type===type&&p.targetRef.id===record.id))preconditions.push({targetRef:{type,id:record.id},expectedRevision:record.revision,expectedState:null});
 }}
 for(const p of preconditions){const expected=context.recordRevisions?.[`${p.targetRef.type}:${p.targetRef.id}`];if(expected!==undefined)p.expectedRevision=expected;}
 return command;
}

function makeProject(lib,input,id){
 const project={...common(lib,id),name:input.untitled?null:(input.name??null),context:{goal:input.goal||'',question:input.question||''}};
 lib.projects.push(project);return project;
}
function material(lib,target,ids,origins={}){
 const doi=normalizeDOI(target.doi||'');
 const url=target.url?normalizeUrl(target.url):null;
 let resource=(doi&&lib.resources.find(r=>pick(r,'doi')===doi))||null;
 if(!resource&&url){const source=lib.sources.find(s=>comparisonUrl(s.url)===comparisonUrl(url)&&(!doi||!pick(find(lib,'resources',s.resourceId),'doi')||pick(find(lib,'resources',s.resourceId),'doi')===doi));if(source)resource=find(lib,'resources',source.resourceId);}
 // The same paper at another address (the article page and its PDF): reuse the Resource, add a Source.
 if(!resource&&url){const keys=paperKeys(url,doi);if(keys.size){const sources=Map.groupBy(lib.sources,s=>s.resourceId);resource=lib.resources.find(r=>(sources.get(r.id)||[]).some(s=>samePaper(keys,paperKeys(s.url,pick(r,'doi')||'')))||(pick(r,'doi')&&keys.has(`doi:${pick(r,'doi')}`)))||null;}}
 if(!resource){resource={...common(lib,ids.resource),kind:target.kind||'unknown',metadata:Object.fromEntries(['title','authors','year','doi','citationLabel'].map(k=>[k,{selectedId:null,values:[]}])),summary:null};lib.resources.push(resource);}
 const fields={title:target.title,authors:target.authors,year:target.year,doi,citationLabel:target.citationLabel};
 for(const [key,value] of Object.entries(fields)){
  if(value===undefined||value===''||(Array.isArray(value)&&!value.length))continue;
  const field=resource.metadata[key];if(field.values.some(v=>JSON.stringify(v.value)===JSON.stringify(value)))continue;
  const item={id:ids[`metadata.${key}`],value,origin:origins[key]||userOrigin(lib)};field.values.push(item);if(field.selectedId===null)field.selectedId=item.id;
 }
 let source=null;
 if(url){source=lib.sources.find(s=>s.resourceId===resource.id&&s.url===url);if(!source){source={...common(lib,ids.source),resourceId:resource.id,url,format:target.format||(/\.pdf(?:[?#]|$)/i.test(url)?'pdf':'html')};lib.sources.push(source);for(const entry of lib.entries)if(entry.resourceId===resource.id&&entry.sourceId===null)entry.sourceId=source.id;}}
 if(!source&&!pick(resource,'title'))fail('INVALID_COMMAND','A bibliographic-only resource requires a title.');
 return {resource,source};
}
function topics(lib,names,ids){
 if(!Array.isArray(names))fail('INVALID_COMMAND','Keywords must be an array.');
 const result=[];
 for(const name of names){const key=normalizeTopic(name);let topic=lib.topics.find(t=>[t.name,...t.aliases].some(n=>normalizeTopic(n)===key));if(!topic){topic={...common(lib,ids[`topic.${key}`]),name:name.trim(),aliases:[]};lib.topics.push(topic);}if(!result.includes(topic.id))result.push(topic.id);}
 if(result.length>MAX_ENTRY_KEYWORDS)fail('INVALID_COMMAND',`Choose at most ${MAX_ENTRY_KEYWORDS} keywords.`);return result;
}
function upstream(lib,value,ids,captureId=null){
 if(!value?.url)return null;
 const {source}=material(lib,{url:value.url,title:value.title||''},{...ids,resource:ids.upstreamResource,source:ids.upstreamSource,'metadata.title':`${ids.upstreamResource}:title`});
 const anchor=value.anchor||{};let selector=null;
 if(anchor.exact||value.quote)selector={type:'text_quote',exact:anchor.exact||value.quote,prefix:anchor.prefix||'',suffix:anchor.suffix||''};
 else if(anchor.fragment)selector={type:'fragment',value:anchor.fragment};
 if(!selector)return {source,anchor:null};
 const saved={...common(lib,ids.anchor),sourceId:source.id,captureId,selector,fallbackSelectors:selector.type!=='fragment'&&anchor.fragment?[{type:'fragment',value:anchor.fragment}]:[],match:{state:'unverified',method:null,checkedAt:null}};
 lib.anchors.push(saved);return {source,anchor:saved};
}
function save(lib,input,ids,deferred){
 allowed(input,['projectId','newProject','target','parentId','shortTitle','conceptNames','quote','source','reason','question','goal','captureIds','excerpts','captures','anchors','triggerAnchorIds','evidence','doiLookup','metadataOrigins','quoteCapture','imageCapture']);
 const project=input.newProject?makeProject(lib,input.newProject,ids.project):find(lib,'projects',input.projectId);
 const {resource,source}=material(lib,input.target||{},ids,input.metadataOrigins);
 // Accepted extraction proposals share this save path; previews never call it.
 for(const type of ['captures','anchors'])for(const record of input[type]||[]){if(record.id===ids.metadataCapture&&!Object.values(resource.metadata).some(f=>f.values.some(v=>v.origin.kind==='capture'&&v.origin.captureId===record.id)))continue;lib[type].push({...structuredClone(record),...common(lib,record.id)});}
 const prior=upstream(lib,input.source,ids,input.quoteCapture?.id);
 const excerpts=structuredClone(input.excerpts||[]);
 let quoteAnchor=prior?.anchor||null;
 // OCR: the quote anchors to the recognised text; where it sits in the image is kept as a region fallback.
 if(input.quoteCapture&&!quoteAnchor&&input.imageCapture&&Array.isArray(input.quoteCapture.content?.body?.lines)){const region=ocrRegion(input.quoteCapture.content.body.lines,input.quote);quoteAnchor={...common(lib,ids.anchor),sourceId:source.id,captureId:input.quoteCapture.id,selector:{type:'text_quote',exact:input.quote,prefix:'',suffix:''},fallbackSelectors:[{type:'image_region',...region}],match:{state:'unverified',method:null,checkedAt:null}};lib.anchors.push(quoteAnchor);}
 if(input.quoteCapture&&!quoteAnchor){const timed=input.quoteCapture.content?.body?.segments,text={type:'text_quote',exact:input.quote,prefix:'',suffix:''};quoteAnchor={...common(lib,ids.anchor),sourceId:source.id,captureId:input.quoteCapture.id,selector:text,fallbackSelectors:timed?.length?[{type:'media_time',startSeconds:timed[0].startSeconds,endSeconds:timed.at(-1).endSeconds??null}]:[],match:{state:'unverified',method:null,checkedAt:null}};lib.anchors.push(quoteAnchor);}
 if(input.quote)excerpts.push({text:input.quote,role:prior?'trigger':'resource',anchorId:quoteAnchor?.id||null,origin:input.quoteCapture?{kind:'capture',captureId:input.quoteCapture.id}:userOrigin(lib)});
 const entry={...common(lib,ids.entry),projectId:project.id,resourceId:resource.id,sourceId:source?.id||null,captureIds:input.captureIds||[],shortTitle:input.shortTitle||null,context:input.question||input.goal?{goal:input.goal||'',question:input.question||''}:null,reason:input.reason||'',questionState:'open',followUpState:deferred?'later':'none',topicIds:topics(lib,input.conceptNames||[],ids),excerpts};
 lib.entries.push(entry);
 if(input.parentId){const parent=find(lib,'entries',input.parentId);if(parent.projectId!==project.id)fail('INVALID_COMMAND','The starting record belongs to another project.');
  const triggers=input.triggerAnchorIds||[];
  if(prior?.anchor&&prior.source.resourceId===parent.resourceId)triggers.push(prior.anchor.id);
  lib.relations.push({...common(lib,ids.relation),projectId:project.id,fromEntryId:parent.id,toEntryId:entry.id,type:'unspecified',role:'primary',triggerAnchorIds:[...new Set(triggers)],targetAnchorIds:[],note:'',state:'active'});
 }
 return [{type:'entries',id:entry.id},...(input.newProject?[{type:'projects',id:project.id}]:[])];
}

export function purgeScope(lib,resourceId){
 find(lib,'resources',resourceId);
 const sources=new Set(lib.sources.filter(s=>s.resourceId===resourceId).map(s=>s.id));
 const captures=new Set(lib.captures.filter(c=>sources.has(c.sourceId)).map(c=>c.id));
 const anchors=new Set(lib.anchors.filter(a=>sources.has(a.sourceId)||captures.has(a.captureId)).map(a=>a.id));
 const entries=lib.entries.filter(e=>e.resourceId===resourceId||e.excerpts.some(x=>anchors.has(x.anchorId)||(x.origin.kind==='capture'&&captures.has(x.origin.captureId)))).map(e=>e.id);
 const removedEntries=new Set(lib.entries.filter(e=>e.resourceId===resourceId).map(e=>e.id));
 const relations=lib.relations.filter(r=>removedEntries.has(r.fromEntryId)||removedEntries.has(r.toEntryId)||[...r.triggerAnchorIds,...r.targetAnchorIds].some(id=>anchors.has(id))).map(r=>r.id);
 return {entries:entries.sort(),relations:relations.sort()};
}

/** Synchronous only: the coordinator invokes this inside its write transaction. */
export function applyCommand(lib,request){
 const {input,ids}=request.proposal;let resultRefs=[];
 switch(request.operation){
 case 'create-project': {allowed(input,['name','question','goal','untitled']);const p=makeProject(lib,input,ids.project);resultRefs=[{type:'projects',id:p.id}];break;}
 case 'update-project': {allowed(input,['projectId','patch']);allowed(input.patch,['name','question','goal']);const p=find(lib,'projects',input.projectId);if(own(input.patch,'name'))p.name=input.patch.name||null;for(const k of ['question','goal'])if(own(input.patch,k))p.context[k]=input.patch[k];resultRefs=[{type:'projects',id:p.id}];break;}
 case 'save-entry':case 'defer-entry':resultRefs=save(lib,input,ids,request.operation==='defer-entry');break;
 case 'update-entry': {allowed(input,['entryId','patch']);const e=find(lib,'entries',input.entryId),p=input.patch;allowed(p,['reason','question','goal','status','questionState','shortTitle','conceptNames','parentId','excerpts','context']);
  for(const key of ['reason','shortTitle','excerpts','context'])if(own(p,key))e[key]=structuredClone(p[key])||(key==='shortTitle'?null:p[key]);
  for(const key of ['question','goal'])if(own(p,key))e.context={goal:e.context?.goal||'',question:e.context?.question||'',[key]:p[key]};
  if(own(p,'status')||own(p,'questionState'))e.questionState=p.questionState||p.status;
  if(own(p,'conceptNames'))e.topicIds=topics(lib,p.conceptNames,ids);
  if(own(p,'parentId')){lib.relations=lib.relations.filter(r=>!(r.toEntryId===e.id&&r.role==='primary'));if(p.parentId)lib.relations.push({...common(lib,ids.relation),projectId:e.projectId,fromEntryId:p.parentId,toEntryId:e.id,type:'unspecified',role:'primary',triggerAnchorIds:[],targetAnchorIds:[],note:'',state:'active'});}
  resultRefs=[{type:'entries',id:e.id}];break;}
 case 'remove-entry': {allowed(input,['entryId']);find(lib,'entries',input.entryId);lib.entries=lib.entries.filter(e=>e.id!==input.entryId);lib.relations=lib.relations.filter(r=>r.fromEntryId!==input.entryId&&r.toEntryId!==input.entryId);break;}
 case 'mark-later':case 'dismiss-later':case 'resume-entry': {allowed(input,['entryId']);const e=find(lib,'entries',input.entryId);if(request.operation!=='mark-later'&&e.followUpState!=='later')fail('INVALID_TRANSITION','This entry is no longer waiting for exploration.');e.followUpState=request.operation==='mark-later'?'later':request.operation==='dismiss-later'?'dismissed':'resumed';resultRefs=[{type:'entries',id:e.id}];break;}
 case 'add-relation': {allowed(input,['projectId','fromEntryId','toEntryId','type','role','triggerAnchorIds','targetAnchorIds','note']);const from=find(lib,'entries',input.fromEntryId),to=find(lib,'entries',input.toEntryId);if(from.projectId!==to.projectId||(input.projectId&&input.projectId!==from.projectId))fail('INVALID_COMMAND','Connections must belong to one project.');const r={...common(lib,ids.relation),projectId:from.projectId,fromEntryId:from.id,toEntryId:to.id,type:input.type||'unspecified',role:input.role||'related',triggerAnchorIds:input.triggerAnchorIds||[],targetAnchorIds:input.targetAnchorIds||[],note:input.note||'',state:'active'};lib.relations.push(r);resultRefs=[{type:'relations',id:r.id}];break;}
 case 'withdraw-relation': {allowed(input,['relationId']);const r=find(lib,'relations',input.relationId);r.state='withdrawn';resultRefs=[{type:'relations',id:r.id}];break;}
 case 'update-resource': {allowed(input,['resourceId','patch']);const r=find(lib,'resources',input.resourceId);allowed(input.patch,['summary','metadata']);if(own(input.patch,'summary'))r.summary=input.patch.summary;
  for(const [key,value] of Object.entries(input.patch.metadata||{})){if(!own(r.metadata,key))fail('INVALID_COMMAND','Unknown metadata field.');const field=r.metadata[key],id=ids[`metadata.${key}`];field.values.push({id,value:key==='doi'?normalizeDOI(value):value,origin:userOrigin(lib)});field.selectedId=id;}resultRefs=[{type:'resources',id:r.id}];break;}
 case 'purge-resource': {allowed(input,['resourceId','scope']);const scope=purgeScope(lib,input.resourceId);if(JSON.stringify(scope)!==JSON.stringify({entries:[...(input.scope?.entries||[])].sort(),relations:[...(input.scope?.relations||[])].sort()}))fail('PURGE_SCOPE_CHANGED','The affected deletion scope changed. Review it again.');
  const sourceIds=new Set(lib.sources.filter(s=>s.resourceId===input.resourceId).map(s=>s.id)),anchorIds=new Set(lib.anchors.filter(a=>sourceIds.has(a.sourceId)).map(a=>a.id)),captureIds=new Set(lib.captures.filter(c=>sourceIds.has(c.sourceId)).map(c=>c.id));
  lib.entries=lib.entries.filter(e=>e.resourceId!==input.resourceId).map(e=>({...e,excerpts:e.excerpts.filter(x=>!anchorIds.has(x.anchorId)&&!(x.origin.kind==='capture'&&captureIds.has(x.origin.captureId)))}));
  lib.relations=lib.relations.filter(r=>!scope.relations.includes(r.id));lib.anchors=lib.anchors.filter(a=>!anchorIds.has(a.id));lib.captures=lib.captures.filter(c=>!captureIds.has(c.id));lib.sources=lib.sources.filter(s=>!sourceIds.has(s.id));lib.resources=lib.resources.filter(r=>r.id!==input.resourceId);break;}
 default:fail('INVALID_COMMAND','Unsupported operation.');
 }
 return {library:lib,resultRefs};
}
