const endpoint='https://api.resend.com/emails';
const sender='Agri Quality Assurance <planning@agriqa.es>';
const address=/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/;
const error=(message,permanent=false)=>Object.assign(Error(message),{permanent});
const normalized=value=>String(value??'').trim().toUpperCase();
const enabled=value=>['YES','TRUE','1','ON'].includes(normalized(value));

export const weeklyDigestEventKeys20=Object.freeze({
 MANAGER:Object.freeze(['WEEKLY_MANAGER_PENDING_PLANNING','WEEKLY_MANAGER_COMING_UP','BIRTHDATE_CERTIFICATE_EMPTY','EXPIRY_ALERT']),
 AUDITOR:Object.freeze(['WEEKLY_AUDITOR_COMING_UP','WEEKLY_AUDITOR_PENDING_PLANNING','WEEKLY_AUDITOR_PENDING_ACCEPTANCE','WEEKLY_AUDITOR_PENDING_COMPLETION'])
});

export async function readDevModelCNotificationPolicy20({store,testRecipient}){
 const [settings,config]=await Promise.all([
  store.readTable('notification_delivery_settings'),store.readTable('notification_config')
 ]);
 const devColumn=settings.headers.indexOf('DEV');
 const fields=['ACTIVE','SEND_EMAIL','LOG_ONLY','BUFFER_MINUTES'].map(name=>config.headers.indexOf(name));
 if(devColumn<0||fields.some(index=>index<0))throw Error('MODEL_C_DEV_NOTICE_POLICY_SCHEMA');
 const values=new Map(settings.rows.map(row=>[row.key,row.cells[devColumn]]));
 const mode=normalized(values.get('DEV_NOTIFICATION_MODE'));
 const send=normalized(values.get('SEND_NOTIFICATIONS'));
 if(!['OFF','DRY_RUN','TEST_TO_SELF'].includes(mode)||!['YES','TRUE','1','ON','NO','FALSE','0','OFF'].includes(send))
  throw Error('MODEL_C_DEV_NOTICE_POLICY_INVALID');
 const to=String(testRecipient??'').trim().toLowerCase();
 if(mode==='TEST_TO_SELF'&&enabled(send)&&(!address.test(to)||String(values.get('DEV_TEST_EMAIL')??'').trim().toLowerCase()!==to))
  throw Error('MODEL_C_DEV_NOTICE_TEST_RECIPIENT_MISMATCH');
 const events=new Map(config.rows.map(row=>[row.key,fields.map(index=>row.cells[index])]));
 return (event,{createdAt}={})=>{
  if(mode!=='TEST_TO_SELF'||!enabled(send))return false;
  if(event.kind==='DEV_WEEKLY_NOTIFICATION'){
   const keys=weeklyDigestEventKeys20[event.payload?.role];
   if(!Array.isArray(keys)||String(event.payload.recipientEmail??'').trim().toLowerCase()!==to)
    throw error('WEEKLY_DIGEST_ENVELOPE_INVALID',true);
   return keys.some(key=>{
    const [active,sendEmail,logOnly]=events.get(key)??[];
    return enabled(active)&&enabled(sendEmail)&&!enabled(logOnly);
   });
  }
  const {action,eventType}=event.payload??{};
  const key=event.kind==='MODEL_C_CERTIFICATION_NOTIFICATION'?
   ({EXT_APPLY:'CB_EXTENSION_APPLIED',EXT_UNDO:'CB_EXTENSION_UNDONE'}[action]||''):
   normalized(eventType||(action==='REJECT'?'AUDIT_REJECTED_BY_MANAGER':''));
  const transferPolicy={AUDIT_TRANSFERRED_FROM_AUDITOR:'AUDIT_CANCELLED_BY_MANAGER',AUDIT_TRANSFERRED_TO_AUDITOR:'AUDIT_PLANNED_BY_MANAGER'};
  const eventPolicy=events.get(key)??events.get(transferPolicy[key]);
  if(!eventPolicy)throw error('MODEL_C_DEV_NOTICE_EVENT_POLICY_MISSING',true);
  const [active,sendEmail,logOnly,buffer]=eventPolicy;
  if(!enabled(active)||!enabled(sendEmail)||enabled(logOnly))return false;
  if(event.kind==='DEV_ECAS_APPROVAL_BATCH'&&Number.isSafeInteger(event.payload.closesAt))
   return {notBefore:event.payload.closesAt};
  const minutes=event.payload?.automaticReadjust===true?10:Number(buffer),created=Date.parse(createdAt);
  if(!Number.isInteger(minutes)||minutes<0||minutes>1440||!Number.isFinite(created))
   throw error('MODEL_C_DEV_NOTICE_BUFFER_INVALID',true);
  return {notBefore:created+minutes*60_000};
 };
}

