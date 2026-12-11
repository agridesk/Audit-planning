import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';

const minute=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
const duration=block=>minute(block.end)-minute(block.start);

export function assertPlanningSwapDurationTolerance20(first,second) {
 const total=blocks=>blocks.reduce((sum,block)=>sum+duration(block),0);
 const difference=Math.abs(total(first)-total(second));
 if(!Number.isFinite(difference)||difference>120)throw Error('SWAP_DURATION_DIFFERENCE_EXCEEDS_TWO_HOURS');
}

export function verifiedNativeEcasApprovalReceipt20(audit, source, batch) {
 const schedule = blocks => Array.isArray(blocks) && blocks.length
  ? JSON.stringify(blocks.map(({date,start,end})=>[date,start,end]).sort())
  : '';
 const index = source?.events?.findIndex(event=>event.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST'||
  event.payload?.ecasSwapBriefings?.some(briefing=>briefing.auditId===audit.auditId)) ?? -1;
 const payload=source?.events?.[index]?.payload;
 const briefing=payload?.ecasBriefing??payload?.ecasSwapBriefings?.find(item=>item.auditId===audit.auditId);
 const previous = schedule(audit.previousBlocks);
 if(!briefing || !previous || briefing.auditId!==audit.auditId || briefing.companyUid!==audit.companyUid ||
    briefing.auditorUid!==audit.auditorUid || schedule(briefing.blocks)!==previous ||
    source.suppressedEvents?.includes(index)) return null;
 if(source.state==='PROVIDER_ACCEPTED') return source.deliveryReceipts?.[index] || null;
 if(!batch || source.state!=='BUNDLED' || !source.batchOperationId ||
    source.batchOperationId!==batch.operationId || batch.state!=='PROVIDER_ACCEPTED') return null;
 const batchIndex = batch.events?.findIndex(event=>event.kind==='DEV_ECAS_APPROVAL_BATCH' &&
  event.payload?.sourceOperationIds?.includes(source.operationId)) ?? -1;
 return batch.deliveryReceipts?.[batchIndex] || null;
}

