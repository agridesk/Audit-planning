import {createHash} from 'node:crypto';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';

const clean=value=>String(value??'').trim();
const fail=code=>Object.assign(Error('LIFECYCLE_NATIVE_CANCEL_'+code),{writeOutcome:'NOT_COMMITTED'});
const statuses=['Pending Approval','Approved','Accepted'];

export function prepareNativeManagerCancel20({audit,expectedSourceRevision,reason,now,actorRole='manager',actorId,transfer}){
 const snapshot=audit?.snapshot,headers=snapshot?.headers;
 if(!audit?.auditId||audit.removed||audit.pendingOperationId||!Number.isSafeInteger(audit.revision)||
    snapshot?.auditId!==audit.auditId||!Array.isArray(headers)||!Array.isArray(snapshot.row))throw fail('AUDIT_INVALID');
 if(!expectedSourceRevision||snapshot.sourceRevision!==expectedSourceRevision)throw fail('SOURCE_REVISION_CONFLICT');
 const pending=snapshot.status==='Pending Planning';
 if((!pending||!transfer)&&(!statuses.includes(snapshot.status)||!clean(audit.auditorId)||!audit.blocks?.length||!audit.claimIds?.length))
  throw fail('STATUS_OR_BOOKING_INVALID');
 if(transfer&&(actorRole!=='manager'||!clean(transfer.fromUid)||!clean(transfer.toUid)||
    transfer.fromUid===transfer.toUid||transfer.toUid===audit.auditorId||
    ![audit.auditorId,audit.preassignment?.auditorUid,
     clean(snapshot.row[headers.findIndex(h=>['preassigned_auditor_uid','preassigned auditor uid'].includes(clean(h).toLowerCase()))])]
     .includes(transfer.fromUid)))throw fail('TRANSFER_UID_CONFLICT');
 if(actorRole==='auditor'&&(snapshot.status!=='Pending Approval'||audit.auditorId!==actorId))
  throw fail('SELF_PLAN_OWNERSHIP_REQUIRED');
 if(!reason||reason.length>4000||!Number.isFinite(Date.parse(now)))throw fail('INPUT_INVALID');
 const row=snapshot.row.slice();
 const names=headers.map(h=>clean(h).toLowerCase());
 const index=name=>names.indexOf(name);
 const companyUid=clean(row[index('company_uid')]);
 if(!companyUid||clean(row[index('audit id')])!==audit.auditId||row[index('status')]!==snapshot.status||
    clean(row[index('auditor_uid')])!==clean(audit.auditorId))throw fail('ROW_IDENTITY_CONFLICT');
 const cleared=new Set(['assigned to','assigned auditor','assigned','auditor_uid','auditor uid','assigned_auditor_uid',
  'assigned auditor uid','date - planned','date – planned','date planned','date - approved','date – approved',
  'date approved','date - accepted','date accepted','audit days textual','planning json','planningjson','planning',
  'hours planned','planned hours']);
 const updates={'status':'Pending Planning','status since':now,'last manager decision':'CANCEL',
  'last decision timestamp':now,'manager comment (last)':reason};
 if(transfer){
  updates['last manager decision']='TRANSFER';
  for(const name of ['preassigned auditor','preassigned_auditor_uid','preassigned auditor uid'])cleared.add(name);
 }
 if(actorRole==='auditor'){
  delete updates['last manager decision'];
  delete updates['manager comment (last)'];
  updates['last auditor decision']='CANCEL';
  updates['auditor comment (last)']=reason;
 }
 for(const [i,name] of names.entries()){
  if(cleared.has(name))row[i]='';
  else if(Object.hasOwn(updates,name))row[i]=updates[name];
 }
 const {projectionWrites,projectionPreconditions,appendIntents,projectionEnsureRows,scopeAllocations,...base}=snapshot;
 return {companyUid,nextSnapshot:{...base,row,status:'Pending Planning',sourceRevision:directLifecycleRowRevision20(headers,row)}};
}

export async function writeNativeModelCCancel20(tx,{audit,nextSnapshot,evidence,actorId}){
 const expected=prepareNativeManagerCancel20({audit,...evidence,actorId});
 if(expected.nextSnapshot.sourceRevision!==nextSnapshot.sourceRevision||
    JSON.stringify(expected.nextSnapshot.row)!==JSON.stringify(nextSnapshot.row))throw fail('EVIDENCE_CHANGED');
 const {auditId}=audit;
 if(evidence.actorRole==='auditor'){
  if(!audit.lastOperationId)throw fail('SELF_PLAN_PROVENANCE_REQUIRED');
  const plan=(await tx.get('outbox',audit.lastOperationId))?.value;
  assertAuditorSelfPlan(plan,audit,actorId);
 }
 const context=(await tx.get('modelCAuditContext',auditId))?.value;
 if(context?.auditId!==auditId||context.companyUid!==expected.companyUid||
    context.lifecycleStatus!==audit.snapshot.status.toUpperCase().replace(/ /g,'_')||
    context.writerFenceVerified!==true||!context.writerFreezeEvidenceRef||
    context.writerFreezeEvidenceRef.endsWith('__PILOT_ONLY')||
    !context.obligationIds?.length||new Set(context.obligationIds).size!==context.obligationIds.length)
  throw fail('CONTEXT_UNVERIFIED');
 for(const id of context.obligationIds){
  const obligation=(await tx.get('modelCObligation',id))?.value;
  if(obligation?.obligationId!==id||obligation.auditId!==auditId||obligation.companyUid!==expected.companyUid||
     obligation.linkState!=='ACTIVE'||obligation.pendingProjectionId)throw fail('OBLIGATION_LINK_CHANGED');
 }
 tx.set('modelCAuditContext',auditId,{...context,lifecycleStatus:'PENDING_PLANNING'});
}

