import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {buildEcasLifecycleOutbox20} from './ecas-lifecycle-outbox-20.mjs';

const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'
 ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
const hash=value=>createHash('sha256').update(JSON.stringify(ordered(value))??'undefined').digest('hex');
const email=value=>typeof value==='string'&&/^[^@\s,;<>\r\n]+@[^@\s,;<>\r\n]+\.[^@\s,;<>\r\n]+$/.test(value);
const confirmedReceipt=receipt=>receipt?.provider==='RESEND'&&Number.isInteger(receipt.statusCode)&&
 receipt.statusCode>=200&&receipt.statusCode<300&&
 /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(receipt.id||'');
export const NOTIFICATION_CONTRACT_20='FIRESTORE_NOTIFICATION_V1';
export function notificationOwnerEnabled20(env,{isDev,atomicEnabled,projectId}){
 const owner=env.AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20;
 if(owner===undefined||owner===''||owner==='SHEETS')return false;
 if(owner!=='FIRESTORE'||!isDev||projectId!=='audit-management-system-dev'||
    env.K_SERVICE!=='ams-fase12-dev'||!atomicEnabled||
    env.AMS_DEV_NOTIFICATION_GAS_FENCED_VERIFIED!=='true'||
    env.AMS_DEV_NOTIFICATION_CUTOVER_VERIFIED!=='true'||!env.RESEND_API_KEY)
  throw Error('NOTIFICATION_FIRESTORE_ACTIVATION_GATES_REQUIRED');
 return true;
}
export function validateNotificationPolicy20(policy){
 if(policy?.contract!==NOTIFICATION_CONTRACT_20||!Number.isSafeInteger(policy.version)||policy.version<1||
    policy.environment!=='DEV'||policy.mode!=='TEST_TO_SELF'||policy.sendNotifications!==true||
    !email(policy.testRecipient)||!email(policy.fromEmail)||!email(policy.replyTo)||
    typeof policy.fromName!=='string'||!policy.fromName.trim()||/[\r\n<>"]/.test(policy.fromName)||
    !policy.rendererRules||typeof policy.rendererRules!=='object'||Array.isArray(policy.rendererRules)||
    !policy.scopeColors||typeof policy.scopeColors!=='object'||Array.isArray(policy.scopeColors)||
    !policy.eventConfigs||typeof policy.eventConfigs!=='object'||Array.isArray(policy.eventConfigs))
  throw Error('NOTIFICATION_FIRESTORE_POLICY_REQUIRED');
 return policy;
}
const queueRows=intents=>{
 if(!Array.isArray(intents))throw Error('NOTIFICATION_APPEND_CONTRACT_INVALID');
 const rows=[];
 for(const intent of intents){
  if(/^'?Notification Queue'?(!|$)/i.test(String(intent?.range||''))){
   if(intent.range!=='Notification Queue!A:M'||!Array.isArray(intent.values)||!intent.values.length)
    throw Error('NOTIFICATION_QUEUE_RANGE_UNSUPPORTED');
   rows.push(...intent.values);
  }
 }
 return rows;
};
const cbRows=intents=>intents.flatMap(intent=>{
 if(!/^'?CB_Extension_Outbox'?(!|$)/i.test(String(intent?.range||'')))return [];
 if(intent.range!=='CB_Extension_Outbox!A:P'||!Array.isArray(intent.values)||!intent.values.length)
  throw Error('NOTIFICATION_CB_RANGE_UNSUPPORTED');
 return intent.values;
});
export const notificationRowId20=row=>hash([NOTIFICATION_CONTRACT_20,row]);
export const notificationCbHeadKey20=obligationId=>hash(['CB',obligationId]);
export const notificationPayloadDigest20=entry=>hash(Object.fromEntries(
 ['id','contract','operationId','auditId','auditorUid','sourceRevision','index','event','row',
  'payload','envelope','policyVersion','originalRecipient','kind','deliveryId','deliveryMode',
  'members','groupKey','createdAt','dueAt'].map(key=>[key,entry[key]])));
export async function readNotificationCommunicationProof20(store,{auditId,auditorUid}){
 const communication=await store.readNotificationCommunication(auditId);
 if(!communication)return null;
 if(auditorUid===undefined)auditorUid=(await store.readAudit(auditId))?.auditorId;
 if(typeof auditorUid!=='string'||!auditorUid||communication.auditId!==auditId||
    communication.auditorUid!==auditorUid)
  throw Error('NOTIFICATION_CANONICAL_COMMUNICATION_UID_MISMATCH');
 const notifications=new Map(),outboxes=new Map();
 async function notification(id){
  if(!notifications.has(id))notifications.set(id,await store.readNotification(id));
  return notifications.get(id);
 }
 async function prove(marker,event,{projected=false}={}){
  if(!/^[a-f0-9]{64}$/.test(marker.id||''))throw Error('NOTIFICATION_CANONICAL_COMMUNICATION_POINTER_INVALID');
  const entry=await notification(marker.id);
  if(!entry||entry.contract!==NOTIFICATION_CONTRACT_20||entry.kind!=='EVENT'||
     entry.auditId!==auditId||entry.auditorUid!==auditorUid||entry.event!==event||
     entry.operationId!==marker.operationId||entry.payloadDigest!==marker.payloadDigest||
     notificationPayloadDigest20(entry)!==entry.payloadDigest)
   throw Error('NOTIFICATION_CANONICAL_RECORD_CORRUPT');
  if(!outboxes.has(entry.operationId))outboxes.set(entry.operationId,await store.readOutbox(entry.operationId));
  const source=outboxes.get(entry.operationId);
  if(source?.auditId!==auditId||source.operationId!==entry.operationId||
     !(projected?source.state==='PROJECTED':['PENDING','PROJECTED','UNCERTAIN'].includes(source.state))||
     source.notificationContract?.contract!==NOTIFICATION_CONTRACT_20||
     source.notificationContract.operationId!==entry.operationId||
     !source.notificationContract.entries?.some(item=>item.id===entry.id&&item.payloadDigest===entry.payloadDigest))
   throw Error('NOTIFICATION_CANONICAL_PROVENANCE_MISSING');
  if(!/^digest-[a-f0-9]{64}$/.test(entry.deliveryId||''))throw Error('NOTIFICATION_CANONICAL_DELIVERY_PROOF_MISSING');
  const group=await notification(entry.deliveryId);
  if(!group||group.contract!==NOTIFICATION_CONTRACT_20||group.kind!=='DIGEST'||
     group.id!==entry.deliveryId||notificationPayloadDigest20(group)!==group.payloadDigest||
     !group.members?.some(item=>item.id===entry.id&&item.operationId===entry.operationId&&item.payloadDigest===entry.payloadDigest))
   throw Error('NOTIFICATION_CANONICAL_DELIVERY_PROOF_MISSING');
  return {entry,group};
 }
 const marker={id:communication.notificationId,operationId:communication.operationId,payloadDigest:communication.payloadDigest};
 if(!/^[a-f0-9]{64}$/.test(marker.id||''))throw Error('NOTIFICATION_CANONICAL_COMMUNICATION_POINTER_INVALID');
 const initial=await notification(marker.id);
 if(!/^ECAS_AUDIT_(APPROVAL|CHANGED)_DIGEST$/.test(initial?.event||''))
  throw Error('NOTIFICATION_CANONICAL_COMMUNICATION_EVENT_INVALID');
 const {entry,group}=await prove(marker,initial.event,{projected:true});
 if(!['DIRECT','TEST_TO_SELF'].includes(entry.deliveryMode)||entry.state!=='SENT'||group.state!=='SENT'||
    communication.deliveryMode!==entry.deliveryMode||group.deliveryMode!==entry.deliveryMode||
    communication.state!==(entry.deliveryMode==='DIRECT'?'SENT':'REDIRECTED')||
    communication.deliveryId!==group.id||communication.recipientEmail!==entry.originalRecipient||
    !confirmedReceipt(entry.receipt)||!isDeepStrictEqual(entry.receipt,group.receipt)||
    !isDeepStrictEqual(entry.receipt,communication.receipt)||!isDeepStrictEqual(entry.payload,communication.payload)||
    !Number.isSafeInteger(entry.finishedAt)||entry.finishedAt!==group.finishedAt||
    communication.sentAt!==new Date(entry.finishedAt).toISOString()||
    (entry.deliveryMode==='DIRECT'&&(group.envelope?.to?.length!==1||group.envelope.to[0]!==entry.originalRecipient)))
  throw Error('NOTIFICATION_CANONICAL_COMMUNICATION_RECEIPT_INVALID');
 const followups=[];
 if(communication.followups&&(typeof communication.followups!=='object'||
    Array.isArray(communication.followups)||Object.keys(communication.followups).length>2))
  throw Error('NOTIFICATION_CANONICAL_FOLLOWUP_EVENT_INVALID');
 for(const [event,followup] of Object.entries(communication.followups||{})){
  if(!/^ECAS_AUDIT_(CANCELLED|REJECTED)_DIGEST$/.test(event))
   throw Error('NOTIFICATION_CANONICAL_FOLLOWUP_EVENT_INVALID');
  const proof=await prove(followup,event);
  if(proof.entry.payload.priorDeliveryReceipt!==entry.id)
   throw Error('NOTIFICATION_CANONICAL_FOLLOWUP_RECEIPT_MISMATCH');
  followups.push(proof.entry);
 }
 return {communication,entry,group,followups};
}
const envelopeFor=(mail,recipient,policy)=>{
 if(!mail?.subject||!mail.body||!mail.htmlBody)throw Error('NOTIFICATION_RENDER_INCOMPLETE');
 return {from:`${policy.fromName} <${policy.fromEmail}>`,to:[policy.testRecipient],
  reply_to:policy.replyTo,subject:'[DEV TEST] '+mail.subject,
  text:'DEV TEST_TO_SELF redirect\nOriginal recipient(s): '+recipient+'\n\n'+mail.body,
  html:'<div><b>DEV TEST_TO_SELF redirect</b></div>'+mail.htmlBody};
};
const supportedEvents={
 APPROVE:new Set(['AUDIT_APPROVED','ECAS_AUDIT_APPROVAL_DIGEST']),
 ACCEPT:new Set(['AUDIT_ACCEPTED','ECAS_AUDIT_APPROVAL_DIGEST']),
 CANCEL:new Set(['AUDIT_CANCELLED_BY_AUDITOR','AUDIT_CANCELLED_BY_MANAGER','ECAS_AUDIT_CANCELLED_DIGEST']),
 REJECT:new Set(['AUDIT_REJECTED_BY_MANAGER','ECAS_AUDIT_REJECTED_DIGEST']),
 COMPLETE:new Set()
};
function snapshotFields(snapshot){
 const result={};
 for(const [index,name] of (snapshot?.headers||[]).entries())
  result[String(name).toLowerCase().replace(/[^a-z0-9]/g,'')]=snapshot.row?.[index];
 return result;
}
async function enrollDigest(tx,entry,policy,render,groups,heads,entries){
 if(!policy.timeZone)throw Error('NOTIFICATION_DIGEST_TIMEZONE_REQUIRED');
 const cfg=entry.payload.config,minutes=cfg.bufferMinutes,clock=entry.createdAt;
 if(!Number.isSafeInteger(minutes)||minutes<1||minutes>1440||!cfg.digestGroup||!Number.isFinite(clock))
  throw Error('NOTIFICATION_DIGEST_WINDOW_INVALID');
 const identity=entry.payload.recipientRole==='AUDITOR'?'AUDITOR:'+entry.auditorUid:
  /^ECAS_/.test(entry.event)?'CERTIFICATION_BODY:ECAS':'MANAGER:'+policy.managerUid;
 if(identity==='MANAGER:undefined'||identity==='MANAGER:')throw Error('NOTIFICATION_MANAGER_UID_REQUIRED');
 const groupKey=hash([identity,cfg.digestGroup,entry.originalRecipient,policy.version]);
 let head=heads.get(groupKey);
 if(!head){head=(await tx.get('notificationDigestHead',groupKey))?.value||{sequence:0};heads.set(groupKey,head);}
 let group=head.id?(groups.get(head.id)||(await tx.get('notification',head.id))?.value):null;
 if(group&&(group.contract!==NOTIFICATION_CONTRACT_20||group.kind!=='DIGEST'||
    group.groupKey!==groupKey||notificationPayloadDigest20(group)!==group.payloadDigest))
  throw Error('NOTIFICATION_DIGEST_CORRUPT');
 if(!group||group.state!=='QUEUED'||clock>=group.dueAt){
  const sequence=head.sequence+1,id='digest-'+hash([groupKey,sequence,entry.operationId]);
  if(await tx.get('notification',id))throw Error('NOTIFICATION_DIGEST_ID_COLLISION');
  const rolling=/ECAS|CUSTOMER|CLIENT/.test(cfg.digestGroup)||
   ['AUDITOR_OPERATIONAL','MANAGER_APPROVAL','RICH_OPERATIONAL','MANAGER_APPROVAL_OPERATIONAL'].includes(cfg.digestGroup);
  const dueAt=rolling?clock+minutes*60000:(Math.floor(clock/(minutes*60000))+1)*minutes*60000;
  group={id,contract:NOTIFICATION_CONTRACT_20,kind:'DIGEST',groupKey,policyVersion:policy.version,
   originalRecipient:entry.originalRecipient,createdAt:entry.createdAt,dueAt,members:[],
   deliveryMode:policy.mode,state:'QUEUED'};
  head={id,sequence};heads.set(groupKey,head);
 }
 if(group.members.length>=100)throw Error('NOTIFICATION_DIGEST_MEMBER_LIMIT');
 entry.state='BUFFERED';entry.deliveryId=group.id;
 entry.payloadDigest=notificationPayloadDigest20(entry);
 const items=[];
 for(const member of group.members){
  const previous=entries.find(item=>item.id===member.id)||(await tx.get('notification',member.id))?.value;
  if(!previous||notificationPayloadDigest20(previous)!==member.payloadDigest)
   throw Error('NOTIFICATION_DIGEST_MEMBER_CORRUPT');
  items.push(previous.payload);
 }
 items.push(entry.payload);
 group={...group,members:[...group.members,{id:entry.id,operationId:entry.operationId,payloadDigest:entry.payloadDigest}],
  envelope:envelopeFor(render({items,policy,createdAt:group.createdAt}),entry.originalRecipient,policy)};
 group.payloadDigest=notificationPayloadDigest20(group);
 groups.set(group.id,group);
}
async function prepareCbNotification(tx,{operationId,auditId,actorId,snapshot,extension,createdAt},render){
 const input=extension?.notification;
 if(!input||extension.contract!=='PLANNING_SCOPE_EXTENSION_V1'||input.actorUid!==actorId||
    snapshot.auditId!==auditId||!/^[a-f0-9]{24}$/.test(snapshot.sourceRevision||'')||
    !isDeepStrictEqual(cbRows(snapshot.appendIntents),[input.cbEvent.values])||
    queueRows(snapshot.appendIntents).length)throw Error('NOTIFICATION_CB_COMMITTED_PROVENANCE_REQUIRED');
 const policy=validateNotificationPolicy20((await tx.get('notificationPolicy','active'))?.value);
 const event=input.after.extensionApplied?'CB_EXTENSION_APPLIED':'CB_EXTENSION_UNDONE',cfg=policy.eventConfigs[event];
 if(!cfg||typeof cfg.active!=='boolean'||typeof cfg.sendEmail!=='boolean'||typeof cfg.logOnly!=='boolean')
  throw Error('NOTIFICATION_CANONICAL_EVENT_POLICY_REQUIRED');
 const headKey=notificationCbHeadKey20(input.obligationId),oldHead=(await tx.get('notificationCbHead',headKey))?.value;
 if(oldHead&&(oldHead.obligationId!==input.obligationId||oldHead.certificationBodyId!==input.cbEvent.certificationBodyId||
    !['NOT_APPLIED','APPLIED'].includes(oldHead.deliveredState)))
  throw Error('NOTIFICATION_CB_HEAD_IDENTITY_CONFLICT');
 const delivered=oldHead?.deliveredState||'NOT_APPLIED',stateAfter=input.after.extensionApplied?'APPLIED':'NOT_APPLIED';
 async function prove(id){
  const entry=(await tx.get('notification',id))?.value;
  if(!entry||entry.contract!==NOTIFICATION_CONTRACT_20||entry.kind!=='EVENT'||
     notificationPayloadDigest20(entry)!==entry.payloadDigest||
     entry.payload.obligationId!==input.obligationId||entry.payload.certificationBodyId!==input.cbEvent.certificationBodyId||
     entry.payload.scopeCode!==input.scopeCode)throw Error('NOTIFICATION_CB_HEAD_PROOF_INVALID');
  const source=(await tx.get('outbox',entry.operationId))?.value;
  if(source?.operationId!==entry.operationId||source.auditId!==entry.auditId||
     !['PENDING','UNCERTAIN','PROJECTED'].includes(source.state)||
     source.notificationContract?.contract!==NOTIFICATION_CONTRACT_20||
     !source.notificationContract.entries.some(item=>item.id===id&&item.payloadDigest===entry.payloadDigest))
   throw Error('NOTIFICATION_CB_HEAD_SOURCE_INVALID');
  return entry;
 }
 if(oldHead?.deliveredEventId){
  const sent=await prove(oldHead.deliveredEventId),group=(await tx.get('notification',sent.deliveryId))?.value;
  if(sent.state!=='SENT'||group?.state!=='SENT'||!confirmedReceipt(sent.receipt)||
     !isDeepStrictEqual(sent.receipt,oldHead.receipt)||!isDeepStrictEqual(sent.receipt,group.receipt)||
     notificationPayloadDigest20(group)!==group.payloadDigest||sent.payload.stateAfter!==delivered)
   throw Error('NOTIFICATION_CB_DELIVERED_PROOF_INVALID');
 }else if(oldHead?.receipt||delivered!=='NOT_APPLIED')throw Error('NOTIFICATION_CB_DELIVERED_PROOF_REQUIRED');
 if(oldHead?.latestEventId){
  const prior=await prove(oldHead.latestEventId);
  if(prior.state==='BUFFERED'){
   const group=(await tx.get('notification',prior.deliveryId))?.value;
   if(group?.state!=='QUEUED'||notificationPayloadDigest20(group)!==group.payloadDigest||
      !group.members?.some(member=>member.id===prior.id&&member.payloadDigest===prior.payloadDigest))
    throw Error('NOTIFICATION_CB_DELIVERY_IN_FLIGHT');
   tx.set('notification',prior.id,{...prior,state:'SUPERSEDED',reason:'LATER_OBLIGATION_STATE'});
   tx.set('notification',group.id,{...group,state:'SUPERSEDED',reason:'LATER_OBLIGATION_STATE'});
  }else if(!['SUPPRESSED','SENT','SUPERSEDED'].includes(prior.state))
   throw Error('NOTIFICATION_CB_PRIOR_DELIVERY_UNRESOLVED');
 }
 const bodyDisabled=/^(false|no|0)$/i.test(String(input.cb.Notification_Enabled));
 const suppressed=!cfg.active||!cfg.sendEmail||cfg.logOnly||bodyDisabled||stateAfter===delivered;
 const recipient=textCb(input.cb.Notification_Email).toLowerCase();
 const payload={eventType:event,eventFamily:'EXTERNAL_OPERATIONAL',company:input.company,
  companyUid:input.companyUid,obligationId:input.obligationId,actorUid:actorId,scopeCode:input.scopeCode,
  certificationBodyId:input.cbEvent.certificationBodyId,stateAfter,reason:input.reason,
  recipientEmail:recipient,blocks:[],config:structuredClone(cfg),
  rendererProfile:input.cbEvent.certificationBodyId==='ECAS'?'ECAS_AUDIT_APPROVAL_DIGEST':'CB_EXTENSION_TEMPLATE',
  templateKey:input.cbEvent.certificationBodyId==='ECAS'?'ECAS_AUDIT_APPROVAL_DIGEST':'CB_EXTENSION_NOTIFICATION',
  extensionDetails:{CERTIFICATION_BODY_NAME:input.cb.Display_Name,COMPANY_NAME:input.company,
   MPS_NUMBER:input.mpsNumber,SCOPE_NAME:input.scopeName,ACTION_LABEL:stateAfter==='APPLIED'?'Extension applied':'Extension withdrawn',
   ACTION_DESCRIPTION:input.reason,BASE_EXPIRY:input.before.baseExpiry,EFFECTIVE_EXPIRY:input.after.effectiveExpiry,
   PREVIOUS_EXPIRY:input.before.effectiveExpiry,PREVIOUS_WINDOW_FROM:input.before.windowFrom,
   PREVIOUS_WINDOW_TO:input.before.windowTo,NEW_WINDOW_FROM:input.after.windowFrom,NEW_WINDOW_TO:input.after.windowTo,
   CHANGED_AT:input.cbEvent.values[9]}};
 const row=input.cbEvent.values,id=notificationRowId20(row),time=Date.parse(createdAt);
 if(!Number.isSafeInteger(time)||time<=0)throw Error('NOTIFICATION_COMMIT_TIME_REQUIRED');
 const entry={id,contract:NOTIFICATION_CONTRACT_20,kind:'EVENT',operationId,auditId,
  sourceRevision:snapshot.sourceRevision,index:0,event,row,payload,policyVersion:policy.version,
  createdAt:time,originalRecipient:recipient,deliveryMode:policy.mode,state:suppressed?'SUPPRESSED':'BUFFERED'};
 if(await tx.get('notification',id))throw Error('NOTIFICATION_CREATE_COLLISION');
 if(!suppressed){
  if(!email(recipient)||!/^(true|yes|1)$/i.test(String(input.cb.Email_Verified))||
     !/^(true|yes|1)$/i.test(String(input.cb.Notification_Enabled))||!policy.timeZone||
     !Number.isSafeInteger(cfg.bufferMinutes)||cfg.bufferMinutes<10||cfg.bufferMinutes>1440||
     cfg.fromEmail!==policy.fromEmail||cfg.fromName!==policy.fromName||
     cfg.templateFamily!==(payload.certificationBodyId==='ECAS'?'EXTERNAL_OPERATIONAL':'CB_EXTENSION_TEMPLATE'))
   throw Error('NOTIFICATION_CB_DELIVERY_POLICY_REQUIRED');
  entry.deliveryId='digest-'+hash(['CB',id]);
 }
 entry.payloadDigest=notificationPayloadDigest20(entry);
 if(!suppressed){
  const group={id:entry.deliveryId,contract:NOTIFICATION_CONTRACT_20,kind:'DIGEST',createdAt:time,
   dueAt:Math.max(time,Date.parse(input.cbEvent.values[9]))+cfg.bufferMinutes*60000,
   groupKey:headKey,policyVersion:policy.version,deliveryMode:policy.mode,state:'QUEUED',
   members:[{id,operationId,payloadDigest:entry.payloadDigest}],
   envelope:envelopeFor(render({event,payload,policy,createdAt:time}),recipient,policy)};
  group.payloadDigest=notificationPayloadDigest20(group);
  if(await tx.get('notification',group.id))throw Error('NOTIFICATION_CREATE_COLLISION');
  tx.set('notification',group.id,group);
 }else entry.reason=!cfg.active||!cfg.sendEmail||cfg.logOnly?'EVENT_POLICY_SUPPRESSED':
  bodyDisabled?'CB_POLICY_SUPPRESSED':'NO_NET_STATE_CHANGE';
 tx.set('notification',id,entry);
 tx.set('notificationCbHead',headKey,{obligationId:input.obligationId,certificationBodyId:input.cbEvent.certificationBodyId,
  deliveredState:delivered,latestEventId:id,...(oldHead?.receipt?{receipt:oldHead.receipt,
   deliveredEventId:oldHead.deliveredEventId,deliveryMode:oldHead.deliveryMode}:{})});
 return {contract:NOTIFICATION_CONTRACT_20,operationId,entries:[{id,payloadDigest:entry.payloadDigest}]};
}
const textCb=x=>String(x??'').trim();
export function createNotificationCommitWriter20({render}){
 if(typeof render!=='function')throw Error('NOTIFICATION_RENDERER_REQUIRED');
 return async function prepare(tx,{operationId,auditId,action,auditorId,snapshot,previousAudit,createdAt=new Date().toISOString(),actorId,extension}){
  if(['EXT_APPLY','EXT_UNDO'].includes(action))
   return prepareCbNotification(tx,{operationId,auditId,actorId,snapshot,extension,createdAt},render);
  if(cbRows(snapshot.appendIntents||[]).length)throw Error('NOTIFICATION_CB_COMMITTED_PROVENANCE_REQUIRED');
  const rows=queueRows(snapshot.appendIntents||[]);
  if(!rows.length){
   if(['PLAN','APPROVE','ACCEPT','CANCEL','REJECT'].includes(action))throw Error('NOTIFICATION_OPERATION_INTAKE_REQUIRED');
   return null;
  }
  createdAt=typeof createdAt==='number'?createdAt:Date.parse(createdAt);
  if(!Number.isSafeInteger(createdAt)||createdAt<=0)throw Error('NOTIFICATION_COMMIT_TIME_REQUIRED');
  auditorId=auditorId||previousAudit?.auditorId;
  if(!['PLAN','APPROVE','ACCEPT','CANCEL','REJECT','COMPLETE'].includes(action)||!auditorId||
     !/^[a-f0-9]{24}$/.test(snapshot.sourceRevision||'')||
     snapshot.auditId!==auditId||!Array.isArray(snapshot.headers)||!Array.isArray(snapshot.row))
   throw Error('NOTIFICATION_COMMITTED_PROVENANCE_REQUIRED');
  const identitySnapshot=['CANCEL','REJECT','COMPLETE'].includes(action)?previousAudit?.snapshot:snapshot;
  const uidColumns=(identitySnapshot?.headers||[]).flatMap((name,i)=>String(name).replace(/[\s_]/g,'').toLowerCase()==='auditoruid'?[i]:[]);
  if(uidColumns.length!==1||identitySnapshot.row[uidColumns[0]]!==auditorId)
   throw Error('NOTIFICATION_AUDITOR_UID_REQUIRED');
  const policy=validateNotificationPolicy20((await tx.get('notificationPolicy','active'))?.value);
  const entries=[],groups=new Map(),heads=new Map(),priorFields=snapshotFields(previousAudit?.snapshot);
  const communicationStore={
   readNotificationCommunication:async id=>(await tx.get('notificationCommunication',id))?.value,
   readNotification:async id=>(await tx.get('notification',id))?.value,
   readOutbox:async id=>(await tx.get('outbox',id))?.value
  };
  let priorProof;
  const communicationProof=async()=>priorProof===undefined
   ?(priorProof=await readNotificationCommunicationProof20(communicationStore,{auditId,auditorUid:auditorId})):priorProof;
  for(const [index,row] of rows.entries()){
   if(!Array.isArray(row)||row.length!==13||!row[10]||row[4]!==auditId||
      !['PENDING','AUDIT_TRAIL'].includes(row[1])||![0,'0'].includes(row[8])||row[9]||row[11])
    throw Error('NOTIFICATION_HISTORICAL_OR_INCOMPLETE_INTAKE');
   let payload;
   try{payload=JSON.parse(row[12]).payload;}catch{throw Error('NOTIFICATION_PAYLOAD_INVALID');}
   if(!payload||payload.auditId!==auditId)throw Error('NOTIFICATION_PAYLOAD_AUDIT_MISMATCH');
   if(payload.auditorUid!==undefined&&payload.auditorUid!==auditorId)
    throw Error('NOTIFICATION_PAYLOAD_UID_CONFLICT');
   payload.auditorUid=auditorId;
   const trail=row[1]==='AUDIT_TRAIL';
   if(trail&&(row[2]!=='LIFECYCLE_STATUS_CHANGED'||row[3]||payload.type!==row[2]||payload.action!==action))
    throw Error('NOTIFICATION_TRAIL_CONTRACT_UNSUPPORTED');
   let envelope=null,recipient=row[3],buffered=false,suppressed=false;
   if(!trail){
    if((action==='PLAN'?!['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR'].includes(row[2]):
        !supportedEvents[action]?.has(row[2]))||payload.eventType!==row[2]||!email(row[3]))
     throw Error('NOTIFICATION_EVENT_OR_DIGEST_UNSUPPORTED');
    const canonical=policy.eventConfigs[row[2]];
    if(!canonical||typeof canonical.active!=='boolean'||typeof canonical.sendEmail!=='boolean'||
       typeof canonical.logOnly!=='boolean')
     throw Error('NOTIFICATION_CANONICAL_EVENT_POLICY_REQUIRED');
    payload.config=structuredClone(canonical);
    suppressed=!canonical.active||!canonical.sendEmail||canonical.logOnly;
    if(!suppressed){
    if(action==='PLAN'){
     const cfg=payload.config;
     if(!['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR'].includes(row[2])||
       payload.eventType!==row[2]||!email(row[3])||cfg?.active!==true||cfg.sendEmail!==true||
       cfg.logOnly!==false||typeof cfg.consolidate!=='boolean'||!Number.isSafeInteger(cfg.bufferMinutes)||cfg.bufferMinutes<0||
       !Array.isArray(payload.blocks)||!payload.blocks.length||!Array.isArray(payload.scopes))
     throw Error('NOTIFICATION_EVENT_OR_DIGEST_UNSUPPORTED');
    const expectedRole=row[2]==='AUDIT_PLANNED_BY_MANAGER'?'AUDITOR':'MANAGER';
    const profile=expectedRole==='AUDITOR'?'RICH_OPERATIONAL':'MANAGER_APPROVAL_OPERATIONAL';
    if(payload.recipientRole!==expectedRole||payload.rendererProfile!==profile||
       cfg.templateFamily!==profile||cfg.templateKeyDefault!==row[2]||
       cfg.fromEmail!==policy.fromEmail||cfg.fromName!==policy.fromName||
       (cfg.replyTo&&cfg.replyTo!==policy.replyTo)||
       (expectedRole==='AUDITOR'&&row[3]!==payload.auditorEmail))
     throw Error('NOTIFICATION_RECIPIENT_OR_TEMPLATE_CONFLICT');
    buffered=cfg.consolidate===true&&cfg.bufferMinutes>0;
    }else{
     if(!supportedEvents[action]?.has(row[2])||payload.eventType!==row[2]||!email(row[3]))
      throw Error('NOTIFICATION_EVENT_OR_DIGEST_UNSUPPORTED');
     const cfg=policy.eventConfigs?.[row[2]];
     if(!cfg||cfg.active!==true||cfg.sendEmail!==true||cfg.logOnly!==false||
        cfg.templateKeyDefault!==row[2]||
        !['COMPACT_LIFECYCLE','EXTERNAL_OPERATIONAL','RICH_OPERATIONAL'].includes(cfg.templateFamily)||
        cfg.fromEmail!==policy.fromEmail||cfg.fromName!==policy.fromName)
      throw Error('NOTIFICATION_CANONICAL_EVENT_POLICY_REQUIRED');
     payload.config=structuredClone(cfg);
     let planning;
     try{planning=JSON.parse(priorFields.planningjson||'{}');}catch{throw Error('NOTIFICATION_FROZEN_PLANNING_INVALID');}
     payload.blocks=payload.blocks||previousAudit?.blocks||planning.blocks||[];
     payload.scopes=payload.scopes||[];
     payload.companyUid=payload.companyUid||priorFields.companyuid||'';
     payload.mpsNumber=payload.mpsNumber||priorFields.mpsnumber||'';
     payload.auditorName=payload.auditorName||priorFields.auditorname||'';
     payload.auditorEmail=payload.auditorEmail||previousAudit?.snapshot?.assignedTo||'';
     payload.recipientEmail=recipient;
     buffered=cfg.consolidate===true&&cfg.bufferMinutes>0;
     if(/^ECAS_/.test(row[2])){
      if(cfg.recipientMode!=='EMAIL'||!email(cfg.recipientTarget)||!buffered)
       throw Error('NOTIFICATION_ECAS_RECIPIENT_POLICY_REQUIRED');
      recipient=cfg.recipientTarget;payload.recipientEmail=recipient;
      if(/CANCELLED|REJECTED/.test(row[2])){
       const prior=(await communicationProof())?.communication;
       if(prior?.deliveryMode!=='DIRECT'||prior.state!=='SENT'||
          prior.recipientEmail!==recipient||prior.auditorUid!==auditorId||
          payload.priorDeliveryReceipt!==prior.notificationId)
        throw Error('NOTIFICATION_ECAS_GENUINE_PRIOR_RECEIPT_REQUIRED');
       if(prior.followups?.[row[2]])throw Error('NOTIFICATION_ECAS_FOLLOWUP_ALREADY_ENROLLED');
       const frozen=prior.payload,reason=entries.find(entry=>entry.state==='RECORDED')?.payload?.reason;
       const expected=buildEcasLifecycleOutbox20({auditId,action,reason,
        transitionId:payload.transitionId,committedTransition:{committed:true,auditId,action},
        previousCommunication:{verified:true,receipt:prior.notificationId,recipientEmail:recipient,
         schedule:{auditId,date:frozen.blocks?.[0]?.date,auditorUid:frozen.auditorUid,
          auditorName:frozen.auditorName,auditorEmail:frozen.auditorEmail,company:frozen.company,
          mpsNumber:frozen.mpsNumber,scopes:frozen.scopes,blocks:frozen.blocks,hours:frozen.plannedHours}}});
       const wanted=expected.queueWrites?.[0]?.payload;
       const keys=['idempotencyKey','priorSchedule','priorDeliveryReceipt','originalEcasCommunicationId',
        'company','mpsNumber','auditorUid','auditorName','auditorEmail','blocks','scopes','plannedHours','ecasComment'];
       if(!wanted||keys.some(key=>hash(payload[key])!==hash(wanted[key]))||row[10]!==wanted.idempotencyKey)
        throw Error('NOTIFICATION_ECAS_FROZEN_SCHEDULE_MISMATCH');
      }
     }
     if(cfg.requireReason===true&&!String(payload.ecasComment||payload.reason||payload.comment||'').trim())
      throw Error('NOTIFICATION_REASON_REQUIRED');
    }
    if(!buffered)envelope=envelopeFor(render({event:row[2],payload,policy,createdAt}),recipient,policy);
    }
   }
   const id=notificationRowId20(row);
   if(entries.some(entry=>entry.id===id))throw Error('NOTIFICATION_DUPLICATE_INTENT');
   entries.push({id,contract:NOTIFICATION_CONTRACT_20,kind:'EVENT',operationId,auditId,auditorUid:auditorId,
    sourceRevision:snapshot.sourceRevision,index,event:row[2],row:structuredClone(row),
    payload:structuredClone(payload),envelope,policyVersion:policy.version,originalRecipient:recipient,
    deliveryMode:policy.mode,createdAt,state:trail?'RECORDED':suppressed?'SUPPRESSED':'QUEUED',
    ...(suppressed?{reason:'EVENT_POLICY_SUPPRESSED'}:{})});
   if(buffered)await enrollDigest(tx,entries.at(-1),policy,render,groups,heads,entries);
  }
  if(action==='PLAN'&&(entries.length!==2||entries.filter(entry=>['QUEUED','BUFFERED','SUPPRESSED'].includes(entry.state)).length!==1||
     entries.filter(entry=>entry.state==='RECORDED').length!==1)||
     entries.filter(entry=>entry.state==='RECORDED').length!==1||
     action==='APPROVE'&&(!entries.some(entry=>entry.event==='AUDIT_APPROVED')||
      !entries.some(entry=>entry.event==='ECAS_AUDIT_APPROVAL_DIGEST')||entries.length!==3)||
     action==='ACCEPT'&&entries.length!==1&&
      !(entries.length===3&&entries.some(entry=>entry.event==='AUDIT_ACCEPTED')&&
       entries.some(entry=>entry.event==='ECAS_AUDIT_APPROVAL_DIGEST'))||
     action==='CANCEL'&&entries.filter(entry=>/^AUDIT_CANCELLED_BY_(AUDITOR|MANAGER)$/.test(entry.event)).length!==1||
     action==='REJECT'&&entries.filter(entry=>entry.event==='AUDIT_REJECTED_BY_MANAGER').length!==1)
   throw Error('NOTIFICATION_OPERATION_SHAPE_UNSUPPORTED');
  if(['CANCEL','REJECT'].includes(action)){
   const prior=(await communicationProof())?.communication;
   if(prior?.deliveryMode==='DIRECT'&&prior.state==='SENT'){
    const event=action==='CANCEL'?'ECAS_AUDIT_CANCELLED_DIGEST':'ECAS_AUDIT_REJECTED_DIGEST',cfg=policy.eventConfigs[event];
    if(!cfg)throw Error('NOTIFICATION_CANONICAL_EVENT_POLICY_REQUIRED');
    if(cfg.active===true&&cfg.sendEmail===true&&cfg.logOnly===false&&
       !prior.followups?.[event]&&!entries.some(entry=>entry.event===event))
     throw Error('NOTIFICATION_ECAS_FOLLOWUP_INTENT_REQUIRED');
   }
  }
  for(const entry of entries){
   entry.payloadDigest=notificationPayloadDigest20(entry);
   const previous=await tx.get('notification',entry.id);
   if(previous){
    if(previous.value.payloadDigest!==entry.payloadDigest||
       notificationPayloadDigest20(previous.value)!==entry.payloadDigest)
     throw Error('NOTIFICATION_COLLISION_DIFFERENT_PAYLOAD');
    throw Error('NOTIFICATION_CREATE_COLLISION');
   }
  }
  for(const entry of entries)tx.set('notification',entry.id,entry);
  const followup=entries.find(entry=>/^ECAS_AUDIT_(CANCELLED|REJECTED)_DIGEST$/.test(entry.event));
  if(followup&&followup.state!=='SUPPRESSED'){
   const prior=(await communicationProof()).communication;
   tx.set('notificationCommunication',auditId,{...prior,followups:{...prior.followups,
    [followup.event]:{id:followup.id,operationId,payloadDigest:followup.payloadDigest}}});
  }
  for(const [id,group] of groups)tx.set('notification',id,group);
  for(const [key,head] of heads)tx.set('notificationDigestHead',key,head);
  return {contract:NOTIFICATION_CONTRACT_20,operationId,
   entries:entries.map(({id,payloadDigest})=>({id,payloadDigest}))};
 };
}

// Notification appends are acknowledgement-only in this mode. They can never
// create an event: only the planning transaction above owns intake.
export function createNotificationAppendRouter20({store,legacy}){
 async function inspect(intents,{operationId}={}){
  const rows=[...queueRows(intents),...cbRows(intents)],
   other=intents.filter(intent=>!['Notification Queue!A:M','CB_Extension_Outbox!A:P'].includes(intent.range));
  for(const row of rows){
   const entry=await store.readNotification(notificationRowId20(row));
   const source=entry&&await store.readOutbox(entry.operationId);
   if(entry?.contract!==NOTIFICATION_CONTRACT_20||hash(entry.row)!==hash(row)||
      source?.notificationContract?.contract!==NOTIFICATION_CONTRACT_20||
      (operationId!==undefined&&entry.operationId!==operationId)||
      notificationPayloadDigest20(entry)!==entry.payloadDigest||
      !source.notificationContract.entries.some(item=>item.id===entry.id&&item.payloadDigest===entry.payloadDigest))
    throw Error('NOTIFICATION_COMMITTED_INTENT_NOT_FOUND');
  }
  const result=other.length?await legacy.inspect(other):{state:'MATCH',count:0};
  return {...result,count:(result.count||0)+rows.length};
 }
 async function apply({intents,...args}){
  await inspect(intents,args);
  const other=intents.filter(intent=>!['Notification Queue!A:M','CB_Extension_Outbox!A:P'].includes(intent.range));
  if(other.length)await legacy.apply({...args,intents:other});
  return {verification:await inspect(intents,args)};
 }
 return Object.freeze({inspect,apply});
}

export function createResendNotificationTransport20({apiKey,fetchImpl=fetch}){
 if(typeof apiKey!=='string'||!apiKey.trim())throw Error('NOTIFICATION_RESEND_KEY_REQUIRED');
 return async function send(envelope,id){
  let response;
  try{
   response=await fetchImpl('https://api.resend.com/emails',{method:'POST',redirect:'error',
    signal:AbortSignal.timeout(30000),headers:{authorization:'Bearer '+apiKey,
     'content-type':'application/json','idempotency-key':id},body:JSON.stringify(envelope)});
  }catch{throw Object.assign(Error('NOTIFICATION_PROVIDER_UNCONFIRMED'),{deliveryUnconfirmed:true});}
  let data;
  try{data=await response.json();}catch{data=null;}
  if(!response.ok){
   const definite=response.status>=400&&response.status<500&&![408,409].includes(response.status);
   throw Object.assign(Error('NOTIFICATION_PROVIDER_HTTP_'+response.status),
    {deliveryRejected:definite,deliveryUnconfirmed:!definite});
  }
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data?.id||''))
   throw Object.assign(Error('NOTIFICATION_PROVIDER_RECEIPT_UNCONFIRMED'),{deliveryUnconfirmed:true});
  return {provider:'RESEND',id:data.id,statusCode:response.status};
 };
}

