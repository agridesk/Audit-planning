import {assertPlanningSwapDurationTolerance20,planningSwapWindowIssues20} from './planning-native-swap-20.js';
import {createSwapPlanningSource20} from './swap-planning-source-20.mjs';

const minute=time=>Number(time.slice(0,2))*60+Number(time.slice(3,5));
const clockTime=value=>[Math.floor(value/60),value%60].map(part=>String(part).padStart(2,'0')).join(':');

function swapWindowRejection(issues) {
 return {eligible:false,code:'SWAP_OUTSIDE_PLANNING_WINDOW',
  reason:issues.map(issue=>issue.reason).join(' '),windowIssues:issues};
}

async function findSwapConflicts(store,proposed) {
 const pairIds=new Set(proposed.map(([audit])=>audit.auditId));
 const dates=[...new Set(proposed.flatMap(([,blocks])=>blocks.map(block=>block.date)))];
 const claims=(await Promise.all(dates.map(date=>store.readCalendarClaims({fromDate:date,toDate:date})))).flat();
 const overlaps=[];
 for(const [audit,blocks] of proposed){
  for(const block of blocks){
   const byAudit=new Map();
   for(const claim of claims){
    if(claim.date!==block.date||claim.auditorId!==audit.auditorId||pairIds.has(claim.auditId)||
       claim.minute<minute(block.start)||claim.minute>=minute(block.end))continue;
    if(!byAudit.has(claim.auditId))byAudit.set(claim.auditId,new Set());
    byAudit.get(claim.auditId).add(claim.minute);
   }
   for(const [auditId,minutes] of byAudit){
    const ranges=[];
    for(const start of [...minutes].sort((a,b)=>a-b)){
     const last=ranges.at(-1);
     if(last?.end===start)last.end=start+15;
     else ranges.push({start,end:start+15});
    }
    overlaps.push(...ranges.map(range=>({
     auditId,targetAuditId:audit.auditId,date:block.date,start:clockTime(range.start),end:clockTime(range.end)
    })));
   }
  }
 }
 if(!overlaps.length)return [];
 const conflictingAudits=await store.batchGetAudits([...new Set(overlaps.map(item=>item.auditId))]);
 const companyById=new Map(conflictingAudits.map(({auditId,value})=>{
  const snapshot=value?.snapshot;
  const column=snapshot?.headers?.findIndex(header=>String(header).trim().toLowerCase()==='company');
  return [auditId,String(snapshot?.row?.[column]??'').trim()];
 }));
 return overlaps.map(item=>({...item,company:companyById.get(item.auditId)||''}))
  .sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)||a.auditId.localeCompare(b.auditId));
}

