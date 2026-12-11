import {createHash} from 'node:crypto';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {managerApprovalBlocks20} from './manager-approve-recipient-20.mjs';

const clean=value=>String(value??'').trim();
const fail=code=>Object.assign(Error('LIFECYCLE_NATIVE_APPROVE_'+code),{writeOutcome:'NOT_COMMITTED'});
const identities=blocks=>blocks.map(({date,start,end})=>[date,start,end].join('|')).sort();

export function prepareNativeManagerApprove20({audit,actor,expectedSourceRevision,reason,now,action='APPROVE',confirmedOnBehalf=false}={}){
 const accepting=action==='ACCEPT',beforeStatus=accepting?'Approved':'Pending Approval';
 const onBehalf=accepting&&actor?.role==='manager';
 const snapshot=audit?.snapshot,headers=snapshot?.headers;
 if((!onBehalf&&actor?.role!==(accepting?'auditor':'manager'))||!clean(actor?.auditorId))throw fail('ROLE_REQUIRED');
 if(onBehalf&&confirmedOnBehalf!==true)throw fail('EXTERNAL_CONFIRMATION_REQUIRED');
 if(onBehalf&&snapshot?.transferFollowup)throw fail('TRANSFER_REQUIRES_AUDITOR_ACCEPTANCE');
 if(!audit?.auditId||audit.removed||audit.pendingOperationId||snapshot?.auditId!==audit.auditId||
    !Number.isSafeInteger(audit.revision)||!Array.isArray(headers)||!Array.isArray(snapshot.row))throw fail('AUDIT_INVALID');
 if(!expectedSourceRevision||snapshot.sourceRevision!==expectedSourceRevision)throw fail('SOURCE_REVISION_CONFLICT');
 if(snapshot.status!==beforeStatus)throw fail('STATUS_TRANSITION_BLOCKED');
 if(!Number.isFinite(Date.parse(now)))throw fail('TIMESTAMP_INVALID');
 const row=snapshot.row.slice();
 const column=(aliases,required=true)=>{
  const matches=headers.flatMap((header,index)=>aliases.includes(clean(header))?[index]:[]);
  if(matches.length>1||required&&matches.length!==1)throw fail('SCHEMA');
  return matches[0];
 };
 const read=(...names)=>clean(row[column(names)]);
 const set=(names,value)=>{
  const index=column(names,false);
  if(index!==undefined)row[index]=value;
 };
 const status=column(['Status']);
 if(clean(row[status])!==beforeStatus)throw fail('ROW_STATUS_CONFLICT');
 const auditorUid=read('Auditor_UID');
 if(!auditorUid||auditorUid!==audit.auditorId||accepting&&!onBehalf&&auditorUid!==actor.auditorId)throw fail('AUDITOR_UID_MISMATCH');
 const companyUid=read('Company_UID','Company UID','CompanyUid');
 if(!companyUid||read('Audit ID','Audit_ID','AuditId')!==audit.auditId)throw fail('AUDIT_IDENTITY_MISMATCH');
 const blocks=managerApprovalBlocks20(read('Planning JSON','PlanningJSON','Planning'));
 const plannedDate=read('Date - Planned','Date – Planned','Date planned','Date Planned').slice(0,10);
 if(!blocks.length||!Array.isArray(audit.blocks)||JSON.stringify(identities(blocks))!==JSON.stringify(identities(audit.blocks))||
    !blocks.some(block=>block.date===plannedDate))throw fail('SAVED_PLANNING_REQUIRED');
 row[status]='Accepted';
 set(['Status since'],now);
 if(onBehalf)set(['Last manager decision'],'ACCEPT_ON_BEHALF');
 else if(accepting)set(['Last auditor decision'],'ACCEPT');
 else{
  set(['Last manager decision'],'APPROVE');
  set(['Date - Approved','Date approved','Date Approved'],now.slice(0,10));
 }
 set(['Date accepted','Date - Accepted','Date Accepted'],now.slice(0,10));
 set(['Last decision timestamp'],now);
 set([accepting&&!onBehalf?'Auditor comment (last)':'Manager comment (last)'],clean(reason));
 const {projectionWrites,projectionPreconditions,appendIntents,projectionEnsureRows,...prior}=snapshot;
 return {
  auditorUid,companyUid,blocks:audit.blocks,
  nextSnapshot:{...prior,row,status:'Accepted',sourceRevision:directLifecycleRowRevision20(headers,row)},
  auditTrail:{auditId:audit.auditId,companyUid,actorId:actor.auditorId,auditorUid,action,
   beforeStatus,afterStatus:'Accepted',reason:clean(reason),timestamp:now,
   ...(onBehalf?{onBehalf:true,actorRole:'MANAGER',acceptedBy:'Manager on behalf',representedAuditorUid:auditorUid,confirmedAt:now}:{})}
 };
}

