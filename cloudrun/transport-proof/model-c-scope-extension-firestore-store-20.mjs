/** DEV-only Firestore authoritative obligation extension store.
 * Inactive until an explicit migration/backfill and ALL legacy writer fences
 * have been independently verified. Never dual-write canonical Sheets.
 * Atomic boundary: obligation revision + immutable event + outbox.
 */
const str=x=>String(x??'').trim();
const id=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!/[\\/]/.test(x)&&x!=='.'&&x!=='..';
const copy=x=>structuredClone(x);
function encode(v){if(v===null)return{nullValue:null};if(typeof v==='string')return{stringValue:v};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number'&&Number.isSafeInteger(v))return{integerValue:String(v)};if(Array.isArray(v))return{arrayValue:{values:v.map(encode)}};if(v&&typeof v==='object')return{mapValue:{fields:Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>[k,encode(x)]))}};throw Error('EXT_FIRESTORE_VALUE_INVALID')}
function decode(v){if('nullValue'in v)return null;if('stringValue'in v)return v.stringValue;if('booleanValue'in v)return v.booleanValue;if('integerValue'in v)return Number(v.integerValue);if('doubleValue'in v&&Number.isFinite(v.doubleValue))return v.doubleValue;if('arrayValue'in v)return(v.arrayValue.values||[]).map(decode);if('mapValue'in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));throw Error('EXT_FIRESTORE_VALUE_CORRUPT')}
export function createScopeExtensionFirestoreStore20({projectId,getToken,fetchImpl=fetch,databaseId='(default)',prefix='ams_scope_extension_20_dev',migrationVerified=false,writerFenceVerified=false,singlePilotAuditId='',productionReadOnly=false}={}){
 const scopedPilot=projectId==='audit-management-system-dev'&&/^AUD_DEV_GAP_PILOT_[A-Z0-9_]+$/.test(singlePilotAuditId);
 if(!productionReadOnly&&!scopedPilot&&(migrationVerified!==true||writerFenceVerified!==true))throw Error('EXT_FIRESTORE_CUTOVER_UNVERIFIED');
 const expectedProject=productionReadOnly?'audit-management-system-2-prod':'audit-management-system-dev';
 const expectedPrefix=productionReadOnly?'ams_scope_extension_20_prod':'ams_scope_extension_20_dev';
 if(projectId!==expectedProject||databaseId!=='(default)'||prefix!==expectedPrefix||typeof getToken!=='function')throw Error('EXT_FIRESTORE_DEV_ONLY');
 const base='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(projectId)+'/databases/'+encodeURIComponent(databaseId)+'/documents';
 const documentName=(kind,key)=>{if(!['obligation','event','outbox','auditcontext'].includes(kind)||!id(key))throw Error('EXT_FIRESTORE_DOCUMENT_ID_INVALID');return 'projects/'+projectId+'/databases/'+databaseId+'/documents/'+prefix+'_'+kind+'/'+encodeURIComponent(key)};
 const doc=(kind,key)=>'https://firestore.googleapis.com/v1/'+documentName(kind,key);
 async function request(url,method='GET',body){const token=await getToken();if(!token)throw Error('EXT_FIRESTORE_TOKEN_MISSING');return fetchImpl(url,{method,headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})}
 async function runAtomic({obligationId,auditId,scopeCode,expectedRevision,idempotencyKey,requestDigest,action,actorId,execute}={}){
  if(![obligationId,auditId,scopeCode,idempotencyKey,requestDigest,actorId].every(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!['apply','undo'].includes(action)||typeof execute!=='function')throw Error('EXT_FIRESTORE_COMMAND_INVALID');
  const started=await request(base+':beginTransaction','POST',{options:{readWrite:{}}});if(!started.ok)throw Error('EXT_FIRESTORE_BEGIN_'+started.status);
  const {transaction}=await started.json();if(!transaction)throw Error('EXT_FIRESTORE_TRANSACTION_MISSING');
  const read=async(kind,key)=>{const url=new URL(doc(kind,key));url.searchParams.set('transaction',transaction);const response=await request(url.toString());if(response.status===404)return null;if(!response.ok)throw Error('EXT_FIRESTORE_READ_'+response.status);const v=await response.json();if(!v.updateTime||!v.fields?.payload)throw Error('EXT_FIRESTORE_CORRUPT');return{value:decode(v.fields.payload),updateTime:v.updateTime}};
  const existing=await read('event',idempotencyKey);
  if(existing){if(existing.value.requestDigest!==requestDigest||existing.value.actorUid!==actorId||existing.value.obligationId!==obligationId||existing.value.action!==action||existing.value.auditId!==auditId||existing.value.scopeCode!==scopeCode)throw Error('EXT_IDEMPOTENCY_REUSE_CONFLICT');return{...copy(existing.value.receipt),replayed:true}}
  const canonical=await read('auditcontext',auditId);
  if(!canonical||canonical.value.auditId!==auditId||canonical.value.lifecycleStatus!=='PENDING_PLANNING'||canonical.value.writerFenceVerified!==true||!id(canonical.value.companyUid)||!Array.isArray(canonical.value.obligationIds)||!canonical.value.obligationIds.length||canonical.value.obligationIds.length>100||new Set(canonical.value.obligationIds).size!==canonical.value.obligationIds.length||!canonical.value.obligationIds.every(id)||!canonical.value.obligationIds.includes(obligationId))throw Error('EXT_TRANSACTIONAL_AUDIT_CONTEXT_MISSING');
  const linkedRows=await Promise.all(canonical.value.obligationIds.map(linkedId=>read('obligation',linkedId)));
  const linked=[];
  for(let i=0;i<linkedRows.length;i++){const item=linkedRows[i],linkedId=canonical.value.obligationIds[i];if(!item||item.value.auditId!==auditId||item.value.companyUid!==canonical.value.companyUid||item.value.obligationId!==linkedId||item.value.linkState!=='ACTIVE'||item.value.pendingProjectionId)throw Error('EXT_TRANSACTIONAL_LINKED_SCOPE_CONFLICT');linked.push(item.value)}
  const current=linkedRows[canonical.value.obligationIds.indexOf(obligationId)];
  if(!current)throw Error('EXT_OBLIGATION_NOT_MIGRATED');
  if(current.value.companyUid!==canonical.value.companyUid||current.value.obligationId!==obligationId)throw Error('EXT_OBLIGATION_CANONICAL_LINEAGE_CONFLICT');
  if(current.value.auditId!==auditId||current.value.scopeCode!==scopeCode||current.value.revision!==expectedRevision||current.value.pendingProjectionId)throw Error('EXT_REVISION_OR_PROJECTION_CONFLICT');
  let priorTransaction=null;
  if(action==='undo'){const meta=JSON.parse(str(current.value.extensionMetadata)||'null');if(!id(meta?.transactionId))throw Error('EXT_UNDO_PROVENANCE_MISSING');const before=await read('event',meta.transactionId);if(!before||before.value.action!=='apply'||before.value.obligationId!==obligationId||before.value.auditId!==auditId)throw Error('EXT_UNDO_PROVENANCE_INVALID');priorTransaction=before.value.planTransaction}
  const prepared=execute({obligation:copy(current.value),priorTransaction,atomicContext:{auditId,companyUid:canonical.value.companyUid,lifecycleStatus:canonical.value.lifecycleStatus,fencedAndReadInTransaction:true,policyByScope:copy(canonical.value.policyByScope||{}),obligations:copy(linked)}});
  if(prepared.obligationId!==obligationId||prepared.expectedRevision!==expectedRevision||prepared.nextRevision!==expectedRevision+1||prepared.transaction?.transactionId!==idempotencyKey||prepared.transaction?.requestDigest!==requestDigest||prepared.transaction?.obligationId!==obligationId||prepared.outbox?.obligationId!==obligationId)throw Error('EXT_FIRESTORE_PLAN_INVALID');
  const receipt={success:true,obligationId,revision:prepared.nextRevision,operationId:idempotencyKey,projection:'PENDING'};
  const value={...current.value,...copy(prepared.after),revision:prepared.nextRevision,pendingProjectionId:idempotencyKey};
  const event={...copy(prepared.transaction),planTransaction:{auditId,transactionId:idempotencyKey,actorUid:actorId,changes:[{obligationId,scopeCode,before:prepared.before,after:prepared.after}]},receipt,createdAt:new Date().toISOString()};
  const outbox={...copy(prepared.outbox),operationId:idempotencyKey,state:'PENDING',createdAt:event.createdAt};
  const write=(kind,key,payload,precondition)=>({update:{name:documentName(kind,key),fields:{payload:encode(payload)}},currentDocument:precondition});
  const writes=[write('obligation',obligationId,value,{updateTime:current.updateTime}),write('event',idempotencyKey,event,{exists:false}),write('outbox',idempotencyKey,outbox,{exists:false})];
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
  const pilotProof=scopedPilot&&auditId===singlePilotAuditId&&context?.devPilot===true&&
   typeof context.writerFreezeEvidenceRef==='string'&&context.writerFreezeEvidenceRef.endsWith('__PILOT_ONLY');
  if(scopedPilot&&!pilotProof)throw Error('EXT_PILOT_CONTEXT_NOT_VERIFIED');
  if(!context||context.auditId!==auditId||context.companyUid!==companyUid||context.writerFenceVerified!==true||!Array.isArray(context.obligationIds)||context.obligationIds.length<1||context.obligationIds.length>100||new Set(context.obligationIds).size!==context.obligationIds.length||context.obligationIds.some(x=>!id(x)))throw Error('EXT_CONTEXT_NOT_MIGRATED');
  const obligations=await Promise.all(context.obligationIds.map(x=>read('obligation',x)));
  for(let i=0;i<obligations.length;i++)if(!obligations[i]||obligations[i].obligationId!==context.obligationIds[i]||obligations[i].auditId!==auditId||obligations[i].companyUid!==companyUid)throw Error('EXT_CONTEXT_LINEAGE_INVALID');
  return{auditId,companyUid,lifecycleStatus:context.lifecycleStatus,obligations,policyByScope:context.policyByScope||{},pilotOnly:context.writerFreezeEvidenceRef?.endsWith('__PILOT_ONLY')===true,
   ...(pilotProof?{pilotEvidenceRef:context.writerFreezeEvidenceRef}:{})};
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
 async function readLinkedObligations(field,value,limit){
  if(!id(value))throw Error('EXT_OBLIGATION_QUERY_INVALID');
  const response=await request(base+':runQuery','POST',{structuredQuery:{
   from:[{collectionId:prefix+'_obligation'}],
   where:{fieldFilter:{field:{fieldPath:'payload.'+field},op:'EQUAL',value:{stringValue:value}}},
   limit:limit+1
  }});
  if(!response.ok)throw Error('EXT_COMPANY_OBLIGATIONS_READ_'+response.status);
  const documents=(await response.json()).filter(row=>row.document).map(row=>row.document);
  if(documents.length>limit)throw Error('EXT_COMPANY_OBLIGATIONS_TRUNCATED');
  const rows=documents.map(doc=>{
   const record=decode(doc.fields.payload);
   if(record[field]!==value||!id(record.obligationId)||doc.name.split('/').at(-1)!==record.obligationId)
    throw Error('EXT_COMPANY_OBLIGATION_LINEAGE_INVALID');
   return record;
  });
  return copy(rows);
 }
 async function readGridObligationValues(auditIds){
  if(!Array.isArray(auditIds)||auditIds.length>2000||!auditIds.every(id))throw Error('EXT_GRID_AUDIT_IDS_INVALID');
  const wanted=[...new Set(auditIds)];
  const obligationRows=[['Obligation_ID','Company_UID','ScopeCode','Cycle_Key','Obligation_State','Trigger_Source',
   'Extension_Applied','Extension_Metadata_JSON','Base_Expiry_Date','Effective_Expiry_Date','Planning_Window_From','Planning_Window_To']];
  const linkRows=[['Audit_ID','Obligation_ID','Link_State']];
  for(let offset=0;offset<wanted.length;offset+=30){
   const group=wanted.slice(offset,offset+30);
   const response=await request(base+':runQuery','POST',{structuredQuery:{
    from:[{collectionId:prefix+'_obligation'}],
    where:{fieldFilter:{field:{fieldPath:'payload.auditId'},op:'IN',value:{arrayValue:{values:group.map(stringValue=>({stringValue}))}}}},
    limit:3001
   }});
   if(!response.ok)throw Error('EXT_GRID_OBLIGATIONS_READ_'+response.status);
   const documents=(await response.json()).filter(row=>row.document).map(row=>row.document);
   if(documents.length>3000)throw Error('EXT_GRID_OBLIGATIONS_TRUNCATED');
   for(const document of documents){
    const record=decode(document.fields.payload);
    if(!group.includes(record.auditId)||!id(record.obligationId)||document.name.split('/').at(-1)!==record.obligationId)
     throw Error('EXT_GRID_OBLIGATION_LINEAGE_INVALID');
    if(record.linkState!=='ACTIVE')continue;
    obligationRows.push([record.obligationId,record.companyUid,record.scopeCode,record.cycleKey??'',
     record.obligationState??'',record.triggerSource??'',record.extensionApplied===true?'Yes':'',
     record.extensionMetadata??'',record.baseExpiry??'',record.effectiveExpiry??'',record.windowFrom??'',record.windowTo??'']);
    linkRows.push([record.auditId,record.obligationId,record.linkState]);
   }
  }
  return [{values:obligationRows},{values:linkRows}];
 }
 if(scopedPilot)return Object.freeze({readAuditContext});
 if(productionReadOnly)return Object.freeze({readAuditContext,readGridObligationValues,
  readScopeObligations:code=>readLinkedObligations('scopeCode',code,2000),
  readCompanyObligations:uid=>readLinkedObligations('companyUid',uid,200)});
 return Object.freeze({runAtomic,readAuditContext,
  readCompanyObligations:uid=>readLinkedObligations('companyUid',uid,200),
  readScopeObligations:code=>readLinkedObligations('scopeCode',code,2000),
  readGridObligationValues,readOutbox,listOutbox,markProjected});
}