export async function prepareNativeEcasSwap20(event, {readEvent,readAudit}) {
 const {audits,comment}=event.payload;
 if(typeof comment!=='string'||!comment.trim())
  throw Object.assign(Error('ECAS_SWAP_EXTERNAL_REASON_REQUIRED'),{permanent:true});
 const evidence=await Promise.all(audits.map(async audit=>{
  const [current,source]=await Promise.all([readAudit(audit.auditId),
   audit.approvalOperationId ? readEvent(audit.approvalOperationId) : null]);
  if(current?.revision!==audit.revision || current.snapshot?.status!=='Accepted')
   return {blocked:true};
  const batch=source?.batchOperationId ? await readEvent(source.batchOperationId) : null;
  const receipt=verifiedNativeEcasApprovalReceipt20(audit,source,batch);
  if(!receipt)return {blocked:!['PENDING','DELIVERING'].includes((batch??source)?.state)};
  const briefing=source.events.find(item=>item.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST').payload.ecasBriefing;
  return {briefing,audit};
 }));
 if(evidence.some(item=>item.blocked))throw Object.assign(Error('ECAS_SWAP_PRIOR_DELIVERY_UNVERIFIED'),{permanent:true});
 if(evidence.some(item=>!item.briefing))return null;
 const times=blocks=>blocks.map(block=>block.date+' '+block.start+'–'+block.end).join(', ');
 const body=['De planning van deze twee audits is gewisseld.',...evidence.map(({briefing,audit})=>[
  briefing.company+' · MPS '+briefing.mpsNumber+' · '+briefing.auditorName,
  'Scopes: '+briefing.scopes.join(', '),'Voorheen: '+times(audit.previousBlocks),'Nieuw: '+times(audit.blocks)
 ].join('\n')),comment ? 'Reden voor de wijziging: '+comment : ''].filter(Boolean).join('\n\n');
 return {...event,payload:{...event.payload,subject:'Gewijzigde auditplanning Ecert',body}};
}

export function planningSwapColumn20(headers,names) {
 const matches=headers.map((header,i)=>names.includes(String(header).toLowerCase().replace(/[^a-z]/g,''))?i:-1).filter(i=>i>=0);
 if(matches.length!==1)throw Error('SWAP_PLANNING_ROW_SCHEMA');
 return matches[0];
}

export function planningSwapWindowIssues20(audit,blocks) {
 const {headers,row}=audit.snapshot;
 const read=name=>row[planningSwapColumn20(headers,[name])];
 const from=read('planningwindowfrom'),to=read('planningwindowto');
 const iso=/^\d{4}-\d{2}-\d{2}$/;
 const companyColumn=headers.findIndex(header=>String(header).trim().toLowerCase()==='company');
 const company=String(row[companyColumn]??'').trim()||audit.auditId;
 if(!iso.test(from)||!iso.test(to)||from>to)
  return [{company,reason:company+' has no valid planning window for the date exchange.'}];
 return [...new Set(blocks.map(block=>block.date))].sort().flatMap(date=>{
  if(date>=from&&date<=to)return [];
  const tooEarly=date<from;
  const boundary=tooEarly?from:to;
  const limit=tooEarly?'earliest':'latest';
  return [{company,date,boundary,limit,reason:company+' cannot move to '+date+
   '. The '+limit+' allowed date is '+boundary+'.'}];
 });
}

export function assertPlanningSwapWindow20(audit,blocks) {
 const issues=planningSwapWindowIssues20(audit,blocks);
 if(issues.length)throw Object.assign(Error('SWAP_OUTSIDE_PLANNING_WINDOW'),{windowIssues:issues});
}

export async function writePlanningSwap20(tx, {operationId, actorId, claimsFor, hasFence, now, validateAddOnVisit, readEcasBriefing}) {
 const proposal=(await tx.get('planningSwap',operationId))?.value;
 if(!proposal||proposal.managerUid!==actorId)throw Error('SWAP_MANAGER_REQUIRED');
 if(proposal.status==='APPLIED')return {replayed:true,entities:proposal.entities};
 if(proposal.status!=='CONFIRMED'||!Array.isArray(proposal.requiredAuditorUids)||
   !Array.isArray(proposal.acknowledgedAuditorUids)||
   proposal.requiredAuditorUids.some(uid=>!proposal.acknowledgedAuditorUids.includes(uid)))
  throw Error('SWAP_CONFIRMATION_REQUIRED');
 const ids=[proposal.auditA,proposal.auditB];
 if(!ids[0]||!ids[1]||ids[0]===ids[1])throw Error('SWAP_PAIR_INVALID');
 const changes=[];
 const ecasAudits=[];
 const oldClaims=new Map(),newClaims=new Map();
 for(const [index,id] of ids.entries()){
  const audit=(await tx.get('audit',id))?.value;
  const context=(await tx.get('modelCAuditContext',id))?.value;
  if(!audit||audit.removed||audit.pendingOperationId||audit.snapshot?.status!=='Accepted'||
    audit.revision!==proposal.originalRevisions?.[id]||!proposal.requiredAuditorUids.includes(audit.auditorId)||
    context?.lifecycleStatus!=='ACCEPTED'||!hasFence(id,context))throw Error('SWAP_CANONICAL_AUDIT_CHANGED');
  if(['AWAITING_ACCEPTANCE','ECAS_PENDING'].includes(audit.snapshot.readyAdjustment?.state))
   throw Error('SWAP_DATE_ADJUSTMENT_ALREADY_PENDING');
  const times=index===0?proposal.blocksA:proposal.blocksB;
  if(!Array.isArray(times)||!times.length||times.length!==audit.blocks?.length||
    [...times,...audit.blocks].some(block=>block.date<now.slice(0,10)))throw Error('SWAP_SCHEDULE_INVALID');
  const blocks=audit.blocks.map((block,i)=>({...block,date:times[i].date,start:times[i].start,end:times[i].end}));
  const current=claimsFor(audit.blocks,audit.auditorId),next=claimsFor(blocks,audit.auditorId);
  if(!current.length||current.length!==next.length||current.length!==audit.claimIds?.length||
    current.some(claim=>!audit.claimIds.includes(claim.claimId)))throw Error('SWAP_RESERVATIONS_CHANGED');
  if(blocks.some((block,i)=>duration(block)!==duration(audit.blocks[i])))throw Error('SWAP_DURATION_CHANGED');
  const {headers,row}=audit.snapshot;
  const column=names=>planningSwapColumn20(headers,names);
  assertPlanningSwapWindow20(audit,blocks);
  const visitScopeCodes=new Set();
  if(validateAddOnVisit||readEcasBriefing){
   if(!context.companyUid||!context.obligationIds?.length)throw Error('SWAP_SCOPE_CONTEXT_MISSING');
   for(const obligationId of context.obligationIds){
    const obligation=(await tx.get('modelCObligation',obligationId))?.value;
    if(obligation?.auditId!==id||obligation.companyUid!==context.companyUid||
       obligation.linkState!=='ACTIVE'||!obligation.scopeCode)throw Error('SWAP_SCOPE_CONTEXT_MISSING');
    visitScopeCodes.add(obligation.scopeCode);
   }
   await validateAddOnVisit?.({companyUid:context.companyUid,visitScopeCodes:[...visitScopeCodes],
    blocks:blocks.map(block=>({date:block.date,locationUid:block.execLoc||undefined}))});
  }
  const nextRow=[...row],jsonColumn=column(['planningjson','planning']);
  const planning=JSON.parse(row[jsonColumn]);
  nextRow[jsonColumn]=JSON.stringify(Array.isArray(planning)?blocks:{...planning,blocks});
  nextRow[column(['dateplanned'])]=blocks.map(block=>block.date).sort()[0];
  const internalReason=String(proposal.internalReason??'').trim();
  if(internalReason){
   const alertFields=new Map([['Manager comment (last)',internalReason],
    ['Last manager decision','SWAP'],['Last decision timestamp',now]]);
   headers.forEach((header,index)=>{
    if(alertFields.has(header))nextRow[index]=alertFields.get(header);
   });
  }
  const revision=audit.revision+1;
  const briefing=readEcasBriefing?await readEcasBriefing(audit,tx.get,Date.parse(now)).catch(error=>{
   if(error.message==='READJUST_ECAS_EVIDENCE_UNVERIFIED')throw Error('SWAP_PRIOR_ECAS_CONFIRMATION_UNVERIFIED');
   throw error;
  }):null;
  if(readEcasBriefing&&(!briefing||briefing.companyUid!==context.companyUid||
    JSON.stringify(briefing.blocks?.map(({date,start,end})=>[date,start,end]).sort())!==
    JSON.stringify(audit.blocks.map(({date,start,end})=>[date,start,end]).sort())))
   throw Error('SWAP_PRIOR_ECAS_CONFIRMATION_UNVERIFIED');
  ecasAudits.push({auditId:id,companyUid:context.companyUid,auditorUid:audit.auditorId,
   approvalOperationId:audit.ecasApprovalOperationId??audit.lastOperationId??null,
   previousRevision:audit.revision,revision,previousBlocks:audit.blocks,blocks,
   ...(briefing?{briefing:{...briefing,scopes:[...visitScopeCodes],blocks,previousBlocks:audit.blocks}}:{})});
  changes.push({auditId:id,value:{...audit,revision,blocks,claimIds:next.map(claim=>claim.claimId),
   snapshot:{...audit.snapshot,row:nextRow,sourceRevision:directLifecycleRowRevision20(headers,nextRow)},
   ...(briefing?{ecasApprovalOperationId:operationId}:{}),lastOperationId:operationId,updatedAt:now}});
  for(const claim of current)oldClaims.set(claim.claimId,id);
  for(const claim of next){
   if(newClaims.has(claim.claimId))throw Error('SWAP_SLOT_CONFLICT');
   newClaims.set(claim.claimId,{...claim,auditId:id,revision,operationId});
  }
 }
 assertPlanningSwapDurationTolerance20(ecasAudits[0].previousBlocks,ecasAudits[1].previousBlocks);
 const claimIds=[...new Set([...oldClaims.keys(),...newClaims.keys()])];
 for(let offset=0;offset<claimIds.length;offset+=25){
  await Promise.all(claimIds.slice(offset,offset+25).map(async id=>{
   const existing=(await tx.get('claim',id))?.value;
   if(oldClaims.has(id)?existing?.auditId!==oldClaims.get(id):Boolean(existing))throw Error('SWAP_SLOT_CONFLICT');
  }));
 }
 if(await tx.get('nativeModelCEvent',operationId))throw Error('SWAP_OPERATION_ID_CONFLICT');
 for(const id of oldClaims.keys())if(!newClaims.has(id))tx.remove('claim',id);
 for(const [id,claim] of newClaims)tx.set('claim',id,claim);
 for(const {auditId,value} of changes)tx.set('audit',auditId,value);
 const entities=changes.map(({auditId,value})=>({auditId,revision:value.revision}));
 const ecasNotificationIntent={operationId,eventType:'ECAS_AUDIT_CHANGED_DIGEST',
  status:'AWAITING_PRIOR_ECAS_RECEIPTS',createdAt:now,combined:true,lifecycleUnchanged:true,
  comment:String(proposal.ecasComment??'').trim(),audits:ecasAudits};
 tx.set('planningSwap',operationId,{...proposal,status:'APPLIED',appliedAt:now,entities,ecasNotificationIntent});
 const event=readEcasBriefing?{kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{
  operationId,eventType:'ECAS_AUDIT_CHANGED_DIGEST',ecasSwapBriefings:ecasAudits.map(audit=>({
   ...audit.briefing,revision:audit.revision
  })),externalReason:ecasNotificationIntent.comment
 }}:{kind:'DEV_ECAS_SWAP',payload:ecasNotificationIntent};
 tx.set('nativeModelCEvent',operationId,{operationId,action:'SWAP',
  state:'PENDING',createdAt:now,nextAttemptAt:Date.parse(now),nextEvent:0,attempts:0,providerHistoryTracked:true,
  events:[event]});
 return {entities,replayed:false};
}
