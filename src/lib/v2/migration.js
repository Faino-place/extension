/** Pure legacy transformation. The caller atomically activates its validated result. */
import {normalizeDOI} from '../paper-identity.js';
import {COLLECTIONS,CONTRACT_VERSION,createLibrary,emptyMetadata,validateLibrary,hashValue,normalizeUrl,comparisonUrl} from './contract.js';
const emptyMatch=()=>({state:'unverified',method:null,checkedAt:null});
const legacyOrigin=originalField=>({kind:'legacy_import',originalField});
function invalid(error){if(error?.code==='INVALID_DATA')throw error;throw Object.assign(new Error(error?.message||'Invalid legacy data.'),{code:'INVALID_DATA'});}
function retainedText(raw,fallback){return typeof raw==='string'?raw:fallback;}
function inferredFormat(url){try{return /\.pdf$/iu.test(new URL(url).pathname)?'pdf':'unknown';}catch{return 'unknown';}}
export async function migrateV1(value,{library,operationId,now}={}) {
 try{
  // Validate before inspecting source fields. Preserve original URLs and locator text,
  // because the v1 validator deliberately normalized fragments and whitespace away.
  const old=validateImport(value),sourceHash=await hashValue(value);
  const rawEntries=new Map(value.entries.map(entry=>[entry.id,entry]));
  const rawDocuments=new Map(value.documents.map(document=>[document.id,document]));
  const oldDocuments=new Map(old.documents.map(document=>[document.id,document]));
  const derived=async(kind,key)=>`m2-${kind}-${(await hashValue([sourceHash,kind,key])).slice(0,40)}`;
  const base=library?validateLibrary(library):createLibrary({id:await derived('library','root'),generation:await derived('seed','generation'),localActorId:await derived('actor','local'),deviceId:await derived('device','local')});
  const target=createLibrary({id:base.id,generation:await derived('generation',[base.id,base.generation]),localActorId:base.localActorId,deviceId:base.deviceId});
  target.revision=1;
  const committedAt=now||new Date().toISOString();
  const common=(id,createdAt)=>({id,libraryId:target.id,revision:1,createdAt,recordOrigin:'legacy_import'});
  const resources=new Map(),sourcesByResourceUrl=new Map(),byComparisonUrl=new Map();
  const metadataValue=async(metadata,field,content,originalField,scope)=>{
   if(content===undefined||content===null||content===''||Array.isArray(content)&&!content.length)return;
   if(metadata[field].values.some(candidate=>JSON.stringify(candidate.value)===JSON.stringify(content)))return;
   const id=await derived('value',[scope,field]);metadata[field].values.push({id,value:content,origin:legacyOrigin(originalField)});if(metadata[field].selectedId===null)metadata[field].selectedId=id;
  };
  const addSource=async(resourceId,url,createdAt,key)=>{
   const safe=normalizeUrl(url),identity=`${resourceId}\n${safe}`;if(sourcesByResourceUrl.has(identity))return sourcesByResourceUrl.get(identity);
   const source={...common(await derived('source',key),createdAt),resourceId,url:safe,format:inferredFormat(safe)};
   target.sources.push(source);sourcesByResourceUrl.set(identity,source);
   const compare=comparisonUrl(safe);const ids=byComparisonUrl.get(compare)||new Set();ids.add(resourceId);byComparisonUrl.set(compare,ids);
   return source;
  };
  for(const project of old.projects)target.projects.push({...common(project.id,project.createdAt),name:project.untitled?null:project.name,context:{goal:'',question:project.question}});
  for(const document of old.documents){
   const metadata=emptyMetadata();for(const field of ['title','authors','year','doi','citationLabel'])await metadataValue(metadata,field,document[field],`Document.${field}`,document.id);
   const resource={...common(document.id,document.createdAt),kind:'unknown',metadata,summary:null};target.resources.push(resource);resources.set(resource.id,resource);
   const raw=rawDocuments.get(document.id);await addSource(document.id,raw?.url?.trim()?raw.url:document.url,document.createdAt,['document',document.id]);
  }
  for(const topic of old.concepts)target.topics.push({...common(topic.id,null),name:topic.name,aliases:topic.aliases});
  const triggerByEntry=new Map();
  for(const entry of old.entries){
   const raw=rawEntries.get(entry.id),excerpts=[];
   if(entry.quote)excerpts.push({text:retainedText(raw?.quote,entry.quote),role:'legacy_unknown',anchorId:null,origin:legacyOrigin('Entry.quote')});
   if(entry.source){
    const rawSource=raw?.source,upstreamUrl=normalizeUrl(rawSource?.url||entry.source.url),candidates=byComparisonUrl.get(comparisonUrl(upstreamUrl));
    let upstreamResourceId=candidates?.size===1?[...candidates][0]:null;
    if(upstreamResourceId===null){
     upstreamResourceId=await derived('upstream-resource',[entry.id,upstreamUrl]);const metadata=emptyMetadata();
     if(entry.source.title)await metadataValue(metadata,'title',entry.source.title,'Entry.source.title',upstreamResourceId);
     const resource={...common(upstreamResourceId,null),kind:'unknown',metadata,summary:null};target.resources.push(resource);resources.set(resource.id,resource);
    }
    if(entry.source.title)await metadataValue(resources.get(upstreamResourceId).metadata,'title',entry.source.title,'Entry.source.title',['upstream-title',entry.id]);
    const upstream=await addSource(upstreamResourceId,upstreamUrl,null,['entry-source',entry.id]);
    let anchorId=null;
    if(entry.source.anchor||entry.source.quote){
     const rawAnchor=rawSource?.anchor,oldAnchor=entry.source.anchor||{exact:entry.source.quote,prefix:'',suffix:'',fragment:''},exact=retainedText(rawAnchor?.exact,oldAnchor.exact)||retainedText(rawSource?.quote,entry.source.quote),fragment=retainedText(rawAnchor?.fragment,oldAnchor.fragment);
     const selectors=[];if(exact)selectors.push({type:'text_quote',exact,prefix:retainedText(rawAnchor?.prefix,oldAnchor.prefix),suffix:retainedText(rawAnchor?.suffix,oldAnchor.suffix)});if(fragment)selectors.push({type:'fragment',value:fragment});
     if(selectors.length){anchorId=await derived('anchor',entry.id);target.anchors.push({...common(anchorId,null),sourceId:upstream.id,captureId:null,selector:selectors[0],fallbackSelectors:selectors.slice(1),match:emptyMatch()});triggerByEntry.set(entry.id,{resourceId:upstreamResourceId,anchorId});}
    }
    if(entry.source.quote)excerpts.push({text:retainedText(rawSource?.quote,entry.source.quote),role:'legacy_unknown',anchorId,origin:legacyOrigin('Entry.source.quote')});
   }
   const originalDocument=rawDocuments.get(entry.documentId),validatedDocument=oldDocuments.get(entry.documentId);
   const source=sourcesByResourceUrl.get(`${entry.documentId}\n${normalizeUrl(originalDocument?.url?.trim()?originalDocument.url:validatedDocument.url)}`);
   target.entries.push({...common(entry.id,entry.createdAt),projectId:entry.projectId,resourceId:entry.documentId,sourceId:source.id,captureIds:[],shortTitle:entry.shortTitle||null,context:{goal:'',question:entry.question},reason:entry.reason,questionState:entry.status,followUpState:'none',topicIds:[...entry.conceptIds],excerpts});
  }
  const entryById=new Map(target.entries.map(entry=>[entry.id,entry]));
  for(const oldEntry of old.entries)if(oldEntry.parentId!==null){const trigger=triggerByEntry.get(oldEntry.id),from=entryById.get(oldEntry.parentId);target.relations.push({...common(await derived('relation',oldEntry.id),oldEntry.createdAt),projectId:oldEntry.projectId,fromEntryId:oldEntry.parentId,toEntryId:oldEntry.id,type:'unspecified',role:'primary',triggerAnchorIds:trigger&&trigger.resourceId===from.resourceId?[trigger.anchorId]:[],targetAnchorIds:[],note:'',state:'active'});}
  const receiptOperationId=operationId||await derived('operation',[target.id,base.generation]);
  const requestHash=await hashValue({operationId:receiptOperationId,libraryId:target.id,generation:target.generation,actorId:target.localActorId,actorKind:'user',operation:'migrate-v1',contractVersion:CONTRACT_VERSION,baseRevision:0,preconditions:[],proposal:{legacySourceHash:sourceHash}});
  const resultRefs=COLLECTIONS.filter(type=>type!=='commits').flatMap(type=>target[type].map(record=>({type,id:record.id})));
  target.commits.push({operationId:receiptOperationId,libraryId:target.id,generation:target.generation,actorId:target.localActorId,actorKind:'user',deviceId:target.deviceId,operation:'migrate-v1',requestHash,legacySourceHash:sourceHash,baseRevision:0,revision:1,committedAt,contractVersion:CONTRACT_VERSION,changes:resultRefs.map(targetRef=>({targetRef,beforeRevision:null,afterRevision:1})),transitions:target.entries.flatMap(entry=>[{targetRef:{type:'entries',id:entry.id},field:'followUpState',from:null,to:'none'},{targetRef:{type:'entries',id:entry.id},field:'questionState',from:null,to:entry.questionState}]),resultRefs});
  return validateLibrary(target);
 }catch(error){invalid(error);}
}