export async function writeNativeModelCApproval20(tx,{audit,nextSnapshot,modelCApproval,auditorId,actorId,action}){
 const {auditId}=audit;
 const {companyUid,expectedSourceRevision,reason,now,confirmedOnBehalf}=modelCApproval;
 const expected=prepareNativeManagerApprove20({audit,actor:{role:action==='ACCEPT'&&!confirmedOnBehalf?'auditor':'manager',auditorId:actorId},
  expectedSourceRevision,reason,now,action,confirmedOnBehalf});
 if(expected.auditorUid!==auditorId||expected.companyUid!==companyUid||
    nextSnapshot.status!=='Accepted'||nextSnapshot.sourceRevision!==expected.nextSnapshot.sourceRevision||
    JSON.stringify(nextSnapshot.row)!==JSON.stringify(expected.nextSnapshot.row))throw fail('TRANSACTION_EVIDENCE_CHANGED');
 const context=(await tx.get('modelCAuditContext',auditId))?.value;
 if(!context||context.auditId!==auditId||context.companyUid!==companyUid||context.lifecycleStatus!==(action==='ACCEPT'?'APPROVED':'PENDING_APPROVAL')||
    context.writerFenceVerified!==true||typeof context.writerFreezeEvidenceRef!=='string'||
    !context.writerFreezeEvidenceRef||context.writerFreezeEvidenceRef.endsWith('__PILOT_ONLY')||
    !Array.isArray(context.obligationIds)||!context.obligationIds.length||
    new Set(context.obligationIds).size!==context.obligationIds.length)throw fail('CONTEXT_UNVERIFIED');
 const scopeCodes=new Set();
 for(const id of context.obligationIds){
  const obligation=(await tx.get('modelCObligation',id))?.value;
  if(!obligation||obligation.auditId!==auditId||obligation.companyUid!==companyUid||
     obligation.obligationId!==id||obligation.linkState!=='ACTIVE'||obligation.pendingProjectionId)
   throw fail('OBLIGATION_LINK_CHANGED');
  if(clean(obligation.scopeCode))scopeCodes.add(clean(obligation.scopeCode));
 }
 tx.set('modelCAuditContext',auditId,{...context,lifecycleStatus:'ACCEPTED'});
 return [...scopeCodes].sort();
}

