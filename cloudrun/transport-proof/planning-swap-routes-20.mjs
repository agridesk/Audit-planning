import {assertPlanningSwapDurationTolerance20,assertPlanningSwapWindow20} from './planning-native-swap-20.js';
import {createSwapPlanningSource20} from './swap-planning-source-20.mjs';

export function createPlanningSwapRoutes20(store, gate, validateAddOnVisit) {
 const source=createSwapPlanningSource20(store);
 async function commit(operationId, actorId) {
  const prior=await store.readPlanningSwap(operationId);
  if (!prior||prior.managerUid!==actorId) throw Error('SWAP_MANAGER_REQUIRED');
  if (prior.status==='APPLIED') return {entities:prior.entities,replayed:true};
  if (!gate) throw Error('SWAP_PLANNING_GATE_REQUIRED');
  const lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING_SWAP'});
  let result;
  try {
   result=await store.commitPlanningSwap({operationId,actorId,validateAddOnVisit});
  } catch(error) {
   if (error.writeOutcome==='NOT_COMMITTED')
    await gate.release({token:lock.token,verified:true,proof:'PLANNING_SWAP_NOT_COMMITTED'});
   else await gate.uncertain({token:lock.token,reason:'PLANNING_SWAP_COMMIT_UNCERTAIN'});
   throw error;
  }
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
   if (operation==='commit') return {ok:true,status:'APPLIED',...(await commit(data.operationId,uid))};
   if (operation==='withdraw'||operation==='respond') return {ok:true,...(await store.mutatePlanningSwap({operation,data,actor}))};
   const pair=await source.inspectPair(data.auditA,data.auditB);
   if (pair.some(item=>item.reason)) return {ok:operation==='diagnosePair',eligible:false,
    reason:pair.filter(item=>item.reason).map(item=>item.reason).join(' | '),audits:{state:'UNVERIFIED'},availability:{state:'UNVERIFIED'},index:{state:'UNVERIFIED'}};
   const [a,b]=pair.map(item=>item.audit);
   if (!await store.hasNativePlanWriterFence(a.auditId)||!await store.hasNativePlanWriterFence(b.auditId))
    return {ok:operation==='diagnosePair',eligible:false,code:'SWAP_CANONICAL_FENCE_REQUIRED',reason:'Legacy planning writers are not yet verified as blocked for both audits.'};
   if (a.blocks.length!==b.blocks.length) return {ok:false,code:'SWAP_BLOCK_COUNTS_DIFFER'};
   assertPlanningSwapDurationTolerance20(a.blocks,b.blocks);
   const move=(own,other)=>own.map((block,i)=>({date:other[i].date,start:block.start,end:block.end}));
   const afterA=move(a.blocks,b.blocks),afterB=move(b.blocks,a.blocks);
   assertPlanningSwapWindow20(a,afterA);
   assertPlanningSwapWindow20(b,afterB);
   if (a.blocks.every((block,i)=>block.date===afterA[i].date)) return {ok:false,code:'SWAP_DATES_UNCHANGED'};
   if (operation==='diagnosePair') return {ok:true,audits:{state:'PRESENT'},availability:{state:'PRESENT'},index:{state:'VALID',auditIds:pair.map(({auditId})=>({auditId,present:true}))}};
   const preview={ok:true,eligible:true,dateChanged:true,requiresAcknowledgement:true,
    beforeA:{auditId:a.auditId,blocks:a.blocks},beforeB:{auditId:b.auditId,blocks:b.blocks},afterA,afterB};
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
   return {ok:false,code:error.message};
  }
 };
}
