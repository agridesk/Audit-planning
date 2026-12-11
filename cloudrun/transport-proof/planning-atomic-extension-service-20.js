import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
/** Issue #87: EXT/Undo through the *same* Firestore planning owner.
 * Audit snapshot, outbox and complete Sheets projection are gated together.
 * Legacy direct EXT remains the fallback only while atomic mode is disabled.
 */
import {createHash} from 'node:crypto';
const str=x=>String(x??'').trim();
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
// Sheets omits trailing empty cells; lifecycle snapshots can retain them.
const normalizedSourceRow=row=>{
 const normalized=row.slice();
 while(normalized.length&&normalized.at(-1)==='')normalized.pop();
 return normalized;
};
const normalizedHeaders=headers=>{
 const normalized=headers.map(str);
 while(normalized.length&&normalized.at(-1)==='')normalized.pop();
 return normalized;
};
export function createAtomicExtensionService20({store,gate,preflight,buildModelCWriteSet,projector,appendProjector,deferNotification=false,nativeModelCOnly=false}={}){
 if(typeof store?.readAudit!=='function'||typeof store?.readOutbox!=='function'||
    typeof store?.commit!=='function'||
    typeof gate?.acquire!=='function'||typeof gate?.release!=='function'||
    typeof gate?.uncertain!=='function'||
    (!nativeModelCOnly&&(typeof store?.markProjected!=='function'||typeof preflight!=='function'||
    typeof projector?.apply!=='function'||typeof projector?.inspect!=='function'||
    typeof appendProjector?.apply!=='function'||typeof appendProjector?.inspect!=='function')))
  throw Error('EXT_ATOMIC_SERVICE_CONFIG_INVALID');
 async function commit({actor,body}={}){
  const auditId=str(body?.auditId),obligationId=str(body?.obligationId),
   actorId=str(actor?.auditorId||actor?.uid),requestId=str(body?.requestId),
   command=str(body?.command);
  if(actor?.role!=='manager'||!actorId||!auditId||!str(body?.companyUid)||
     !obligationId||!requestId||requestId.length>180||
     !['apply','undo'].includes(command))
   throw Error('EXT_ATOMIC_INPUT_INVALID');
  const operationId=hash({kind:'MODEL_C_EXT',auditId,obligationId,command,requestId,actorId});
  const started=Date.now(),timings={};
  async function measure(name,fn){const t=Date.now();try{return await fn();}finally{timings[name]=Date.now()-t;}}
  const old=await measure('priorMs',()=>store.readOutbox(operationId));
  if(old){
   if(old.auditId!==auditId||old.actorId!==actorId)throw Error('EXT_ATOMIC_REPLAY_IDENTITY_CONFLICT');
   if(old.state!=='PROJECTED')throw Error('EXT_ATOMIC_OUTBOX_RECOVERY_REQUIRED');
   return {ok:true,success:true,direct:true,auditId,obligationId,command,operationId,
    patch:old.snapshot?.scopeExtension?.patch,
    cbNotification:old.snapshot?.scopeExtension?.cbNotification,
    authority:'FIRESTORE',projection:'PROJECTED',idempotent:true};
  }
  let lock=null,attempted=false,projected=false,definitelyRejected=false;
  try{
   lock=await measure('gateMs',()=>gate.acquire({operationId,actorId,kind:'ATOMIC_MODEL_C_EXT'}));
   const previous=await measure('auditMs',()=>store.readAudit(auditId));
   if(!previous||!Number.isSafeInteger(previous.revision)||previous.pendingOperationId||
      previous.removed||previous.snapshot?.status!=='Pending Planning'||
      !Array.isArray(previous.snapshot?.row)||!Array.isArray(previous.snapshot?.headers)||
      !Array.isArray(previous.blocks)||previous.blocks.length||
      !Array.isArray(previous.claimIds)||previous.claimIds.length)
    throw Error('EXT_ATOMIC_BACKFILL_OR_PARITY_REQUIRED');
   if(nativeModelCOnly){
    if(typeof buildModelCWriteSet!=='function')throw Error('EXT_ATOMIC_MODEL_C_SOURCE_REQUIRED');
    if(!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||
       (command==='undo'&&!str(body.extensionTransactionId)))throw Error('EXT_ATOMIC_MODEL_C_COMMAND_VERSION_REQUIRED');
    const {writeSet,aggregate,aggregateApplied}=await measure('modelCPlanMs',()=>buildModelCWriteSet({
     auditId,companyUid:str(body.companyUid),obligationId,command,actorUid:actorId,operationId,
     expectedRevision:body.expectedRevision,extensionTransactionId:command==='undo'?str(body.extensionTransactionId):undefined
    }));
    const headers=previous.snapshot.headers,row=previous.snapshot.row.slice();
    const set=(name,value)=>{
     const keys=headers.map(header=>str(header).toLowerCase());
     const keyword=name.toLowerCase(),index=keys.indexOf(keyword);
     if(index<0||keys.lastIndexOf(keyword)!==index)throw Error('EXT_ATOMIC_MODEL_C_SNAPSHOT_SCHEMA_INVALID');
     row[index]=value;
    };
    const patch={auditId,extensionApplied:aggregateApplied,expiryZ:aggregate.earliestExpiry,
     planningWindowFrom:aggregate.jointWindow?.from??'',planningWindowTo:aggregate.jointWindow?.to??'',
     requiresSeparatePlanning:aggregate.requiresSeparatePlanning,
     scopeChanges:writeSet.changes.map(change=>({scopeCode:change.scopeCode,extensionApplied:change.after.extensionApplied}))};
    set('Extension applied',aggregateApplied?'Yes':'');
    set('Extended Expiration Date',patch.expiryZ);
    set('Planning window from',patch.planningWindowFrom);
    set('Planning window to',patch.planningWindowTo);
    const action=command==='apply'?'EXT_APPLY':'EXT_UNDO';
    const {projectionWrites,projectionPreconditions,appendIntents,projectionEnsureRows,...priorSnapshot}=previous.snapshot;
    const nextSnapshot={...priorSnapshot,row,sourceRevision:directLifecycleRowRevision20(headers,row),
     scopeExtension:{obligationId,command,patch,cbNotification:{queued:true,authority:'FIRESTORE'}}};
    const payload={auditId,companyUid:writeSet.companyUid,actorId,operationId,action,
     changes:writeSet.changes.map(change=>({obligationId:change.obligationId,scopeCode:change.scopeCode,
      before:change.before.effectiveExpiry,after:change.after.effectiveExpiry}))};
    const nativeEvents=[{kind:'MODEL_C_AUDIT_TRAIL',payload},{kind:'MODEL_C_CERTIFICATION_NOTIFICATION',payload}];
    attempted=true;
    const result=await measure('commitMs',()=>store.commit({auditId,operationId,actorId,expectedRevision:previous.revision,
     nextSnapshot,auditorId:null,blocks:[],action,modelCExtension:writeSet,nativeEvents})).catch(error=>{
      definitelyRejected=error?.writeOutcome==='NOT_COMMITTED';throw error;
     });
    if(result.state!=='PROJECTED')throw Error('EXT_ATOMIC_MODEL_C_NATIVE_RECEIPT_REQUIRED');
    projected=true;
    await measure('releaseMs',()=>gate.release({token:lock.token,verified:true,proof:'EXT_FIRESTORE_NATIVE_PUBLISHED'}));lock=null;
    return {ok:true,success:true,direct:true,auditId,obligationId,command,operationId,
     patch,cbNotification:nextSnapshot.scopeExtension.cbNotification,authority:'FIRESTORE',projection:'PROJECTED',
     idempotent:result.replayed===true,revision:result.revision};
   }
   const sourceValueRenderOption=previous.snapshot.row.some(value=>typeof value==='number'||typeof value==='boolean')
    ?'UNFORMATTED_VALUE':'FORMATTED_VALUE';
   const proof=await measure('preflightMs',()=>preflight({
    actor,body:{...body,authorityPreflight:true,sourceValueRenderOption}
   }));
   const changes=proof?.canonicalSnapshot?.scopeExtension?.obligationChanges;
   const count=changes?.length??1;
   if(proof?.success!==true||proof?.authorityPreflight!==true||
      proof.auditId!==auditId||proof.obligationId!==obligationId||
      proof.command!==command||proof.requestId!==requestId||
      proof.canonicalSnapshot?.auditId!==auditId||
      proof.canonicalSnapshot?.status!=='Pending Planning')
    throw Error('EXT_ATOMIC_PREFLIGHT_NOT_AUTHORITATIVE_IDENTITY');
   if(proof.expectedSourceRevision!==previous.snapshot.sourceRevision)
    throw Error('EXT_ATOMIC_PREFLIGHT_NOT_AUTHORITATIVE_SOURCE_REVISION');
   if(!Array.isArray(proof.canonicalSnapshot.headers)||
      JSON.stringify(normalizedHeaders(proof.canonicalSnapshot.headers))!==
      JSON.stringify(normalizedHeaders(previous.snapshot.headers)))
    throw Error('EXT_ATOMIC_PREFLIGHT_NOT_AUTHORITATIVE_SOURCE_HEADERS');
   if(!Array.isArray(proof.sourceRowBefore)||
      JSON.stringify(normalizedSourceRow(proof.sourceRowBefore))!==JSON.stringify(normalizedSourceRow(previous.snapshot.row)))
    throw Error('EXT_ATOMIC_PREFLIGHT_NOT_AUTHORITATIVE_SOURCE_ROW');
   if(!Array.isArray(proof.projectionWrites)||proof.projectionWrites.length!==4+5*count||
      !Array.isArray(proof.projectionPreconditions)||proof.projectionPreconditions.length!==4+5*count||
      !Array.isArray(proof.appendIntents)||proof.appendIntents.length!==1||
      proof.appendIntents[0]?.range!=='CB_Extension_Outbox!A:P'||
      (count>1&&proof.appendIntents[0]?.values?.length!==count))
    throw Error('EXT_ATOMIC_PREFLIGHT_NOT_AUTHORITATIVE_PROJECTION');
   const modelCExtension=buildModelCWriteSet
    ?await measure('modelCPlanMs',()=>buildModelCWriteSet({auditId,companyUid:str(body.companyUid),obligationId,command,actorUid:actorId,operationId,projection:proof}))
    :undefined;
   const snapshot={...previous.snapshot,...proof.canonicalSnapshot,
    scopeExtension:{...proof.canonicalSnapshot.scopeExtension,patch:proof.patch,
     cbNotification:proof.cbNotification},
    projectionWrites:proof.projectionWrites,
    projectionPreconditions:proof.projectionPreconditions,
    appendIntents:deferNotification?[]:proof.appendIntents,
    ...(deferNotification?{extensionNotificationDeferred:true}:{})};
   attempted=true;
   const receipt=await measure('commitMs',()=>store.commit({auditId,operationId,actorId,expectedRevision:previous.revision,
    nextSnapshot:snapshot,auditorId:null,blocks:[],action:command==='apply'?'EXT_APPLY':'EXT_UNDO',
    ...(modelCExtension===undefined?{}:{modelCExtension}),
    ...(deferNotification?{deferredNotificationIntents:proof.appendIntents}:{})})).catch(error=>{
     definitelyRejected=error?.writeOutcome==='NOT_COMMITTED';throw error;
    });
   if(receipt.replayed)throw Error('EXT_ATOMIC_UNEXPECTED_REPLAY');
   await measure('rowProjectionMs',()=>projector.apply({operationId,gateToken:lock.token,plan:snapshot}));
   if(!deferNotification)await measure('appendProjectionMs',()=>appendProjector.apply({operationId,gateToken:lock.token,intents:snapshot.appendIntents}));
   const [rows,appends]=await measure('verifyMs',()=>Promise.all([
    projector.inspect(snapshot),appendProjector.inspect(snapshot.appendIntents)
   ]));
   if(rows.state!=='MATCH'||appends.state!=='MATCH')
    throw Error('EXT_ATOMIC_PROJECTION_NOT_VERIFIED');
   await measure('markProjectedMs',()=>store.markProjected({auditId,operationId,proof:{
    verified:true,auditId,rowHash:hash({rows:rows.detail,appendCount:appends.count})}}));
   projected=true;
   await measure('releaseMs',()=>gate.release({token:lock.token,verified:true,proof:deferNotification?'EXT_FIRESTORE_ROWS_AND_DURABLE_NOTIFICATION_VERIFIED':'EXT_FIRESTORE_MODEL_C_CB_OUTBOX_VERIFIED'}));lock=null;
   return {ok:true,success:true,direct:true,auditId,obligationId,command,operationId,
    patch:proof.patch,cbNotification:proof.cbNotification,
    authority:'FIRESTORE',projection:'PROJECTED',revision:receipt.revision};
  }finally{
   console.info('[PLANNING_EXT_TIMING]',JSON.stringify({command,...timings,totalMs:Date.now()-started,projected}));
   if(lock){
    if(!attempted||definitelyRejected)await gate.release({token:lock.token,verified:true,proof:'EXT_PREFLIGHT_REJECTED'});
    else if(projected)await gate.release({token:lock.token,verified:true,proof:'EXT_PROJECTED'});
    else{
     if(typeof store.markUncertain==='function')
      await store.markUncertain({auditId,operationId,reason:'EXT_PROJECTION_OR_OUTBOX_UNVERIFIED'}).catch(()=>{});
     await gate.uncertain({token:lock.token,reason:'EXT_ATOMIC_COMMIT_OR_PROJECTION_UNKNOWN'});
    }
   }
  }
 }
 return Object.freeze({commit});
}
