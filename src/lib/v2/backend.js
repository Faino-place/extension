import {createLibrary,hashValue,comparisonUrl} from './contract.js';
import {migrateV1,readBackup} from './migration.js';
import {createStore} from './store.js';
import {createCommitCoordinator} from './commit.js';
import {createCommand,applyCommand,purgeScope} from './commands.js';
import {projectLibrary} from './projection.js';
import {BACKUP_FORMAT,BACKUP_VERSION,decodeBlob,encodeBlob,hasBlobData} from './backup-transfer.js';

const LEGACY='readingTrail.v1',MIGRATION_FAILURE='wend.migrationFailure',RESTORE_SAFETY='wend.restoreSafety';
const error=(code,message)=>Object.assign(new Error(message),{code});
/** Application boundary. Only the background worker owns this instance.
 * invalidateDrafts({reason:'clear'|'restore'|'purge', mentions?}) hands the draft rules to the Draft module; it must not
 * wait for the Draft module (a draft commit can be waiting for read()). */
export function createBackend(chrome,{store=createStore(),openSafety=()=>createStore({name:'wend.local.v2.restore-safety'}),invalidateDrafts=()=>{}}={}){
 const commits=createCommitCoordinator(store);let ready,lastScope='',safetyStore;
 // Images sent one message at a time for a restore. Lost if the worker restarts; the restore then asks to retry.
 const staged=new Map();
 const safety=()=>safetyStore||(safetyStore=openSafety());
 async function initialize(){
  if(await store.read())return;
  // The v1 value stays unchanged in chrome.storage.local: it is the copy kept from before the migration.
  const raw=(await chrome.storage.local.get(LEGACY))[LEGACY];
  let candidate=createLibrary();
  // A v1 library that cannot be migrated must not lock the user out: start empty and keep the old value.
  if(raw)try{candidate=await migrateV1(raw,{library:createLibrary()});}catch(cause){await chrome.storage.local.set({[MIGRATION_FAILURE]:{failedAt:new Date().toISOString(),code:cause?.code||'MIGRATION_FAILED',message:String(cause?.message||cause),noticeSeen:false}});}
  try{await store.activate(candidate,{expectedGeneration:null});}catch(e){if(!await store.read())throw e;}
 }
 async function mirrorScope(lib){const key=`${lib.id}:${lib.generation}:${lib.revision}`;if(lastScope!==key){await chrome.storage.session.set({'wend.activeScope':{libraryId:lib.id,generation:lib.generation,baseRevision:lib.revision}});lastScope=key;}}
 async function read(){if(!ready)ready=initialize().catch(e=>{ready=null;throw e;});await ready;const lib=await store.read();if(!lib)throw error('STORAGE_UNAVAILABLE','The local library is unavailable.');await resumeCleanup(lib);await mirrorScope(lib);return lib;}
 async function notify(lib){await mirrorScope(lib);await chrome.runtime.sendMessage({type:'library-changed',libraryId:lib.id,generation:lib.generation,revision:lib.revision}).catch(()=>{});}
 async function execute(operation,input,context={}){
  const current=await read();
  if(!context.generation)throw error('MISSING_CONTEXT','A write requires the library generation the user reviewed.');
  if(context.generation&&context.generation!==current.generation)throw error('STALE_GENERATION','The library was restored or reset. Reopen this form.');
  const operationId=context.operationId||crypto.randomUUID();
  const baseRevision=context.baseRevision??context.expectedRevision??0;
  const binaries=await store.prepareBlobs(context.blobs||[]),blobManifest=store.describeBlobs(binaries);
  const intentHash=await hashValue({libraryId:current.id,generation:current.generation,actorId:current.localActorId,operation,input,blobManifest,context:{generation:context.generation,baseRevision,recordRevisions:context.recordRevisions||{},expectedRevision:context.expectedRevision??null}});
  const receipt=await store.getReceipt(operationId);
  if(receipt){
   if(receipt.intentHash!==intentHash||receipt.generation!==current.generation||receipt.actorId!==current.localActorId||receipt.operation!==operation)throw error('OPERATION_CONFLICT','This operation ID has already been used for different content.');
   if(operation==='purge-resource')await finishPurgeCleanup(operationId);
   return {library:current,receipt,committedRevision:receipt.revision,currentRevision:current.revision,resultRefs:receipt.resultRefs,resultExistence:receipt.resultRefs.map(ref=>({...ref,exists:current[ref.type].some(r=>r.id===ref.id)})),replayed:true};
  }
  const command=await createCommand(current,operation,input,{...context,operationId});
  if(operation==='purge-resource')await chrome.storage.local.set({[`wend.purgeCleanup.${operationId}`]:{generation:current.generation,resourceId:input.resourceId,sourceUrls:current.sources.filter(s=>s.resourceId===input.resourceId).map(s=>s.url)}});
  let result;
  try{const request=await commits.prepare(current,{...command,intentHash,baseRevision,blobs:[...binaries].map(([id,blob])=>({id,blob}))});result=await commits.commit(request,applyCommand);}
  catch(cause){if(operation==='purge-resource')try{if(!await store.getReceipt(operationId))await chrome.storage.local.remove(`wend.purgeCleanup.${operationId}`);}catch{}throw cause;}
  if(operation==='purge-resource')await finishPurgeCleanup(operationId);await notify(result.library);return result;
 }
 /** A complete backup. With blobData false, images are listed only; the panel then reads each with backupBlob. */
 async function backup({blobData=true}={}){
  await read();const {library,blobs}=await store.exportBackup();
  return {format:BACKUP_FORMAT,version:BACKUP_VERSION,library,blobs:await Promise.all(blobs.map(({id,blob})=>blobData?encodeBlob(id,blob):{id,mediaType:blob.type,byteSize:blob.size}))};
 }
 async function backupBlob(id){const blob=await store.getBlob(id);if(!blob)throw error('BACKUP_CHANGED','The library changed during the backup. Export the backup again.');return encodeBlob(id,blob);}
 function stageRestoreBlob(stagingId,entry){
  if(typeof stagingId!=='string'||!stagingId||typeof entry?.id!=='string'||!hasBlobData(entry))throw error('INVALID_BACKUP','A backup image is invalid.');
  // One restore at a time: images left from an abandoned transfer are released.
  if(!staged.has(stagingId)){staged.clear();staged.set(stagingId,new Map());}
  const blob=decodeBlob(entry);staged.get(stagingId).set(entry.id,blob);return {id:entry.id,byteSize:blob.size};
 }
 async function restore(value,context={}){
  const pending=staged.get(context.stagingId)||new Map();staged.delete(context.stagingId);
  const current=await read();
  if(context.generation!==current.generation||context.baseRevision!==current.revision)throw error('RESTORE_CONFLICT','The library changed. Review the restore again.');
  let {library,blobs}=await readBackup(value,{library:current});
  blobs=blobs.map(entry=>{const blob=hasBlobData(entry)?decodeBlob(entry):pending.get(entry?.id);if(!blob)throw error('BACKUP_INCOMPLETE','Some images of the backup did not arrive. Restore the backup again.');return {id:entry.id,blob};});
  library={...library,generation:crypto.randomUUID(),deviceId:current.deviceId,localActorId:current.localActorId};
  // Safety copy of the library being replaced. The marker names the restored generation, so the undo is only
  // offered once that restore is active, and not after a failed restore, a later restore or a clear.
  const previous=await store.exportBackup();
  if(previous.library?.generation!==current.generation||previous.library.revision!==current.revision)throw error('RESTORE_CONFLICT','The library changed. Review the restore again.');
  await clearRestoreSafety();
  const safetyGeneration=crypto.randomUUID();
  await safety().activate({...previous.library,generation:safetyGeneration},{blobs:previous.blobs,expectedGeneration:null});
  await chrome.storage.local.set({[RESTORE_SAFETY]:{forGeneration:library.generation,safetyGeneration,savedAt:new Date().toISOString(),projects:current.projects.length,entries:current.entries.length}});
  await store.activate(library,{blobs,expectedGeneration:current.generation,expectedRevision:current.revision});
  invalidateDrafts({reason:'restore'});await invalidateWork();await notify(library);return library;
 }
 async function restoreSafety(){const current=await read(),marker=(await chrome.storage.local.get(RESTORE_SAFETY))[RESTORE_SAFETY];return marker?.forGeneration===current.generation?{savedAt:marker.savedAt,projects:marker.projects,entries:marker.entries}:null;}
 /** Return to the library as it was just before the last restore. Steps saved since that restore are replaced too. */
 async function undoRestore(context={}){
  const current=await read();
  if(context.generation!==current.generation||context.baseRevision!==current.revision)throw error('RESTORE_CONFLICT','The library changed. Review the restore again.');
  const marker=(await chrome.storage.local.get(RESTORE_SAFETY))[RESTORE_SAFETY];
  const saved=marker?.forGeneration===current.generation?await safety().exportBackup():null;
  if(!saved?.library||saved.library.generation!==marker.safetyGeneration)throw error('NO_RESTORE_SAFETY','There is no restore to undo.');
  const library={...saved.library,generation:crypto.randomUUID(),deviceId:current.deviceId,localActorId:current.localActorId};
  await store.activate(library,{blobs:saved.blobs,expectedGeneration:current.generation,expectedRevision:current.revision});
  invalidateDrafts({reason:'restore'});await clearRestoreSafety();await invalidateWork();await notify(library);return library;
 }
 // The safety copy holds formal content, so purge and clear remove it with everything else.
 async function clearRestoreSafety(){await chrome.storage.local.remove(RESTORE_SAFETY);await safety().drop();}
 async function invalidateWork(clearContent=false){
  const data=await chrome.storage.session.get(null);
  // Drafts are not session keys: the Draft module handles them (invalidateDrafts).
  const keys=Object.keys(data).filter(k=>k.startsWith('wend.work.')||k.startsWith('wend.processingJobs.')||clearContent&&/^(?:preview\.|referenceNav\.|error\.|notice\.|wend.purgeCleanup\.)/.test(k));
  if(keys.length)await chrome.storage.session.remove(keys);
 }
 async function finishPurgeCleanup(operationId){
  const key=`wend.purgeCleanup.${operationId}`,data=await chrome.storage.session.get(null),marker=(await chrome.storage.local.get(key))[key];
  await clearLegacyRollback();await clearRestoreSafety();
  if(marker){
   const urls=new Set(marker.sourceUrls.map(comparisonUrl));
   const mentions=value=>{if(typeof value==='string'){if(!/^https?:\/\//i.test(value))return value===marker.resourceId;try{return urls.has(comparisonUrl(value));}catch{return false;}}if(!value||typeof value!=='object')return false;return Object.values(value).some(mentions);};
   invalidateDrafts({reason:'purge',mentions});
   const keys=Object.keys(data).filter(k=>/^(?:preview\.|referenceNav\.|wend.processingJobs\.)/.test(k)&&mentions(data[k]));
   if(keys.length)await chrome.storage.session.remove(keys);
   await chrome.storage.local.remove(key);
  }
 }
 async function finishClearCleanup(){invalidateDrafts({reason:'clear'});await clearLegacyRollback({all:true});await clearRestoreSafety();await invalidateWork(true);const data=await chrome.storage.local.get(null);await chrome.storage.local.remove(['wend.clearCleanup',...Object.keys(data).filter(k=>k.startsWith('wend.purgeCleanup.'))]);}
 async function resumeCleanup(lib){
  const cleanupKeys=lib.commits.filter(c=>c.operation==='purge-resource').map(c=>`wend.purgeCleanup.${c.operationId}`);
  const saved=await chrome.storage.local.get(['wend.clearCleanup',...cleanupKeys]),clearMarker=saved['wend.clearCleanup'];
  if(clearMarker?.generation===lib.generation)await finishClearCleanup();
  for(const key of Object.keys(saved).filter(k=>k.startsWith('wend.purgeCleanup.'))){const operationId=key.slice('wend.purgeCleanup.'.length),marker=saved[key];if(marker?.generation===lib.generation)await finishPurgeCleanup(operationId);}
 }
 // A purge removes the v1 rollback copy, unless the migration failed: then it is the only copy of the old data.
 // Full clear removes it in both cases.
 async function clearLegacyRollback({all=false}={}){try{if(!all&&(await chrome.storage.local.get(MIGRATION_FAILURE))[MIGRATION_FAILURE])return;await chrome.storage.local.remove(LEGACY);if(all)await chrome.storage.local.remove(MIGRATION_FAILURE);}catch(cause){throw error('LEGACY_CLEANUP_PENDING',`Formal deletion succeeded; the old rollback copy could not be removed. Retry cleanup: ${cause.message}`);}}
 async function clear(context){const current=await read();if(context.generation!==current.generation||context.baseRevision!==current.revision)throw error('CLEAR_CONFLICT','The library changed. Review the clear again.');const next=createLibrary({id:current.id,deviceId:current.deviceId,localActorId:current.localActorId});await chrome.storage.local.set({'wend.clearCleanup':{generation:next.generation}});await store.activate(next,{expectedGeneration:current.generation,expectedRevision:current.revision});await finishClearCleanup();await notify(next);return next;}
 async function migrationStatus(){await read();const saved=await chrome.storage.local.get([MIGRATION_FAILURE,LEGACY]),failure=saved[MIGRATION_FAILURE];return failure?{failed:true,failedAt:failure.failedAt,code:failure.code,noticeSeen:failure.noticeSeen,legacyRetained:Object.hasOwn(saved,LEGACY)}:null;}
 async function markMigrationNoticeSeen(){const failure=(await chrome.storage.local.get(MIGRATION_FAILURE))[MIGRATION_FAILURE];if(failure)await chrome.storage.local.set({[MIGRATION_FAILURE]:{...failure,noticeSeen:true}});}
 async function legacyData(){await read();const saved=await chrome.storage.local.get([MIGRATION_FAILURE,LEGACY]);if(!saved[MIGRATION_FAILURE]||!Object.hasOwn(saved,LEGACY))throw error('NO_LEGACY_DATA','No old data is waiting to be upgraded.');return saved[LEGACY];}
 return {migrationStatus,markMigrationNoticeSeen,legacyData,read,view:async()=>projectLibrary(await read()),execute,backup,backupBlob,stageRestoreBlob,restore,restoreSafety,undoRestore,clear,purgeScope:async resourceId=>purgeScope(await read(),resourceId),store};
}
