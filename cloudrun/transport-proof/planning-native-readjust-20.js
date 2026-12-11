import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {v211ActorCapabilities} from './actor-capabilities-v211.js';
import {createHash} from 'node:crypto';

const fail=code=>Object.assign(Error('READJUST_'+code),{writeOutcome:'NOT_COMMITTED'});
export const readjustOnsite20=block=>String(block.executionType||block.workType||'ONSITE').toUpperCase()!=='OFFSITE';
export const readjustLocation20=block=>String(block.execLoc||block.executionLocation||block.location||'HQ');
const minute=value=>{
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw fail('TIME_INVALID');
 const [hours,minutes]=value.split(':').map(Number);
 if(minutes%15)throw fail('TIME_INVALID');
 return hours*60+minutes;
};

export function prepareNativeReadjustTime20({audit,actorRole,actorUid,expectedSourceRevision,requestedBlocks,reason,now,allowDateChange=false}){
 const snapshot=audit?.snapshot;
 if(!v211ActorCapabilities({actorRole,status:snapshot?.status}).capabilities.canReAdjust)throw fail('NOT_ALLOWED');
 if(!audit.auditorId||audit.pendingOperationId||audit.removed||snapshot.combinedVisitId||
    snapshot.transferFollowup&&!snapshot.transferFollowup.acceptanceOperationId)
  throw fail('BOOKING_REVIEW_REQUIRED');
 if(!snapshot.sourceRevision||snapshot.sourceRevision!==expectedSourceRevision)throw fail('REVISION_CONFLICT');
 if(!actorUid||typeof reason!=='string'||!reason.trim()||reason.length>500||!Number.isFinite(Date.parse(now)))throw fail('INPUT_INVALID');
 if(!Array.isArray(audit.blocks)||!audit.blocks.length||!Array.isArray(requestedBlocks)||requestedBlocks.length!==audit.blocks.length)
  throw fail('BOOKING_REVIEW_REQUIRED');
 const {headers,row}=snapshot;
 const indices=['Planning JSON','Last manager decision','Last decision timestamp','Manager comment (last)'].map(name=>headers.indexOf(name));
 if(indices.some(index=>index<0))throw fail('BOOKING_SCHEMA_INVALID');
 let planning;
 try{planning=JSON.parse(row[indices[0]]);}catch{throw fail('BOOKING_SCHEMA_INVALID');}
 const saved=Array.isArray(planning)?planning:planning?.blocks;
 if(!Array.isArray(saved)||saved.length!==audit.blocks.length)throw fail('BOOKING_SCHEMA_INVALID');
 let locationChanged=false;
 const nextBlocks=[];
 const blocks=requestedBlocks.map((request,index)=>{
  const previous=audit.blocks[index],raw=saved[index];
  if(previous.date<now.slice(0,10))throw fail('BOOKING_IN_PAST');
  if(!request||(!allowDateChange&&request.date!==previous.date)||
     raw?.date!==previous.date||raw.start!==previous.start||raw.end!==previous.end)throw fail('BOOKING_REVIEW_REQUIRED');
  if(allowDateChange&&(!/^\d{4}-\d{2}-\d{2}$/.test(request.date)||request.date<now.slice(0,10)||
     !Number.isFinite(Date.parse(request.date))||new Date(request.date).toISOString().slice(0,10)!==request.date))throw fail('DATE_INVALID');
  const start=minute(request.start),end=minute(request.end);
  if(end<=start||end-start!==minute(previous.end)-minute(previous.start))throw fail('DURATION_CHANGED');
  const previousLocation=readjustLocation20(raw),onsite=readjustOnsite20(raw);
  if(request.execLoc!==undefined&&(typeof request.execLoc!=='string'||!request.execLoc.trim()||request.execLoc.length>100||!onsite))
   throw fail('LOCATION_INVALID');
  const differentLocation=onsite&&request.execLoc!==undefined&&request.execLoc!==previousLocation;
  locationChanged||=differentLocation;
  const edit={date:request.date,start:request.start,end:request.end,...(differentLocation?{execLoc:request.execLoc}:{})};
  nextBlocks.push({...raw,...edit});
  return {...previous,...edit};
 });
 const slots=new Set();
 for(const block of blocks)for(let start=minute(block.start);start<minute(block.end);start+=15){
  const slot=block.date+'_'+start;
  if(slots.has(slot))throw fail('BLOCKS_OVERLAP');
  slots.add(slot);
 }
 if(!locationChanged&&JSON.stringify(blocks)===JSON.stringify(audit.blocks))return {unchanged:true};
 const nextRow=Array.from({length:Math.max(row.length,...indices.map(index=>index+1))},(_,index)=>row[index]??'');
 nextRow[indices[0]]=JSON.stringify(Array.isArray(planning)?nextBlocks:{...planning,blocks:nextBlocks});
 nextRow[indices[1]]='READJUST';
 nextRow[indices[2]]=now;
 nextRow[indices[3]]=reason.trim();
 if(allowDateChange){
  const dateIndex=headers.findIndex(name=>['date planned','date – planned','date - planned'].includes(String(name).toLowerCase()));
  if(dateIndex<0)throw fail('BOOKING_SCHEMA_INVALID');
  nextRow[dateIndex]=blocks.map(block=>block.date).sort()[0];
 }
 return {blocks,locationChanged,nextSnapshot:{...snapshot,row:nextRow,planningJson:nextRow[indices[0]],sourceRevision:directLifecycleRowRevision20(headers,nextRow)},
  trail:{auditId:audit.auditId,actorId:actorUid,actorRole:'manager',action:'READJUST',beforeStatus:snapshot.status,
   afterStatus:snapshot.status,beforeBlocks:saved,afterBlocks:nextBlocks,reason:reason.trim(),timestamp:now}};
}