/** Every backup format Faino accepts, as a v2 library: v1 (v0.5.11 and older JSON backups) is migrated,
 * a v2 library is validated, and a wend-backup (v0.9.0 on) also carries its image blobs. */
export async function readBackup(value,{library}={}){
 if(value?.version===1&&!value.library)return {library:await migrateV1(value,{library}),blobs:[]};
 // Format 2 (v0.9.0) holds images as number arrays, format 3 as base64; the backend decodes both.
 if(value?.format==='wend-backup'&&(value.version===2||value.version===3)){if(value.blobs!==undefined&&!Array.isArray(value.blobs))throw Object.assign(new Error('Unsupported backup format.'),{code:'INVALID_BACKUP'});return {library:validateLibrary(value.library),blobs:value.blobs||[]};}
 if(value?.schemaVersion===2)return {library:validateLibrary(value),blobs:[]};
 throw Object.assign(new Error('Unsupported backup format.'),{code:'INVALID_BACKUP'});
}

// ---- The version-1 format (Research Trail v0.5.11, chrome.storage.local 'readingTrail.v1', old JSON backups).
// It exists only as migration input: nothing writes it any more.
const LIMITS = Object.freeze({
  projects: 200,
  documents: 20000,
  entries: 30000,
  concepts: 10000,
  aliases: 100,
  attachedConcepts: 100,
  id: 120,
  name: 120,
  title: 500,
  citationLabel: 200,
  shortTitle: 160,
  url: 8192,
  quote: 6000,
  note: 1000,
  anchorContext: 500,
  anchorFragment: 60000,
  doi: 1000,
  authors: 200,
  authorName: 200,
});
const STATUSES = new Set(['open', 'resolved', 'parked']);

