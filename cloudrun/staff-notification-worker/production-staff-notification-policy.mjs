const enabled=value=>['YES','TRUE','ON','1'].includes(String(value??'').trim().toUpperCase());
const text=value=>String(value??'').trim();
const mailbox=value=>text(value).toLowerCase();
const address=/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/;
const fail=message=>{throw Object.assign(Error(message),{permanent:true});};
const targetRoles=new Map([['MANAGER','manager'],['MANAGER_DEFAULT','manager'],['AUDITOR','auditor'],
 ['AUDITOR_ASSIGNED','auditor'],['AUDITOR_DEFAULT','auditor']]);
const transferAliases={AUDIT_TRANSFERRED_FROM_AUDITOR:'AUDIT_CANCELLED_BY_MANAGER',AUDIT_TRANSFERRED_TO_AUDITOR:'AUDIT_PLANNED_BY_MANAGER'};
const ecasEvents=new Set(['ECAS_AUDIT_APPROVAL_DIGEST','ECAS_AUDIT_CHANGED_DIGEST',
 'ECAS_AUDIT_CANCELLED_DIGEST','ECAS_AUDIT_REJECTED_DIGEST']);
export const isProductionEcasNotice=event=>ecasEvents.has(event.payload?.eventType);
const extensionEventKeys={EXT_APPLY:'CB_EXTENSION_APPLIED',EXT_UNDO:'CB_EXTENSION_UNDONE'};
export const isProductionExtensionNotice=event=>event.kind==='MODEL_C_CERTIFICATION_NOTIFICATION'&&
 Object.hasOwn(extensionEventKeys,event.payload?.action);
const ownerMailbox='rombouts@agridesk.com';

function attributedToEcas(audit){
 const confirmed=audit?.snapshot?.clientAttribution;
 const imported=audit?.snapshot?.importOrder;
 return confirmed?.clientCode==='ECAS'&&confirmed.source==='OWNER_CONFIRMED_PROD_1_0_CUTOVER'&&
  confirmed.receipt==='projects/audit-management-system-2-prod/databases/(default)/documents/ams20_operational_imports/current_audit_client_confirmation'||
  imported?.clientCode==='ECAS'&&Boolean(text(imported.externalOrderId));
}
export async function verifyProductionEcasNotice(event,readAudit){
 const payload=event.payload??{},briefing=payload.ecasBriefing;
 if(payload.ecasSwapBriefings)return Boolean(await readProductionEcasSwap(event,readAudit));
 const auditId=briefing?.auditId;
 if(!isProductionEcasNotice(event)||!auditId||payload.auditId&&payload.auditId!==auditId)return false;
 const audit=await readAudit(auditId);
 return audit?.auditId===auditId&&attributedToEcas(audit);
}

export async function readProductionEcasSwap(event,readAudit){
 const payload=event.payload??{},briefings=payload.ecasSwapBriefings;
 if(event.kind!=='MODEL_C_LIFECYCLE_NOTIFICATION'||payload.eventType!=='ECAS_AUDIT_CHANGED_DIGEST'||
   !Array.isArray(briefings)||briefings.length!==2||!text(payload.externalReason)||!text(payload.operationId)||
   new Set(briefings.map(briefing=>briefing?.auditId)).size!==2)return null;
 const schedule=blocks=>JSON.stringify(blocks?.map(({date,start,end,executionType,execLoc})=>[date,start,end,executionType,execLoc]));
 const verified=await Promise.all(briefings.map(async briefing=>{
  if(!briefing?.auditId||!text(briefing.company)||!briefing.scopes?.length||!briefing.previousBlocks?.length||
    briefing.previousBlocks.length!==briefing.blocks?.length)return false;
  const audit=await readAudit(briefing.auditId);
  return attributedToEcas(audit)&&audit.auditId===briefing.auditId&&audit.revision===briefing.revision&&
   audit.ecasApprovalOperationId===payload.operationId&&audit.auditorId===briefing.auditorUid&&
   audit.snapshot?.status==='Accepted'&&schedule(audit.blocks)===schedule(briefing.blocks);
 }));
 return verified.every(Boolean)?briefings:null;
}

