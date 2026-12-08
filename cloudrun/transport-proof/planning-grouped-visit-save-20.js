import {createHash} from 'node:crypto';
import {prepareGroupedVisitSources20} from './planning-grouped-visit-source-20.mjs';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {withAddOnVisitExceptions20} from './scope-dependency-policy-20.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=code=>Object.assign(Error(code),{writeOutcome:'NOT_COMMITTED'});
const key=value=>String(value??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');

export function createGroupedVisitSave20({store,gate,readSource,readDependencies,readRoster,validateVisit,availabilityService,hardGate}){
 return async function saveGroupedVisit({actor,body}){
  const auditId=String(body?.auditId??'').trim(),actorId=actor?.auditorId;
  if(actor?.role!=='manager'||!actorId||!auditId||!body.sourceRevision||
    !Array.isArray(body.visits)||body.visits.length!==1||body.visits.length>14)
   throw fail('GROUPED_PLANNING_INPUT_INVALID');
  const operationId=hash(['GROUPED_VISIT',actorId,body]);
  const prior=await store.readOutbox(operationId);
  if(prior?.publication==='FIRESTORE_ONLY'&&prior.state==='PROJECTED')
   return {success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED',
    auditId,operationId,newStatus:'Approved',reloadGrid:true,replayed:true};
  const lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_GROUPED_VISIT'});
  const leases=[],leaseActor={role:'manager',id:actorId};
  let attempted=false,committed=false;
  try{
   const [audit,source,dependencies,roster]=await Promise.all([
    store.readAudit(auditId),readSource({auditId}),readDependencies(),readRoster()
   ]);
   if(!audit||audit.removed||audit.pendingOperationId||audit.snapshot?.status!=='Pending Planning'||
     audit.snapshot.sourceRevision!==body.sourceRevision||!await store.hasNativePlanWriterFence(auditId))
    throw fail('GROUPED_PLANNING_SOURCE_REVISION_CONFLICT');
   const selectedIds=body.visits[0]?.obligationIds;
   if(!Array.isArray(selectedIds)||!selectedIds.length)throw fail('GROUPED_PLANNING_INPUT_INVALID');
   const selected=new Set(selectedIds);
   const remainingObligationIds=Object.keys(source.modelCPlan.obligationRevisions).filter(id=>!selected.has(id));
   const requested=[...body.visits,...(remainingObligationIds.length?[{obligationIds:remainingObligationIds}]:[])];
   let visitDependencies=dependencies;
   if(source.validateAddOnVisit){
    const [headers,...obligations]=source.obligations;
    const idColumn=headers.indexOf('Obligation_ID'),scopeColumn=headers.indexOf('ScopeCode');
    const scopes=obligations.filter(row=>selected.has(row[idColumn])).map(row=>row[scopeColumn]);
    const blocks=body.visits[0].blocks;
    if(idColumn<0||scopeColumn<0||scopes.length!==selected.size||!Array.isArray(blocks)||!blocks.length)
     throw fail('GROUPED_PLANNING_OBLIGATIONS_INVALID');
    const exceptions=await source.validateAddOnVisit({companyUid:source.modelCPlan.companyUid,
     visitScopeCodes:[...new Set(scopes)],blocks:blocks.map(block=>({date:block.date,
      locationUid:block.execLoc||undefined}))});
    visitDependencies=withAddOnVisitExceptions20(dependencies,exceptions);
   }
   const [group,remainder]=prepareGroupedVisitSources20({source,auditId,visits:requested,scopeDependencies:visitDependencies});
   const groups=[group];
   const nativeEvents=[],destinations=[],fallbackWindowObligationIds=[];
   for(const group of groups){
    const {visit,source:groupSource}=group;
    fallbackWindowObligationIds.push(...group.fallbackWindowObligationIds);
    const auditor=roster.find(person=>person.role==='auditor'&&person.active!==false&&person.auditorId===visit.auditorUid);
    if(!auditor||!auditor.email||!Array.isArray(visit.blocks)||!visit.blocks.length)
     throw fail('GROUPED_PLANNING_AUDITOR_OR_SCHEDULE_REQUIRED');
    const together=visit.obligationIds.length>1;
    const preview=await validateVisit({actor,groupedNativeSource:groupSource,body:{
     authorityPreflight:true,auditId,composition:together?'TOGETHER':'SINGLE',
     auditorUid:auditor.auditorId,auditorEmail:auditor.email,auditorName:auditor.displayName,
     blocks:visit.blocks,scopeAllocations:visit.scopeAllocations,
     executionExceptionApproved:visit.executionExceptionApproved===true
    }});
    const snapshot=preview?.canonicalSnapshot;
    if(preview?.success!==true||snapshot?.auditId!==auditId||snapshot.status!=='Approved')
     throw fail('GROUPED_PLANNING_VISIT_PREFLIGHT_FAILED');
    const visitId='VIS-GROUP-'+hash([auditId,operationId,[...visit.obligationIds].sort()]).slice(0,32);
    const {sourceRow,headers,blocks}=snapshot,row=[...snapshot.row];
    const column=name=>headers.findIndex(header=>key(header)===key(name));
    if(column('Audit ID')<0||column('Planning JSON')<0)throw fail('GROUPED_PLANNING_ROW_SCHEMA');
    row[column('Audit ID')]=visitId;
    const planning=JSON.parse(snapshot.planningJson);
    const planningJson=JSON.stringify({...planning,sourceAuditId:auditId,obligationIds:visit.obligationIds});
    row[column('Planning JSON')]=planningJson;
    const {sourceRow:ignored,...canonical}=snapshot;
    destinations.push({auditId:visitId,auditorId:auditor.auditorId,expectedRevision:null,blocks,
     nextSnapshot:{...canonical,auditId:visitId,companyUid:source.modelCPlan.companyUid,sourceAuditId:auditId,row,
      planningJson,sourceRevision:directLifecycleRowRevision20(headers,row),
      formalMinutes:Math.round(groupSource.modelCPlan.formalHours*60),
      obligationIds:visit.obligationIds,allocations:preview.scopeAllocation?.allocations}});
    for(const entry of preview.notificationIntents||[]){
     const payload=JSON.parse(entry[12]).payload;
     if(!payload||payload.auditId!==auditId)throw fail('GROUPED_PLANNING_NOTIFICATION_INVALID');
     const event={...payload,sourceAuditId:auditId,auditId:visitId,planningJson};
     nativeEvents.push(entry[1]==='AUDIT_TRAIL'?{kind:'MODEL_C_AUDIT_TRAIL',payload:event}:
      {kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...event,eventType:event.eventType||entry[1],recipientEmail:entry[3],
       subject:String(entry[6]).replaceAll(auditId,visitId),body:String(entry[7]).replaceAll(auditId,visitId),
       dedupeKey:hash([operationId,visitId,entry[10]])}});
    }
   }
   const byAuditor=new Map();
   for(const visit of destinations){
    const planned=byAuditor.get(visit.auditorId)||[];
    planned.push(...visit.blocks);
    byAuditor.set(visit.auditorId,planned);
   }
   for(const auditorId of [...byAuditor.keys()].sort()){
    const plannedBlocks=byAuditor.get(auditorId);
    const auditorEmail=roster.find(person=>person.auditorId===auditorId).email;
    const lease=await availabilityService.acquirePlanningLease({actor:leaseActor,auditorId,auditId,auditorEmail,plannedBlocks});
    leases.push({auditorId,token:lease.token});
    hardGate({document:lease.document,blocks:plannedBlocks});
   }
   const successorAuditIds=[...(audit.snapshot.successorAuditIds||[]),...destinations.map(visit=>visit.auditId)];
   let nextSource={...audit.snapshot,identityRetired:true,retirementReason:'VISIT_COMPOSITION_SPLIT',successorAuditIds};
   if(remainder){
    const [headers,...rows]=remainder.source.planning;
    const column=name=>headers.findIndex(header=>key(header)===key(name));
    const row=rows.find(values=>values[column('Audit ID')]===auditId)?.slice();
    const planningColumn=column('Planning JSON'),scopeColumn=column('Scopes');
    if(!row||planningColumn<0)throw fail('GROUPED_PLANNING_REMAINDER_INVALID');
    if(scopeColumn>=0)row[scopeColumn]=remainder.scopeCodes.join(', ');
    const planningJson=JSON.stringify({composition:'SEPARATELY',partialScopePlanning:true,sourceAuditId:auditId,
     remainingObligationIds,successorAuditIds});
    row[planningColumn]=planningJson;
    nextSource={...audit.snapshot,headers,row,planningJson,identityRetired:false,partialScopePlanning:true,
     remainingObligationIds,successorAuditIds,sourceRevision:directLifecycleRowRevision20(headers,row)};
   }
   const entities=[{auditId,expectedRevision:audit.revision,remove:!remainder,blocks:[],nextSnapshot:nextSource},...destinations];
   attempted=true;
   const receipt=await store.commitMulti({operationId,actorId,action:'VISIT_COMPOSITION_SEPARATELY',
    entities,projectionPlan:{auditId,successorAuditIds,availabilityLeaseAuditors:[...byAuditor.keys()]},nativeEvents,
    modelCComposition:{sourceAuditId:auditId,remainingObligationIds,scopeDependencies:visitDependencies,fallbackWindowObligationIds,
     visits:destinations.map(visit=>({auditId:visit.auditId,companyUid:source.modelCPlan.companyUid,
      obligationIds:visit.nextSnapshot.obligationIds}))}});
   if(receipt.state!=='PROJECTED')throw Error('GROUPED_PLANNING_RECEIPT_INVALID');
   committed=true;
   while(leases.length){
    await availabilityService.releasePlanningLease({actor:leaseActor,...leases[0]});
    leases.shift();
   }
   await gate.release({token:lock.token,verified:true,proof:'GROUPED_PLANNING_COMMITTED'});
   return {success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED',
    auditId,operationId,newStatus:'Approved',reloadGrid:true,successorAuditIds};
  }catch(error){
   const safeRelease=!attempted||committed||error.writeOutcome==='NOT_COMMITTED';
   let cleanupFailed=false;
   for(const lease of leases){
    try{
     if(safeRelease)await availabilityService.releasePlanningLease({actor:leaseActor,...lease});
     else await availabilityService.markPlanningLeaseUncertain({actor:leaseActor,...lease,reason:'GROUPED_PLANNING_WRITE_UNCERTAIN'});
    }catch{cleanupFailed=true;}
   }
   if(safeRelease&&!cleanupFailed){
    await gate.release({token:lock.token,verified:true,proof:committed?'GROUPED_PLANNING_COMMITTED':'GROUPED_PLANNING_NOT_COMMITTED'});
    if(!committed)error.writeOutcome='NOT_COMMITTED';
   }else{
    await gate.uncertain({token:lock.token,reason:'GROUPED_PLANNING_COMMIT_UNCERTAIN'});
   }
   throw error;
  }
 };
}
