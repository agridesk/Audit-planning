import {createHash} from 'node:crypto';
import {prepareGroupedVisitSources20} from './planning-grouped-visit-source-20.mjs';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {withAddOnVisitExceptions20} from './scope-dependency-policy-20.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=code=>Object.assign(Error(code),{writeOutcome:'NOT_COMMITTED'});
const key=value=>String(value??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');

export function splitCombinedVisitBlocks20(blocks,memberMinutes){
 const minute=value=>/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(value??'')?Number(value.slice(0,2))*60+Number(value.slice(3)):value==='24:00'?1440:NaN;
 const clock=value=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
 if(!Array.isArray(blocks)||!blocks.length||blocks.length>40||
    memberMinutes.some(value=>!Number.isSafeInteger(value)||value<=0||value%15!==0))throw fail('COMBINED_VISIT_HOURS_INVALID');
 const ordered=blocks.map(block=>({...block,begin:minute(block?.start),finish:minute(block?.end)}));
 if(ordered.some(block=>!/^\d{4}-\d{2}-\d{2}$/.test(block.date??'')||!(block.begin<block.finish)))
  throw fail('COMBINED_VISIT_BLOCK_INVALID');
 ordered.sort((a,b)=>a.date.localeCompare(b.date)||a.begin-b.begin);
 if(ordered.some((block,i)=>i>0&&ordered[i-1].date===block.date&&ordered[i-1].finish>block.begin))
  throw fail('COMBINED_VISIT_BLOCK_OVERLAP');
 if(ordered.reduce((total,block)=>total+block.finish-block.begin,0)!==memberMinutes.reduce((a,b)=>a+b,0))
  throw fail('COMBINED_VISIT_HOURS_MUST_MATCH');
 let cursor=0;
 return memberMinutes.map(remaining=>{
  const allocated=[];
  while(remaining>0){
   const {begin,finish,...block}=ordered[cursor];
   const minutes=Math.min(remaining,finish-begin);
   allocated.push({...block,start:clock(begin),end:clock(begin+minutes),hours:minutes/60});
   remaining-=minutes;
   if(begin+minutes===finish)cursor++;
   else ordered[cursor].begin+=minutes;
  }
  return allocated;
 });
}

export function createCombinedVisitSave20({store,gate,readSource,readRoster,validateVisit,availabilityService,hardGate}){
 return async function saveCombinedVisit({actor,body}){
  const actorId=actor?.auditorId,auditId=String(body?.auditId??'').trim(),members=body?.visitMembers;
  if(actor?.role!=='manager'||!actorId||!auditId||!Array.isArray(members)||members.length<2||members.length>10||
     members[0]?.auditId!==auditId||members.some(member=>!member?.auditId||!member.sourceRevision)||
     new Set(members.map(member=>member.auditId)).size!==members.length||!Array.isArray(body.visitAuditIds)||
     body.visitAuditIds.length!==members.length||body.visitAuditIds.some((id,i)=>id!==members[i].auditId))
   throw fail('COMBINED_VISIT_INPUT_INVALID');
  const operationId=hash(['BOOK_COMBINED_VISIT',actorId,body]);
  const result={success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED',auditId,operationId,newStatus:'Approved',reloadGrid:true};
  const prior=await store.readOutbox(operationId);
  if(prior?.action==='BOOK_COMBINED_VISIT'&&prior.actorId===actorId&&prior.publication==='FIRESTORE_ONLY'&&prior.state==='PROJECTED')
   return {...result,replayed:true};
  const lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_COMBINED_VISIT'});
  const leaseActor={role:'manager',id:actorId};
  let lease,auditor,attempted=false,committed=false;
  try{
   const roster=await readRoster();
   auditor=roster.find(record=>record.role==='auditor'&&record.active!==false&&record.email===String(body.auditorEmail??'').trim().toLowerCase());
   if(!auditor?.auditorId||body.auditorUid&&body.auditorUid!==auditor.auditorId)throw fail('COMBINED_VISIT_AUDITOR_REQUIRED');
   const inputs=await Promise.all(members.map(async member=>{
    const [audit,source]=await Promise.all([store.readAudit(member.auditId),readSource({auditId:member.auditId})]);
    if(!audit||audit.removed||audit.blocks?.length||audit.claimIds?.length||audit.snapshot?.status!=='Pending Planning'||
       audit.snapshot.sourceRevision!==member.sourceRevision)throw fail('COMBINED_VISIT_SOURCE_CHANGED');
    const [header,...obligations]=source.obligations;
    const index=header.indexOf('ScopeCode'),idIndex=header.indexOf('Obligation_ID');
    if(index<0||idIndex<0||!obligations.length||obligations.some(row=>!row[index]||!row[idIndex]))throw fail('COMBINED_VISIT_SCOPES_REQUIRED');
    return {audit,source,obligationIds:obligations.map(row=>row[idIndex]),scopes:[...new Set(obligations.map(row=>row[index]))]};
   }));
   const companyUid=inputs[0].source.modelCPlan.companyUid;
   if(!companyUid||inputs.some(input=>input.source.modelCPlan.companyUid!==companyUid))throw fail('COMBINED_VISIT_COMPANY_MISMATCH');
   const portions=splitCombinedVisitBlocks20(body.blocks,inputs.map(input=>Math.round(input.source.modelCPlan.formalHours*60)));
   const visitScopeCodes=[...new Set(inputs.flatMap(input=>input.scopes))];
   const entities=[],nativeEvents=[];
   for(const [index,{audit,source,obligationIds}] of inputs.entries()){
    const together=obligationIds.length>1;
    const allocations=together?splitCombinedVisitBlocks20(portions[index],obligationIds.map(id=>Math.round(source.formalHoursByObligation[id]*60))):null;
    const blocks=allocations?allocations.flat():portions[index];
    const scopeAllocations=allocations?.flatMap((parts,i)=>parts.map(block=>({blockId:[block.date,block.start,block.end].join('|'),
     obligationId:obligationIds[i],minutes:Math.round(block.hours*60)})));
    const preview=await validateVisit({actor,groupedNativeSource:{...source,combinedVisitBlocks:body.blocks,
     validateAddOnVisit:source.validateAddOnVisit?input=>source.validateAddOnVisit({...input,visitScopeCodes}):null},body:{
      auditId:audit.auditId,authorityPreflight:true,composition:together?'TOGETHER':'SINGLE',
      auditorUid:auditor.auditorId,auditorEmail:auditor.email,auditorName:auditor.displayName,
      blocks,scopeAllocations,executionExceptionApproved:body.executionExceptionApproved===true}});
    const snapshot=preview?.canonicalSnapshot;
    if(preview?.success!==true||snapshot?.auditId!==audit.auditId||snapshot.status!=='Approved'||preview.expectedSourceRevision!==audit.snapshot.sourceRevision)
     throw fail('COMBINED_VISIT_PREFLIGHT_FAILED');
    const row=snapshot.row.slice(),column=snapshot.headers.findIndex(header=>key(header)==='PLANNINGJSON');
    if(column<0)throw fail('COMBINED_VISIT_ROW_SCHEMA');
    const planningJson=JSON.stringify({...JSON.parse(snapshot.planningJson),combinedVisitId:operationId});
    row[column]=planningJson;
    const {sourceRow,...canonical}=snapshot;
    entities.push({auditId:audit.auditId,expectedRevision:audit.revision,auditorId:auditor.auditorId,blocks:snapshot.blocks,
     modelCPlan:source.modelCPlan,nextSnapshot:{...canonical,row,planningJson,combinedVisitId:operationId,
      sourceRevision:directLifecycleRowRevision20(snapshot.headers,row)}});
    for(const entry of preview.notificationIntents||[]){
     const payload={...JSON.parse(entry[12]).payload,combinedVisitId:operationId};
     nativeEvents.push(entry[1]==='AUDIT_TRAIL'?{kind:'MODEL_C_AUDIT_TRAIL',payload}:
      {kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...payload,eventType:payload.eventType||entry[1],
       recipientEmail:entry[3],subject:entry[6],body:entry[7],dedupeKey:hash([operationId,entry[10]])}});
    }
   }
   lease=await availabilityService.acquirePlanningLease({actor:leaseActor,auditorId:auditor.auditorId,auditId,
    auditorEmail:auditor.email,plannedBlocks:body.blocks});
   hardGate({document:lease.document,blocks:body.blocks});
   attempted=true;
   const receipt=await store.commitMulti({operationId,actorId,action:'BOOK_COMBINED_VISIT',entities,
    projectionPlan:{auditId,combinedVisitId:operationId},nativeEvents});
   if(receipt.state!=='PROJECTED')throw Error('COMBINED_VISIT_RECEIPT_INVALID');
   committed=true;
   await availabilityService.releasePlanningLease({actor:leaseActor,auditorId:auditor.auditorId,token:lease.token});
   await gate.release({token:lock.token,verified:true,proof:'COMBINED_VISIT_COMMITTED'});
   return {...result,replayed:receipt.replayed===true};
  }catch(error){
   const safe=!attempted||committed||error.writeOutcome==='NOT_COMMITTED';
   if(lease&&!committed){
    const input={actor:leaseActor,auditorId:auditor.auditorId,token:lease.token};
    if(safe)await availabilityService.releasePlanningLease(input);
    else await availabilityService.markPlanningLeaseUncertain({...input,reason:'COMBINED_VISIT_WRITE_UNCERTAIN'});
   }
   if(safe){
    await gate.release({token:lock.token,verified:true,proof:committed?'COMBINED_VISIT_COMMITTED':'COMBINED_VISIT_NOT_COMMITTED'});
    if(!committed)error.writeOutcome='NOT_COMMITTED';
   }else await gate.uncertain({token:lock.token,reason:'COMBINED_VISIT_COMMIT_UNCERTAIN'});
   throw error;
  }
 };
}

export function createGroupedVisitSave20({store,gate,readSource,readDependencies,readRoster,validateVisit,availabilityService,hardGate,allowMultipleVisits=false}){
 return async function saveGroupedVisit({actor,body}){
  const auditId=String(body?.auditId??'').trim(),actorId=actor?.auditorId;
  if(actor?.role!=='manager'||!actorId||!auditId||!body.sourceRevision||
    !Array.isArray(body.visits)||!body.visits.length||body.visits.length>(allowMultipleVisits?14:1))
   throw fail('GROUPED_PLANNING_INPUT_INVALID');
  const operationId=hash(['GROUPED_VISIT',actorId,body]);
  const prior=await store.readOutbox(operationId);
  if(prior?.publication==='FIRESTORE_ONLY'&&prior.state==='PROJECTED')
   return {success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED',
    auditId,operationId,newStatus:'Approved',reloadGrid:true,replayed:true,successorAuditIds:prior.snapshot?.successorAuditIds??[]};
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
   const booked=body.visits.map(visit=>{
    if(!allowMultipleVisits)return visit;
    const matches=roster.filter(person=>person.role==='auditor'&&person.active!==false&&
     (visit?.auditorUid?person.auditorId===visit.auditorUid:person.email===visit?.auditorEmail));
    if(matches.length!==1)throw fail('GROUPED_PLANNING_AUDITOR_OR_SCHEDULE_REQUIRED');
    return {...visit,auditorUid:matches[0].auditorId,obligationIds:[visit.obligationId]};
   });
   if(booked.some(visit=>!Array.isArray(visit?.obligationIds)||!visit.obligationIds.length))
    throw fail('GROUPED_PLANNING_INPUT_INVALID');
   const selectedIds=booked.flatMap(visit=>visit.obligationIds);
   const selected=new Set(selectedIds);
   if(selected.size!==selectedIds.length)throw fail('GROUPED_PLANNING_INPUT_INVALID');
   const remainingObligationIds=Object.keys(source.modelCPlan.obligationRevisions).filter(id=>!selected.has(id));
   if(allowMultipleVisits&&remainingObligationIds.length)throw fail('GROUPED_PLANNING_OBLIGATIONS_INVALID');
   const requested=[...booked,...(remainingObligationIds.length?[{obligationIds:remainingObligationIds}]:[])];
   let visitDependencies=dependencies;
   if(source.validateAddOnVisit){
    const [headers,...obligations]=source.obligations;
    const idColumn=headers.indexOf('Obligation_ID'),scopeColumn=headers.indexOf('ScopeCode');
    for(const visit of booked){
     const scopes=obligations.filter(row=>visit.obligationIds.includes(row[idColumn])).map(row=>row[scopeColumn]);
     const blocks=visit.blocks;
     if(idColumn<0||scopeColumn<0||scopes.length!==visit.obligationIds.length||!Array.isArray(blocks)||!blocks.length)
      throw fail('GROUPED_PLANNING_OBLIGATIONS_INVALID');
     const exceptions=await source.validateAddOnVisit({companyUid:source.modelCPlan.companyUid,
      visitScopeCodes:[...new Set(scopes)],blocks:blocks.map(block=>({date:block.date,
       locationUid:block.execLoc||undefined}))});
     visitDependencies=withAddOnVisitExceptions20(visitDependencies,exceptions);
    }
   }
   const prepared=prepareGroupedVisitSources20({source,auditId,visits:requested,scopeDependencies:visitDependencies});
   const groups=prepared.slice(0,booked.length),remainder=prepared[booked.length];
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
