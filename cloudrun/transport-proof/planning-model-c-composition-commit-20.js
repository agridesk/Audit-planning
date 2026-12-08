import {assertScopeGroupPartition20} from './scope-dependency-policy-20.mjs';
import {validateScopeVisitAllocation20} from './model-c-scope-allocation-20.mjs';

const clean=value=>String(value??'').trim();
const fail=code=>Object.assign(Error('COMPOSITION_MODEL_C_'+code),{writeOutcome:'NOT_COMMITTED'});
const unique=values=>new Set(values).size===values.length;

export async function writeModelCComposition20(tx,{action,entities,operationId,composition}){
 const {sourceAuditId,visits,remainingObligationIds,scopeDependencies,fallbackWindowObligationIds=[]}=composition??{};
 if(action!=='VISIT_COMPOSITION_SEPARATELY'||!sourceAuditId||!Array.isArray(visits)||!visits.length||
    !Array.isArray(remainingObligationIds)||entities.length!==visits.length+1)
  throw fail('PLAN_INVALID');
 const sourceEntity=entities.find(entity=>entity.auditId===sourceAuditId);
 const source=(await tx.get('audit',sourceAuditId))?.value;
 const headers=source?.snapshot?.headers;
 const companyColumn=headers?.indexOf('Company_UID')??-1;
 const companyUid=companyColumn<0?'':clean(source.snapshot.row?.[companyColumn]);
 const context=(await tx.get('modelCAuditContext',sourceAuditId))?.value;
 if(!companyUid||headers.lastIndexOf('Company_UID')!==companyColumn||!sourceEntity||
    !context||context.auditId!==sourceAuditId||context.companyUid!==companyUid||
    context.lifecycleStatus!=='PENDING_PLANNING'||context.writerFenceVerified!==true||
    typeof context.writerFreezeEvidenceRef!=='string'||!context.writerFreezeEvidenceRef||
    context.writerFreezeEvidenceRef.endsWith('__PILOT_ONLY')||
    !Array.isArray(context.obligationIds)||context.obligationIds.length>100||
    sourceEntity.remove!==(remainingObligationIds.length===0))
  throw fail('SOURCE_CONTEXT_UNVERIFIED');
 const grouped=scopeDependencies!==undefined;
 const destinations=visits.map(visit=>({...visit,ids:grouped?visit.obligationIds:[visit.obligationId]}));
 if(destinations.some(visit=>!Array.isArray(visit.ids)||!visit.ids.length))
  throw fail('PLAN_INVALID');
 const moved=destinations.flatMap(visit=>visit.ids);
 const expected=[...remainingObligationIds,...moved];
 if(!unique(expected)||expected.some(id=>!clean(id))||!unique(visits.map(visit=>visit.auditId))||
    expected.length!==context.obligationIds.length||
    !unique(context.obligationIds)||!context.obligationIds.every(id=>expected.includes(id)))
  throw fail('MEMBERSHIP_MISMATCH');
 const states=new Map();
 for(const id of expected){
  const obligation=(await tx.get('modelCObligation',id))?.value;
  if(!obligation||obligation.obligationId!==id||obligation.auditId!==sourceAuditId||
     obligation.companyUid!==companyUid||obligation.linkState!=='ACTIVE'||
     !['OPEN','LINKED_TO_VISIT'].includes(obligation.obligationState)||
     obligation.pendingProjectionId||!Number.isSafeInteger(obligation.revision)||
     !Number.isFinite(obligation.formalHours)||obligation.formalHours<=0)
   throw fail('OBLIGATION_CONFLICT');
  states.set(id,obligation);
 }
 if(grouped){
  const codes=ids=>ids.map(id=>states.get(id).scopeCode);
  assertScopeGroupPartition20({dependencies:scopeDependencies,scopeCodes:codes(expected),
   visits:[...destinations.map(visit=>codes(visit.ids)),...(remainingObligationIds.length?[codes(remainingObligationIds)]:[])]});
 }
 const updates=[];
 for(const visit of destinations){
  const entity=entities.find(item=>item.auditId===visit.auditId);
  const obligations=visit.ids.map(id=>states.get(id));
  const snapshot=entity?.nextSnapshot;
  const at=name=>snapshot?.row?.[snapshot?.headers?.indexOf(name)??-1];
  const formalMinutes=obligations.reduce((sum,obligation)=>sum+Math.round(obligation.formalHours*60),0);
  if(!entity||entity.auditId===sourceAuditId||entity.expectedRevision!==null||entity.remove||
     snapshot?.status!=='Approved'||visit.companyUid!==companyUid||snapshot.formalMinutes!==formalMinutes||
     (!grouped&&snapshot.windowSource==='OBLIGATION_CANONICAL'&&
      (at('Planning window from')!==obligations[0].windowFrom||at('Planning window to')!==obligations[0].windowTo))||
     await tx.get('modelCAuditContext',visit.auditId))
   throw fail('DESTINATION_CONTEXT_CONFLICT');
  if(grouped){
   const parentAt=name=>source.snapshot.row[headers.indexOf(name)];
   const windows=obligations.map(obligation=>{
    const fallback=fallbackWindowObligationIds.includes(obligation.obligationId);
    return {from:obligation.windowFrom||(fallback?parentAt('Planning window from'):''),
     to:obligation.windowTo||(fallback?parentAt('Planning window to'):'')};
   });
   const from=windows.map(window=>window.from).sort().at(-1);
   const to=windows.map(window=>window.to).sort()[0];
   const iso=/^\d{4}-\d{2}-\d{2}$/;
   if(windows.some(window=>!iso.test(window.from)||!iso.test(window.to))||
      from>to||at('Planning window from')!==from||at('Planning window to')!==to||
      !entity.blocks?.length||entity.blocks.some(block=>block.date<from||block.date>to))
    throw fail('GROUP_WINDOW_MISMATCH');
   if(obligations.length>1){
    const allocation=validateScopeVisitAllocation20({auditId:sourceAuditId,composition:'TOGETHER',
     obligations:obligations.map(obligation=>({...obligation,requiredMinutes:Math.round(obligation.formalHours*60)})),
     blocks:entity.blocks.map(block=>({...block,blockId:[block.date,block.start,block.end].join('|')})),
     allocations:snapshot.allocations});
    if(allocation.scopes.some(scope=>scope.plannedMinutes!==scope.requiredMinutes)||
       allocation.blocks.some(block=>block.unallocatedMinutes!==0))
     throw fail('GROUP_ALLOCATION_MISMATCH');
   }else{
    const minutes=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
    if(entity.blocks.reduce((sum,block)=>sum+minutes(block.end)-minutes(block.start),0)!==formalMinutes)
     throw fail('GROUP_ALLOCATION_MISMATCH');
   }
  }
  updates.push({visit,obligations});
 }
 for(const {visit,obligations} of updates){
  for(const old of obligations)
   tx.set('modelCObligation',old.obligationId,{...old,auditId:visit.auditId,
    obligationState:'LINKED_TO_VISIT',revision:old.revision+1,lastPlanningOperationId:operationId});
  tx.set('modelCAuditContext',visit.auditId,{auditId:visit.auditId,companyUid,lifecycleStatus:'APPROVED',
   obligationIds:visit.ids,policyByScope:context.policyByScope??{},
   writerFenceVerified:true,writerFreezeEvidenceRef:context.writerFreezeEvidenceRef});
 }
 tx.set('modelCAuditContext',sourceAuditId,{...context,obligationIds:remainingObligationIds,
  lifecycleStatus:remainingObligationIds.length?'PENDING_PLANNING':'REPLACED_BY_SPLIT',
  lastPlanningOperationId:operationId});
}