export function createNativeModelCApprove20({store,gate,readRoster,action='APPROVE',automaticTransferNotice=false}){
 const accepting=action==='ACCEPT';
 async function commit({actor,body,onCommitted}){
  const auditId=clean(body?.auditId),actorId=clean(actor?.auditorId);
  const expectedSourceRevision=clean(body?.options?.expectedRevision??body?.expectedRevision);
  const reason=clean(body?.options?.reason??body?.options?.comment);
  const onBehalf=accepting&&actor?.role==='manager',confirmedOnBehalf=onBehalf&&body?.options?.confirmedOnBehalf===true;
  if((!onBehalf&&actor?.role!==(accepting?'auditor':'manager'))||!auditId||!actorId||!expectedSourceRevision||reason.length>4000)throw fail('INPUT_INVALID');
  if(onBehalf&&!confirmedOnBehalf)throw fail('EXTERNAL_CONFIRMATION_REQUIRED');
  const operationId=createHash('sha256').update(JSON.stringify(['MODEL_C_'+action,auditId,actorId,expectedSourceRevision,reason])).digest('hex');
  const previous=await store.readOutbox(operationId);
  const result={success:true,action,auditId,operationId,newStatus:'Accepted',afterStatus:'ACCEPTED',
   afterStatusDisplay:'Accepted',authority:'FIRESTORE',projection:'PROJECTED'};
  if(previous){
   if(previous.auditId!==auditId||previous.action!==action||previous.actorId!==actorId||
      previous.publication!=='FIRESTORE_ONLY'||previous.state!=='PROJECTED')throw fail('REPLAY_CONFLICT');
   return {...result,replayed:true};
  }
  let lock,attempted=false,committed=false;
  try{
   lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_MODEL_C_NATIVE_APPROVE'});
   const [audit,roster]=await Promise.all([store.readAudit(auditId),readRoster()]);
   const now=new Date().toISOString();
   const change=prepareNativeManagerApprove20({audit,actor,expectedSourceRevision,reason,now,action,confirmedOnBehalf});
   const auditor=roster.find(record=>record.auditorId===change.auditorUid&&record.role==='auditor');
   const manager=roster.find(record=>record.role==='manager'&&(accepting&&!onBehalf||record.auditorId===actorId));
   if(!auditor?.email||(!accepting||onBehalf)&&!manager?.email)throw fail('NOTIFICATION_UID_UNRESOLVED');
   const companyIndex=change.nextSnapshot.headers.indexOf('Company');
   const company=clean(change.nextSnapshot.row[companyIndex])||change.companyUid;
   const bodyText=[accepting?'Audit accepted':'Audit approved','Company: '+company,'Audit ID: '+auditId,
    'Auditor: '+(auditor.displayName||change.auditorUid),
    ...change.blocks.map(block=>`${block.date} ${block.start}–${block.end}`)].join('\n');
   const notice=(eventType,recipientEmail,subject,deliveryProfile)=>({
    kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{...change.auditTrail,operationId,eventType,recipientEmail,
     subject:subject+' – '+company+' – '+auditId,body:bodyText,deliveryProfile,bufferMinutes:10}
   });
   const external=notice('ECAS_AUDIT_APPROVAL_DIGEST',manager?.email||'','ECAS audit approval','BUFFERED_EXTERNAL');
   external.payload.ecasBriefing={company,companyUid:change.companyUid,auditId,auditorUid:change.auditorUid,
    auditorName:auditor.displayName||change.auditorUid,blocks:change.blocks,renderedAt:now};
   const transfer=accepting&&audit.snapshot.transferFollowup;
   if(transfer?.toUid===change.auditorUid){
    change.nextSnapshot.transferFollowup={...transfer,acceptanceOperationId:operationId};
    const previousAuditor=roster.find(record=>record.auditorId===transfer.fromUid);
    const previousName=clean(transfer.fromName||previousAuditor?.displayName);
    const newName=clean(transfer.toName||auditor.displayName);
    const ecasComment=previousName&&newName&&!previousName.includes('@')&&!newName.includes('@')
     ?`Eerder toegewezen aan ${previousName}. De audit is overgedragen aan ${newName}.`
     :'Auditor gewijzigd';
    Object.assign(external.payload.ecasBriefing,{auditorReassigned:true,previousBlocks:change.blocks,
     ecasComment:[ecasComment,clean(transfer.externalReason)].filter(Boolean).join('\n')});
    if(!automaticTransferNotice)external.payload.requiresManagerRelease=true;
   }
   const trail={kind:'MODEL_C_AUDIT_TRAIL',payload:change.auditTrail};
   const nativeEvents=accepting?[trail,
    notice('AUDIT_ACCEPTED',manager?.email||'','Audit accepted'+(onBehalf?' on behalf of auditor':''),'BUFFERED_COMPACT'),
    external]:[trail,
    notice('AUDIT_APPROVED',auditor.email,'Audit approved','BUFFERED_COMPACT'),
    external];
   attempted=true;
   const receipt=await store.commit({auditId,operationId,actorId,expectedRevision:audit.revision,auditorId:change.auditorUid,
    blocks:change.blocks,action,nextSnapshot:change.nextSnapshot,nativeEvents,
    modelCApproval:{companyUid:change.companyUid,expectedSourceRevision,reason,now,...(onBehalf?{confirmedOnBehalf:true}:{})}});
   if(receipt.state!=='PROJECTED')throw Error('LIFECYCLE_NATIVE_APPROVE_RECEIPT_INVALID');
   committed=true;
   await gate.release({token:lock.token,verified:true,proof:'MODEL_C_NATIVE_APPROVE_COMMITTED'});
   lock=null;
   try{onCommitted?.({auditId,operationId,action,status:'ACCEPTED'});}catch{}
   return {...result,replayed:receipt.replayed===true};
  }catch(error){
   if(lock){
    if(!attempted||error?.writeOutcome==='NOT_COMMITTED')
     await gate.release({token:lock.token,verified:true,proof:'MODEL_C_NATIVE_APPROVE_NOT_COMMITTED'});
    else if(!committed)await gate.uncertain({token:lock.token,reason:'MODEL_C_NATIVE_APPROVE_COMMIT_UNCERTAIN'});
   }
   throw error;
  }
 }
 return Object.freeze({commit});
}
