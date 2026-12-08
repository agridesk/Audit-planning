/** Fenced atomic-planning outbox dispatch and recovery.
 * Normal dispatch uses the handed-off gate; uncertain recovery only settles
 * after verified full Sheets row and append parity.
 */
import {createHash} from 'node:crypto';
import {hasPlanningWriterTerminationEvidence} from './planning-distributed-gate-20.js';
import {assertPlanningNoMailTestSnapshot} from './planning-no-mail-test-guard-20.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function createPlanningAtomicRecovery({store,projector,appendProjector,gate,availabilityService,postCommit,noMailTest=null}={}){
 if(typeof store?.listOutbox!=='function'||typeof store?.readAudit!=='function'||typeof store?.markProjected!=='function'||typeof projector?.inspect!=='function'||typeof appendProjector?.inspect!=='function'||typeof gate?.read!=='function')throw Error('ATOMIC_RECOVERY_DEPENDENCY_INVALID');
 if(noMailTest!==null&&(typeof noMailTest?.operationId!=='string'||
    !/^[a-f0-9]{64}$/.test(noMailTest.operationId)||typeof noMailTest?.managerUid!=='string'||
    !noMailTest.managerUid||noMailTest.managerUid.trim()!==noMailTest.managerUid))
  throw Error('PLANNING_NO_MAIL_TEST_CONFIG_INVALID');
 async function dispatchOne(entry){
  if(!entry||entry.state!=='PENDING'||!entry.auditId||!entry.operationId||!entry.snapshot)return {state:'SKIPPED'};
  if(noMailTest!==null&&entry.operationId===noMailTest.operationId)
   assertPlanningNoMailTestSnapshot(entry.snapshot);
  const before=await gate.read();
  if(before.holder?.operationId!==entry.operationId)return {state:'SKIPPED'};
  if(entry.dispatchMetadata&&before.holder.state==='ACTIVE'&&!before.holder.dispatchStartedAt){
   // A committed outbox with this untouched ACTIVE holder means the Save
   // process stopped between Firestore commit and its durable handoff.
   try{await gate.handoff({token:before.holder.token,operationId:entry.operationId});}
   catch{
    const after=await gate.read().catch(()=>null);
    if(after?.holder?.operationId!==entry.operationId||after.holder.state!=='DISPATCH_PENDING')
     return {state:'SKIPPED'};
   }
  }else if(before.holder.state!=='DISPATCH_PENDING')return {state:'SKIPPED'};
  let lock;
  try{lock=await gate.claimDispatch({operationId:entry.operationId});}
  catch(error){if(error?.message==='PLANNING_GATE_DISPATCH_NOT_PENDING'||error?.message==='PLANNING_GATE_DISPATCH_CONFLICT')return {state:'SKIPPED'};throw error;}
  let projected=false;
  try{
   const audit=await store.readAudit(entry.auditId);
   if(!audit||audit.pendingOperationId!==entry.operationId||audit.revision!==entry.revision)
    throw Error('ATOMIC_DISPATCH_CANONICAL_MISMATCH');
   const snapshot=entry.snapshot;
   if(!Array.isArray(snapshot.projectionWrites)||!Array.isArray(snapshot.projectionPreconditions)||!Array.isArray(snapshot.appendIntents))
    throw Error('ATOMIC_DISPATCH_SNAPSHOT_INCOMPLETE');
   if(typeof projector?.apply!=='function'||typeof appendProjector?.apply!=='function')
    throw Error('ATOMIC_DISPATCH_PROJECTOR_UNAVAILABLE');
   await projector.apply({operationId:entry.operationId,gateToken:lock.token,plan:snapshot,allowMissingAvailabilityRows:true});
   const rows=await projector.inspect(snapshot);
   if(rows.state!=='MATCH')throw Error('ATOMIC_DISPATCH_PROJECTION_NOT_VERIFIED');
   await appendProjector.apply({operationId:entry.operationId,gateToken:lock.token,intents:snapshot.appendIntents});
   const appends=await appendProjector.inspect(snapshot.appendIntents);
   if(appends.state!=='MATCH')throw Error('ATOMIC_DISPATCH_APPEND_NOT_VERIFIED');
   if(entry.dispatchMetadata&&typeof postCommit==='function'){
    const finalized=await postCommit({actor:{role:entry.dispatchMetadata.actorRole,auditorId:entry.actorId},
     body:{auditId:entry.auditId},operationId:entry.operationId});
    if(finalized?.repairRequired===true||finalized?.success===false)throw Error('ATOMIC_DISPATCH_FINALIZATION_REQUIRED');
   }
   const proof={verified:true,auditId:entry.auditId,rowHash:hash({rows:rows.detail,appends:appends.count})};
   await store.markProjected({auditId:entry.auditId,operationId:entry.operationId,proof});
   projected=true;
   let leaseRepairRequired=false;
   if(entry.dispatchMetadata){
    if(!availabilityService||typeof availabilityService.releasePlanningLease!=='function'||
       typeof availabilityService.markPlanningLeaseUncertain!=='function')throw Error('ATOMIC_DISPATCH_AVAILABILITY_UNAVAILABLE');
    const actor={role:entry.dispatchMetadata.actorRole,id:entry.actorId};
    try{
     await availabilityService.releasePlanningLease({actor,auditorId:entry.auditorId,token:entry.dispatchMetadata.availabilityLeaseToken});
    }catch(error){
     leaseRepairRequired=true;
     await availabilityService.markPlanningLeaseUncertain({actor,auditorId:entry.auditorId,
      token:entry.dispatchMetadata.availabilityLeaseToken,reason:'PROJECTED_LEASE_RELEASE_FAILED'}).catch(()=>{});
     console.error('[AMS_ATOMIC_DISPATCH_LEASE_RELEASE_FAILED]',String(error?.message||'UNKNOWN').slice(0,100));
    }
   }
   await gate.release({token:lock.token,verified:true,proof:'OUTBOX_PROJECTED_AND_VERIFIED'});
   return {state:'PROJECTED',leaseRepairRequired};
  }catch(error){
   if(projected){
    await gate.release({token:lock.token,verified:true,proof:'PROJECTED_WITH_RECOVERY_REQUIRED'}).catch(()=>{});
    return {state:'PROJECTED',recoveryRequired:true,reason:String(error?.message||'ATOMIC_DISPATCH_FINALIZATION_FAILED').slice(0,100)};
   }
   if(typeof store.markUncertain==='function')
    await store.markUncertain({auditId:entry.auditId,operationId:entry.operationId,
     reason:String(error?.message||'ATOMIC_DISPATCH_FAILED').slice(0,100)}).catch(()=>{});
   if(entry.dispatchMetadata&&availabilityService?.markPlanningLeaseUncertain){
    await availabilityService.markPlanningLeaseUncertain({actor:{role:entry.dispatchMetadata.actorRole,id:entry.actorId},
     auditorId:entry.auditorId,token:entry.dispatchMetadata.availabilityLeaseToken,
     reason:'ATOMIC_DISPATCH_OUTCOME_UNCERTAIN'}).catch(()=>{});
   }
   await gate.uncertain({token:lock.token,reason:'ATOMIC_DISPATCH_OUTCOME_UNCERTAIN'}).catch(()=>{});
   return {state:'RECOVERY_REQUIRED',reason:String(error?.message||'ATOMIC_DISPATCH_FAILED').slice(0,100)};
  }
 }
 async function recoverOne(entry,{normalizedPlan}={}){
  if(!entry||!['PENDING','UNCERTAIN','PROJECTED'].includes(entry.state)||!entry.auditId||!entry.operationId||!entry.snapshot)return {state:'SKIPPED'};
  if(noMailTest!==null&&entry.operationId===noMailTest.operationId)
   assertPlanningNoMailTestSnapshot(entry.snapshot);
  const settled=entry.state==='PROJECTED';
  if(settled){
   const gateBefore=await gate.read();
   // A settled outbox may have already released its global fence while its
   // auditor availability lease remains UNKNOWN after a second crash.
   if(gateBefore.holder?.operationId!==entry.operationId&&!String(entry.action||'').startsWith('VISIT_COMPOSITION_')&&(!entry.auditorId||!availabilityService))return {state:'SKIPPED'};
  }
  const audit=await store.readAudit(entry.auditId);
  if(!audit||(settled?audit.lastProjectedOperationId!==entry.operationId:audit.pendingOperationId!==entry.operationId)||entry.multi!==true&&audit.revision!==entry.revision)throw Error('ATOMIC_RECOVERY_CANONICAL_MISMATCH');
  if(entry.multi===true){
   if(!Array.isArray(entry.entities)||!entry.entities.length||!entry.entities.some(e=>e.auditId===entry.auditId))throw Error('ATOMIC_RECOVERY_MULTI_INDEX_INVALID');
   for(const entity of entry.entities){
    const related=await store.readAudit(entity.auditId);
    if(!related||(settled?related.lastProjectedOperationId!==entry.operationId:related.pendingOperationId!==entry.operationId)||related.revision!==entity.revision)throw Error('ATOMIC_RECOVERY_MULTI_ENTITY_MISMATCH');
   }
  }
  const snapshot=entry.snapshot;
  if(!Array.isArray(snapshot.projectionWrites)||!Array.isArray(snapshot.projectionPreconditions)||!Array.isArray(snapshot.appendIntents))throw Error('ATOMIC_RECOVERY_SNAPSHOT_INCOMPLETE');
  const rowCheck=await projector.inspect(normalizedPlan||snapshot);
  if(normalizedPlan&&(entry.action!=='VISIT_COMPOSITION_SEPARATELY'||!['UNCERTAIN','PROJECTED'].includes(entry.state)||
     normalizedPlan.auditId!==snapshot.auditId||
     JSON.stringify(normalizedPlan.appendIntents)!==JSON.stringify(snapshot.appendIntents)))
   throw Error('ATOMIC_RECOVERY_NORMALIZATION_UNAUTHORIZED');
  const appendCheck=await appendProjector.inspect(snapshot.appendIntents);
  if(rowCheck.state!=='MATCH'||appendCheck.state!=='MATCH')return {state:'UNRESOLVED',rowState:rowCheck.state,appendState:appendCheck.state};
  const global=await gate.read();
  if(global.holder&&global.holder.operationId!==entry.operationId)throw Error('ATOMIC_RECOVERY_GATE_OWNERSHIP_MISMATCH');
  // A PENDING operation without an owned fence cannot be independently
  // proven quiescent. Do not settle it merely because Sheets happens to match.
  if(!settled&&!global.holder)throw Error('ATOMIC_RECOVERY_MISSING_DISTRIBUTED_FENCE');
  if(global.holder){
   // UNCONFIRMED request termination is not proof that Sheets can no longer
   // complete an in-flight HTTP mutation. Quarantine the fence for at least
   // 30 minutes from its transition to UNCERTAIN, not only its acquisition.
   const since=Date.parse(global.holder.state==='UNCERTAIN'
    ?global.holder.uncertainAt||''
    :global.holder.acquiredAt||'');
   // Even a very old ACTIVE gate could belong to an in-flight writer.
   // Only the writer may release ACTIVE, or a verified manual intervention may
   // mark it UNCERTAIN. Elapsed time alone never fences a still-active writer.
   if(global.holder.state!=='UNCERTAIN'||!Number.isFinite(since)||Date.now()-since<30*60*1000)
    throw Error('ATOMIC_RECOVERY_WRITER_QUARANTINE_ACTIVE');
   if(!hasPlanningWriterTerminationEvidence(global.holder))
    throw Error('ATOMIC_RECOVERY_WRITER_TERMINATION_EVIDENCE_REQUIRED');
  }
  const proof={verified:true,auditId:entry.auditId,rowHash:hash({rows:rowCheck.detail,appends:appendCheck.count})};
  if(!settled&&entry.dispatchMetadata&&typeof postCommit==='function'){
   const finalized=await postCommit({actor:{role:entry.dispatchMetadata.actorRole,auditorId:entry.actorId},
    body:{auditId:entry.auditId},operationId:entry.operationId});
   if(finalized?.repairRequired===true||finalized?.success===false)
    return {state:'UNRESOLVED',reason:'POST_COMMIT_FINALIZATION_REQUIRED'};
  }
  if(!settled)await store.markProjected({auditId:entry.auditId,operationId:entry.operationId,proof});
  // Visit composition can lease multiple distinct auditors. The outbox
  // includes their stable identities; never infer the set from one auditorId.
  // Keep the global fence quarantined until every matching auditor lease is
  // independently reconciled using the same verified projection proof.
  if(String(entry.action||'').startsWith('VISIT_COMPOSITION_')){
   const ids=snapshot.availabilityLeaseAuditors;
   if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||
      ids.some(x=>typeof x!=='string'||!x.trim())||
      !availabilityService||typeof availabilityService.read!=='function'||
      typeof availabilityService.reconcilePlanningLease!=='function')
    throw Error('ATOMIC_RECOVERY_COMPOSITION_LEASE_METADATA_MISSING');
   const actor={role:'manager',id:'atomic-recovery'};
   const recoverable=[];
   for(const auditorId of ids){
    const document=await availabilityService.read(actor,auditorId);
    const lease=document?.planningLease;
    if(!lease)continue;
    if(lease.auditId!==entry.auditId||!lease.token)
     throw Error('ATOMIC_RECOVERY_COMPOSITION_LEASE_OWNER_CONFLICT');
    const since=Date.parse(lease.state==='UNCERTAIN'
     ?lease.uncertainAt||lease.acquiredAt||'':lease.acquiredAt||'');
    if(!Number.isFinite(since)||Date.now()-since<30*60*1000)
     return {state:'UNRESOLVED',reason:'COMPOSITION_AVAILABILITY_LEASE_QUARANTINE'};
    recoverable.push({auditorId,token:lease.token});
   }
   for(const {auditorId,token} of recoverable)
    await availabilityService.reconcilePlanningLease({
     actor,auditorId,token,verifiedAuditId:entry.auditId,verifiedProjectionProof:proof.rowHash
    });
   if(global.holder&&global.holder.operationId===entry.operationId){
    const current=await gate.read();
    if(current.holder?.token!==global.holder.token)
     throw Error('ATOMIC_RECOVERY_GATE_MOVED');
    await gate.release({token:global.holder.token,verified:true,
     proof:'VISIT_COMPOSITION_ALL_LEASES_AND_PROJECTION_VERIFIED'});
   }
   return {state:'PROJECTED',reconciledLeases:recoverable.length};
  }
  // A verified outbox is enough to unlock the global gate. An availability lease
  // is released only if the exact auditor/audit pair and token are observed.
  let leaseRecovered=false;
  if(availabilityService&&entry.auditorId&&typeof availabilityService.read==='function'&&typeof availabilityService.reconcilePlanningLease==='function'){
   const actor={role:'manager',id:'atomic-recovery'};
   const doc=await availabilityService.read(actor,entry.auditorId);
   const lease=doc.planningLease;
   if((lease?.state==='UNCERTAIN'||lease?.state==='ACTIVE'||lease&&lease.state===undefined)&&lease.auditId===entry.auditId){
    const leaseSince=Date.parse(lease.state==='UNCERTAIN'?lease.uncertainAt||lease.acquiredAt||'':lease.acquiredAt||'');
    if(!Number.isFinite(leaseSince)||Date.now()-leaseSince<30*60*1000)
     return {state:'UNRESOLVED',reason:'AVAILABILITY_LEASE_QUARANTINE'};
    await availabilityService.reconcilePlanningLease({actor,auditorId:entry.auditorId,token:lease.token,verifiedAuditId:entry.auditId,verifiedProjectionProof:proof.rowHash});
    leaseRecovered=true;
   }
  }
  // Do not unlock global planning until the owning availability lease has
  // also been independently reconciled. On failure leave the gate fenced.
  if(global.holder&&global.holder.operationId===entry.operationId){
   // The same quarantined gate was already independently checked above.
   const current=await gate.read();
   if(current.holder?.token!==global.holder.token)throw Error('ATOMIC_RECOVERY_GATE_MOVED');
   await gate.release({token:global.holder.token,verified:true,proof:'CANONICAL_FIRESTORE_SHEETS_OUTBOX_MATCH'});
  }
  if(settled&&!global.holder&&!leaseRecovered)return {state:'SKIPPED'};
  return {state:'PROJECTED'};
 }
 let nextScanPageToken='';
 let nextDispatchPageToken='';
 async function dispatchOperation(operationId){
  if(typeof operationId!=='string'||!/^[a-f0-9]{64}$/.test(operationId))
   throw Error('ATOMIC_DISPATCH_OPERATION_ID_INVALID');
  if(typeof store.readOutbox!=='function')throw Error('ATOMIC_DISPATCH_READ_OUTBOX_UNAVAILABLE');
  const entry=await store.readOutbox(operationId);
  if(!entry)return {state:'SKIPPED',reason:'OUTBOX_NOT_FOUND'};
  if(entry.operationId!==operationId)throw Error('ATOMIC_DISPATCH_OPERATION_ID_MISMATCH');
  if(entry.state!=='PENDING')return {state:'SKIPPED',reason:'OUTBOX_NOT_PENDING'};
  return dispatchOne(entry);
 }
 async function dispatchPending({limit=100}={}){
  if(!Number.isSafeInteger(limit)||limit<1||limit>1000)throw Error('ATOMIC_DISPATCH_LIMIT_INVALID');
  let token=nextDispatchPageToken,scanned=0,projected=0,recoveryRequired=0,errors=0,pages=0;
  const seenPages=new Set();
  do{
   if(seenPages.has(token))throw Error('ATOMIC_DISPATCH_PAGINATION_LOOP');
   seenPages.add(token);
   const requested=Math.min(100,limit-scanned),result=await store.listOutbox({pageSize:requested,pageToken:token});
   pages++;
   if(!Array.isArray(result?.entries)||result.entries.length>requested||pages>limit+1)throw Error('ATOMIC_DISPATCH_SCAN_INVALID');
   if(result.entries.length===0&&result.nextPageToken)throw Error('ATOMIC_DISPATCH_EMPTY_PAGE');
   for(const entry of result.entries){
    scanned++;
    if(entry.state!=='PENDING')continue;
    try{
     const outcome=await dispatchOne(entry);
     if(outcome.state==='PROJECTED')projected++;
     if(outcome.recoveryRequired===true||outcome.leaseRepairRequired===true)recoveryRequired++;
     else if(outcome.state==='RECOVERY_REQUIRED')recoveryRequired++;
    }catch{errors++;recoveryRequired++;}
   }
   const next=result.nextPageToken||'';
   if(next&&next===token)throw Error('ATOMIC_DISPATCH_PAGINATION_LOOP');
   token=next;
   if(scanned>=limit)break;
  }while(token);
  nextDispatchPageToken=token||'';
  return {scanned,projected,recoveryRequired,errors,truncated:!!token};
 }
 async function scan({limit=100}={}){
  if(!Number.isSafeInteger(limit)||limit<1||limit>1000)throw Error('ATOMIC_RECOVERY_LIMIT_INVALID');
  let token=nextScanPageToken,scanned=0,recovered=0,unresolved=0,errors=0,pages=0;
  const seenPages=new Set();
  do{
   if(seenPages.has(token))throw Error('ATOMIC_RECOVERY_PAGINATION_LOOP');
   seenPages.add(token);
   const requested=Math.min(100,limit-scanned);
   const result=await store.listOutbox({pageSize:requested,pageToken:token});
   pages++;if(!Array.isArray(result?.entries)||result.entries.length>requested||pages>limit+1)throw Error('ATOMIC_RECOVERY_SCAN_INVALID');
   if(result.entries.length===0&&result.nextPageToken)throw Error('ATOMIC_RECOVERY_EMPTY_PAGE');
   for(const entry of result.entries){
    scanned++;
    if(!['PENDING','UNCERTAIN','PROJECTED'].includes(entry.state))continue;
    try{const outcome=await recoverOne(entry);if(outcome.state==='PROJECTED')recovered++;else unresolved++;}
    catch{errors++;unresolved++;}
   }
   const next=result.nextPageToken||'';
   if(next&&next===token)throw Error('ATOMIC_RECOVERY_PAGINATION_LOOP');
   token=next;
   if(scanned>=limit)break;
  }while(token);
  // Resume subsequent scans from the next page; otherwise a large history
  // of already PROJECTED operations can permanently starve newer outbox work.
  nextScanPageToken=token||'';
  return {scanned,recovered,unresolved,errors,truncated:!!token};
 }
 return Object.freeze({scan,recoverOne,dispatchOne,dispatchOperation,dispatchPending});
}