export function createNotificationWorker20({store,send,now=Date.now,token=randomUUID,leaseMs=60000}){
 if(!store||typeof send!=='function'||!Number.isSafeInteger(leaseMs)||leaseMs<60000)
  throw Error('NOTIFICATION_WORKER_CONFIG_INVALID');
 async function run(id){
  let record=await store.readNotification(id);
  if(!record||record.contract!==NOTIFICATION_CONTRACT_20)throw Error('NOTIFICATION_INTAKE_UNSUPPORTED');
  if(notificationPayloadDigest20(record)!==record.payloadDigest)throw Error('NOTIFICATION_COMMIT_PROOF_REQUIRED');
  const members=record.kind==='DIGEST'?record.members:[{id,operationId:record.operationId,payloadDigest:record.payloadDigest}];
  if(!Array.isArray(members)||!members.length||members.length>100)throw Error('NOTIFICATION_DIGEST_MEMBERS_REQUIRED');
  for(const member of members){
   const source=await store.readOutbox(member.operationId);
   if(source?.notificationContract?.contract!==NOTIFICATION_CONTRACT_20||
      !source.notificationContract.entries.some(item=>item.id===member.id&&item.payloadDigest===member.payloadDigest))
    throw Error('NOTIFICATION_COMMIT_PROOF_REQUIRED');
   if(record.kind==='DIGEST'){
    const original=await store.readNotification(member.id);
    if(!original||notificationPayloadDigest20(original)!==member.payloadDigest||original.deliveryId!==id)
     throw Error('NOTIFICATION_DIGEST_MEMBER_CORRUPT');
   }
   if(source.state!=='PROJECTED')return {state:'WAITING_FOR_PLANNING_PROJECTION'};
  }
  if(record.dueAt>now())return {state:'BUFFERED'};
  if(record.state==='DISPATCHING'){
   if(record.leaseUntil<=now()){
    const expired=await store.changeNotification(id,current=>current.state==='DISPATCHING'&&current.leaseUntil<=now()
     ?{...current,state:'UNCERTAIN',reason:'DISPATCH_LEASE_EXPIRED'}:null);
    return {state:expired?.state||'BUSY'};
   }
   return {state:'BUSY'};
  }
  if(!['QUEUED','CLAIMED'].includes(record.state))return {state:record.state,replayed:true};
  if(record.state==='CLAIMED'&&record.leaseUntil>now())return {state:'BUSY'};
  const policy=validateNotificationPolicy20(await store.readNotificationPolicy());
  if(policy.version!==record.policyVersion||record.envelope?.to?.length!==1||
     record.envelope.to[0]!==policy.testRecipient)throw Error('NOTIFICATION_POLICY_CHANGED');
  const owner=token();
  const expectedDigest=record.payloadDigest;
  record=await store.changeNotification(id,current=>
   current.payloadDigest===expectedDigest&&(current.state==='QUEUED'||current.state==='CLAIMED'&&current.leaseUntil<=now())
    ?{...current,state:'CLAIMED',leaseToken:owner,leaseUntil:now()+leaseMs}:null);
  if(!record)return {state:'BUSY'};
  record=await store.changeNotification(id,current=>
   current.state==='CLAIMED'&&current.leaseToken===owner&&current.leaseUntil>now()
    ?{...current,state:'DISPATCHING',dispatchStartedAt:now()}:null,{policyVersion:record.policyVersion});
  if(!record)return {state:'BUSY'};
  let receipt,state,reason;
  try{
   receipt=await send(structuredClone(record.envelope),id);
   if(!confirmedReceipt(receipt))
    throw Error('NOTIFICATION_PROVIDER_RECEIPT_INVALID');
   state='SENT';
  }catch(error){
   receipt=undefined;
   state=error?.deliveryRejected===true&&error?.deliveryUnconfirmed!==true?'FAILED':'UNCERTAIN';
   reason=state==='FAILED'?'PROVIDER_REJECTED':'PROVIDER_OUTCOME_UNCONFIRMED';
  }
  const result=await store.changeNotification(id,current=>
   ['DISPATCHING','UNCERTAIN'].includes(current.state)&&current.leaseToken===owner
    ?{...current,state,...(receipt?{receipt,reason:null}:{}),...(reason?{reason}:{}),finishedAt:now()}:null);
  if(!result)throw Error('NOTIFICATION_RECEIPT_PERSISTENCE_UNCONFIRMED');
  return {state:result.state,...(receipt?{receipt}:{})};
 }
 async function scan({pageToken='',limit=50}={}){
  const page=await store.listNotifications({pageSize:limit,pageToken});
  const results=[];
  for(const entry of page.entries)results.push({id:entry.id,...(
   ['QUEUED','CLAIMED','DISPATCHING'].includes(entry.state)?await run(entry.id):{state:entry.state,replayed:true})});
  return {results,nextPageToken:page.nextPageToken};
 }
 return Object.freeze({run,scan});
}

export function withNotificationPostCommitDispatch20(command,{store,worker,onError=code=>console.error('[AMS_NOTIFICATION_POST_COMMIT_FAILED]',code)}){
 return Object.freeze({async commit(input){
  const result=await command.commit(input);
  // The command has returned: its planning gate and availability lease are
  // released, while the authenticated request still owns execution CPU.
  try{
   const source=await store.readOutbox(result.operationId);
   if(!source?.notificationContract)return {...result,notificationDispatchState:'NOT_ENROLLED'};
   const states=[],dispatched=new Set();
   for(const entry of source.notificationContract.entries){
    const notification=await store.readNotification(entry.id),id=notification?.deliveryId||entry.id;
    if(dispatched.has(id))continue;
    dispatched.add(id);
    states.push((await worker.run(id)).state);
   }
   return {...result,notificationDispatchStates:states};
  }catch{
   onError('NOTIFICATION_POST_COMMIT_RECONCILIATION_REQUIRED');
   return {...result,notificationRepairRequired:true,
    notificationDispatchState:'RECONCILIATION_REQUIRED'};
  }
 }});
}
