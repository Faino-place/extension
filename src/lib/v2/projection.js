/** The one read shape for panel, graph and exports: a projection of a v2 library. Only v2 records are authoritative. */
export const emptyLibraryView=()=>({projects:[],documents:[],entries:[],concepts:[],relations:[]});
export function projectLibrary(lib){
 // IndexedDB returns records in key (random ID) order; the view lists everything in the order it was made.
 const chronological=list=>[...(list||[])].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||String(a.id).localeCompare(String(b.id)));
 lib={...lib,projects:chronological(lib.projects),resources:chronological(lib.resources),sources:chronological(lib.sources),entries:chronological(lib.entries),topics:chronological(lib.topics),relations:chronological(lib.relations)};
 const selected=(resource,key,fallback='')=>{const field=resource.metadata[key];return field?.values.find(v=>v.id===field.selectedId)?.value??fallback;};
 const resources=new Map(lib.resources.map(r=>[r.id,r])),sources=new Map(lib.sources.map(s=>[s.id,s])),anchors=new Map(lib.anchors.map(a=>[a.id,a]));
 const primary=new Map(lib.relations.filter(r=>r.state==='active'&&r.role==='primary').map(r=>[r.toEntryId,r.fromEntryId]));
 return {libraryId:lib.id,generation:lib.generation,revision:lib.revision,
  recordRevisions:Object.fromEntries(['projects','resources','sources','captures','anchors','entries','relations','topics'].flatMap(type=>(lib[type]||[]).map(r=>[`${type}:${r.id}`,r.revision]))),
  projects:lib.projects.map(p=>({id:p.id,name:p.name||'Untitled',untitled:p.name===null,question:p.context.question,goal:p.context.goal,createdAt:p.createdAt})),
  documents:lib.resources.map(r=>({id:r.id,title:selected(r,'title')||lib.sources.find(s=>s.resourceId===r.id)?.url||'Untitled',url:lib.sources.find(s=>s.resourceId===r.id)?.url||'',doi:selected(r,'doi'),authors:selected(r,'authors',[]),year:selected(r,'year'),citationLabel:selected(r,'citationLabel'),createdAt:r.createdAt})),
  entries:lib.entries.map(e=>{const upstream=e.excerpts.find(x=>x.role==='trigger'||x.role==='legacy_unknown'&&x.anchorId),anchor=upstream?.anchorId&&anchors.get(upstream.anchorId),source=anchor&&sources.get(anchor.sourceId),resource=source&&resources.get(source.resourceId);
   return {id:e.id,projectId:e.projectId,documentId:e.resourceId,parentId:primary.get(e.id)||null,source:source?{url:source.url,title:resource?selected(resource,'title'):'',quote:upstream.text,anchor:{exact:anchor.selector.type==='text_quote'?anchor.selector.exact:'',prefix:anchor.selector.prefix||'',suffix:anchor.selector.suffix||'',fragment:[anchor.selector,...anchor.fallbackSelectors].find(s=>s.type==='fragment')?.value||''}}:null,
    quote:e.excerpts.map(x=>x.text).join('\n\n'),reason:e.reason,question:e.context?.question||'',status:e.questionState,followUpState:e.followUpState,conceptIds:[...e.topicIds],shortTitle:e.shortTitle||'',createdAt:e.createdAt,revision:e.revision,sourceId:e.sourceId,accessUrl:sources.get(e.sourceId)?.url||'',captureIds:e.captureIds,excerpts:e.excerpts};}),
  concepts:lib.topics.map(t=>({id:t.id,name:t.name,aliases:[...t.aliases]})),relations:structuredClone(lib.relations)
 };
}