function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new Error(`${label} must be a plain object.`);
  }
  return value;
}

function string(value, label, max, { optional = false, compact = false } = {}) {
  if (optional && (value === undefined || value === null)) return '';
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  if (value.length > max) throw new Error(`${label} is too long (maximum ${max} characters).`);
  const result = compact ? value.trim().replace(/\s+/gu, ' ') : value.trim();
  if (!optional && !result) throw new Error(`${label} cannot be empty.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(result)) {
    throw new Error(`${label} contains unsupported control characters.`);
  }
  return result;
}

function list(value, label, max) {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array.`);
  if (value.length > max) throw new Error(`${label} has too many items (maximum ${max}).`);
  return value;
}

function id(value, label = 'ID') {
  return string(value, label, LIMITS.id);
}

function date(value, label) {
  const raw = string(value, label, 40);
  // Dates written by this model always include an explicit timezone.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(raw)) {
    throw new Error(`${label} must be an ISO date with a timezone.`);
  }
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) throw new Error(`${label} is invalid.`);
  return parsed.toISOString();
}

/** Fragments identify positions, not distinct documents. Meaningful query strings remain. */
function safeUrl(value, label) {
  const raw = string(value, label, LIMITS.url);
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`${label} must be a complete HTTP or HTTPS address.`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error(`${label} must use HTTP or HTTPS.`);
  }
  if (parsed.username || parsed.password) throw new Error(`${label} cannot contain login credentials.`);
  parsed.hash = '';
  return parsed.href;
}