export function createNativeReadjustTimeService20({store,gate,availabilityService,hardGate,readRoster,validateVisit}){
 if(typeof validateVisit!=='function')throw fail('VISIT_VALIDATOR_REQUIRED');
 return async function readjust({actor,body,proposal}){
  if(actor?.role!==(proposal?'auditor':'manager')||!actor.auditorId)throw fail('NOT_ALLOWED');
  const {auditId,expectedRevision,expectedSourceRevision,requestedBlocks,reason,externalReason}=body??{};
  const actorUid=actor.auditorId;
  if(!auditId||!Number.isSafeInteger(expectedRevision))throw fail('INPUT_INVALID');
  const operationId=createHash('sha256').update(JSON.stringify(['READJUST',auditId,actorUid,expectedRevision,expectedSourceRevision,requestedBlocks,reason,externalReason,
   ...(proposal?[proposal.proposalId]:[])])).digest('hex');
  const input={auditId,operationId,actorRole:actor.role,actorUid,expectedRevision,expectedSourceRevision,requestedBlocks,reason,externalReason,
   ...(proposal?{readyProposalId:proposal.proposalId}:{})};
  if(await store.readOutbox(operationId))return store.commitReadjustTime(input);
  const leaseActor={role:'manager',id:proposal?.createdBy||actorUid};
  const lock=await gate.acquire({operationId,actorId:actorUid,kind:'ATOMIC_NATIVE_READJUST'});
  let lease,auditorId,attempted=false,committed=false;
  try{
   const audit=await store.readAudit(auditId);
   if(audit?.revision!==expectedRevision)throw fail('REVISION_CONFLICT');
   const change=prepareNativeReadjustTime20({...input,audit,actorRole:'manager',allowDateChange:Boolean(proposal),now:new Date().toISOString()});
   if(change.unchanged){
    await gate.release({token:lock.token,verified:true,proof:'READJUST_UNCHANGED'});
    return {unchanged:true,revision:audit.revision};
   }
   auditorId=audit.auditorId;
   const roster=await readRoster();
   const candidates=roster.filter(entry=>entry.auditorId===auditorId&&entry.role==='auditor'&&entry.email);
   if(candidates.length!==1)throw fail('AUDITOR_UNVERIFIED');
   const auditor=candidates[0];
   lease=await availabilityService.acquirePlanningLease({actor:leaseActor,auditorId,auditId,auditorEmail:auditor.email,plannedBlocks:change.blocks});
   hardGate({document:lease.document,blocks:change.blocks});
   const validatorActor=proposal?roster.find(record=>record.auditorId===proposal.createdBy&&record.role==='manager'&&record.active!==false):actor;
   if(!validatorActor||await validateVisit({actor:validatorActor,audit,auditor,planningJson:change.nextSnapshot.planningJson})!==true)
    throw fail('VISIT_NOT_ELIGIBLE');
   attempted=true;
   const result=await store.commitReadjustTime(input);
   committed=true;
   await availabilityService.releasePlanningLease({actor:leaseActor,auditorId,token:lease.token});
   await gate.release({token:lock.token,verified:true,proof:'READJUST_FIRESTORE_COMMITTED'});
   return result;
  }catch(error){
   const safe=!attempted||error?.writeOutcome==='NOT_COMMITTED';
   if(lease&&!committed){
    const leaseInput={actor:leaseActor,auditorId,token:lease.token};
    if(safe)await availabilityService.releasePlanningLease(leaseInput);
    else await availabilityService.markPlanningLeaseUncertain({...leaseInput,reason:'READJUST_FIRESTORE_COMMIT_UNCERTAIN'});
   }
   if(safe)await gate.release({token:lock.token,verified:true,proof:'READJUST_NOT_COMMITTED'});
   else await gate.uncertain({token:lock.token,reason:'READJUST_FIRESTORE_COMMIT_UNCERTAIN'});
   throw error;
  }
 };
}
