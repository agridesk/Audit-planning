import {planScopeExtension20} from './model-c-scope-extension-plan-20.mjs';
import {requiredTogetherScopePairs20} from './scope-dependency-policy-20.mjs';

const active=item=>item.linkState==='ACTIVE'&&item.triggerSource!=='ECAS'&&item.expiryManaged!==false;
const resultFields=['effectiveExpiry','windowFrom','windowTo','extensionApplied'];

function extensionGroup(target,obligations,companyObligations,dependencies){
 const columns=dependencies?.[0]??[];
 const policyColumns=['Parent_ScopeCode','Child_ScopeCode'].map(name=>columns.indexOf(name));
 const scopeCodes=[...new Set(companyObligations.filter(active).map(item=>item.scopeCode)
  .concat((dependencies??[]).slice(1).flatMap(row=>policyColumns.map(column=>row[column]))).filter(Boolean))];
 const pairs=requiredTogetherScopePairs20({dependencies,scopeCodes});
 const connected=new Set([target.scopeCode]);
 let before=0;
 while(before!==connected.size){
  before=connected.size;
  for(const pair of pairs){
   if(connected.has(pair.childScopeCode))connected.add(pair.parentScopeCode);
   if(connected.has(pair.parentScopeCode)&&companyObligations.some(item=>active(item)&&
      item.scopeCode===pair.childScopeCode&&!item.cycleKey))
    throw Error('EXT_ATOMIC_MODEL_C_GROUP_CYCLE_REQUIRED');
   if(connected.has(pair.parentScopeCode)&&companyObligations.some(item=>active(item)&&
      item.scopeCode===pair.childScopeCode&&item.cycleKey===target.cycleKey))connected.add(pair.childScopeCode);
  }
 }
 if(connected.size===1)return {members:[target],pairs:[]};
 if(!target.cycleKey)throw Error('EXT_ATOMIC_MODEL_C_GROUP_CYCLE_REQUIRED');
 const members=companyObligations.filter(item=>active(item)&&connected.has(item.scopeCode)&&item.cycleKey===target.cycleKey);
 if(members.length!==connected.size||new Set(members.map(item=>item.scopeCode)).size!==connected.size||
    members.some(item=>item.auditId!==target.auditId||!obligations.some(owned=>owned.obligationId===item.obligationId&&owned.revision===item.revision)))
  throw Error('EXT_ATOMIC_MODEL_C_GROUP_LINEAGE_CONFLICT');
 const shared=pairs.filter(pair=>pair.shareExpiry&&connected.has(pair.parentScopeCode)&&connected.has(pair.childScopeCode));
 return {members:members.map(item=>obligations.find(owned=>owned.obligationId===item.obligationId)),pairs:shared};
}

export async function buildModelCExtensionWriteSet20({
 readContext,readCompanyObligations,readDependencies,readOutbox,auditId,companyUid,obligationId,command,actorUid,operationId,projection,
 expectedRevision,extensionTransactionId
}) {
 const context=await readContext({auditId,companyUid});
 if(context.pilotOnly||context.auditId!==auditId||context.companyUid!==companyUid||
    context.obligations.some(item=>item.pendingProjectionId||!Number.isSafeInteger(item.revision)))
  throw Error('EXT_ATOMIC_MODEL_C_CONTEXT_UNVERIFIED');
 const target=context.obligations.find(item=>item.obligationId===obligationId);
 if(!target||!active(target))throw Error('EXT_ATOMIC_MODEL_C_TARGET_UNVERIFIED');
 if(expectedRevision!==undefined&&target.revision!==expectedRevision)
  throw Error('EXT_ATOMIC_MODEL_C_TARGET_REVISION_CONFLICT');
 const [companyObligations,dependencies]=await Promise.all([readCompanyObligations(companyUid),readDependencies()]);
 if(!companyObligations.some(item=>item.obligationId===obligationId&&item.auditId===auditId&&item.revision===target.revision))
  throw Error('EXT_ATOMIC_MODEL_C_GROUP_LINEAGE_CONFLICT');
 const {members,pairs}=extensionGroup(target,context.obligations,companyObligations,dependencies);
 const targets=members.map(member=>member.obligationId);
 let priorTransaction;
 if(command==='undo'){
  const priorId=target.lastPlanningOperationId;
  if(extensionTransactionId!==undefined&&extensionTransactionId!==priorId)
   throw Error('EXT_ATOMIC_MODEL_C_UNDO_TRANSACTION_CONFLICT');
  const prior=priorId&&await readOutbox(priorId);
  if(!priorId||members.some(member=>member.lastPlanningOperationId!==priorId)||
     prior?.action!=='EXT_APPLY'||prior.auditId!==auditId||prior.state!=='PROJECTED'||
     prior.modelCExtension?.companyUid!==companyUid||prior.modelCExtension.changes?.length!==members.length||
     targets.some(id=>!prior.modelCExtension.changes.some(change=>change.obligationId===id)))
   throw Error('EXT_ATOMIC_MODEL_C_UNDO_PROVENANCE_INVALID');
  priorTransaction={auditId,transactionId:prior.operationId,actorUid:prior.actorId,changes:prior.modelCExtension.changes};
 }
 const plan=planScopeExtension20({...context,auditId,command,targets,actorUid,transactionId:operationId,priorTransaction});
 const beforeByScope=new Map(members.map(member=>[member.scopeCode,member.effectiveExpiry]));
 const afterByScope=new Map(plan.changes.map(change=>[change.scopeCode,change.after.effectiveExpiry]));
 for(const pair of pairs){
  if(beforeByScope.get(pair.parentScopeCode)!==beforeByScope.get(pair.childScopeCode)||
     afterByScope.get(pair.parentScopeCode)!==afterByScope.get(pair.childScopeCode))
   throw Error('EXT_ATOMIC_MODEL_C_SHARED_EXPIRY_MISMATCH');
 }
 const afterById=new Map(plan.changes.map(change=>[change.obligationId,change.after]));
 const aggregateApplied=context.obligations.some(item=>active(item)&&
  (afterById.get(item.obligationId)?.extensionApplied??item.extensionApplied));
 const contextRevisions=Object.fromEntries(context.obligations.map(item=>[item.obligationId,item.revision]));
 const writeSet={companyUid,contextRevisions,changes:plan.changes.map(change=>({...change,expectedRevision:contextRevisions[change.obligationId]}))};
 if(projection===undefined)return {writeSet,aggregate:plan.aggregate,aggregateApplied};
 const projected=projection.canonicalSnapshot.scopeExtension?.obligationChanges,patch=projection.patch;
 if(projected?.length!==plan.changes.length||new Set(projected.map(item=>item.obligationId)).size!==projected.length||
    projected.some(item=>!afterById.has(item.obligationId)||
     resultFields.some(field=>item.expected?.[field]!==afterById.get(item.obligationId)[field]))||
    patch?.expiryZ!==plan.aggregate.earliestExpiry||patch?.extensionApplied!==aggregateApplied||
    patch?.planningWindowFrom!==(plan.aggregate.jointWindow?.from??'')||
    patch?.planningWindowTo!==(plan.aggregate.jointWindow?.to??'')||
    patch?.requiresSeparatePlanning!==plan.aggregate.requiresSeparatePlanning)
  throw Error('EXT_ATOMIC_MODEL_C_PROJECTION_MISMATCH');
 return writeSet;
}