export function renderProductionEcasSwap(briefings,reason,roster){
 const times=blocks=>blocks.map(({date,start,end})=>date+' '+start+'–'+end).join(', ');
 return {subject:'Gewijzigde auditplanning Ecert',body:[
  'De geplande datums van deze twee audits zijn gewisseld.',
  ...briefings.map(briefing=>[
   [briefing.company,briefing.mpsNumber?'MPS '+briefing.mpsNumber:'',briefing.auditorName||
    roster.find(person=>person.auditorId===briefing.auditorUid)?.displayName].filter(Boolean).join(' · '),
   'Scopes: '+briefing.scopes.join(', '),'Voorheen: '+times(briefing.previousBlocks),'Nieuw: '+times(briefing.blocks)
  ].join('\n')),'Reden: '+text(reason)
 ].join('\n\n')};
}

export async function readProductionEcasExtension(event,{readAudit,readOutbox}){
 if(!isProductionExtensionNotice(event))return null;
 const {auditId,operationId,action,companyUid,changes}=event.payload;
 if(!auditId||!operationId||!companyUid||changes?.length!==1)return null;
 const {scopeCode,obligationId,before,after}=changes[0];
 if(!scopeCode||!obligationId||![before,after].every(value=>/^\d{4}-\d{2}-\d{2}$/.test(value))||
   (action==='EXT_APPLY'?before>=after:before<=after))return null;
 const [audit,operation]=await Promise.all([readAudit(auditId),readOutbox(operationId)]);
 if(audit?.auditId!==auditId||!attributedToEcas(audit)||
   operation?.operationId!==operationId||operation.auditId!==auditId||operation.action!==action||
   operation.state!=='PROJECTED'||operation.modelCExtension?.companyUid!==companyUid)return null;
 const saved=operation.modelCExtension.changes?.find(change=>change.obligationId===obligationId);
 if(saved?.scopeCode!==scopeCode||saved.before?.effectiveExpiry!==before||saved.after?.effectiveExpiry!==after)return null;
 const {headers,row}=operation.snapshot;
 const company=text(row[headers.indexOf('Company')]);
 if(!company||text(row[headers.indexOf('Company_UID')])!==companyUid)return null;
 return {company,companyUid,scopeCode,before,after,action};
}

