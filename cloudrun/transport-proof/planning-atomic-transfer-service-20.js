/** DEV Firestore-authoritative audit transfer.
 * Reuses the legacy manager's eligibility/qualification/rotation checks in a
 * read-only preflight. Atomically revokes old auditor occupancy and stages
 * the transfer row + notification in the durable Firestore outbox.
 */
import {createHash} from 'node:crypto';
import {canonicalPlanningRowMatches20} from './planning-canonical-row-parity-20.js';
import {prepareNativeManagerCancel20} from './planning-model-c-native-cancel-20.js';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const txt=x=>String(x??'').trim();

export function createNativePlanningTransfer20({store,gate,readCandidates,availabilityService,hardGate,keepBookingOnly=false}){
 const reject=code=>Object.assign(Error(code),{writeOutcome:'NOT_COMMITTED'});
 return {async commit({actor,body}){
  const auditId=txt(body?.auditId),actorId=txt(actor?.auditorId);
  const fromUid=txt(body?.fromUid),toUid=txt(body?.toUid),revision=txt(body?.expectedRevision);
  const reason=txt(body?.reason);
  const externalReason=txt(body?.externalReason);
  if(actor?.role!=='manager'||!actorId||!auditId||!fromUid||!toUid||fromUid===toUid||
     !revision||!reason||reason.length>500||externalReason.length>1500)throw reject('TRANSFER_ATOMIC_REQUEST_FORBIDDEN');
  if(body.bookingMode!==undefined&&!['KEEP','REPLAN'].includes(body.bookingMode))throw reject('TRANSFER_BOOKING_MODE_INVALID');
  const keepBooking=body.bookingMode==='KEEP';
  if(keepBookingOnly&&!keepBooking)throw reject('TRANSFER_BOOKING_KEEP_REQUIRED');
  const operationId=sha(['NATIVE_TRANSFER',auditId,actorId,fromUid,toUid,revision,reason,...(keepBooking?['KEEP']:[]),
   ...(keepBooking&&externalReason?[externalReason]:[])]);
  const result={ok:true,success:true,auditId,operationId,status:keepBooking?'Approved':'Pending Planning',toUid,
   authority:'FIRESTORE',projection:'PROJECTED',availabilityWarning:!keepBooking};
  const replay=await store.readOutbox(operationId);
  if(replay){
   if(replay.actorId!==actorId||replay.auditId!==auditId||replay.action!=='TRANSFER'||
      replay.publication!=='FIRESTORE_ONLY'||replay.state!=='PROJECTED')throw reject('TRANSFER_ATOMIC_REPLAY_CONFLICT');
   return {...result,idempotent:true};
  }
  const lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_NATIVE_TRANSFER'});
  let attempted=false,committed=false,lease;
  const leaseActor={role:'manager',id:actorId};
  try{
   const [audit,candidates]=await Promise.all([store.readAudit(auditId),readCandidates({actor,auditId,fromUid})]);
   if(!audit||audit.snapshot?.sourceRevision!==revision||candidates.sourceRevision!==revision)
    throw reject('TRANSFER_STALE_STATUS');
   const target=candidates.eligible.find(candidate=>candidate.auditorUid===toUid);
   if(!target)throw reject('TRANSFER_TARGET_INELIGIBLE');
   if(keepBooking&&(target.planningWarnings?.length||target.dateRecheckRequired))throw reject('TRANSFER_BOOKING_DATE_RESTRICTED');
   if(target.planningWarnings?.length&&body.acknowledgeDateRestriction!==true)
    throw reject('TRANSFER_DATE_RESTRICTION_ACK_REQUIRED');
   const now=new Date().toISOString();
   const evidence={expectedSourceRevision:revision,reason,now,transfer:{fromUid,toUid,
    ...(keepBooking?{keepBooking,fromName:txt(candidates.sourceName),toEmail:target.email,toName:target.name,
     ...(externalReason?{externalReason}:{})}:{})}};
   const {nextSnapshot,companyUid}=prepareNativeManagerCancel20({audit,...evidence,actorId});
   const trail={auditId,companyUid,actorId,actorRole:actor.role,fromAuditorUid:fromUid,toAuditorUid:toUid,action:'TRANSFER',
    beforeStatus:audit.snapshot.status,afterStatus:result.status,reason,timestamp:now};
   const nativeEvents=[{kind:'MODEL_C_AUDIT_TRAIL',payload:trail}];
   const company=txt(nextSnapshot.row[nextSnapshot.headers.indexOf('Company')])||companyUid;
   const details=['Company: '+company,'Audit ID: '+auditId,'Internal reason: '+trail.reason];
   if(keepBooking){
    lease=await availabilityService.acquirePlanningLease({actor:leaseActor,auditorId:toUid,auditId,auditorEmail:target.email,plannedBlocks:audit.blocks});
    hardGate({document:lease.document,blocks:audit.blocks});
   }
   const nextStep=keepBooking?'Please review and accept this audit in the auditor portal.':'A new appointment needs to be planned.';
   const schedule=keepBooking?audit.blocks.map(block=>`${block.date} ${block.start}–${block.end}`):[];
   nativeEvents.push({kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...trail,operationId,
    auditorUid:toUid,eventType:'AUDIT_TRANSFERRED_TO_AUDITOR',recipientEmail:target.email,
    subject:'Audit reassigned to you – '+company,body:[nextStep,...details,...schedule].join('\n')}});
   const sourceEmail=txt(candidates.sourceEmail);
   if(sourceEmail){
    nativeEvents.push({kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...trail,operationId,
     auditorUid:fromUid,eventType:'AUDIT_TRANSFERRED_FROM_AUDITOR',recipientEmail:sourceEmail,
     subject:'Audit transferred to another auditor – '+company,
     body:['This audit has been transferred to another auditor.',...details].join('\n')}});
   }
   attempted=true;
   const receipt=await store.commit({auditId,operationId,actorId,expectedRevision:audit.revision,nextSnapshot,
    auditorId:keepBooking?toUid:null,blocks:keepBooking?audit.blocks:[],action:'TRANSFER',modelCCancel:evidence,nativeEvents});
   if(receipt.state!=='PROJECTED')throw Error('TRANSFER_ATOMIC_RECEIPT_INVALID');
   committed=true;
   if(lease)await availabilityService.releasePlanningLease({actor:leaseActor,auditorId:toUid,token:lease.token});
   await gate.release({token:lock.token,verified:true,proof:'TRANSFER_FIRESTORE_COMMITTED'});
   return {...result,idempotent:receipt.replayed===true};
  }catch(error){
   const safeRelease=!attempted||error?.writeOutcome==='NOT_COMMITTED';
   if(lease&&!committed){
    const input={actor:leaseActor,auditorId:toUid,token:lease.token};
    if(safeRelease)await availabilityService.releasePlanningLease(input);
    else await availabilityService.markPlanningLeaseUncertain({...input,reason:'TRANSFER_FIRESTORE_COMMIT_UNCERTAIN'});
   }
   if(safeRelease)
    await gate.release({token:lock.token,verified:true,proof:'TRANSFER_NOT_COMMITTED'});
   else if(!committed)await gate.uncertain({token:lock.token,reason:'TRANSFER_FIRESTORE_COMMIT_UNCERTAIN'});
   throw error;
  }
 }};
}
export function createPlanningAtomicTransferService({store,gate,projector,appendProjector,preflight}={}){
 if(typeof store?.readAudit!=='function'||typeof store?.readOutbox!=='function'||typeof store?.commitMulti!=='function'||typeof store?.markProjected!=='function'||typeof gate?.acquire!=='function'||typeof gate?.release!=='function'||typeof gate?.uncertain!=='function'||typeof projector?.apply!=='function'||typeof projector?.inspect!=='function'||typeof appendProjector?.apply!=='function'||typeof appendProjector?.inspect!=='function'||typeof preflight!=='function')throw Error('TRANSFER_ATOMIC_CONFIG_INVALID');
 async function commit({actor,body}){
  if(actor?.role!=='manager'||!txt(actor.auditorId)||!txt(body?.auditId)||!txt(body?.fromEmail)||!txt(body?.toEmail)||txt(body.fromEmail).toLowerCase()===txt(body.toEmail).toLowerCase())throw Error('TRANSFER_ATOMIC_REQUEST_FORBIDDEN');
  const auditId=txt(body.auditId),operationId=sha({auditId,body,actorId:actor.auditorId,action:'TRANSFER'});
  const replay=await store.readOutbox(operationId);
  if(replay){
   if(replay.actorId!==actor.auditorId||replay.auditId!==auditId||replay.action!=='TRANSFER')throw Error('TRANSFER_ATOMIC_REPLAY_CONFLICT');
   if(replay.state==='PROJECTED')return {ok:true,success:true,idempotent:true,operationId,auditId,authority:'FIRESTORE'};
   throw Error('TRANSFER_ATOMIC_RECONCILIATION_REQUIRED');
  }
  let lock=null,attempted=false,committed=false,projected=false;
  try{
   lock=await gate.acquire({operationId,actorId:actor.auditorId,kind:'ATOMIC_TRANSFER'});
   const preview=await preflight({actor,body:{...body,authorityPreflight:true}});
   if(preview?.success!==true||preview?.authorityPreflight!==true||preview?.auditId!==auditId||preview?.action!=='TRANSFER'||preview?.toEmail!==txt(body.toEmail).toLowerCase()||preview?.fromEmail!==txt(body.fromEmail).toLowerCase()||!preview.canonicalSnapshot||!Array.isArray(preview.projectionWrites)||!preview.projectionWrites.length||!Array.isArray(preview.projectionPreconditions)||!Array.isArray(preview.appendIntents)||!preview.appendIntents.length)throw Error('TRANSFER_ATOMIC_PREFLIGHT_INVALID');
   const old=await store.readAudit(auditId);
   if(!old||!Number.isSafeInteger(old.revision)||old.pendingOperationId||old.snapshot?.sourceRevision!==preview.expectedSourceRevision||old.snapshot?.legacyUnverified)throw Error('TRANSFER_ATOMIC_CANONICAL_REVISION_CONFLICT');
   if(!canonicalPlanningRowMatches20(old.snapshot,preview))throw Error('TRANSFER_ATOMIC_CANONICAL_ROW_PARITY_CONFLICT');
   const status=String(preview.canonicalSnapshot.status||'').toUpperCase().replace(/[\s-]/g,'_');
   if(status!=='PENDING_PLANNING'||txt(preview.canonicalSnapshot.assignedTo))throw Error('TRANSFER_ATOMIC_TARGET_STATE_INVALID');
   const plan={...preview.canonicalSnapshot,projectionWrites:preview.projectionWrites,projectionPreconditions:preview.projectionPreconditions,appendIntents:preview.appendIntents};
   attempted=true;
   const receipt=await store.commitMulti({operationId,actorId:actor.auditorId,action:'TRANSFER',entities:[{auditId,expectedRevision:old.revision,remove:false,auditorId:null,blocks:[],nextSnapshot:plan}],projectionPlan:plan});
   committed=true;
   if(receipt.replayed)throw Error('TRANSFER_ATOMIC_UNEXPECTED_REPLAY');
   await projector.apply({operationId,gateToken:lock.token,plan});
   await appendProjector.apply({operationId,gateToken:lock.token,intents:plan.appendIntents});
   const rows=await projector.inspect(plan),appends=await appendProjector.inspect(plan.appendIntents);
   if(rows.state!=='MATCH'||appends.state!=='MATCH')throw Error('TRANSFER_ATOMIC_PROJECTION_UNVERIFIED');
   await store.markProjected({auditId,operationId,proof:{verified:true,auditId,rowHash:sha({rows:rows.detail,appends:appends.count})}});
   projected=true;
   await gate.release({token:lock.token,verified:true,proof:'TRANSFER_FIRESTORE_SHEETS_VERIFIED'});
   lock=null;
   return {ok:true,success:true,auditId,operationId,status:'Pending Planning',toEmail:preview.toEmail,authority:'FIRESTORE',projection:'PROJECTED',availabilityWarning:true};
  }finally{
   if(lock){
    if(!attempted)await gate.release({token:lock.token,verified:true,proof:'TRANSFER_VALIDATION_FAILED_BEFORE_WRITE'});
    else if(projected)await gate.release({token:lock.token,verified:true,proof:'TRANSFER_VERIFIED_RELEASE_FAILED'});
    else{
     if(committed)await store.markUncertain({auditId,operationId,reason:'TRANSFER_PROJECTOR_UNKNOWN'}).catch(()=>{});
     await gate.uncertain({token:lock.token,reason:'TRANSFER_FIRESTORE_OR_SHEETS_UNKNOWN'});
    }
   }
  }
 }
 return Object.freeze({commit});
}