function assertAuditorSelfPlan(plan,audit,actorId){
 if(plan?.action!=='PLAN'||plan.auditId!==audit.auditId||plan.actorId!==actorId||
    plan.publication!=='FIRESTORE_ONLY'||plan.state!=='PROJECTED'||plan.snapshot?.status!=='Pending Approval'||
    plan.revision!==audit.revision)throw fail('SELF_PLAN_PROVENANCE_REQUIRED');
}

export function createNativeModelCCancel20({store,gate,readRoster}){
 return {async commit({actor,body,onCommitted}){
  const auditId=clean(body?.auditId),actorId=clean(actor?.auditorId);
  const expectedSourceRevision=clean(body?.options?.expectedRevision??body?.expectedRevision);
  const reason=clean(body?.options?.reason??body?.options?.comment);
  if(!['manager','auditor'].includes(actor?.role)||!auditId||!actorId||!expectedSourceRevision||!reason||reason.length>4000)
   throw fail('INPUT_INVALID');
  const operationId=createHash('sha256').update(JSON.stringify(['MODEL_C_CANCEL',auditId,actorId,expectedSourceRevision,reason])).digest('hex');
  const result={success:true,action:'CANCEL',auditId,operationId,newStatus:'Pending Planning',
   afterStatus:'PENDING_PLANNING',afterStatusDisplay:'Pending Planning',assignedTo:'',hoursPlanned:0,planningJson:'',
   authority:'FIRESTORE',projection:'PROJECTED'};
  const prior=await store.readOutbox(operationId);
  if(prior){
   if(prior.auditId!==auditId||prior.actorId!==actorId||prior.action!=='CANCEL'||prior.publication!=='FIRESTORE_ONLY'||prior.state!=='PROJECTED')
    throw fail('REPLAY_CONFLICT');
   return {...result,replayed:true};
  }
  const lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_MODEL_C_NATIVE_CANCEL'});
  let attempted=false,committed=false;
  try{
   const [audit,roster]=await Promise.all([store.readAudit(auditId),readRoster()]);
   const now=new Date().toISOString(),evidence={expectedSourceRevision,reason,now,actorRole:actor.role};
   const {nextSnapshot,companyUid}=prepareNativeManagerCancel20({audit,...evidence,actorId});
   if(actor.role==='auditor'){
    if(!audit.lastOperationId)throw fail('SELF_PLAN_PROVENANCE_REQUIRED');
    assertAuditorSelfPlan(await store.readOutbox(audit.lastOperationId),audit,actorId);
   }
   const auditor=roster.find(record=>record.auditorId===audit.auditorId&&record.role==='auditor');
   const recipient=actor.role==='auditor'?roster.find(record=>record.role==='manager'):auditor;
   if(!recipient?.email)throw fail('NOTIFICATION_UID_UNRESOLVED');
   const trail={auditId,companyUid,actorId,auditorUid:audit.auditorId,action:'CANCEL',beforeStatus:audit.snapshot.status,
    afterStatus:'Pending Planning',reason,timestamp:now};
   const company=clean(nextSnapshot.row[nextSnapshot.headers.indexOf('Company')])||companyUid;
   const nativeEvents=[{kind:'MODEL_C_AUDIT_TRAIL',payload:trail},
    {kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...trail,eventType:actor.role==='auditor'?'AUDIT_CANCELLED_BY_AUDITOR':'AUDIT_CANCELLED_BY_MANAGER',
     recipientEmail:recipient.email,subject:'Audit cancelled by '+actor.role+' – '+company,
     body:['Audit cancelled by '+actor.role,'Company: '+company,'Audit ID: '+auditId,'Comment: '+reason].join('\n')}}];
   attempted=true;
   const receipt=await store.commit({auditId,operationId,actorId,expectedRevision:audit.revision,nextSnapshot,
    auditorId:null,blocks:[],action:'CANCEL',modelCCancel:evidence,nativeEvents});
   if(receipt.state!=='PROJECTED')throw fail('RECEIPT_INVALID');
   committed=true;
   await gate.release({token:lock.token,verified:true,proof:'MODEL_C_NATIVE_CANCEL_COMMITTED'});
   try{onCommitted?.({...result,sourceRevision:nextSnapshot.sourceRevision});}catch{}
   return {...result,sourceRevision:nextSnapshot.sourceRevision,replayed:receipt.replayed===true};
  }catch(error){
   if(!attempted||error?.writeOutcome==='NOT_COMMITTED')
    await gate.release({token:lock.token,verified:true,proof:'MODEL_C_NATIVE_CANCEL_NOT_COMMITTED'});
   else if(!committed)await gate.uncertain({token:lock.token,reason:'MODEL_C_NATIVE_CANCEL_COMMIT_UNCERTAIN'});
   throw error;
  }
 }};
}