export function productionStaffNotificationPolicy({settings,configuration,roster,liveStaffEnabled=false,ecasOwnerEnabled=false,now=Date.now}){
 const records=(table,required)=>{
  if(!Array.isArray(table?.rows)||table.meta?.stale||required.some(h=>table.headers.indexOf(h)<0))
   fail('PROD_MAIL_REFERENCE_INVALID');
  return table.rows.map(({cells})=>Object.fromEntries(required.map(h=>[h,cells[table.headers.indexOf(h)]])));
 };
 const values=new Map(records(settings,['KEY','PROD']).map(r=>[r.KEY,r.PROD]));
 const mode=text(values.get('PROD_NOTIFICATION_MODE'));
 const send=text(values.get('SEND_NOTIFICATIONS')).toUpperCase();
 if(!['OFF','DRY_RUN','TEST_TO_SELF','STAFF_ONLY'].includes(mode)||!['YES','NO'].includes(send))fail('PROD_MAIL_MODE_INVALID');
 const fallback=mailbox(values.get('PROD_TEST_EMAIL'));
 if(ecasOwnerEnabled&&fallback!==ownerMailbox)fail('PROD_ECAS_OWNER_MAILBOX_MISMATCH');
 if(mode==='STAFF_ONLY'&&!liveStaffEnabled&&send==='YES')fail('PROD_STAFF_MAIL_NOT_RELEASED');
 if(mode==='TEST_TO_SELF'&&send==='YES'&&!address.test(fallback))fail('PROD_TEST_MAILBOX_NOT_CONFIGURED');
 const rows=records(configuration,['EVENT_KEY','ACTIVE','SEND_EMAIL','LOG_ONLY','RECIPIENT_TARGET','BUFFER_MINUTES']);
 const ruleByKey=new Map(rows.map(r=>[r.EVENT_KEY,r]));
 if(ruleByKey.size!==rows.length)fail('PROD_MAIL_RULE_DUPLICATE');
 const active=roster.filter(r=>r.active===true&&['manager','auditor'].includes(r.role));
 const staff=new Map(active.map(r=>[mailbox(r.email),r]));
 const byUid=new Map(active.map(r=>[r.auditorId,r]));
 const managers=active.filter(r=>r.role==='manager');
 const completionRecipient=managers.length===1?managers[0].email:'';
 if(staff.size!==active.length||byUid.size!==active.length||[...staff.keys()].some(e=>!address.test(e)))fail('PROD_MAIL_STAFF_ROSTER_INVALID');
 const running=send==='YES'&&['TEST_TO_SELF','STAFF_ONLY'].includes(mode);
 function routing(event,{verifiedEcas=false}={}){
  const p=event.payload??{};
  const extension=isProductionExtensionNotice(event);
  const key=extension?extensionEventKeys[p.action]:text(p.eventType||(p.action==='REJECT'?'AUDIT_REJECTED_BY_MANAGER':''));
  const rule=ruleByKey.get(key)??ruleByKey.get(transferAliases[key]);
  if(!rule)return {state:'HOLD_POLICY'};
  if(!enabled(rule.ACTIVE)||!enabled(rule.SEND_EMAIL)||enabled(rule.LOG_ONLY))return {state:'SUPPRESS'};
  const buffer=p.automaticReadjust===true?10:Number(rule.BUFFER_MINUTES);
  if(!Number.isInteger(buffer)||buffer<0||buffer>1440)fail('PROD_MAIL_BUFFER_INVALID');
  if(extension){
   return ecasOwnerEnabled&&verifiedEcas&&rule.RECIPIENT_TARGET==='SCOPE_CERTIFICATION_BODY'?
    {state:'ECAS_OWNER',to:ownerMailbox,buffer}:{state:'HOLD_EXTERNAL'};
  }
  if(isProductionEcasNotice(event)){
   return ecasOwnerEnabled&&verifiedEcas&&(p.ecasBriefing||p.ecasSwapBriefings)?
    {state:'ECAS_OWNER',to:ownerMailbox,buffer}:{state:'HOLD_EXTERNAL'};
  }
  const role=targetRoles.get(rule.RECIPIENT_TARGET);
  if(!role)return {state:'HOLD_EXTERNAL'};
  const defaultRecipient=key==='AUDIT_COMPLETED'?completionRecipient:
   p.action==='REJECT'?byUid.get(p.auditorUid)?.email:'';
  const to=mailbox(p.recipientEmail||defaultRecipient);
  const person=staff.get(to);
  if(person?.role!==role)return {state:'HOLD_RECIPIENT'};
  return {state:'STAFF',to:mode==='TEST_TO_SELF'?fallback:to,buffer};
 }
 function decide(event,{createdAt,verifiedEcas}={}){
  const route=routing(event,{verifiedEcas});
  if(route.state==='SUPPRESS')return false;
  if(!['STAFF','ECAS_OWNER'].includes(route.state))return {notBefore:now()+60*60_000};
  const created=Date.parse(createdAt);
  if(!Number.isFinite(created))fail('PROD_MAIL_TIMESTAMP_INVALID');
  return {notBefore:created+route.buffer*60_000};
 }
 function envelope(event,{verifiedEcas=false,rendered}={}){
  const route=routing(event,{verifiedEcas}),p=event.payload??{};
  if(!running||!['STAFF','ECAS_OWNER'].includes(route.state))fail('PROD_MAIL_ROUTE_NOT_AUTHORIZED');
  if(route.state==='ECAS_OWNER'){
   if(!text(rendered?.subject)||!text(rendered?.body))fail('PROD_ECAS_RENDER_REQUIRED');
   return {...event,payload:{...rendered,recipientEmail:route.to,
    subject:mode==='TEST_TO_SELF'?'[AMS 2.0 TEST] '+rendered.subject:rendered.subject}};
  }
  const reject=p.action==='REJECT';
  const subject=text(p.subject)||(reject&&p.company&&p.auditId?`Audit rejected by manager – ${p.company} – ${p.auditId}`:'');
  const body=text(p.body)||(reject&&p.reason?`Audit rejected by manager\nCompany: ${p.company}\nAudit ID: ${p.auditId}\nReason: ${p.reason}`:'');
  if(!subject||!body)fail('PROD_MAIL_BODY_MISSING');
  return {...event,payload:{recipientEmail:route.to,subject:mode==='TEST_TO_SELF'?'[AMS 2.0 TEST] '+subject:subject,body}};
 }
 const allowedRecipients=mode==='TEST_TO_SELF'?[fallback]:[...staff.keys()];
 if(ecasOwnerEnabled&&!allowedRecipients.includes(ownerMailbox))allowedRecipients.push(ownerMailbox);
 return {mode,running,decide,routing,envelope,allowedRecipients};
}
