/** DEV-only multi-document Firestore planning authority.
 * Commit boundary: canonical audit snapshot + all 15-minute occupancy claims
 * + immutable projection outbox are written in ONE Firestore transaction.
 * Do not enable until existing canonical rows and claims are backfilled.
 * External availability/lifecycle writers MUST be fenced at the same authority.
 */
import {createHash} from 'node:crypto';
import {isValidRotationRealizedAudit20,rotationRealizedAuditDocumentId20} from './rotation-realized-audit-firestore-20.mjs';
import {validateNotificationPolicy20,notificationPayloadDigest20,NOTIFICATION_CONTRACT_20,notificationCbHeadKey20} from './notification-firestore-runtime-20.js';
const clone=x=>structuredClone(x);
const str=x=>String(x??'').trim();
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!/[\\/]/.test(x)&&x!=='.'&&x!=='..';
const hex=x=>createHash('sha256').update(x).digest('hex');
const stableRotationAudit=value=>JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(key=>[key,key==='scopeSlots'?[...value[key]].sort():value[key]])));
// Only paths recorded in the document codec identify wrappers; ordinary maps remain data.
function encode(v,paths=[],path=[],inArray=false){
 if(v===null)return {nullValue:null};
 if(typeof v==='string')return {stringValue:v};
 if(typeof v==='boolean')return {booleanValue:v};
 if(typeof v==='number'&&Number.isSafeInteger(v))return {integerValue:String(v)};
 if(typeof v==='number'&&Number.isFinite(v))return {doubleValue:v};
 if(Array.isArray(v)){
  if(inArray){
   paths.push(JSON.stringify(path));
   return {mapValue:{fields:{values:encode(v,paths,path,false)}}};
  }
  return {arrayValue:{values:v.map((x,i)=>encode(x,paths,[...path,i],true))}};
 }
 if(v&&typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>[k,encode(x,paths,[...path,k],false)]))}};
 throw Error('PLANNING_FIRESTORE_INVALID_VALUE');
}
function decode(v,paths=null,path=[],inArray=false){
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
 if(paths&&Object.keys(v).length!==1)throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
 const key=JSON.stringify(path);
 if(paths?.has(key)){
  const fields=v.mapValue?.fields;
  if(!inArray||Object.keys(v).length!==1||!fields||Object.keys(fields).length!==1||!fields.values?.arrayValue)throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
  paths.delete(key);
  return decode(fields.values,paths,path,false);
 }
 if('nullValue'in v)return null;
 if('stringValue'in v)return v.stringValue;
 if('booleanValue'in v)return v.booleanValue;
 if('integerValue'in v)return Number(v.integerValue);
 if('doubleValue'in v)return Number(v.doubleValue);
 if('arrayValue'in v){
  if(!v.arrayValue||typeof v.arrayValue!=='object'||inArray&&paths)throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
  const values=v.arrayValue.values??[];
  if(!Array.isArray(values))throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
  return values.map((x,i)=>decode(x,paths,[...path,i],true));
 }
 if('mapValue'in v){
  const fields=v.mapValue?.fields??{};
  if(!v.mapValue||typeof fields!=='object'||Array.isArray(fields))throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
  return Object.fromEntries(Object.entries(fields).map(([k,x])=>[k,decode(x,paths,[...path,k],false)]));
 }
 throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
}
const decodeDoc=raw=>{
 if(!raw)return null;
 if(!raw.fields?.payload||!raw.updateTime)throw Error('PLANNING_FIRESTORE_CORRUPT');
 let paths=null;
 if(raw.fields.planningCodec!==undefined){
  const codec=decode(raw.fields.planningCodec);
  if(!codec||typeof codec!=='object'||Array.isArray(codec)||Object.keys(codec).length!==2||codec.version!==1||!Array.isArray(codec.nestedArrayPaths)||!codec.nestedArrayPaths.length)throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
  paths=new Set();
  for(const entry of codec.nestedArrayPaths){
   let path;
   try{path=JSON.parse(entry);}catch{throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');}
   if(typeof entry!=='string'||!Array.isArray(path)||!path.length||path.some(x=>typeof x!=='string'&&(!Number.isSafeInteger(x)||x<0))||JSON.stringify(path)!==entry||paths.has(entry))throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
   paths.add(entry);
  }
 }
 const value=decode(raw.fields.payload,paths);
 if(paths?.size)throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
 return {value,updateTime:raw.updateTime,createTime:raw.createTime};
};
export {decodeDoc as decodePlanningFirestoreDocument20};
const time=x=>{if(!/^\d\d:\d\d$/.test(str(x)))throw Error('PLANNING_TIME_INVALID');const [h,m]=x.split(':').map(Number);const n=h*60+m;if(h>23||m>59||n%15)throw Error('PLANNING_TIME_INVALID');return n;};
function claimsFor(blocks,auditorId){
 if(!Array.isArray(blocks)||blocks.length>50)throw Error('PLANNING_CLAIMS_INVALID');
 if(blocks.length&&!validId(auditorId))throw Error('PLANNING_AUDITOR_REQUIRED');
 const result=new Map();
 for(const block of blocks){
  const date=str(block?.date);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw Error('PLANNING_DATE_INVALID');
  const start=time(block.start),end=time(block.end);if(end<=start)throw Error('PLANNING_INTERVAL_INVALID');
  // Past appointments remain in the canonical snapshot, not the live capacity index.
  // This also prevents historical cross-company overlaps from blocking DEV backfill.
  if(date<new Date().toISOString().slice(0,10))continue;
  for(let minute=start;minute<end;minute+=15){
   const key=hex(auditorId+'|'+date+'|'+minute);
   if(result.has(key))throw Error('PLANNING_SELF_OVERLAP');
   result.set(key,{claimId:key,auditorId,date,minute});
   if(result.size>300)throw Error('PLANNING_TOO_MANY_CLAIMS');
  }
 }
 return [...result.values()].sort((a,b)=>a.claimId.localeCompare(b.claimId));
}
export function createPlanningAtomicFirestoreStore({projectId,getToken,fetchImpl=fetch,databaseId='(default)',prefix='ams_planning_20_dev',notificationWriter,extensionJoint}={}){
 if(!/^[a-z][a-z0-9-]{4,62}$/.test(projectId||'')||typeof getToken!=='function'||!validId(prefix)||!databaseId)throw Error('PLANNING_FIRESTORE_CONFIG_INVALID');
 const base='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(projectId)+'/databases/'+encodeURIComponent(databaseId)+'/documents';
 if(notificationWriter!==undefined&&typeof notificationWriter!=='function')throw Error('PLANNING_NOTIFICATION_WRITER_INVALID');
 if(extensionJoint&&(projectId!=='audit-management-system-dev'||databaseId!=='(default)'||prefix!=='ams_planning_20_dev'||
    typeof notificationWriter!=='function'||typeof extensionJoint.stage!=='function'||
    typeof extensionJoint.settle!=='function'||typeof extensionJoint.preflight!=='function'))
  throw Error('EXT_JOINT_DEV_AUTHORITY_REQUIRED');
 const coll={audit:prefix+'_audits',claim:prefix+'_claims',outbox:prefix+'_outbox',rotation:'ams_rotation_realized_audit_events_20_dev',
  notification:prefix+'_notifications',notificationPolicy:prefix+'_notification_policy',
  notificationDigestHead:prefix+'_notification_digest_heads',notificationCommunication:prefix+'_notification_communications',
  notificationCbHead:prefix+'_notification_cb_heads',
  extensionObligation:'ams_scope_extension_20_dev_obligation',extensionContext:'ams_scope_extension_20_dev_auditcontext',
  extensionEvent:'ams_scope_extension_20_dev_event',extensionOutbox:'ams_scope_extension_20_dev_outbox',
  referenceMeta:'ams_reference_20_dev_meta',referenceCompany:'ams_reference_20_dev_companies'};
 const doc=(type,id)=>{if(!coll[type]||!validId(id))throw Error('PLANNING_FIRESTORE_ID_INVALID');return base+'/'+coll[type]+'/'+encodeURIComponent(id)};
 // Firestore Write.update.name / Write.delete require a resource name, not an HTTP URL.
 const writeName=(type,id)=>{
  if(!coll[type]||!validId(id))throw Error('PLANNING_FIRESTORE_ID_INVALID');
  // Write names are Firestore resource identifiers, NOT URI components.
  // Encoding commas or non-ASCII chars here creates a different document ID.
  return 'projects/'+projectId+'/databases/'+databaseId+'/documents/'+coll[type]+'/'+id;
 };
 async function request(url,method='GET',body){
  const token=await getToken();if(!token)throw Error('PLANNING_FIRESTORE_TOKEN_REQUIRED');
  return fetchImpl(url,{method,headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 }
 async function get(type,id,tx){
  const url=new URL(doc(type,id));if(tx)url.searchParams.set('transaction',tx);
  const r=await request(url.toString());
  if(r.status===404)return null;
  if(!r.ok)throw Error('PLANNING_FIRESTORE_READ_'+r.status);
  return decodeDoc(await r.json());
 }
 async function listOutbox({pageSize=100,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')throw Error('PLANNING_OUTBOX_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.outbox);
  u.searchParams.set('pageSize',String(pageSize));
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_OUTBOX_SCAN_'+r.status);
  const data=await r.json(),docs=(data.documents||[]).map(doc=>{
   const id=String(doc.name||'').split('/').at(-1);
   const decoded=decodeDoc(doc);
   if(!validId(id)||decoded?.value?.operationId!==id)throw Error('PLANNING_OUTBOX_SCAN_CORRUPT');
   return decoded.value;
  });
  return {entries:docs,nextPageToken:data.nextPageToken||null};
 }
 async function listClaims({pageSize=100,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')throw Error('PLANNING_CLAIM_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.claim);u.searchParams.set('pageSize',String(pageSize));
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_CLAIM_SCAN_'+r.status);
  const data=await r.json(),claims=(data.documents||[]).map(raw=>{
   const key=decodeURIComponent(String(raw.name||'').split('/').at(-1)||'');
   const decoded=decodeDoc(raw);
   if(!validId(key)||decoded?.value?.claimId!==key)throw Error('PLANNING_CLAIM_SCAN_CORRUPT');
   return decoded.value;
  });
  return {claims,nextPageToken:data.nextPageToken||null};
 }
 async function listAudits({pageSize=100,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')throw Error('PLANNING_AUDIT_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.audit);u.searchParams.set('pageSize',String(pageSize));
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_AUDIT_SCAN_'+r.status);
  const data=await r.json(),audits=(data.documents||[]).map(raw=>{
   const key=decodeURIComponent(String(raw.name||'').split('/').at(-1)||'');
   const decoded=decodeDoc(raw);
   if(!validId(key)||decoded?.value?.auditId!==key)throw Error('PLANNING_AUDIT_SCAN_CORRUPT');
   return decoded.value;
  });
  return {audits,nextPageToken:data.nextPageToken||null};
 }
 /** Cheap change detection: audit IDs with updateTime only (field mask, ~1% of full payload). */
 async function listAuditVersions({pageSize=300,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>300||typeof pageToken!=='string')throw Error('PLANNING_AUDIT_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.audit);u.searchParams.set('pageSize',String(pageSize));u.searchParams.set('mask.fieldPaths','payload.revision');
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_AUDIT_SCAN_'+r.status);
  const data=await r.json(),versions=(data.documents||[]).map(raw=>{
   const auditId=decodeURIComponent(String(raw.name||'').split('/').at(-1)||'');
   if(!validId(auditId)||!str(raw.updateTime))throw Error('PLANNING_AUDIT_SCAN_CORRUPT');
   return {auditId,updateTime:raw.updateTime};
  });
  return {versions,nextPageToken:data.nextPageToken||null};
 }
 async function batchGetAudits(auditIds){
  if(!Array.isArray(auditIds)||auditIds.length>100||auditIds.some(id=>!validId(id)))throw Error('PLANNING_AUDIT_BATCH_INPUT_INVALID');
  if(!auditIds.length)return [];
  const r=await request(base+':batchGet','POST',{documents:auditIds.map(id=>writeName('audit',id))});
  if(!r.ok)throw Error('PLANNING_AUDIT_BATCH_'+r.status);
  const found=[];
  for(const item of await r.json()){
   if(!item.found)continue;
   const auditId=decodeURIComponent(String(item.found.name||'').split('/').at(-1)||''),decoded=decodeDoc(item.found);
   if(!auditIds.includes(auditId)||decoded?.value?.auditId!==auditId)throw Error('PLANNING_AUDIT_BATCH_CORRUPT');
   found.push({auditId,updateTime:decoded.updateTime,value:decoded.value});
  }
  return found;
 }
 async function readAudit(auditId){return clone((await get('audit',auditId))?.value??null);}
 async function inspectAuditClaimIndex(auditId){
  const audit=await readAudit(auditId);
  if(!audit)return {ok:false,reason:'AUDIT_MISSING',checked:0};
  const ids=audit.claimIds;
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!validId(id)))return {ok:false,reason:'INVALID_CLAIM_INDEX',checked:0};
  for(const id of ids){
   const document=(await get('claim',id))?.value;
   if(!document||document.claimId!==id||document.auditId!==auditId||document.auditorId!==audit.auditorId||document.revision!==audit.revision&&document.operationId!==audit.lastOperationId&&document.operationId!=='BACKFILL'){
    return {ok:false,reason:'CLAIM_INTEGRITY_MISMATCH',checked:ids.indexOf(id)};
   }
  }
  return {ok:true,checked:ids.length};
 }
 async function readOutbox(operationId){return clone((await get('outbox',operationId))?.value??null);}
 async function readOutboxWithCreateTime(operationId){
  const record=await get('outbox',operationId);
  return record?{value:clone(record.value),createTime:record.createTime??null}:null;
 }
 async function transaction(fn){
  const started=await request(base+':beginTransaction','POST',{options:{readWrite:{}}});
  if(!started.ok)throw Error('PLANNING_FIRESTORE_BEGIN_'+started.status);
  const {transaction:tx}=await started.json();
  if(!tx)throw Error('PLANNING_FIRESTORE_TRANSACTION_MISSING');
  const reads=new Map();
  const getInTx=async(type,id)=>{
   const key=type+':'+id;
   if(reads.has(key))return reads.get(key);
   const item=await get(type,id,tx);reads.set(key,item);return item;
  };
  const writes=[];
  const set=(type,id,value)=>{
   const target=writeName(type,id),seen=reads.get(type+':'+id);
   if(seen===undefined)throw Error('PLANNING_TX_WRITE_WITHOUT_READ');
   const paths=[],payload=encode(value,paths);
   const fields={payload};
   if(paths.length)fields.planningCodec=encode({version:1,nestedArrayPaths:paths});
   const update={name:target,fields};
   writes.push({update,currentDocument:seen?{updateTime:seen.updateTime}:{exists:false}});
  };
  const remove=(type,id)=>{
   const target=writeName(type,id),seen=reads.get(type+':'+id);
   if(seen===undefined)throw Error('PLANNING_TX_DELETE_WITHOUT_READ');
   if(seen)writes.push({delete:target,currentDocument:{updateTime:seen.updateTime}});
  };
  const result=await fn({get:getInTx,set,remove});
  // Firestore read/write transactions are all-or-nothing: never silently
  // accept a planning command which staged no durable mutation.
  if(!writes.length){if(result?.replayed===true||result?.seeded===false&&result?.idempotent===true)return result;throw Error('PLANNING_TX_EMPTY_WRITESET');}
  if(writes.length>500)throw Error('PLANNING_FIRESTORE_WRITE_LIMIT');
  let committed;
  try{committed=await request(base+':commit','POST',{transaction:tx,writes});}
  catch{throw Error('PLANNING_FIRESTORE_COMMIT_OUTCOME_UNKNOWN');}
  if([409,412].includes(committed.status))throw Error('PLANNING_TRANSACTION_CONFLICT');
  if(!committed.ok){
   // Structured metadata only: never emit audit IDs, token, payload or document paths.
   const failure=await committed.json().catch(()=>({}));
   const cloudError=failure?.error||{};
   const cause=String(cloudError.message||'').toLowerCase();
   const category=cause.includes('transaction')?'TRANSACTION':
    cause.includes('document')?'DOCUMENT':
    cause.includes('field')?'FIELD':
    cause.includes('size')||cause.includes('large')?'SIZE':
    cause.includes('write')?'WRITE':'OTHER';
   console.error('[AMS_DEV_FIRESTORE_COMMIT_REJECTED]',JSON.stringify({
    status:committed.status,
    cloudCode:Number.isInteger(cloudError.code)?cloudError.code:null,
    cloudStatus:String(cloudError.status||'').replace(/[^A-Z_]/g,'').slice(0,45),
    category,
    writeCount:writes.length,
    mutationTypes:{audit:writes.filter(w=>w.update?.name?.includes('/'+coll.audit+'/')).length,
     claim:writes.filter(w=>w.update?.name?.includes('/'+coll.claim+'/')).length,
     outbox:writes.filter(w=>w.update?.name?.includes('/'+coll.outbox+'/')).length,
     realizedAudit:writes.filter(w=>w.update?.name?.includes('/'+coll.rotation+'/')).length}
   }));
   throw Error('PLANNING_FIRESTORE_COMMIT_'+committed.status);
  }
  const receipt=await committed.json();
  if(!receipt.commitTime||!Array.isArray(receipt.writeResults)||receipt.writeResults.length!==writes.length)throw Error('PLANNING_FIRESTORE_COMMIT_RECEIPT_UNKNOWN');
  return result;
 }
 async function commit({auditId,operationId,actorId,expectedRevision,nextSnapshot,auditorId,blocks=[],action='PLAN'}){
  if(!validId(auditId)||!validId(operationId)||!validId(actorId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!nextSnapshot||typeof nextSnapshot!=='object'||Array.isArray(nextSnapshot)||!str(action))throw Error('PLANNING_TRANSACTION_INPUT_INVALID');
  if(nextSnapshot.auditId!==auditId)throw Error('PLANNING_SNAPSHOT_AUDIT_MISMATCH');
  const nextClaims=claimsFor(blocks,auditorId),requestDigest=hex(JSON.stringify({auditId,actorId,expectedRevision,nextSnapshot,auditorId,blocks,action}));
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId);
   const replay=await tx.get('outbox',operationId);
   if(replay){
    if(replay.value.requestDigest!==requestDigest||replay.value.auditId!==auditId)throw Error('PLANNING_IDEMPOTENCY_KEY_REUSED');
    return {operationId,replayed:true,state:replay.value.state,revision:replay.value.revision};
   }
   if(!old)throw Error('PLANNING_CANONICAL_BACKFILL_REQUIRED');
   if(!Number.isSafeInteger(old.value.revision)||old.value.revision!==expectedRevision)throw Error('PLANNING_CANONICAL_REVISION_CONFLICT');
   if(old.value.removed===true||old.value.snapshot?.identityRetired===true)
    throw Error('PLANNING_CANONICAL_IDENTITY_RETIRED');
   if(old.value.pendingOperationId)throw Error('PLANNING_PREVIOUS_PROJECTION_UNRESOLVED');
   const oldIds=old.value.claimIds||[];
   if(!Array.isArray(oldIds)||oldIds.some(id=>!validId(id)))throw Error('PLANNING_CLAIM_INDEX_CORRUPT');
   const newIds=nextClaims.map(x=>x.claimId),ids=[...new Set([...oldIds,...newIds])].sort();
   if(ids.length>350)throw Error('PLANNING_TOO_MANY_CLAIMS');
   const oldClaims=new Map();
   for(const id of ids)oldClaims.set(id,await tx.get('claim',id));
   for(const claim of nextClaims){
    const existing=oldClaims.get(claim.claimId)?.value;
    if(existing&&existing.auditId!==auditId)throw Error('PLANNING_SLOT_ALREADY_CLAIMED');
   }
   for(const id of oldIds){
    const existing=oldClaims.get(id)?.value;
    if(!existing||existing.auditId!==auditId)throw Error('PLANNING_EXISTING_CLAIM_CORRUPT');
   }
   const nextRevision=expectedRevision+1,now=new Date().toISOString();
   const joint=extensionJoint&&['EXT_APPLY','EXT_UNDO'].includes(action)
    ?await extensionJoint.stage(tx,{operationId,auditId,actorId,action,snapshot:nextSnapshot,previousAudit:old.value}):null;
   if(nextSnapshot.scopeExtensionJoint&&!joint)throw Error('EXT_JOINT_OWNER_REQUIRED');
   const auditSnapshot=clone(nextSnapshot);
   if(joint){delete auditSnapshot.scopeExtensionJoint;delete auditSnapshot.scopeExtension.obligationChanges;}
   const canonical={auditId,revision:nextRevision,snapshot:auditSnapshot,auditorId:auditorId||null,blocks:clone(blocks),claimIds:newIds,pendingOperationId:operationId,updatedAt:now,lastOperationId:operationId};
   const outbox={auditId,operationId,actorId,action,revision:nextRevision,requestDigest,snapshot:clone(nextSnapshot),auditorId:auditorId||null,blocks:clone(blocks),state:'PENDING',createdAt:now};
   if(joint){const {notification,...source}=joint;outbox.scopeExtensionCommit=source;}
   if(notificationWriter)outbox.notificationContract=await notificationWriter(tx,{operationId,auditId,action,auditorId,
    snapshot:nextSnapshot,previousAudit:old.value,createdAt:now,actorId,extension:joint});
   tx.set('audit',auditId,canonical);
   for(const id of oldIds.filter(id=>!newIds.includes(id)))tx.remove('claim',id);
   for(const c of nextClaims)tx.set('claim',c.claimId,{...c,auditId,revision:nextRevision,operationId});
   tx.set('outbox',operationId,outbox);
   return {operationId,replayed:false,state:'PENDING',revision:nextRevision,claimCount:newIds.length};
  });
 }
 /** Atomic multi-audit lifecycle (completion successor audits / transfer).
  * Writes every affected audit, ownership claim and one projection outbox in
  * the SAME Firestore transaction. No Sheets mutation occurs inside this call.
  */
 async function commitMulti({operationId,actorId,action,entities,projectionPlan}){
  if(!validId(operationId)||!validId(actorId)||!str(action)||!Array.isArray(entities)||!entities.length||entities.length>15||!projectionPlan||typeof projectionPlan!=='object')throw Error('PLANNING_MULTI_INPUT_INVALID');
  const realizedAudit=projectionPlan.realizedAudit;
  if(action==='COMPLETE'&&(!isValidRotationRealizedAudit20(realizedAudit)||realizedAudit.auditId!==entities[0]?.auditId||entities[0]?.remove!==true))throw Error('PLANNING_MULTI_REALIZED_AUDIT_REQUIRED');
  if(action!=='COMPLETE'&&realizedAudit!==undefined)throw Error('PLANNING_MULTI_REALIZED_AUDIT_UNEXPECTED');
  const auditIds=entities.map(e=>e?.auditId);
  if(new Set(auditIds).size!==auditIds.length||auditIds.some(x=>!validId(x)))throw Error('PLANNING_MULTI_AUDIT_ID_INVALID');
  for(const e of entities){
   if(!e.nextSnapshot||e.nextSnapshot.auditId!==e.auditId||!(e.expectedRevision===null||Number.isSafeInteger(e.expectedRevision)&&e.expectedRevision>=0)||e.remove!==undefined&&typeof e.remove!=='boolean')throw Error('PLANNING_MULTI_ENTITY_INVALID');
  }
  const sorted=entities.slice().sort((a,b)=>a.auditId.localeCompare(b.auditId));
  const digest=hex(JSON.stringify({operationId,actorId,action,entities:sorted,projectionPlan}));
  return transaction(async tx=>{
   const previous=await tx.get('outbox',operationId);
   if(previous){
    if(previous.value.requestDigest!==digest||previous.value.action!==action)throw Error('PLANNING_MULTI_REPLAY_CONFLICT');
    return {operationId,replayed:true,state:previous.value.state,entities:previous.value.entities};
   }
   const existing=new Map(),newClaimGroups=new Map(),oldIds=new Set(),newIds=new Set();
   for(const e of sorted){
    const old=await tx.get('audit',e.auditId);
    if(e.expectedRevision===null){if(old)throw Error('PLANNING_MULTI_SUCCESSOR_ALREADY_EXISTS');}
    else if(!old||old.value.revision!==e.expectedRevision||old.value.pendingOperationId)throw Error('PLANNING_MULTI_REVISION_CONFLICT');
   if(old&&(old.value.removed===true||old.value.snapshot?.identityRetired===true))
    throw Error('PLANNING_MULTI_CANONICAL_IDENTITY_RETIRED');
    existing.set(e.auditId,old);
    if(e.remove&&e.blocks?.length)throw Error('PLANNING_MULTI_REMOVE_WITH_BLOCKS');
    const nextClaims=e.remove?[]:claimsFor(e.blocks||[],e.auditorId||null);
    newClaimGroups.set(e.auditId,nextClaims);
    for(const c of nextClaims){if(newIds.has(c.claimId))throw Error('PLANNING_MULTI_INTERNAL_SLOT_CONFLICT');newIds.add(c.claimId);}
    for(const id of old?.value?.claimIds||[])oldIds.add(id);
   }
   if(realizedAudit){
    const root=existing.get(entities[0].auditId);
    if(!root?.value?.auditorId||root.value.auditorId!==realizedAudit.auditorUid)throw Error('PLANNING_MULTI_REALIZED_AUDIT_OWNER_MISMATCH');
    const sourceHeaders=root.value.snapshot?.headers,sourceRow=root.value.snapshot?.row;
    if(!Array.isArray(sourceHeaders)||!Array.isArray(sourceRow))throw Error('PLANNING_MULTI_REALIZED_AUDIT_COMPANY_SOURCE_INVALID');
    const norm=value=>str(value).toLowerCase().replace(/[\s_-]+/g,'');
    const companyColumns=sourceHeaders.map((value,index)=>norm(value)==='company'?[index]:[]).flat();
    const companyUidColumns=sourceHeaders.map((value,index)=>norm(value)==='companyuid'?[index]:[]).flat();
    if(companyColumns.length!==1||companyUidColumns.length!==1||
       str(sourceRow[companyColumns[0]])!==realizedAudit.company||
       str(sourceRow[companyUidColumns[0]])!==realizedAudit.companyUid)
     throw Error('PLANNING_MULTI_REALIZED_AUDIT_COMPANY_MISMATCH');
    const eventId=rotationRealizedAuditDocumentId20(realizedAudit.auditId);
    const priorEvent=await tx.get('rotation',eventId);
    if(priorEvent){
     const priorValue=priorEvent.value;
     if(!isValidRotationRealizedAudit20(priorValue)||stableRotationAudit(priorValue)!==stableRotationAudit(realizedAudit))throw Error('PLANNING_MULTI_REALIZED_AUDIT_CONFLICT');
    }else tx.set('rotation',eventId,realizedAudit);
   }
   const ids=[...new Set([...oldIds,...newIds])].sort();
   if(ids.length>450)throw Error('PLANNING_MULTI_CLAIMS_TOO_MANY');
   const claims=new Map();
   for(const id of ids)claims.set(id,await tx.get('claim',id));
   for(const e of sorted){
    for(const id of existing.get(e.auditId)?.value?.claimIds||[]){
     if(claims.get(id)?.value?.auditId!==e.auditId)throw Error('PLANNING_MULTI_EXISTING_CLAIM_CORRUPT');
    }
   }
   for(const e of sorted)for(const c of newClaimGroups.get(e.auditId)){
    const holder=claims.get(c.claimId)?.value;
    if(holder&&holder.auditId!==e.auditId&&!auditIds.includes(holder.auditId))throw Error('PLANNING_MULTI_SLOT_CONFLICT');
    if(holder&&holder.auditId!==e.auditId){
     const transferred=sorted.find(x=>x.auditId===holder.auditId);
     if(newClaimGroups.get(transferred.auditId).some(x=>x.claimId===c.claimId))throw Error('PLANNING_MULTI_SLOT_CONFLICT');
    }
   }
   const now=new Date().toISOString(),receipts=[];
   for(const e of sorted){
    const old=existing.get(e.auditId),revision=(old?.value?.revision??-1)+1,claimIds=newClaimGroups.get(e.auditId).map(c=>c.claimId);
    const canonical={auditId:e.auditId,revision,snapshot:clone(e.nextSnapshot),auditorId:e.remove?null:e.auditorId||null,blocks:e.remove?[]:clone(e.blocks||[]),claimIds,pendingOperationId:operationId,removed:e.remove===true,updatedAt:now,lastOperationId:operationId};
    tx.set('audit',e.auditId,canonical);
    receipts.push({auditId:e.auditId,revision,removed:e.remove===true});
   }
   for(const id of oldIds)if(!newIds.has(id))tx.remove('claim',id);
   for(const e of sorted)for(const c of newClaimGroups.get(e.auditId))tx.set('claim',c.claimId,{...c,auditId:e.auditId,revision:receipts.find(x=>x.auditId===e.auditId).revision,operationId});
   // The public operation identity is the initiating audit, not the lexically
   // first sorted audit. Sorting is only a deadlock-prevention detail.
   const notificationContract=notificationWriter?await notificationWriter(tx,{operationId,auditId:entities[0].auditId,action,
    auditorId:entities[0].auditorId,snapshot:projectionPlan,
    previousAudit:existing.get(entities[0].auditId)?.value,createdAt:now}):undefined;
   tx.set('outbox',operationId,{operationId,auditId:entities[0].auditId,auditIds,entities:receipts,actorId,action,requestDigest:digest,snapshot:clone(projectionPlan),state:'PENDING',createdAt:now,multi:true,
    ...(notificationWriter?{notificationContract}:{})});
   return {operationId,replayed:false,state:'PENDING',entities:receipts};
  });
 }
 async function commitRealizedHours({auditId,operationId,actorId,expectedRevision,oldHours,newHours,projectionPlan}){
  if(!validId(auditId)||!validId(operationId)||!validId(actorId)||!(expectedRevision===null||Number.isSafeInteger(expectedRevision)&&expectedRevision>=0)||
     !Number.isFinite(oldHours)||!Number.isFinite(newHours)||newHours<=0||!Number.isInteger(newHours*4)||oldHours===newHours||
     projectionPlan?.auditId!==auditId)throw Error('REALIZED_HOURS_TRANSACTION_INPUT_INVALID');
  const action='REALIZED_HOURS',requestDigest=hex(JSON.stringify({auditId,actorId,expectedRevision,oldHours,newHours,projectionPlan}));
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId),replay=await tx.get('outbox',operationId);
   if(replay){
    if(replay.value.requestDigest!==requestDigest||replay.value.action!==action)throw Error('REALIZED_HOURS_REPLAY_CONFLICT');
    return {operationId,replayed:true,state:replay.value.state,revision:replay.value.revision};
   }
   const current=old?.value;
   if(notificationWriter&&(!current||!Number.isFinite(current.snapshot?.hoursDedicated)))
    throw Error('REALIZED_HOURS_COMPLETED_CANONICAL_REQUIRED');
   if(current?(current.removed!==true||current.snapshot?.status!=='Completed'||current.snapshot?.identityRetired===true||
      current.claimIds?.length||current.pendingOperationId||current.revision!==expectedRevision):expectedRevision!==null)
    throw Error('REALIZED_HOURS_COMPLETED_REVISION_CONFLICT');
   if(current?.snapshot.hoursDedicated!==undefined&&current.snapshot.hoursDedicated!==oldHours)
    throw Error('STALE_REALIZED_HOURS');
   const revision=(expectedRevision??-1)+1,now=new Date().toISOString();
   const archived=current??{auditId,removed:true,auditorId:null,blocks:[],claimIds:[],snapshot:{auditId,status:'Completed'}};
   if(notificationWriter)await notificationWriter(tx,{operationId,auditId,action,auditorId:current?.auditorId,
    snapshot:projectionPlan,previousAudit:current,createdAt:now});
   tx.set('audit',auditId,{...archived,revision,snapshot:{...archived.snapshot,hoursDedicated:newHours},pendingOperationId:operationId,lastOperationId:operationId,updatedAt:now});
   tx.set('outbox',operationId,{auditId,operationId,actorId,action,revision,requestDigest,snapshot:clone(projectionPlan),state:'PENDING',createdAt:now});
   return {operationId,replayed:false,state:'PENDING',revision};
  });
 }
 async function seed({auditId,snapshot,auditorId,blocks=[]}){
  if(!validId(auditId)||!snapshot||typeof snapshot!=='object'||snapshot.auditId!==auditId||!/^([a-f0-9]{24})$/.test(str(snapshot.sourceRevision)))throw Error('PLANNING_BACKFILL_SOURCE_INVALID');
  const newClaims=claimsFor(blocks,auditorId),ids=newClaims.map(x=>x.claimId);
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId);
   if(old){
    if(old.value.revision===0&&old.value.snapshot?.sourceRevision===snapshot.sourceRevision&&JSON.stringify(old.value.snapshot)===JSON.stringify(snapshot)&&JSON.stringify(old.value.claimIds||[])===JSON.stringify(ids))return {seeded:false,idempotent:true};
    throw Error('PLANNING_BACKFILL_EXISTING_CANONICAL');
   }
   for(const claim of newClaims){
    if(await tx.get('claim',claim.claimId))throw Error('PLANNING_BACKFILL_SLOT_COLLISION');
   }
   const canonical={auditId,revision:0,snapshot:clone(snapshot),auditorId:auditorId||null,blocks:clone(blocks),claimIds:ids,pendingOperationId:null,backfilledAt:new Date().toISOString(),lastOperationId:null};
   tx.set('audit',auditId,canonical);
   for(const claim of newClaims)tx.set('claim',claim.claimId,{...claim,auditId,revision:0,operationId:'BACKFILL'});
   return {seeded:true,idempotent:false,claimCount:ids.length};
  });
 }
 /** DEV shape upgrade for legacy snapshots: adds Grid headers/row/sourceRow only.
  * Revision, claims, blocks and lastOperationId stay untouched; no outbox, so no Sheets projection.
  */
 async function upgradeSnapshotShape({auditId,expectedRevision,sourceRow,headers,row}){
  if(!validId(auditId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!Number.isSafeInteger(sourceRow)||sourceRow<2||
     !Array.isArray(headers)||!headers.length||!Array.isArray(row)||!row.length)throw Error('PLANNING_SHAPE_UPGRADE_INPUT_INVALID');
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId),current=old?.value,s=current?.snapshot;
   if(!current||current.auditId!==auditId||s?.auditId!==auditId)throw Error('PLANNING_SHAPE_UPGRADE_AUDIT_MISSING');
   if(current.revision!==expectedRevision)throw Error('PLANNING_SHAPE_UPGRADE_REVISION_CONFLICT');
   if(Array.isArray(s.headers)&&Array.isArray(s.row)){
    if(s.sourceRow===sourceRow&&JSON.stringify(s.headers)===JSON.stringify(headers)&&JSON.stringify(s.row)===JSON.stringify(row))return {upgraded:false,seeded:false,idempotent:true};
    throw Error('PLANNING_SHAPE_UPGRADE_ALREADY_SHAPED');
   }
   if(current.removed===true||s.identityRetired===true||current.pendingOperationId)throw Error('PLANNING_SHAPE_UPGRADE_STATE_INVALID');
   tx.set('audit',auditId,{...current,snapshot:{...s,headers:clone(headers),row:clone(row),sourceRow,shapeUpgradedAt:new Date().toISOString()}});
   return {upgraded:true};
  });
 }
 async function markProjected({auditId,operationId,proof}){
  if(!validId(auditId)||!validId(operationId)||proof?.verified!==true||proof?.auditId!==auditId||typeof proof?.rowHash!=='string'||!/^[a-f0-9]{64}$/.test(proof.rowHash))throw Error('PLANNING_PROJECTION_EVIDENCE_REQUIRED');
  return transaction(async tx=>{
   const audit=await tx.get('audit',auditId),outbox=await tx.get('outbox',operationId);
   if(!audit||!outbox||outbox.value.auditId!==auditId)throw Error('PLANNING_PROJECTION_RECORD_MISSING');
   if(outbox.value.state==='PROJECTED'){
    if(outbox.value.proof?.rowHash!==proof.rowHash)throw Error('PLANNING_PROJECTION_PROOF_CONFLICT');
    return {state:'PROJECTED',replayed:true};
   }
   if(!['PENDING','UNCERTAIN'].includes(outbox.value.state)||audit.value.pendingOperationId!==operationId)throw Error('PLANNING_PROJECTION_STATE_CONFLICT');
   const related=outbox.value.multi===true?outbox.value.entities:[{auditId,revision:outbox.value.revision}];
   if(!Array.isArray(related)||!related.length||related.some(x=>!validId(x.auditId)||!Number.isSafeInteger(x.revision)))throw Error('PLANNING_MULTI_PROJECTION_INDEX_CORRUPT');
   const audited=new Map([[auditId,audit]]);
   for(const item of related)if(item.auditId!==auditId)audited.set(item.auditId,await tx.get('audit',item.auditId));
   for(const item of related){
    const row=audited.get(item.auditId);
    if(!row||row.value.pendingOperationId!==operationId||row.value.revision!==item.revision)throw Error('PLANNING_MULTI_PROJECTION_STATE_CONFLICT');
   }
   const now=new Date().toISOString();
   if(outbox.value.scopeExtensionCommit){
    if(!extensionJoint)throw Error('EXT_JOINT_OWNER_REQUIRED');
    await extensionJoint.settle(tx,outbox.value,proof);
   }
   for(const item of related){
    const row=audited.get(item.auditId);
    tx.set('audit',item.auditId,{...row.value,pendingOperationId:null,lastProjectedOperationId:operationId,lastProjectedAt:now});
   }
   tx.set('outbox',operationId,{...outbox.value,state:'PROJECTED',projectedAt:now,proof:clone(proof)});
   return {state:'PROJECTED',replayed:false};
  });
 }
 async function markUncertain({auditId,operationId,reason}){
  if(!validId(auditId)||!validId(operationId))throw Error('PLANNING_OUTBOX_ID_REQUIRED');
  return transaction(async tx=>{
   const audit=await tx.get('audit',auditId),outbox=await tx.get('outbox',operationId);
   if(!audit||!outbox||outbox.value.auditId!==auditId||audit.value.pendingOperationId!==operationId)throw Error('PLANNING_OUTBOX_STATE_CONFLICT');
   if(outbox.value.state==='UNCERTAIN')return {state:'UNCERTAIN',replayed:true};
   if(outbox.value.state!=='PENDING')throw Error('PLANNING_OUTBOX_STATE_CONFLICT');
   tx.set('outbox',operationId,{...outbox.value,state:'UNCERTAIN',uncertainAt:new Date().toISOString(),reason:String(reason??'UNKNOWN').slice(0,120)});
   return {state:'UNCERTAIN',replayed:false};
  });
 }
 async function readNotification(id){return clone((await get('notification',id))?.value??null);}
 async function readNotificationPolicy(){return clone((await get('notificationPolicy','active'))?.value??null);}
 async function changeNotification(id,transform,{policyVersion}={}){
  if(typeof transform!=='function')throw Error('NOTIFICATION_TRANSFORM_REQUIRED');
  const result=await transaction(async tx=>{
   const previous=await tx.get('notification',id);
   if(!previous)throw Error('NOTIFICATION_RECORD_MISSING');
   if(policyVersion!==undefined){
    const policy=validateNotificationPolicy20((await tx.get('notificationPolicy','active'))?.value);
    if(policy.version!==policyVersion||previous.value.envelope?.to?.length!==1||
       previous.value.envelope.to[0]!==policy.testRecipient)throw Error('NOTIFICATION_POLICY_CHANGED');
   }
   const next=transform(clone(previous.value));
   if(!next)return {replayed:true,record:null};
   if(next.id!==id||next.payloadDigest!==previous.value.payloadDigest||
      notificationPayloadDigest20(next)!==next.payloadDigest)
    throw Error('NOTIFICATION_MUTATION_IDENTITY_CONFLICT');
   if(next.kind==='DIGEST'&&['SENT','FAILED','UNCERTAIN'].includes(next.state)){
    const members=[];
    for(const member of next.members){
     const value=(await tx.get('notification',member.id))?.value;
     if(!value||notificationPayloadDigest20(value)!==member.payloadDigest||
        value.deliveryId!==id||!['BUFFERED','UNCERTAIN'].includes(value.state))
      throw Error('NOTIFICATION_DIGEST_MEMBER_STATE_CONFLICT');
     members.push(value);
    }
    const communications=new Map();
    for(const member of members)if(next.state==='SENT'&&/^CB_EXTENSION_(APPLIED|UNDONE)$/.test(member.event)){
     const key=notificationCbHeadKey20(member.payload.obligationId),head=(await tx.get('notificationCbHead',key))?.value;
     if(!head||head.latestEventId!==member.id)throw Error('NOTIFICATION_CB_HEAD_RECEIPT_CONFLICT');
     tx.set('notificationCbHead',key,{...head,deliveredState:member.payload.stateAfter,
      deliveredEventId:member.id,deliveryMode:member.deliveryMode,receipt:next.receipt,finishedAt:next.finishedAt});
    }
    for(const member of members)if(next.state==='SENT'&&/^ECAS_AUDIT_(APPROVAL|CHANGED)_DIGEST$/.test(member.event)){
     await tx.get('notificationCommunication',member.auditId);
     communications.set(member.auditId,{notificationId:member.id,auditId:member.auditId,auditorUid:member.auditorUid,
      payloadDigest:member.payloadDigest,operationId:member.operationId,deliveryId:id,
      recipientEmail:member.originalRecipient,deliveryMode:member.deliveryMode,
      state:member.deliveryMode==='TEST_TO_SELF'?'REDIRECTED':'SENT',receipt:next.receipt,
      sentAt:new Date(next.finishedAt).toISOString(),payload:member.payload});
    }
    for(const member of members)tx.set('notification',member.id,{...member,state:next.state,
     ...(next.receipt?{receipt:next.receipt}:{}),reason:next.reason??null,
     finishedAt:next.finishedAt??Date.now()});
    for(const [auditId,communication] of communications)tx.set('notificationCommunication',auditId,communication);
   }
   tx.set('notification',id,next);
   return {record:next};
  }).catch(error=>{
   if(error.message==='PLANNING_TRANSACTION_CONFLICT')return {record:null};
   throw error;
  });
  return result.record;
 }
 async function listDueNotifications({now,limit=5}={}){
  if(!notificationWriter)throw Error('NOTIFICATION_FIRESTORE_OWNER_REQUIRED');
  if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(limit)||limit<1||limit>50)
   throw Error('NOTIFICATION_DUE_QUERY_INPUT_INVALID');
  const states=[['QUEUED','dueAt'],['CLAIMED','leaseUntil'],['DISPATCHING','leaseUntil']];
  const batches=await Promise.all(states.map(async([state,timeField])=>{
   const filters=[
    ['contract','EQUAL',{stringValue:NOTIFICATION_CONTRACT_20}],
    ['state','EQUAL',{stringValue:state}],
    [timeField,'LESS_THAN_OR_EQUAL',{integerValue:String(now)}]
   ].map(([fieldPath,op,value])=>({fieldFilter:{field:{fieldPath:'payload.'+fieldPath},op,value}}));
   const response=await request(base+':runQuery','POST',{structuredQuery:{
    from:[{collectionId:coll.notification}],
    select:{fields:['id','contract','state',timeField].map(fieldPath=>({fieldPath:'payload.'+fieldPath}))},
    where:{compositeFilter:{op:'AND',filters}},
    orderBy:[{field:{fieldPath:'payload.'+timeField},direction:'ASCENDING'},
     {field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit
   }});
   if(!response.ok)throw Error('NOTIFICATION_DUE_QUERY_'+response.status);
   const rows=await response.json();
   if(!Array.isArray(rows)||!rows.length||rows.length>limit+1||rows.some(row=>!row||row.skippedResults||
      !row.document&&(typeof row.readTime!=='string'||
       Object.keys(row).some(key=>key!=='readTime'&&!(key==='done'&&row.done===true)))))
    throw Error('NOTIFICATION_DUE_QUERY_CORRUPT');
   const entries=rows.filter(row=>row.document).map(row=>{
    const raw=row.document,entry=decodeDoc(raw).value;
    if(!validId(entry.id)||raw.name!==writeName('notification',entry.id)||
       entry.contract!==NOTIFICATION_CONTRACT_20||entry.state!==state||
       !Number.isSafeInteger(entry[timeField])||entry[timeField]<0||entry[timeField]>now)
     throw Error('NOTIFICATION_DUE_QUERY_CORRUPT');
    return entry;
   });
   if(entries.length>limit)throw Error('NOTIFICATION_DUE_QUERY_CORRUPT');
   return entries;
  }));
  return [...new Map(batches.flat().map(entry=>[entry.id,entry])).values()];
 }
 async function listNotifications({pageSize=50,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100||typeof pageToken!=='string')throw Error('NOTIFICATION_SCAN_INPUT_INVALID');
  const url=new URL(base+'/'+coll.notification);
  url.searchParams.set('pageSize',String(pageSize));
  if(pageToken)url.searchParams.set('pageToken',pageToken);
  const response=await request(url.toString());
  if(!response.ok)throw Error('NOTIFICATION_SCAN_'+response.status);
  const data=await response.json(),entries=(data.documents||[]).map(raw=>{
   const entry=decodeDoc(raw).value;
   if(!validId(entry.id)||raw.name?.split('/').at(-1)!==entry.id)throw Error('NOTIFICATION_SCAN_CORRUPT');
   return entry;
  });
  return {entries,nextPageToken:data.nextPageToken||null};
 }
 async function readNotificationCommunication(auditId){return clone((await get('notificationCommunication',auditId))?.value??null);}
 async function preflightScopeExtension({actor,body}){
  if(!extensionJoint)throw Error('EXT_JOINT_OWNER_REQUIRED');
  const previous=await readAudit(body.auditId);
  if(!previous||previous.pendingOperationId||previous.snapshot?.status!=='Pending Planning')
   throw Error('EXT_JOINT_PLANNING_CONTEXT_REQUIRED');
  return extensionJoint.preflight({read:get,previous,actor,body});
 }
 return Object.freeze({readAudit,readOutbox,readOutboxWithCreateTime,listOutbox,listClaims,listAudits,listAuditVersions,batchGetAudits,inspectAuditClaimIndex,commit,commitMulti,commitRealizedHours,seed,upgradeSnapshotShape,markProjected,markUncertain,preflightScopeExtension,
  readNotification,readNotificationPolicy,changeNotification,listNotifications,listDueNotifications,readNotificationCommunication});
}
