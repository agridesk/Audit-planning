/** DEV-only Firestore authoritative obligation extension store.
 * Inactive until an explicit migration/backfill and ALL legacy writer fences
 * have been independently verified. Never dual-write canonical Sheets.
 * Atomic boundary: obligation revision + immutable event + outbox.
 */
const str=x=>String(x??'').trim();
const id=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!/[\\/]/.test(x)&&x!=='.'&&x!=='..';
const copy=x=>structuredClone(x);
function encode(v){if(v===null)return{nullValue:null};if(typeof v==='string')return{stringValue:v};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number'&&Number.isSafeInteger(v))return{integerValue:String(v)};if(Array.isArray(v))return{arrayValue:{values:v.map(encode)}};if(v&&typeof v==='object')return{mapValue:{fields:Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>[k,encode(x)]))}};throw Error('EXT_FIRESTORE_VALUE_INVALID')}
function decode(v){if('nullValue'in v)return null;if('stringValue'in v)return v.stringValue;if('booleanValue'in v)return v.booleanValue;if('integerValue'in v)return Number(v.integerValue);if('arrayValue'in v)return(v.arrayValue.values||[]).map(decode);if('mapValue'in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));throw Error('EXT_FIRESTORE_VALUE_CORRUPT')}
export async function readScopeExtensionContext20(read,{auditId,companyUid}={}){
 const canonical=await read('auditcontext',auditId),context=canonical?.value;
 if(!context||context.auditId!==auditId||(companyUid&&context.companyUid!==companyUid)||
    context.lifecycleStatus!=='PENDING_PLANNING'||context.writerFenceVerified!==true||
    !id(context.companyUid)||!Array.isArray(context.obligationIds)||!context.obligationIds.length||
    context.obligationIds.length>100||new Set(context.obligationIds).size!==context.obligationIds.length||
    !context.obligationIds.every(id))throw Error('EXT_TRANSACTIONAL_AUDIT_CONTEXT_MISSING');
 const linkedRows=await Promise.all(context.obligationIds.map(key=>read('obligation',key)));
 for(let i=0;i<linkedRows.length;i++){
  const value=linkedRows[i]?.value;
  if(!value||value.auditId!==auditId||value.companyUid!==context.companyUid||
     value.obligationId!==context.obligationIds[i]||value.linkState!=='ACTIVE'||
     value.pendingProjectionId)throw Error('EXT_TRANSACTIONAL_LINKED_SCOPE_CONFLICT');
 }
 return {canonical,linkedRows,context:{...copy(context),obligations:linkedRows.map(item=>copy(item.value))}};
}
/** Stage the existing obligation/event/outbox writes in the caller's transaction. */
export async function stageScopeExtensionAtomic20({read,set},{obligationId,auditId,scopeCode,
 expectedRevision,idempotencyKey,requestDigest,action,actorId,execute,projectionOwner,
 expectedContextRevision,expectedContextUpdateTime}={}){
 if(![obligationId,auditId,scopeCode,idempotencyKey,requestDigest,actorId].every(id)||
    !Number.isSafeInteger(expectedRevision)||expectedRevision<0||
    !['apply','undo'].includes(action)||typeof execute!=='function')
  throw Error('EXT_FIRESTORE_COMMAND_INVALID');
 if(projectionOwner&&(projectionOwner.kind!=='PLANNING_ATOMIC'||
    !id(projectionOwner.operationId)||projectionOwner.auditId!==auditId))
  throw Error('EXT_PROJECTION_OWNER_INVALID');
 const existing=await read('event',idempotencyKey);
 if(existing){
  const owner=existing.value.projectionOwner;
  if(Boolean(owner)!==Boolean(projectionOwner)||(owner&&
     (owner.kind!==projectionOwner.kind||owner.operationId!==projectionOwner.operationId||
      owner.auditId!==projectionOwner.auditId)))
   throw Error('EXT_PROJECTION_OWNER_CONFLICT');
  if(existing.value.requestDigest!==requestDigest||existing.value.actorUid!==actorId||
     existing.value.obligationId!==obligationId||existing.value.action!==action||
     existing.value.auditId!==auditId||existing.value.scopeCode!==scopeCode)
   throw Error('EXT_IDEMPOTENCY_REUSE_CONFLICT');
  return {...copy(existing.value.receipt),replayed:true};
 }
 const {canonical,linkedRows,context}=await readScopeExtensionContext20(read,{auditId});
 if(canonical.value.projectionOwner&&(!projectionOwner||
    canonical.value.projectionOwner.kind!==projectionOwner.kind))
  throw Error('EXT_CONTEXT_OWNED_BY_PLANNING');
 if(canonical.value.pendingProjectionId)throw Error('EXT_CONTEXT_PROJECTION_PENDING');
 if(expectedContextRevision!==undefined&&canonical.value.revision!==expectedContextRevision)
  throw Error('EXT_CONTEXT_REVISION_CONFLICT');
 if(expectedContextUpdateTime!==undefined&&canonical.updateTime!==expectedContextUpdateTime)
  throw Error('EXT_CONTEXT_REVISION_CONFLICT');
 const current=linkedRows[context.obligationIds.indexOf(obligationId)];
 if(!current)throw Error('EXT_OBLIGATION_NOT_MIGRATED');
 if(current.value.scopeCode!==scopeCode||current.value.revision!==expectedRevision)
  throw Error('EXT_REVISION_OR_PROJECTION_CONFLICT');
 let priorTransaction=null;
 if(action==='undo'){
  const meta=JSON.parse(str(current.value.extensionMetadata)||'null');
  if(!id(meta?.transactionId))throw Error('EXT_UNDO_PROVENANCE_MISSING');
  const before=await read('event',meta.transactionId);
  if(!before||before.value.action!=='apply'||before.value.obligationId!==obligationId||
     before.value.auditId!==auditId)throw Error('EXT_UNDO_PROVENANCE_INVALID');
  priorTransaction=before.value.planTransaction;
 }
 const prepared=execute({obligation:copy(current.value),priorTransaction,
  atomicContext:{...context,fencedAndReadInTransaction:true}});
 if(prepared.obligationId!==obligationId||prepared.expectedRevision!==expectedRevision||
    prepared.nextRevision!==expectedRevision+1||prepared.transaction?.transactionId!==idempotencyKey||
    prepared.transaction?.requestDigest!==requestDigest||prepared.transaction?.obligationId!==obligationId||
    prepared.outbox?.obligationId!==obligationId)throw Error('EXT_FIRESTORE_PLAN_INVALID');
 const owner=projectionOwner?{projectionOwner:copy(projectionOwner)}:{};
 const receipt={success:true,obligationId,revision:prepared.nextRevision,
  operationId:idempotencyKey,projection:'PENDING'};
 const event={...copy(prepared.transaction),...owner,
  planTransaction:{auditId,transactionId:idempotencyKey,actorUid:actorId,
   changes:[{obligationId,scopeCode,before:prepared.before,after:prepared.after}]},
  receipt,createdAt:new Date().toISOString()};
 if(await read('outbox',idempotencyKey))throw Error('EXT_OUTBOX_COLLISION');
 set('obligation',obligationId,{...current.value,...copy(prepared.after),
  revision:prepared.nextRevision,pendingProjectionId:idempotencyKey});
 set('event',idempotencyKey,event);
 set('outbox',idempotencyKey,{...copy(prepared.outbox),...owner,
  operationId:idempotencyKey,state:'PENDING',createdAt:event.createdAt});
 return receipt;
}
export function createScopeExtensionFirestoreStore20({projectId,getToken,fetchImpl=fetch,databaseId='(default)',prefix='ams_scope_extension_20_dev',migrationVerified=false,writerFenceVerified=false}={}){
 if(migrationVerified!==true||writerFenceVerified!==true)throw Error('EXT_FIRESTORE_CUTOVER_UNVERIFIED');
 if(projectId!=='audit-management-system-dev'||databaseId!=='(default)'||prefix!=='ams_scope_extension_20_dev'||typeof getToken!=='function')throw Error('EXT_FIRESTORE_DEV_ONLY');
 const base='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(projectId)+'/databases/'+encodeURIComponent(databaseId)+'/documents';
 const documentName=(kind,key)=>{if(!['obligation','event','outbox','auditcontext'].includes(kind)||!id(key))throw Error('EXT_FIRESTORE_DOCUMENT_ID_INVALID');return 'projects/'+projectId+'/databases/'+databaseId+'/documents/'+prefix+'_'+kind+'/'+encodeURIComponent(key)};
 const doc=(kind,key)=>'https://firestore.googleapis.com/v1/'+documentName(kind,key);
 async function request(url,method='GET',body){const token=await getToken();if(!token)throw Error('EXT_FIRESTORE_TOKEN_MISSING');return fetchImpl(url,{method,headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})}
 async function runAtomic({obligationId,auditId,scopeCode,expectedRevision,idempotencyKey,requestDigest,action,actorId,execute}={}){
  if(![obligationId,auditId,scopeCode,idempotencyKey,requestDigest,actorId].every(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!['apply','undo'].includes(action)||typeof execute!=='function')throw Error('EXT_FIRESTORE_COMMAND_INVALID');
  const started=await request(base+':beginTransaction','POST',{options:{readWrite:{}}});if(!started.ok)throw Error('EXT_FIRESTORE_BEGIN_'+started.status);
  const {transaction}=await started.json();if(!transaction)throw Error('EXT_FIRESTORE_TRANSACTION_MISSING');
  const read=async(kind,key)=>{const url=new URL(doc(kind,key));url.searchParams.set('transaction',transaction);const response=await request(url.toString());if(response.status===404)return null;if(!response.ok)throw Error('EXT_FIRESTORE_READ_'+response.status);const v=await response.json();if(!v.updateTime||!v.fields?.payload)throw Error('EXT_FIRESTORE_CORRUPT');return{value:decode(v.fields.payload),updateTime:v.updateTime}};
  const write=(kind,key,payload,precondition)=>({update:{name:documentName(kind,key),fields:{payload:encode(payload)}},currentDocument:precondition});
  const seen=new Map(),writes=[];
  const receipt=await stageScopeExtensionAtomic20({
   read:async(kind,key)=>{const item=await read(kind,key);seen.set(kind+':'+key,item);return item;},
   set:(kind,key,value)=>{const item=seen.get(kind+':'+key);
    if(item===undefined)throw Error('EXT_TRANSACTION_READ_REQUIRED');
    writes.push(write(kind,key,value,item?{updateTime:item.updateTime}:{exists:false}));}
  },{obligationId,auditId,scopeCode,expectedRevision,idempotencyKey,requestDigest,action,actorId,execute});
  if(receipt.replayed)return receipt;
  const committed=await request(base+':commit','POST',{transaction,writes});if(!committed.ok)throw Error('EXT_FIRESTORE_COMMIT_'+committed.status);
  return receipt;
 }
 async function readAuditContext({auditId,companyUid}={}){
  if(!id(auditId)||!id(companyUid))throw Error('EXT_CONTEXT_READ_ID_INVALID');
  const read=async(kind,key)=>{
   const response=await request(doc(kind,key));
   if(response.status===404)return null;
   if(!response.ok)throw Error('EXT_CONTEXT_READ_'+response.status);
   const raw=await response.json();
   if(!raw.fields?.payload)throw Error('EXT_CONTEXT_CORRUPT');
   return decode(raw.fields.payload);
  };
  const context=await read('auditcontext',auditId);
  if(!context||context.auditId!==auditId||context.companyUid!==companyUid||context.writerFenceVerified!==true||!Array.isArray(context.obligationIds)||context.obligationIds.length<1||context.obligationIds.length>100||new Set(context.obligationIds).size!==context.obligationIds.length||context.obligationIds.some(x=>!id(x)))throw Error('EXT_CONTEXT_NOT_MIGRATED');
  const obligations=await Promise.all(context.obligationIds.map(x=>read('obligation',x)));
  for(let i=0;i<obligations.length;i++)if(!obligations[i]||obligations[i].obligationId!==context.obligationIds[i]||obligations[i].auditId!==auditId||obligations[i].companyUid!==companyUid)throw Error('EXT_CONTEXT_LINEAGE_INVALID');
  return{auditId,companyUid,lifecycleStatus:context.lifecycleStatus,obligations,policyByScope:context.policyByScope||{},pilotOnly:context.writerFreezeEvidenceRef?.endsWith('__PILOT_ONLY')===true};
 }
 async function readOutbox(operationId){
  if(!id(operationId))throw Error('EXT_OUTBOX_ID_INVALID');
  const response=await request(doc('outbox',operationId));
  if(response.status===404)return null;
  if(!response.ok)throw Error('EXT_OUTBOX_READ_'+response.status);
  const raw=await response.json();
  if(!raw.fields?.payload)throw Error('EXT_OUTBOX_CORRUPT');
  const value=decode(raw.fields.payload);
  if(value.operationId!==operationId||!['PENDING','PROJECTED','UNCERTAIN'].includes(value.state))throw Error('EXT_OUTBOX_CORRUPT');
  return copy(value);
 }
 async function listOutbox({pageSize=100,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')throw Error('EXT_OUTBOX_SCAN_INVALID');
  const url=new URL(base+'/'+prefix+'_outbox');
  url.searchParams.set('pageSize',String(pageSize));
  if(pageToken)url.searchParams.set('pageToken',pageToken);
  const response=await request(url.toString());
  if(!response.ok)throw Error('EXT_OUTBOX_SCAN_'+response.status);
  const raw=await response.json();
  const entries=(raw.documents||[]).map(item=>{
   const operationId=decodeURIComponent(str(item.name).split('/').at(-1)||'');
   if(!id(operationId)||!item.fields?.payload)throw Error('EXT_OUTBOX_SCAN_CORRUPT');
   const value=decode(item.fields.payload);
   if(value.operationId!==operationId||!id(value.obligationId)||!['PENDING','PROJECTED','UNCERTAIN'].includes(value.state))throw Error('EXT_OUTBOX_SCAN_CORRUPT');
   return value;
  });
  return{entries:copy(entries),nextPageToken:str(raw.nextPageToken)||null};
 }
 async function markProjected({obligationId,operationId,proof}={}){
  if(!id(obligationId)||!id(operationId)||proof?.verified!==true||proof?.obligationId!==obligationId||proof?.operationId!==operationId||typeof proof?.rowHash!=='string'||!/^[a-f0-9]{64}$/.test(proof.rowHash))throw Error('EXT_PROJECTION_PROOF_INVALID');
  const started=await request(base+':beginTransaction','POST',{options:{readWrite:{}}});
  if(!started.ok)throw Error('EXT_FIRESTORE_BEGIN_'+started.status);
  const {transaction}=await started.json();
  if(!transaction)throw Error('EXT_FIRESTORE_TRANSACTION_MISSING');
  const read=async(kind,key)=>{
   const url=new URL(doc(kind,key));url.searchParams.set('transaction',transaction);
   const res=await request(url.toString());if(res.status===404)return null;
   if(!res.ok)throw Error('EXT_FIRESTORE_READ_'+res.status);
   const raw=await res.json();if(!raw.updateTime||!raw.fields?.payload)throw Error('EXT_FIRESTORE_CORRUPT');
   return{value:decode(raw.fields.payload),updateTime:raw.updateTime};
  };
  const ob=await read('obligation',obligationId),out=await read('outbox',operationId);
  if(!ob||!out||out.value.operationId!==operationId||out.value.obligationId!==obligationId)throw Error('EXT_PROJECTION_STATE_MISSING');
  if(out.value.projectionOwner)throw Error('EXT_PROJECTION_OWNED_BY_PLANNING');
  if(out.value.state==='PROJECTED'){
   if(out.value.proof?.rowHash!==proof.rowHash)throw Error('EXT_PROJECTION_PROOF_CONFLICT');
   return{state:'PROJECTED',replayed:true};
  }
  if(out.value.state!=='PENDING'||ob.value.pendingProjectionId!==operationId||ob.value.revision!==out.value.revision)throw Error('EXT_PROJECTION_REVISION_CONFLICT');
  const changed={...ob.value,pendingProjectionId:'',lastProjectedOperationId:operationId};
  const projected={...out.value,state:'PROJECTED',proof:copy(proof),projectedAt:new Date().toISOString()};
  const write=(kind,key,value,time)=>({update:{name:documentName(kind,key),fields:{payload:encode(value)}},currentDocument:{updateTime:time}});
  const response=await request(base+':commit','POST',{transaction,writes:[write('obligation',obligationId,changed,ob.updateTime),write('outbox',operationId,projected,out.updateTime)]});
  if(!response.ok)throw Error('EXT_FIRESTORE_COMMIT_'+response.status);
  return{state:'PROJECTED',replayed:false};
 }
 return Object.freeze({runAtomic,readAuditContext,readOutbox,listOutbox,markProjected});
}
