import {createHash} from 'node:crypto';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {hasVerifiedProductionEcasOrder20} from './ecas-lifecycle-notification-intent-20.mjs';

const clean=value=>String(value??'').trim();
const fail=code=>Object.assign(Error('LIFECYCLE_NATIVE_CANCEL_'+code),{writeOutcome:'NOT_COMMITTED'});
const statuses=['Pending Approval','Approved','Accepted'];

export function prepareNativeManagerCancel20({audit,expectedSourceRevision,reason,now,actorRole='manager',actorId,transfer,readjust=false,allowHistoricalUnclaimed=false}){
 const snapshot=audit?.snapshot,headers=snapshot?.headers;
 if(!audit?.auditId||audit.removed||audit.pendingOperationId||!Number.isSafeInteger(audit.revision)||
    snapshot?.auditId!==audit.auditId||!Array.isArray(headers)||!Array.isArray(snapshot.row))throw fail('AUDIT_INVALID');
 if(!expectedSourceRevision||snapshot.sourceRevision!==expectedSourceRevision)throw fail('SOURCE_REVISION_CONFLICT');
 if(readjust&&(actorRole!=='manager'||transfer||snapshot.status==='Accepted'||snapshot.combinedVisitId||snapshot.transferFollowup||audit.ecasApprovalOperationId||
    audit.blocks?.some(block=>block.date<now.slice(0,10))))throw fail('READJUST_REOPEN_REVIEW_REQUIRED');
 const pending=snapshot.status==='Pending Planning';
 const importedPastBooking=allowHistoricalUnclaimed&&actorRole==='manager'&&!readjust&&!transfer&&
  snapshot.status==='Accepted'&&audit.revision===0&&!audit.lastOperationId&&
  Array.isArray(audit.claimIds)&&audit.claimIds.length===0&&audit.blocks?.length>0&&
  audit.blocks.every(block=>/^\d{4}-\d{2}-\d{2}$/.test(block.date)&&block.date<now.slice(0,10));
 if(transfer?.keepBooking&&statuses.includes(snapshot.status)&&(!audit.blocks?.length||!audit.claimIds?.length))
  throw fail('TRANSFER_BOOKING_UNVERIFIED');
 if((!pending||!transfer)&&(!statuses.includes(snapshot.status)||!clean(audit.auditorId)||!audit.blocks?.length||
    !audit.claimIds?.length&&!importedPastBooking))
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
 const planningIndex=names.findIndex(name=>['planning json','planningjson','planning_json','planning'].includes(name));
 const index=name=>names.indexOf(name);
 const companyUid=clean(row[index('company_uid')]);
 if(!companyUid||clean(row[index('audit id')])!==audit.auditId||row[index('status')]!==snapshot.status||
    clean(row[index('auditor_uid')])!==clean(audit.auditorId))throw fail('ROW_IDENTITY_CONFLICT');
 const cleared=new Set(['assigned to','assigned auditor','assigned','auditor_uid','auditor uid','assigned_auditor_uid',
  'assigned auditor uid','date - planned','date – planned','date planned','date - approved','date – approved',
  'date approved','date - accepted','date accepted','audit days textual','planning json','planningjson','planning',
  'hours planned','planned hours']);
 const updates={'status':'Pending Planning','status since':now,'last manager decision':readjust?'READJUST':'CANCEL',
  'last decision timestamp':now,'manager comment (last)':reason};
 if(transfer){
  updates['last manager decision']='TRANSFER';
  for(const name of ['preassigned auditor','preassigned_auditor_uid','preassigned auditor uid'])cleared.add(name);
 }
 if(transfer?.keepBooking){
  if(pending||audit.auditorId!==transfer.fromUid||!clean(transfer.toEmail)||!audit.blocks?.length||!audit.claimIds?.length)
   throw fail('TRANSFER_BOOKING_REQUIRED');
  let planning;
  try{planning=JSON.parse(row[planningIndex]);}catch{throw fail('TRANSFER_BOOKING_REQUIRED');}
  if(!planning||Array.isArray(planning)||!Array.isArray(planning.blocks))throw fail('TRANSFER_BOOKING_REQUIRED');
  for(const name of [...cleared]){
   if(!name.startsWith('date - accepted')&&!name.startsWith('date accepted')&&!name.startsWith('preassigned'))cleared.delete(name);
  }
  cleared.add('date – accepted');
  Object.assign(updates,{status:'Approved','assigned to':transfer.toEmail,'assigned auditor':transfer.toEmail,
   assigned:transfer.toEmail,auditor_uid:transfer.toUid,'auditor uid':transfer.toUid,
   assigned_auditor_uid:transfer.toUid,'assigned auditor uid':transfer.toUid,
   [names[planningIndex]]:JSON.stringify({...planning,auditorUid:transfer.toUid,auditorEmail:transfer.toEmail,auditorName:transfer.toName||transfer.toEmail})});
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
 const {projectionWrites,projectionPreconditions,appendIntents,projectionEnsureRows,scopeAllocations,transferFollowup,...base}=snapshot;
 return {companyUid,nextSnapshot:{...base,row,status:updates.status,assignedTo:'',planningJson:'',
  ...(transfer?.keepBooking?{assignedTo:transfer.toEmail,planningJson:row[planningIndex],...(scopeAllocations===undefined?{}:{scopeAllocations}),
   transferFollowup:{fromUid:transfer.fromUid,toUid:transfer.toUid,plannedDate:audit.blocks.map(block=>block.date).sort()[0],
    ...(transfer.externalReason?{externalReason:transfer.externalReason}:{}),
    ...(transfer.fromName?{fromName:transfer.fromName}:{}),...(transfer.toName?{toName:transfer.toName}:{})}}:{}),
  sourceRevision:directLifecycleRowRevision20(headers,row)}};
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
 const scopes=new Set();
 for(const id of context.obligationIds){
  const obligation=(await tx.get('modelCObligation',id))?.value;
  if(obligation?.obligationId!==id||obligation.auditId!==auditId||obligation.companyUid!==expected.companyUid||
     obligation.linkState!=='ACTIVE'||obligation.pendingProjectionId)throw fail('OBLIGATION_LINK_CHANGED');
  if(clean(obligation.scopeCode))scopes.add(clean(obligation.scopeCode));
 }
 tx.set('modelCAuditContext',auditId,{...context,lifecycleStatus:evidence.transfer?.keepBooking?'APPROVED':'PENDING_PLANNING'});
 return [...scopes].sort();
}

function assertAuditorSelfPlan(plan,audit,actorId){
 if(plan?.action!=='PLAN'||plan.auditId!==audit.auditId||plan.actorId!==actorId||
    plan.publication!=='FIRESTORE_ONLY'||plan.state!=='PROJECTED'||plan.snapshot?.status!=='Pending Approval'||
    plan.revision!==audit.revision)throw fail('SELF_PLAN_PROVENANCE_REQUIRED');
}

export function createNativeModelCCancel20({store,gate,readRoster,readjust=false,notifyEcas=false,allowHistoricalUnclaimed=false}){
 const action=readjust?'READJUST':'CANCEL';
 return {async commit({actor,body,onCommitted}){
  const auditId=clean(body?.auditId),actorId=clean(actor?.auditorId);
  const expectedSourceRevision=clean(body?.options?.expectedRevision??body?.expectedRevision);
  const reason=clean(body?.options?.reason??body?.options?.comment);
  const externalReason=notifyEcas?clean(body?.options?.externalReason):'';
  if(!['manager','auditor'].includes(actor?.role)||readjust&&(actor.role!=='manager'||body.confirmPendingPlanning!==true)||
     !auditId||!actorId||!expectedSourceRevision||!reason||reason.length>4000||externalReason.length>2000)
   throw fail('INPUT_INVALID');
  const operationId=createHash('sha256').update(JSON.stringify(['MODEL_C_'+action,auditId,actorId,expectedSourceRevision,reason,
   ...(externalReason?[externalReason]:[])])).digest('hex');
  const result={success:true,action,auditId,operationId,newStatus:'Pending Planning',
   afterStatus:'PENDING_PLANNING',afterStatusDisplay:'Pending Planning',assignedTo:'',hoursPlanned:0,planningJson:'',
   authority:'FIRESTORE',projection:'PROJECTED'};
  const prior=await store.readOutbox(operationId);
  if(prior){
   if(prior.auditId!==auditId||prior.actorId!==actorId||prior.action!==action||prior.publication!=='FIRESTORE_ONLY'||prior.state!=='PROJECTED')
    throw fail('REPLAY_CONFLICT');
   return {...result,replayed:true};
  }
  const lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_MODEL_C_NATIVE_CANCEL'});
  let attempted=false,committed=false;
  try{
   const [audit,roster]=await Promise.all([store.readAudit(auditId),readRoster()]);
   const now=new Date().toISOString(),evidence={expectedSourceRevision,reason,now,actorRole:actor.role,
    ...(readjust?{readjust:true}:{}),...(allowHistoricalUnclaimed?{allowHistoricalUnclaimed:true}:{})};
   const {nextSnapshot,companyUid}=prepareNativeManagerCancel20({audit,...evidence,actorId});
   const ecasCancellation=notifyEcas&&!readjust&&actor.role==='manager'&&audit.snapshot.status==='Accepted'&&
    hasVerifiedProductionEcasOrder20(audit.snapshot);
   if(ecasCancellation&&!externalReason)throw fail('EXTERNAL_REASON_REQUIRED');
   if(actor.role==='auditor'){
    if(!audit.lastOperationId)throw fail('SELF_PLAN_PROVENANCE_REQUIRED');
    assertAuditorSelfPlan(await store.readOutbox(audit.lastOperationId),audit,actorId);
   }
   const auditor=roster.find(record=>record.auditorId===audit.auditorId&&record.role==='auditor');
   const recipient=actor.role==='auditor'?roster.find(record=>record.role==='manager'):auditor;
   if(!recipient?.email)throw fail('NOTIFICATION_UID_UNRESOLVED');
   const trail={auditId,companyUid,actorId,actorRole:actor.role,auditorUid:audit.auditorId,action,beforeStatus:audit.snapshot.status,
    ...(readjust?{beforeBlocks:audit.blocks,afterBlocks:[]}:{}),
    afterStatus:'Pending Planning',reason,timestamp:now};
   const company=clean(nextSnapshot.row[nextSnapshot.headers.indexOf('Company')])||companyUid;
   const nativeEvents=[{kind:'MODEL_C_AUDIT_TRAIL',payload:trail},
    {kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...trail,eventType:actor.role==='auditor'?'AUDIT_CANCELLED_BY_AUDITOR':'AUDIT_CANCELLED_BY_MANAGER',
     recipientEmail:recipient.email,subject:(readjust?'Audit returned to planning':'Audit cancelled by '+actor.role)+' – '+company,
     body:[readjust?'The existing appointment has been cleared. This audit needs to be planned again.':'Audit cancelled by '+actor.role,'Company: '+company,'Audit ID: '+auditId,'Comment: '+reason].join('\n')}}];
   if(ecasCancellation){
    const eventType='ECAS_AUDIT_CANCELLED_DIGEST';
    const ecasBriefing={eventType,company,companyUid,auditId,auditorUid:audit.auditorId,
     auditorName:auditor?.displayName||audit.auditorId,blocks:audit.blocks,renderedAt:now,
     ecasComment:externalReason};
    nativeEvents.push({kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{auditId,eventType,ecasBriefing,
     deliveryProfile:'BUFFERED_EXTERNAL'}});
   }
   attempted=true;
   const receipt=await store.commit({auditId,operationId,actorId,expectedRevision:audit.revision,nextSnapshot,
    auditorId:null,blocks:[],action,modelCCancel:evidence,nativeEvents});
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