export function createDevModelCResendDelivery20({apiKey,allowedRecipients,fetchImpl=fetch,idempotencyNamespace='ams-model-c-dev'}={}){
 const allowed=new Set((allowedRecipients??[]).map(email=>email.trim().toLowerCase()));
 if(!apiKey||!allowed.size||[...allowed].some(email=>!address.test(email)))
  throw Error('MODEL_C_DEV_MAIL_CONFIG_INVALID');
 if(!/^[a-z0-9-]{1,48}$/.test(idempotencyNamespace))throw Error('MODEL_C_MAIL_NAMESPACE_INVALID');

 return async function deliver(event,{dedupeKey}){
  const {recipientEmail,subject,body,htmlBody}=event.payload??{};
  if(typeof recipientEmail!=='string'||!allowed.has(recipientEmail.trim().toLowerCase())||
     typeof subject!=='string'||!subject.trim()||typeof body!=='string'||!body.trim())
   throw error('MODEL_C_DEV_MAIL_ENVELOPE_INVALID',true);
  if(!/^[a-f0-9]{64}$/.test(dedupeKey))throw error('MODEL_C_DEV_MAIL_KEY_INVALID',true);
  const response=await fetchImpl(endpoint,{
   method:'POST',
   headers:{authorization:'Bearer '+apiKey,'content-type':'application/json','Idempotency-Key':idempotencyNamespace+'/'+dedupeKey},
   body:JSON.stringify({from:sender,to:[recipientEmail.trim()],subject,text:body,
    ...(typeof htmlBody==='string'&&htmlBody.trim()?{html:htmlBody}:{})}),
   signal:AbortSignal.timeout(10_000)
  });
  const result=await response.json().catch(()=>({}));
  if(response.ok&&typeof result.id==='string'&&result.id)return {providerMessageId:result.id};
  const retryable=response.ok||response.status===408||response.status===429||response.status>=500||
   response.status===409&&result.name==='concurrent_idempotent_requests';
  throw error('MODEL_C_DEV_MAIL_HTTP_'+response.status,!retryable);
 };
}

export function createDevModelCTestDelivery20({apiKey,testRecipient,fetchImpl=fetch,renderEcasApproval}={}){
 const to=String(testRecipient??'').trim().toLowerCase();
 const deliver=createDevModelCResendDelivery20({apiKey,allowedRecipients:[to],fetchImpl});
 return async (event,context)=>{
  const payload=event.payload??{};
  if(event.kind==='DEV_WEEKLY_NOTIFICATION')return deliver(event,context);
  if(event.kind==='DEV_ECAS_APPROVAL_BATCH')return deliver({...event,payload:{...payload,
   recipientEmail:to,subject:'[DEV TEST] '+payload.subject}},context);
  if(['ECAS_AUDIT_APPROVAL_DIGEST','ECAS_AUDIT_REJECTED_DIGEST'].includes(payload.eventType)&&payload.ecasBriefing&&renderEcasApproval){
   const rendered=await renderEcasApproval([payload.ecasBriefing]);
   return deliver({...event,payload:{...rendered,recipientEmail:to,subject:'[DEV TEST] '+rendered.subject}},context);
  }
  const reject=event.kind==='MODEL_C_LIFECYCLE_NOTIFICATION'&&payload.action==='REJECT';
  const extension=event.kind==='MODEL_C_CERTIFICATION_NOTIFICATION'&&['EXT_APPLY','EXT_UNDO'].includes(payload.action);
  const extensionLabel=payload.action==='EXT_APPLY'?'Audit extension applied':'Audit extension undone';
  if(extension&&(!payload.auditId||!Array.isArray(payload.changes)||payload.changes.length!==1||
     !payload.changes[0]?.scopeCode||!payload.changes[0]?.before||!payload.changes[0]?.after))
   throw error('MODEL_C_DEV_EXTENSION_ENVELOPE_INVALID',true);
  const subject=reject?'Audit rejected by manager – '+payload.company+' – '+payload.auditId:
   extension?extensionLabel+' – '+payload.auditId:payload.subject;
  const body=reject?['Audit rejected by manager','Company: '+payload.company,'Audit ID: '+payload.auditId,
   'Scopes: '+(payload.scopeCodes??[]).join(', '),'Comment: '+payload.reason].join('\n'):
   extension?[extensionLabel,'Audit ID: '+payload.auditId,'Scope: '+payload.changes[0].scopeCode,
    'Previous expiry: '+payload.changes[0].before,'New expiry: '+payload.changes[0].after].join('\n'):payload.body;
  return deliver({...event,payload:{recipientEmail:to,subject:subject?'[DEV TEST] '+subject:subject,body}},context);
 };
}
