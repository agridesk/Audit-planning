const clean=x=>String(x??'').trim();
export function hasVerifiedProductionEcasOrder20(snapshot){
 const {clientAttribution,importOrder}=snapshot??{};
 if([clientAttribution,importOrder].some(entry=>entry?.clientCode&&entry.clientCode!=='ECAS'))return false;
 return importOrder?.clientCode==='ECAS'&&Boolean(clean(importOrder.externalOrderId))||
  clientAttribution?.clientCode==='ECAS'&&clientAttribution.source==='OWNER_CONFIRMED_PROD_1_0_CUTOVER';
}
export function ecasProvisionedScopes20(headers,rows,requested){
 const code=headers.indexOf('ScopeCode'),provider=headers.indexOf('Provisioning source');
 if(code<0||provider<0)return [];
 const normalize=value=>clean(value).toUpperCase();
 return requested.filter(scope=>{
  const found=rows.filter(row=>normalize(row[code])===normalize(scope));
  return found.length===1&&normalize(found[0][provider])==='ECAS';
 });
}
export function previewEcasLifecycleIntent20(input){
 const action=clean(input?.action).toUpperCase(),auditId=clean(input?.auditId),reason=clean(input?.reason);
 if(!['CANCEL','REJECT'].includes(action))throw Error('ECAS_INTENT_ACTION_INVALID');
 if(!auditId)throw Error('ECAS_INTENT_AUDIT_REQUIRED');
 if(!reason)throw Error('ACTION_REASON_REQUIRED');
 const receipt=clean(input?.priorDeliveryReceipt),recipient=clean(input?.recipientEmail),schedule=input?.priorCommunicatedSchedule;
 const verified=input?.priorScheduleVerified===true;
 const order=input?.verifiedIncomingOrder;
 if(action==='REJECT'&&(!receipt||!verified||!schedule)&&order?.verified===true&&clean(order.auditId)===auditId){
  const reference=clean(order.reference),company=clean(order.company),orderRecipient=clean(order.recipientEmail);
  if(reference&&company&&orderRecipient)return{auditId,action,reason,eligible:true,decision:'VERIFIED_INCOMING_ECAS_ORDER',
   queueAllowed:false,recipientEmail:orderRecipient,incomingOrder:{reference,company,mpsNumber:clean(order.mpsNumber),
    scopes:Array.isArray(order.scopes)?order.scopes.map(clean).filter(Boolean):[]}};
 }
 if(!receipt||!verified||!schedule)return{auditId,action,reason,eligible:false,decision:'NO_VERIFIED_PRIOR_ECAS_COMMUNICATION',queueAllowed:false};
 if(!recipient)return{auditId,action,reason,eligible:false,decision:'ECAS_RECIPIENT_MISSING',queueAllowed:false};
 const scheduleId=clean(schedule.auditId),date=clean(schedule.date),auditorUid=clean(schedule.auditorUid),company=clean(schedule.company),mpsNumber=clean(schedule.mpsNumber),scopes=Array.isArray(schedule.scopes)?schedule.scopes.map(clean).filter(Boolean):[],blocks=Array.isArray(schedule.blocks)?schedule.blocks:[],hours=Number(schedule.hours);
 if(scheduleId!==auditId||!date||!auditorUid||!company||!mpsNumber||!scopes.length||!blocks.length||!blocks.every(b=>clean(b.date))||!Number.isFinite(hours)||hours<=0)return{auditId,action,reason,eligible:false,decision:'PRIOR_SCHEDULE_INCOMPLETE',queueAllowed:false};
 return{auditId,action,reason,eligible:true,decision:'PREVIEW_ONLY_REQUIRES_DURABLE_QUEUE_AND_IDEMPOTENCY',queueAllowed:false,recipientEmail:recipient,receipt,priorSchedule:{auditId:scheduleId,date,auditorUid,auditorName:clean(schedule.auditorName),auditorEmail:clean(schedule.auditorEmail),company,mpsNumber,scopes,blocks,hours}};
}
