import {createHash,randomUUID} from 'node:crypto';

const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'
 ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
const hash=value=>createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
const email=value=>typeof value==='string'&&/^[^@\s,;<>\r\n]+@[^@\s,;<>\r\n]+\.[^@\s,;<>\r\n]+$/.test(value);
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
    !policy.scopeColors||typeof policy.scopeColors!=='object'||Array.isArray(policy.scopeColors))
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
  if(/^'?CB_Extension_Outbox'?(!|$)/i.test(String(intent?.range||'')))
   throw Error('NOTIFICATION_CB_DIGEST_NOT_MIGRATED');
 }
 return rows;
};
export const notificationRowId20=row=>hash([NOTIFICATION_CONTRACT_20,row]);
export const notificationPayloadDigest20=entry=>hash(Object.fromEntries(
 ['id','contract','operationId','auditId','auditorUid','sourceRevision','index','event','row',
  'payload','envelope','policyVersion','originalRecipient'].map(key=>[key,entry[key]])));
export function createNotificationCommitWriter20({render}){
 if(typeof render!=='function')throw Error('NOTIFICATION_RENDERER_REQUIRED');
 return async function prepare(tx,{operationId,auditId,action,auditorId,snapshot}){
  const rows=queueRows(snapshot.appendIntents||[]);
  if(!rows.length)return null;
  if(!['PLAN','ACCEPT'].includes(action)||!auditorId||!snapshot.sourceRevision||
     snapshot.auditId!==auditId||!Array.isArray(snapshot.headers)||!Array.isArray(snapshot.row))
   throw Error('NOTIFICATION_COMMITTED_PROVENANCE_REQUIRED');
  const uidColumns=snapshot.headers.flatMap((name,i)=>String(name).replace(/[\s_]/g,'').toLowerCase()==='auditoruid'?[i]:[]);
  if(uidColumns.length!==1||snapshot.row[uidColumns[0]]!==auditorId)
   throw Error('NOTIFICATION_AUDITOR_UID_REQUIRED');
  const policy=validateNotificationPolicy20((await tx.get('notificationPolicy','active'))?.value);
  const entries=[];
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
   let envelope=null;
   if(!trail){
    const cfg=payload.config;
    if(action!=='PLAN'||!['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR'].includes(row[2])||
       payload.eventType!==row[2]||!email(row[3])||cfg?.active!==true||cfg.sendEmail!==true||
       cfg.logOnly!==false||cfg.consolidate!==false||cfg.bufferMinutes!==0||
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
    const frozen={...structuredClone(payload),auditorUid:auditorId};
    const mail=render({event:row[2],payload:frozen,policy});
    if(!mail?.subject||!mail.body||!mail.htmlBody)throw Error('NOTIFICATION_RENDER_INCOMPLETE');
    envelope={from:`${policy.fromName} <${policy.fromEmail}>`,to:[policy.testRecipient],
     reply_to:policy.replyTo,subject:'[DEV TEST] '+mail.subject,
     text:'DEV TEST_TO_SELF redirect\nOriginal recipient(s): '+row[3]+'\n\n'+mail.body,
     html:'<div><b>DEV TEST_TO_SELF redirect</b></div>'+mail.htmlBody};
   }
   const id=notificationRowId20(row);
   if(entries.some(entry=>entry.id===id))throw Error('NOTIFICATION_DUPLICATE_INTENT');
   entries.push({id,contract:NOTIFICATION_CONTRACT_20,operationId,auditId,auditorUid:auditorId,
    sourceRevision:snapshot.sourceRevision,index,event:row[2],row:structuredClone(row),
    payload:structuredClone(payload),envelope,policyVersion:policy.version,originalRecipient:row[3],
    state:trail?'RECORDED':'QUEUED'});
  }
  if(action==='PLAN'&&(entries.length!==2||entries.filter(entry=>entry.state==='QUEUED').length!==1||
     entries.filter(entry=>entry.state==='RECORDED').length!==1)||
     action==='ACCEPT'&&(entries.length!==1||entries[0].state!=='RECORDED'))
   throw Error('NOTIFICATION_OPERATION_SHAPE_UNSUPPORTED');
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
  return {contract:NOTIFICATION_CONTRACT_20,operationId,
   entries:entries.map(({id,payloadDigest})=>({id,payloadDigest}))};
 };
}

