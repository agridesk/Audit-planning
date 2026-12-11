/** Multi-audit transactional lifecycle authority for destructive completion/rejection.
 * Firestore commits tombstone + successors + slot changes in one transaction;
 * Sheets keeps source row as a terminal-status tombstone instead of unsafe
 * physical row deletion. All append effects are durable in the same outbox.
 */
import {createHash} from 'node:crypto';
import {isValidRotationRealizedAudit20} from './rotation-realized-audit-firestore-20.mjs';
import {canonicalPlanningRowMatches20} from './planning-canonical-row-parity-20.js';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const str=x=>String(x??'').trim();
const norm=x=>str(x).toUpperCase().replace(/[\s-]+/g,'_');
export function createPlanningMultiLifecycleService({atomicStore,gate,projector,appendProjector,preflight,modelCLifecycleEnabled=false}={}){
 if(typeof atomicStore?.commitMulti!=='function'||typeof atomicStore?.readAudit!=='function'||typeof atomicStore?.readOutbox!=='function'||typeof atomicStore?.markProjected!=='function'||typeof gate?.acquire!=='function'||typeof gate?.release!=='function'||typeof gate?.uncertain!=='function'||typeof projector?.apply!=='function'||typeof projector?.inspect!=='function'||typeof appendProjector?.apply!=='function'||typeof appendProjector?.inspect!=='function'||typeof preflight!=='function')throw Error('PLANNING_MULTI_SERVICE_CONFIG_INVALID');
 async function commit({actor,body,action,onCommitted}){
  action=norm(action);
  if(actor?.role!=='manager'&&actor?.role!=='auditor'||action!=='COMPLETE'&&action!=='REJECT'||actor.role==='auditor'&&action!=='COMPLETE'||!str(actor.auditorId)||!str(body?.auditId))throw Error('PLANNING_MULTI_ACTION_FORBIDDEN');
  const auditId=str(body.auditId),operationId=digest({auditId,action,body,actorId:actor.auditorId});
  const started=Date.now(),timings={};
  async function measure(name,fn){const t=Date.now();try{return await fn();}finally{timings[name]=Date.now()-t;}}
  const prior=await measure('priorMs',()=>atomicStore.readOutbox(operationId));
  if(prior){
   if(prior.auditId!==auditId||prior.action!==action||prior.actorId!==actor.auditorId)throw Error('PLANNING_MULTI_REPLAY_IDENTITY_CONFLICT');
   if(prior.state==='PROJECTED')return {success:true,replayed:true,action,auditId,operationId};
   throw Error('PLANNING_MULTI_RECOVERY_REQUIRED');
  }
  let lock=null,attempted=false,committed=false,verified=false,definitelyRejected=false;
  try{
   lock=await measure('gateMs',()=>gate.acquire({operationId,actorId:actor.auditorId,kind:'ATOMIC_MULTI_'+action}));
   const [preview,parent]=await Promise.all([
    measure('preflightMs',()=>preflight({actor,body:{...body,authorityPreflight:true},action})),
    measure('parentMs',()=>atomicStore.readAudit(auditId))
   ]);
   if(preview?.success!==true||preview?.authorityPreflight!==true||preview?.auditId!==auditId||!Array.isArray(preview.removedSourceRows)||preview.removedSourceRows.length!==1||!Array.isArray(preview.successorSnapshots)||!Array.isArray(preview.projectionWrites)||!preview.projectionWrites.length||!Array.isArray(preview.projectionPreconditions)||!Array.isArray(preview.appendIntents))throw Error('PLANNING_MULTI_PREFLIGHT_INCOMPLETE');
   if(action==='COMPLETE'&&(!isValidRotationRealizedAudit20(preview.realizedAudit)||preview.realizedAudit.auditId!==auditId)||
      action!=='COMPLETE'&&preview.realizedAudit!=null)throw Error('PLANNING_MULTI_REALIZED_AUDIT_PREFLIGHT_INVALID');
   if(!parent||parent.pendingOperationId||parent.snapshot?.sourceRevision!==preview.expectedSourceRevision||parent.snapshot?.legacyUnverified)throw Error('PLANNING_MULTI_PARENT_REVISION_INVALID');
   if(!canonicalPlanningRowMatches20(parent.snapshot,preview))throw Error('PLANNING_MULTI_CANONICAL_ROW_PARITY_CONFLICT');
   if(actor.role==='auditor'&&(norm(parent.snapshot?.status)!=='ACCEPTED'||parent.auditorId!==actor.auditorId))throw Error('PLANNING_MULTI_AUDITOR_OWNERSHIP_INVALID');
   const expectedStatus=action==='COMPLETE'?'COMPLETED':'REJECTED';
   if(norm(preview.canonicalSnapshot?.status)!==expectedStatus)throw Error('PLANNING_MULTI_TOMBSTONE_STATUS_INVALID');
   const snapshots=preview.successorSnapshots;
   if(action==='REJECT'&&snapshots.length)throw Error('PLANNING_MULTI_REJECT_UNEXPECTED_SUCCESSORS');
   if(new Set(snapshots.map(x=>x.auditId)).size!==snapshots.length||snapshots.some(x=>!x.auditId||x.auditId===auditId||norm(x.status)!=='PENDING_PLANNING'||str(x.assignedTo)))throw Error('PLANNING_MULTI_SUCCESSOR_INVALID');
   const plan={...preview.canonicalSnapshot,projectionWrites:preview.projectionWrites,projectionPreconditions:preview.projectionPreconditions,appendIntents:preview.appendIntents,successorSnapshots:snapshots};
   if(action==='COMPLETE')plan.realizedAudit=preview.realizedAudit;
   const entities=[
    {auditId,expectedRevision:parent.revision,remove:true,auditorId:null,blocks:[],nextSnapshot:plan},
    ...snapshots.map(x=>({auditId:x.auditId,expectedRevision:null,remove:false,auditorId:null,blocks:[],nextSnapshot:x}))
   ];
   if(modelCLifecycleEnabled&&!preview.modelCLifecycle)throw Error('PLANNING_MULTI_MODEL_C_EVIDENCE_REQUIRED');
   attempted=true;
   const accepted=await measure('commitMs',()=>atomicStore.commitMulti({operationId,actorId:actor.auditorId,action,entities,projectionPlan:plan,
    ...(modelCLifecycleEnabled?{modelCLifecycle:preview.modelCLifecycle}:{})})).catch(error=>{
     definitelyRejected=error?.writeOutcome==='NOT_COMMITTED';throw error;
    });
   committed=true;
   if(accepted.replayed)throw Error('PLANNING_MULTI_UNEXPECTED_REPLAY');
   // The receipt is observational. A lost client connection cannot interrupt projection.
   if(onCommitted){
    try{onCommitted({auditId,operationId,action,status:expectedStatus});}
    catch{console.warn('[AMS_LIFECYCLE_COMMIT_RECEIPT_FAILED]');}
   }
   await measure('rowProjectionMs',()=>projector.apply({operationId,gateToken:lock.token,plan,prefetchMetadata:true}));
   await measure('appendProjectionMs',()=>appendProjector.apply({operationId,gateToken:lock.token,intents:plan.appendIntents}));
   const [rows,appends]=await measure('verifyMs',()=>Promise.all([projector.inspect(plan),appendProjector.inspect(plan.appendIntents)]));
   if(rows.state!=='MATCH'||appends.state!=='MATCH')throw Error('PLANNING_MULTI_PROJECTION_NOT_VERIFIED');
   await measure('markProjectedMs',()=>atomicStore.markProjected({auditId,operationId,proof:{verified:true,auditId,rowHash:digest({rows:rows.detail,appends:appends.count})}}));
   verified=true;
   await measure('releaseMs',()=>gate.release({token:lock.token,verified:true,proof:'MULTI_ENTITIES_FIRESTORE_SHEETS_VERIFIED'}));
   lock=null;
   return {success:true,authority:'FIRESTORE',projection:'PROJECTED',auditId,action,operationId,successorAuditIds:snapshots.map(x=>x.auditId),entities:accepted.entities,
    timings:{...timings,totalMs:Date.now()-started}};
  }catch(error){
   error.operationId=operationId;
   error.writeOutcome=verified?'PROJECTED':committed?'COMMITTED':attempted?'UNKNOWN':'NOT_COMMITTED';
   throw error;
  }finally{
   console.info('[PLANNING_MULTI_TIMING]',JSON.stringify({action,...timings,totalMs:Date.now()-started,verified}));
   if(lock){
    if(!attempted||definitelyRejected)await gate.release({token:lock.token,verified:true,proof:'MULTI_PREFLIGHT_FAILED_BEFORE_WRITE'});
    else if(verified)await gate.release({token:lock.token,verified:true,proof:'MULTI_PROJECTED_RELEASE_FAILED'});
    else{
     if(committed)await atomicStore.markUncertain({auditId,operationId,reason:'MULTI_PROJECTION_OUTCOME_UNKNOWN'}).catch(()=>{});
     await gate.uncertain({token:lock.token,reason:'MULTI_COMMIT_OR_PROJECTOR_UNKNOWN'});
    }
   }
  }
 }
 return Object.freeze({commit});
}