export function createPlanningSwapRoutes20(store, gate, validateAddOnVisit, checks) {
 const source=createSwapPlanningSource20(store);
 async function commit(operationId, actor) {
  const actorId=actor.auditorId;
  const prior=await store.readPlanningSwap(operationId);
  if (!prior||prior.managerUid!==actorId) throw Error('SWAP_MANAGER_REQUIRED');
  if (prior.status==='APPLIED') return {entities:prior.entities,replayed:true};
  if (prior.status!=='CONFIRMED') throw Error('SWAP_CONFIRMATION_REQUIRED');
  if (!gate) throw Error('SWAP_PLANNING_GATE_REQUIRED');
  const lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING_SWAP'});
  const leases=[];
  let result,attempted=false;
  try {
   if(checks){
    const audits=await store.batchGetAudits([prior.auditA,prior.auditB]);
    const targets=[];
    for(const [id,times] of [[prior.auditA,prior.blocksA],[prior.auditB,prior.blocksB]]){
     const audit=audits.find(record=>record.auditId===id)?.value;
     if(!audit||audit.revision!==prior.originalRevisions[id])throw Error('SWAP_CANONICAL_AUDIT_CHANGED');
     targets.push(await checks.validate(actor,audit,times));
    }
    for(const uid of new Set(targets.map(target=>target.auditorId))){
     const matching=targets.filter(target=>target.auditorId===uid);
     const lease=await checks.acquire(actor,matching[0],matching.flatMap(target=>target.blocks));
     leases.push(lease);
     checks.verifyLease(lease);
    }
   }
   attempted=true;
   result=await store.commitPlanningSwap({operationId,actorId,validateAddOnVisit});
  } catch(error) {
   const safe=!attempted||error.writeOutcome==='NOT_COMMITTED';
   await Promise.all(leases.map(lease=>checks.release(lease,safe)));
   if (safe)
    await gate.release({token:lock.token,verified:true,proof:'PLANNING_SWAP_NOT_COMMITTED'});
   else await gate.uncertain({token:lock.token,reason:'PLANNING_SWAP_COMMIT_UNCERTAIN'});
   throw error;
  }
  await Promise.all(leases.map(lease=>checks.release(lease,true)));
  await gate.release({token:lock.token,verified:true,proof:'PLANNING_SWAP_COMMITTED'});
  return result;
 }
 return async (operation, data, actor) => {
  const uid=actor.auditorId;
  if (!uid) return {ok:false,code:'SWAP_ACTOR_UID_REQUIRED'};
  try {
   if (operation==='eligibleAudits') {
    const candidates=await source.listCandidates();
    const fences=await Promise.all(candidates.map(a=>store.hasNativePlanWriterFence(a.auditId)));
    return {ok:true,auditIds:candidates.filter((_,index)=>fences[index]).map(a=>a.auditId)};
   }
   if (operation==='listPending') return {ok:true,items:await store.listPlanningSwaps(actor)};
   if (operation==='getProposal') {
    const proposal=await store.readPlanningSwap(data.operationId);
    return proposal ? {ok:true,proposal,status:proposal.status,journalStage:proposal.status==='APPLIED'?'COMMITTED':'NOT_STARTED',journalRequiresManualReview:false,commitEnabled:proposal.status==='CONFIRMED'&&proposal.managerUid===uid} : {ok:false,code:'SWAP_PROPOSAL_MISSING'};
   }
   if (operation==='commit') return {ok:true,status:'APPLIED',...(await commit(data.operationId,actor))};
   if (operation==='withdraw'||operation==='respond') return {ok:true,...(await store.mutatePlanningSwap({operation,data,actor}))};
   const pair=await source.inspectPair(data.auditA,data.auditB);
   if (pair.some(item=>item.reason)) return {ok:operation==='diagnosePair'||operation==='preview',eligible:false,
    code:'SWAP_PAIR_UNVERIFIED',issues:pair.filter(item=>item.reason).map(({auditId,reason})=>({auditId,code:reason}))};
   const [a,b]=pair.map(item=>item.audit);
   if (!await store.hasNativePlanWriterFence(a.auditId)||!await store.hasNativePlanWriterFence(b.auditId))
    return {ok:operation==='diagnosePair'||operation==='preview',eligible:false,code:'SWAP_CANONICAL_FENCE_REQUIRED'};
   if (a.blocks.length!==b.blocks.length) return {ok:false,code:'SWAP_BLOCK_COUNTS_DIFFER'};
   assertPlanningSwapDurationTolerance20(a.blocks,b.blocks);
   const move=(own,other)=>own.map((block,i)=>({date:other[i].date,start:block.start,end:block.end}));
   const afterA=move(a.blocks,b.blocks),afterB=move(b.blocks,a.blocks);
   const preview={ok:true,eligible:true,dateChanged:true,requiresAcknowledgement:true,
    beforeA:{auditId:a.auditId,blocks:a.blocks},beforeB:{auditId:b.auditId,blocks:b.blocks},afterA,afterB};
   const windowIssues=[...planningSwapWindowIssues20(a,afterA),...planningSwapWindowIssues20(b,afterB)];
   if(windowIssues.length)return {...preview,ok:operation==='diagnosePair'||operation==='preview',
    ...swapWindowRejection(windowIssues)};
   if (a.blocks.every((block,i)=>block.date===afterA[i].date)) return {ok:false,code:'SWAP_DATES_UNCHANGED'};
   if(checks){
    const conflicts=await findSwapConflicts(store,[[a,afterA],[b,afterB]]);
    if(conflicts.length)return {...preview,ok:operation==='diagnosePair'||operation==='preview',
     eligible:false,code:'SWAP_SLOT_CONFLICT',reason:'The proposed times overlap with existing bookings.',conflicts};
   }
   if(checks){
    const issues=(await Promise.all([[a,afterA],[b,afterB]].map(async ([audit,times])=>{
     try{
      const target=await checks.validate(actor,audit,times);
      await checks.available(actor,target);
      return null;
     }catch(error){
      if(!/^(SWAP|ADD_ON)_[A-Z_]+$/.test(error.message)||error.writeOutcome==='UNKNOWN')throw error;
      return {auditId:audit.auditId,code:error.message,dates:[...new Set(times.map(block=>block.date))]};
     }
    }))).filter(Boolean);
    if(issues.length)return {...preview,ok:operation==='diagnosePair'||operation==='preview',
     eligible:false,code:issues[0].code,issues};
   }
   if (operation==='diagnosePair') return {ok:true,eligible:true,audits:{state:'PRESENT'},availability:{state:'PRESENT'},index:{state:'VALID',auditIds:pair.map(({auditId})=>({auditId,present:true}))}};
   if (operation==='preview') return preview;
   if (operation!=='propose') return {ok:false,code:'SWAP_OPERATION_INVALID'};
   const proposal={operationId:data.operationId,auditA:a.auditId,auditB:b.auditId,
    managerUid:uid,status:'AWAITING_ACKNOWLEDGEMENT',createdAt:new Date().toISOString(),
    originalRevisions:{[a.auditId]:a.revision,[b.auditId]:b.revision},blocksA:afterA,blocksB:afterB,
    internalReason:data.internalReason,ecasComment:data.ecasComment,
    requiredAuditorUids:[...new Set([a.auditorId,b.auditorId])],acknowledgedAuditorUids:[]};
   return {ok:true,...(await store.createPlanningSwap(proposal)),requiresAcknowledgement:true};
  } catch(error) {
   if (error.writeOutcome==='UNKNOWN'||!/^(SWAP|ADD_ON)_[A-Z_]+$/.test(error.message)) throw error;
   if(error.windowIssues)return {ok:false,...swapWindowRejection(error.windowIssues)};
   return {ok:false,code:error.message};
  }
 };
}