function conceptKey(value) {
  return value.normalize('NFKC').toLocaleLowerCase('en').replace(/[\p{Pd}_]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function conceptName(value, label = 'Concept') {
  return string(value, label, LIMITS.name, { compact: true });
}

function citationLabel(value) {
  if (value === undefined) return '';
  // Omitted fields support old version-1 backups. A supplied non-string is
  // malformed rather than an instruction to erase known authorship metadata.
  if (typeof value !== 'string') throw new Error('Citation label must be text.');
  return string(value, 'Citation label', LIMITS.citationLabel, { optional: true, compact: true });
}

function shortTitle(value) {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw new Error('Short title must be text.');
  return string(value, 'Short title', LIMITS.shortTitle, { optional: true, compact: true });
}

function authors(value){
  if(value===undefined)return [];
  const seen=new Set();
  return list(value,'Authors',LIMITS.authors).map(author=>string(author,'Author name',LIMITS.authorName,{compact:true})).filter(author=>{
    const key=author.normalize('NFC').toLocaleLowerCase();
    if(seen.has(key))return false;seen.add(key);return true;
  });
}
function publicationYear(value){
  if(value===undefined)return '';
  if(typeof value!=='string')throw new Error('Publication year must be text.');
  const year=string(value,'Publication year',4,{optional:true});
  if(year&&!/^\d{4}$/.test(year))throw new Error('Publication year must contain four digits.');
  return year;
}
function documentFields(value,label){
  const rawURL=string(value.url,`${label} URL`,LIMITS.url,{optional:true});
  let doi=normalizeDOI(value.doi);
  if(!doi&&rawURL){
    let parsed;try{parsed=new URL(rawURL);}catch{}
    if(parsed&&/^(?:dx\.)?doi\.org$/i.test(parsed.hostname)&&/^\/10\./i.test(parsed.pathname))doi=normalizeDOI(rawURL);
  }
  const url=safeUrl(rawURL||(doi?`https://doi.org/${doi.split('/').map(part=>encodeURIComponent(part)).join('/')}`:''),`${label} URL`);
  const names=authors(value.authors),year=publicationYear(value.year),citation=citationLabel(value.citationLabel);
  return {
    url,title:string(value.title,`${label} title`,LIMITS.title,{compact:true}),doi,
    ...(names.length?{authors:names}:{}),...(year?{year}:{}),...(citation?{citationLabel:citation}:{})
  };
}

function quoteAnchor(value) {
  if (value === undefined || value === null) return null;
  record(value, 'Source anchor');
  const fragment = string(value.fragment, 'Source anchor fragment', LIMITS.anchorFragment, { optional: true });
  if (fragment && !fragment.startsWith('#')) throw new Error('Source anchor fragment must start with #.');
  return {
    exact: string(value.exact, 'Source anchor exact quote', LIMITS.quote, { optional: true }),
    prefix: string(value.prefix, 'Source anchor prefix', LIMITS.anchorContext, { optional: true }),
    suffix: string(value.suffix, 'Source anchor suffix', LIMITS.anchorContext, { optional: true }),
    fragment,
  };
}

function sourceContext(value) {
  if (value === undefined || value === null) return null;
  record(value, 'Source');
  return {
    url: safeUrl(value.url, 'Source URL'),
    title: string(value.title, 'Source title', LIMITS.title, { optional: true, compact: true }),
    quote: string(value.quote, 'Source quote', LIMITS.quote, { optional: true }),
    anchor: quoteAnchor(value.anchor),
  };
}

function uniqueIds(items, label) {
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.id)) throw new Error(`Duplicate ${label} ID: ${item.id}`);
    seen.add(item.id);
  }
  return seen;
}

function validateParents(entries) {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  for (const entry of entries) {
    if (entry.parentId === null) continue;
    const parent = byId.get(entry.parentId);
    if (!parent) throw new Error(`Entry ${entry.id} refers to a missing parent.`);
    if (parent.projectId !== entry.projectId) throw new Error('A parent must belong to the same reading project.');
  }
  // Iterative walks support large imported trees without overflowing the call stack.
  const checked = new Set();
  for (const entry of entries) {
    const path = new Set();
    let current = entry;
    while (current && !checked.has(current.id)) {
      if (path.has(current.id)) throw new Error('Reading paths cannot contain a parent cycle.');
      path.add(current.id);
      current = current.parentId === null ? null : byId.get(current.parentId);
    }
    for (const entryId of path) checked.add(entryId);
  }
}

