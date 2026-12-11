/** AMS DEV planning command orchestrator.
 * Firestore is the Save boundary; the fenced outbox handoff owns projection
 * and notification-intent dispatch after the client receives its receipt.
 */
import {createHash} from 'node:crypto';
import {validateScopeVisitAllocation20} from './model-c-scope-allocation-20.mjs';
import {canonicalPlanningRowMatches20} from './planning-canonical-row-parity-20.js';
import {assertPlanningNoMailTestSnapshot,filterPlanningNoMailTestIntents} from './planning-no-mail-test-guard-20.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
const trim=x=>String(x??'').trim();
export function createPlanningAtomicCommandService({atomicStore,gate,availabilityService,hardGate,preflight,projector,appendProjector,roster,postCommit,noMailTest=null,nativeModelCOnly=false,pilotFor=()=>null}={}){
 if(!atomicStore||typeof atomicStore.commit!=='function'||typeof atomicStore.readAudit!=='function'||typeof atomicStore.readOutbox!=='function'||(!nativeModelCOnly&&typeof atomicStore.markProjected!=='function')||typeof gate?.acquire!=='function'||typeof gate?.read!=='function'||typeof gate?.handoff!=='function'||typeof gate?.release!=='function'||typeof gate?.uncertain!=='function'||typeof availabilityService?.acquirePlanningLease!=='function'||typeof availabilityService?.releasePlanningLease!=='function'||typeof availabilityService?.markPlanningLeaseUncertain!=='function'||typeof hardGate!=='function'||typeof preflight!=='function'||(!nativeModelCOnly&&(typeof projector?.apply!=='function'||typeof projector?.inspect!=='function'||typeof appendProjector?.apply!=='function'||typeof appendProjector?.inspect!=='function'))||typeof roster!=='function')throw Error('PLANNING_ATOMIC_SERVICE_CONFIG_INVALID');
 if(noMailTest!==null&&(!/^[a-f0-9]{64}$/.test(trim(noMailTest?.operationId))||
    noMailTest.operationId!==trim(noMailTest.operationId)||!trim(noMailTest?.managerUid)||
    noMailTest.managerUid!==trim(noMailTest.managerUid)))
  throw Error('PLANNING_NO_MAIL_TEST_CONFIG_INVALID');
 async function commit({actor,body}){
  if(!['manager','auditor'].includes(actor?.role)||!trim(actor?.auditorId)||!body||typeof body!=='object'||!trim(body.auditId)||!trim(body.sourceRevision)||!Array.isArray(body.blocks)||!body.blocks.length)throw Error('PLANNING_ATOMIC_INPUT_INVALID');
  const pilot=pilotFor(actor,body);
  const auditId=trim(body.auditId),suppliedAuditorId=body.auditorUid??body.auditorId,
   requestedAuditorId=actor.role==='auditor'?trim(actor.auditorId):trim(body.auditorUid);
  if(!requestedAuditorId||actor.role==='auditor'&&suppliedAuditorId!==undefined&&trim(suppliedAuditorId)!==requestedAuditorId)
   throw Error('PLANNING_ATOMIC_AUDITOR_UID_REQUIRED');
  async function finalizePostCommit(operationId){
   if(typeof postCommit!=='function')return {repairRequired:false,reason:''};
   try{
    const result=await postCommit({actor,body:canonicalBody,operationId});
    return {repairRequired:result?.repairRequired===true||result?.success===false,
     reason:result?.repairRequired===true||result?.success===false?trim(result?.reason)||'POST_COMMIT_FINALIZATION_FAILED':''};
   }catch{return {repairRequired:true,reason:'POST_COMMIT_FINALIZATION_FAILED'};}
  }
  async function receiptFromOutbox(entry,{idempotent=true}={}){
   if(!entry||entry.auditId!==auditId||entry.actorId!==actor.auditorId)throw Error('PLANNING_ATOMIC_REPLAY_IDENTITY_CONFLICT');
   if(noMailTest!==null&&operationId===noMailTest.operationId)
    assertPlanningNoMailTestSnapshot(entry.snapshot);
   if(entry.state==='PROJECTED'){
    const finalization=await finalizePostCommit(operationId);
    return {success:true,idempotent,auditId,operationId,authority:'FIRESTORE',status:'PROJECTED',
     commitStatus:'COMMITTED',projection:'PROJECTED',projectionStatus:'PROJECTED',revision:entry.revision,
     postCommitRepairRequired:finalization.repairRequired,postCommitRepairReason:finalization.reason};
   }
   if(entry.state==='PENDING'){
    let dispatchReady=false,current=null;
    try{current=await gate.read();}catch{}
    if(current?.holder?.operationId===operationId&&current.holder.state==='DISPATCH_PENDING')
     dispatchReady=true;
    else if(entry.dispatchMetadata&&current?.holder?.operationId===operationId&&
       current.holder.state==='ACTIVE'&&trim(current.holder.token)){
     try{await gate.handoff({token:current.holder.token,operationId});dispatchReady=true;}
     catch{
      try{
       const after=await gate.read();
       dispatchReady=after?.holder?.operationId===operationId&&after.holder.state==='DISPATCH_PENDING';
      }catch{}
     }
    }
    if(!dispatchReady)return {success:true,idempotent,auditId,operationId,authority:'FIRESTORE',status:'RECOVERY_REQUIRED',
     commitStatus:'COMMITTED',projection:'RECOVERY_REQUIRED',projectionStatus:'RECOVERY_REQUIRED',
     revision:entry.revision,recoveryReason:'DISPATCH_HANDOFF_UNCONFIRMED'};
    return {success:true,idempotent,auditId,operationId,authority:'FIRESTORE',status:'PROJECTION_PENDING',
     commitStatus:'COMMITTED',projection:'PROJECTION_PENDING',projectionStatus:'PROJECTION_PENDING',revision:entry.revision};
   }
   if(entry.state==='UNCERTAIN')
    return {success:true,idempotent,auditId,operationId,authority:'FIRESTORE',status:'RECOVERY_REQUIRED',
     commitStatus:'COMMITTED',projection:'RECOVERY_REQUIRED',projectionStatus:'RECOVERY_REQUIRED',revision:entry.revision};
   throw Error('PLANNING_ATOMIC_OUTBOX_STATE_INVALID');
  }
  async function handoff(lock){
   try{return await gate.handoff({token:lock.token,operationId});}
   catch(error){
    const current=await gate.read().catch(()=>null);
    if(current?.holder?.operationId===operationId&&current.holder.state==='DISPATCH_PENDING')return current.holder;
    throw error;
   }
  }
  const matches=(await roster()).filter(x=>x.role==='auditor'&&trim(x.auditorId)===requestedAuditorId&&x.active!==false);
  if(matches.length!==1||!trim(matches[0].auditorId))throw Error('PLANNING_ATOMIC_AUDITOR_UID_UNRESOLVED');
  const auditorId=trim(matches[0].auditorId),auditorEmail=trim(matches[0].email).toLowerCase();
  if(!auditorEmail)throw Error('PLANNING_ATOMIC_AUDITOR_EMAIL_UNRESOLVED');
  if(actor.role==='auditor'&&actor.auditorId!==auditorId)throw Error('PLANNING_ATOMIC_AUDITOR_OWNERSHIP_DENIED');
  const canonicalBody={...body,auditorUid:auditorId,auditorEmail};
  delete canonicalBody.auditorId;
  const operationBody={...canonicalBody};
  delete operationBody.auditorEmail;
  const operationId=hash(JSON.stringify({auditId,auditorId,actorId:actor.auditorId,sourceRevision:body.sourceRevision,body:operationBody}));
  const isNoMailTest=noMailTest!==null;
  if(isNoMailTest){
   if(actor.role!=='manager'||actor.auditorId!==noMailTest.managerUid)
    throw Error('PLANNING_NO_MAIL_TEST_AUTH_REQUIRED');
   if(operationId!==noMailTest.operationId)
    throw Error('PLANNING_NO_MAIL_TEST_OPERATION_NOT_AUTHORIZED');
  }
  const replay=await atomicStore.readOutbox(operationId);
  if(replay)return receiptFromOutbox(replay);
  const leaseActor={role:actor.role,id:actor.auditorId};
  let lease=null,lock=null,transactionAttempted=false,committed=false,handedOff=false,writeDefinitelyNotCommitted=false;
  try{
   const gateBefore=await gate.read();
   if(gateBefore?.holder?.operationId===operationId)
    return {success:false,auditId,operationId,status:'COMMIT_IN_PROGRESS',commitStatus:'IN_PROGRESS',
     outcomeUnconfirmed:true,error:'PLANNING_ATOMIC_DUPLICATE_IN_PROGRESS'};
   lease=await availabilityService.acquirePlanningLease({actor:leaseActor,auditorId,auditId,auditorEmail,plannedBlocks:body.blocks});
   hardGate({document:lease.document,blocks:body.blocks});
   lock=await gate.acquire({operationId,actorId:actor.auditorId,kind:'ATOMIC_PLANNING'});
   const preview=await preflight({actor,body:{...canonicalBody,authorityPreflight:true}});
   if(preview?.authorityPreflight!==true||preview?.success!==true||preview.auditId!==auditId||!preview.canonicalSnapshot||!Array.isArray(preview.projectionWrites)||!Array.isArray(preview.projectionPreconditions))throw Error('PLANNING_ATOMIC_PREFLIGHT_NOT_AUTHORITATIVE');
   if(preview.expectedSourceRevision!==trim(body.sourceRevision))throw Error('PLANNING_ATOMIC_SOURCE_REVISION_CONFLICT');
   if(body.composition==='SEPARATELY')throw Error('VISIT_COMPOSITION_SPLIT_ATOMIC_ROUTE_REQUIRED');
   if(body.composition==='TOGETHER'){
    if(preview.visitCompositionCanonical!==true||preview.scopeAllocation?.auditId!==auditId||
       preview.scopeAllocation.composition!=='TOGETHER'||!Array.isArray(preview.canonicalSnapshot?.scopeAllocations))
      throw Error('VISIT_COMPOSITION_TOGETHER_PREFLIGHT_REQUIRED');
    const allocation=validateScopeVisitAllocation20(preview.scopeAllocation);
    if(allocation.scopes.some(x=>x.remainingMinutes!==0||x.plannedMinutes!==x.requiredMinutes)||
       allocation.blocks.some(x=>x.unallocatedMinutes!==0))
      throw Error('VISIT_COMPOSITION_TOGETHER_HOURS_INVALID');
    const normalized=a=>a.map(x=>[String(x.blockId),String(x.obligationId),Number(x.minutes)].join('|')).sort().join(';');
    if(normalized(preview.scopeAllocation.allocations)!==normalized(preview.canonicalSnapshot.scopeAllocations))
      throw Error('VISIT_COMPOSITION_TOGETHER_CANONICAL_ALLOCATION_MISMATCH');
   }else if(body.composition!==undefined&&body.composition!==null&&body.composition!=='SINGLE')
    throw Error('VISIT_COMPOSITION_MODE_INVALID');

   const previous=await atomicStore.readAudit(auditId);
   if(!previous||!Number.isSafeInteger(previous.revision)||previous.pendingOperationId)throw Error('PLANNING_ATOMIC_BACKFILL_OR_PROJECTION_REQUIRED');
   if(previous.snapshot?.sourceRevision!==preview.expectedSourceRevision)throw Error('PLANNING_ATOMIC_CANONICAL_PARITY_CONFLICT');
   if(!canonicalPlanningRowMatches20(previous.snapshot,preview))throw Error('PLANNING_ATOMIC_CANONICAL_ROW_PARITY_CONFLICT');
   const previewNotificationIntents=preview.notificationIntents||[];
   if(!Array.isArray(previewNotificationIntents)||!previewNotificationIntents.length)throw Error('PLANNING_NOTIFICATION_OUTBOX_REQUIRED');
   const notificationIntents=isNoMailTest?filterPlanningNoMailTestIntents(previewNotificationIntents):previewNotificationIntents;
   if(nativeModelCOnly||pilot||preview.modelCPlan){
    if(!preview.modelCPlan)
     throw Error('MODEL_C_NATIVE_PLAN_EVIDENCE_REQUIRED');
    const nativeEvents=notificationIntents.map(row=>{
     const payload=JSON.parse(row[12]).payload;
     if(!payload||payload.auditId!==auditId)throw Error('MODEL_C_NATIVE_PLAN_NOTIFICATION_INVALID');
     if(row[1]==='AUDIT_TRAIL')return {kind:'MODEL_C_AUDIT_TRAIL',payload};
     return {kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...payload,eventType:payload.eventType||row[1],
      recipientEmail:pilot?.recipientEmail??row[3],subject:pilot?'[DEV Single Save-proef] '+row[6]:row[6],body:row[7],dedupeKey:row[10]}};
    });
    transactionAttempted=true;
    const {sourceRow:previewSourceRow,...canonical}=preview.canonicalSnapshot;
    const sourceRow=previous.snapshot?.sourceRow;
    const nextSnapshot=sourceRow==null?canonical:{...canonical,sourceRow};
    const accepted=await atomicStore.commit({auditId,operationId,actorId:actor.auditorId,expectedRevision:previous.revision,
     nextSnapshot,auditorId,blocks:body.blocks,action:'PLAN',
     modelCPlan:{...preview.modelCPlan,...(actor.role==='auditor'?{selfPlanningActorUid:actor.auditorId}:{})},nativeEvents});
    committed=true;
    if(accepted.state!=='PROJECTED')throw Error('MODEL_C_NATIVE_PLAN_RECEIPT_INVALID');
    await availabilityService.releasePlanningLease({actor:leaseActor,auditorId,token:lease.token});
    lease=null;
    await gate.release({token:lock.token,verified:true,proof:'MODEL_C_NATIVE_PLAN_COMMITTED'});
    lock=null;
    if(typeof postCommit==='function'){
     try{await postCommit({actor,body});}catch{console.warn('[MODEL_C_NATIVE_PLAN_RESERVATION_RELEASE_RETRY]');}
    }
    const persisted=await atomicStore.readOutbox(operationId);
    if(!persisted)throw Error('MODEL_C_NATIVE_PLAN_RECEIPT_MISSING');
    return receiptFromOutbox(persisted,{idempotent:accepted.replayed===true});
   }
   const appendIntents=[{range:'Notification Queue!A:M',values:notificationIntents}];
   const nextSnapshot={...preview.canonicalSnapshot,projectionWrites:preview.projectionWrites,projectionPreconditions:preview.projectionPreconditions,appendIntents};
   transactionAttempted=true;
   const accepted=await atomicStore.commit({auditId,operationId,actorId:actor.auditorId,expectedRevision:previous.revision,nextSnapshot,auditorId,blocks:body.blocks,action:'PLAN',
    dispatchMetadata:{actorRole:actor.role,availabilityLeaseToken:lease.token}});
   committed=true;
   if(accepted.replayed){
    const persisted=await atomicStore.readOutbox(operationId);
    if(!persisted)throw Error('PLANNING_ATOMIC_REPLAY_RECEIPT_MISSING');
    await handoff(lock);handedOff=true;lock=null;lease=null;
    return receiptFromOutbox(persisted);
   }
   await handoff(lock);handedOff=true;lock=null;lease=null;
   return {success:true,auditId,operationId,authority:'FIRESTORE',status:'PROJECTION_PENDING',
    commitStatus:'COMMITTED',projection:'PROJECTION_PENDING',projectionStatus:'PROJECTION_PENDING',revision:accepted.revision};
  }catch(error){
   if(transactionAttempted&&error?.writeOutcome==='NOT_COMMITTED')writeDefinitelyNotCommitted=true;
   if(transactionAttempted&&error?.writeOutcome!=='NOT_COMMITTED'){
    const persisted=await atomicStore.readOutbox(operationId).catch(()=>null);
    if(persisted?.auditId===auditId&&persisted.actorId===actor.auditorId){
     committed=true;
     if(persisted.state==='PENDING'&&lock){
      try{await handoff(lock);handedOff=true;lock=null;lease=null;return receiptFromOutbox(persisted,{idempotent:false});}
      catch{}
     }
     if(persisted.state==='PENDING'&&handedOff)return receiptFromOutbox(persisted,{idempotent:false});
     if(persisted.state==='PENDING'){
      await atomicStore.markUncertain({auditId,operationId,reason:'DISPATCH_HANDOFF_UNCONFIRMED'}).catch(()=>{});
      if(lease){await availabilityService.markPlanningLeaseUncertain({actor:leaseActor,auditorId,token:lease.token,reason:'DISPATCH_HANDOFF_UNCONFIRMED'}).catch(()=>{});lease=null;}
      if(lock){await gate.uncertain({token:lock.token,reason:'DISPATCH_HANDOFF_UNCONFIRMED'}).catch(()=>{});lock=null;}
      return {success:true,auditId,operationId,authority:'FIRESTORE',status:'RECOVERY_REQUIRED',
       commitStatus:'COMMITTED',projection:'RECOVERY_REQUIRED',projectionStatus:'RECOVERY_REQUIRED'};
     }
     if(persisted.state==='PROJECTED'){
      committed=true;
      if(lock){await gate.release({token:lock.token,verified:true,proof:'DUPLICATE_COMMIT_ALREADY_PROJECTED'});lock=null;}
      if(lease){await availabilityService.releasePlanningLease({actor:leaseActor,auditorId,token:lease.token});lease=null;}
      return receiptFromOutbox(persisted,{idempotent:false});
     }
     if(persisted.state==='UNCERTAIN'){
      if(lock){await gate.uncertain({token:lock.token,reason:'COMMIT_RECOVERY_REQUIRED'});lock=null;}
      if(lease){await availabilityService.markPlanningLeaseUncertain({actor:leaseActor,auditorId,token:lease.token,reason:'COMMIT_RECOVERY_REQUIRED'});lease=null;}
      return receiptFromOutbox(persisted,{idempotent:false});
     }
    }
    if(!persisted){
     if(lease){await availabilityService.markPlanningLeaseUncertain({actor:leaseActor,auditorId,token:lease.token,reason:'COMMIT_OUTCOME_UNKNOWN'}).catch(()=>{});lease=null;}
     if(lock){await gate.uncertain({token:lock.token,reason:'COMMIT_OUTCOME_UNKNOWN'}).catch(()=>{});lock=null;}
     return {success:true,auditId,operationId,authority:'FIRESTORE',status:'RECOVERY_REQUIRED',
      commitStatus:'UNKNOWN',projection:'RECOVERY_REQUIRED',projectionStatus:'RECOVERY_REQUIRED',outcomeUnconfirmed:true};
    }
   }
   throw error;
  }finally{
   try{
    if(lease){
     if(!transactionAttempted||writeDefinitelyNotCommitted)await availabilityService.releasePlanningLease({actor:leaseActor,auditorId,token:lease.token});
     else await availabilityService.markPlanningLeaseUncertain({actor:leaseActor,auditorId,token:lease.token,reason:'ATOMIC_WRITE_OUTCOME_UNCERTAIN'});
    }
   }finally{
    if(lock){
     if(!transactionAttempted||writeDefinitelyNotCommitted)await gate.release({token:lock.token,verified:true,proof:'VALIDATION_FAILED_BEFORE_WRITE'});
     else if(!handedOff){
      if(committed)await atomicStore.markUncertain({auditId,operationId,reason:'DISPATCH_HANDOFF_UNCERTAIN'}).catch(()=>{});
      await gate.uncertain({token:lock.token,reason:'FIRESTORE_OR_DISPATCH_OUTCOME_UNKNOWN'});
     }
    }
   }
  }
 }
 return Object.freeze({commit});
}