// Notification appends are acknowledgement-only in this mode. They can never
// create an event: only the planning transaction above owns intake.
export function createNotificationAppendRouter20({store,legacy}){
 async function inspect(intents,{operationId}={}){
  const rows=queueRows(intents),other=intents.filter(intent=>intent.range!=='Notification Queue!A:M');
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
  const other=intents.filter(intent=>intent.range!=='Notification Queue!A:M');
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
   const definite=response.status>=400&&response.status<500&&response.status!==408;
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
  const source=await store.readOutbox(record.operationId);
  if(source?.notificationContract?.contract!==NOTIFICATION_CONTRACT_20||
     notificationPayloadDigest20(record)!==record.payloadDigest||
     !source.notificationContract.entries.some(item=>item.id===id&&item.payloadDigest===record.payloadDigest))
   throw Error('NOTIFICATION_COMMIT_PROOF_REQUIRED');
  if(source.state!=='PROJECTED')return {state:'WAITING_FOR_PLANNING_PROJECTION'};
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
  record=await store.changeNotification(id,current=>
   current.state==='QUEUED'||current.state==='CLAIMED'&&current.leaseUntil<=now()
    ?{...current,state:'CLAIMED',leaseToken:owner,leaseUntil:now()+leaseMs}:null);
  if(!record)return {state:'BUSY'};
  record=await store.changeNotification(id,current=>
   current.state==='CLAIMED'&&current.leaseToken===owner&&current.leaseUntil>now()
    ?{...current,state:'DISPATCHING',dispatchStartedAt:now()}:null,{policyVersion:record.policyVersion});
  if(!record)return {state:'BUSY'};
  let receipt,state,reason;
  try{
   receipt=await send(structuredClone(record.envelope),id);
   if(receipt?.provider!=='RESEND'||!Number.isInteger(receipt.statusCode)||receipt.statusCode<200||receipt.statusCode>=300||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(receipt.id||''))
    throw Error('NOTIFICATION_PROVIDER_RECEIPT_INVALID');
   state='SENT';
  }catch(error){
   receipt=undefined;
   state=error?.deliveryRejected===true&&error?.deliveryUnconfirmed!==true?'FAILED':'UNCERTAIN';
   reason=state==='FAILED'?'PROVIDER_REJECTED':'PROVIDER_OUTCOME_UNCONFIRMED';
  }
  const result=await store.changeNotification(id,current=>
   ['DISPATCHING','UNCERTAIN'].includes(current.state)&&current.leaseToken===owner
    ?{...current,state,...(receipt?{receipt}:{}),...(reason?{reason}:{}),finishedAt:now()}:null);
  if(!result)throw Error('NOTIFICATION_RECEIPT_PERSISTENCE_UNCONFIRMED');
  return {state:result.state,...(receipt?{receipt}:{})};
 }
 async function scan({pageToken='',limit=50}={}){
  const page=await store.listNotifications({pageSize:limit,pageToken});
  const results=[];
  for(const entry of page.entries)results.push({id:entry.id,...await run(entry.id)});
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
   const states=[];
   for(const entry of source.notificationContract.entries)states.push((await worker.run(entry.id)).state);
   return {...result,notificationDispatchStates:states};
  }catch{
   onError('NOTIFICATION_POST_COMMIT_RECONCILIATION_REQUIRED');
   return {...result,notificationRepairRequired:true,
    notificationDispatchState:'RECONCILIATION_REQUIRED'};
  }
 }});
}