/** Validate references and rebuild only the documented fields. Imported keys never become prototypes. */
export function validateImport(value) {
  record(value, 'Library');
  if (value.version !== 1) throw new Error('Unsupported library format. Expected version 1.');

  const projects = list(value.projects, 'Projects', LIMITS.projects).map(item => {
    record(item, 'Project');
    return {
      id: id(item.id, 'Project ID'),
      name: string(item.name, 'Project name', LIMITS.name, { compact: true }),
      question: string(item.question, 'Project question', LIMITS.note, { optional: true }),
      createdAt: date(item.createdAt, 'Project creation date'),
      // Created automatically when a reader started collecting; named when they save.
      ...(item.untitled === true ? { untitled: true } : {}),
    };
  });
  const documents = list(value.documents, 'Documents', LIMITS.documents).map(item => {
    record(item, 'Document');
    return {
      id: id(item.id, 'Document ID'),
      ...documentFields(item,'Document'),
      createdAt: date(item.createdAt, 'Document creation date'),
    };
  });
  const concepts = list(value.concepts, 'Concepts', LIMITS.concepts).map(item => {
    record(item, 'Concept');
    const name = conceptName(item.name);
    const aliases = list(item.aliases, 'Concept aliases', LIMITS.aliases).map(alias => conceptName(alias, 'Concept alias'));
    const seen = new Set([conceptKey(name)]);
    return {
      id: id(item.id, 'Concept ID'),
      name,
      aliases: aliases.filter(alias => {
        const key = conceptKey(alias);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    };
  });
  const entries = list(value.entries, 'Entries', LIMITS.entries).map(item => {
    record(item, 'Entry');
    if (!STATUSES.has(item.status)) throw new Error('Entry status must be open, resolved, or parked.');
    const displayTitle = shortTitle(item.shortTitle);
    return {
      id: id(item.id, 'Entry ID'),
      projectId: id(item.projectId, 'Entry project ID'),
      documentId: id(item.documentId, 'Entry document ID'),
      ...(displayTitle ? { shortTitle: displayTitle } : {}),
      parentId: item.parentId === null ? null : id(item.parentId, 'Parent entry ID'),
      source: sourceContext(item.source),
      quote: string(item.quote, 'Entry quote', LIMITS.quote, { optional: true }),
      reason: string(item.reason, 'Reading reason', LIMITS.note, { optional: true }),
      question: string(item.question, 'Reading question', LIMITS.note, { optional: true }),
      status: item.status,
      conceptIds: [...new Set(list(item.conceptIds, 'Attached concepts', LIMITS.attachedConcepts).map(value => id(value, 'Attached concept ID')))],
      createdAt: date(item.createdAt, 'Entry creation date'),
    };
  });

  const projectIds = uniqueIds(projects, 'project');
  const documentIds = uniqueIds(documents, 'document');
  const conceptIds = uniqueIds(concepts, 'concept');
  uniqueIds(entries, 'entry');

  const conceptOwners = new Map();
  for (const concept of concepts) {
    for (const name of [concept.name, ...concept.aliases]) {
      const key = conceptKey(name);
      if (conceptOwners.has(key) && conceptOwners.get(key) !== concept.id) {
        throw new Error(`Concept names or aliases overlap: ${name}`);
      }
      conceptOwners.set(key, concept.id);
    }
  }
  for (const entry of entries) {
    if (!projectIds.has(entry.projectId)) throw new Error(`Entry ${entry.id} refers to a missing project.`);
    if (!documentIds.has(entry.documentId)) throw new Error(`Entry ${entry.id} refers to a missing document.`);
    if (entry.conceptIds.some(conceptId => !conceptIds.has(conceptId))) {
      throw new Error(`Entry ${entry.id} refers to a missing concept.`);
    }
  }
  validateParents(entries);
  return { version: 1, projects, documents, entries, concepts };
}
