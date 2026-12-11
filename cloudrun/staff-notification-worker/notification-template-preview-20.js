import {readFileSync,readdirSync} from 'node:fs';
import {createContext,Script} from 'node:vm';
import {createDevModelCResendDelivery20} from './planning-model-c-dev-resend-delivery-20.js';

const directory=new URL('./notification-renderers/',import.meta.url);
const scripts=readdirSync(directory).sort().map(filename=>
 new Script(readFileSync(new URL(filename,directory),'utf8'),{filename}));
const yes=value=>['YES','TRUE','1','ON'].includes(String(value).trim().toUpperCase());
const timeZone='Europe/Amsterdam';

function formatDate(date,zone,pattern){
 const options={timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
 const fields=Object.fromEntries(new Intl.DateTimeFormat('en-GB',options)
  .formatToParts(date).map(({type,value})=>[type,value]));
 return pattern.replace(/yyyy|dd|MM|HH|mm/g,token=>fields[
  {yyyy:'year',dd:'day',MM:'month',HH:'hour',mm:'minute'}[token]]);
}

function renderWithoutSheets(render,{reportDate}={}){
 let usedSpreadsheet=false;
 const context=createContext({
  Utilities:{formatDate:reportDate?()=>reportDate:formatDate},
  Session:{getScriptTimeZone:()=>timeZone},
  SpreadsheetApp:{getActiveSpreadsheet(){
   usedSpreadsheet=true;
   throw Error('NOTIFICATION_PREVIEW_SPREADSHEET_ACCESS');
  }}
 });
 for(const script of scripts)script.runInContext(context,{timeout:1000});
 if(reportDate)context.nrm2_getTz_=()=>timeZone;
 const result=render(context);
 if(usedSpreadsheet)throw Error('NOTIFICATION_PREVIEW_SPREADSHEET_ACCESS');
 return result;
}

export async function previewFirestoreNotification20({store,eventKey}){
 const {headers,rows}=await store.readTable('notification_config');
 const row=rows.find(item=>item.key===eventKey);
 if(!row)return null;
 const field=key=>row.cells[headers.indexOf(key)];
 const config={
  eventClass:field('EVENT_CLASS'),digestGroup:field('DIGEST_GROUP'),
  templateFamily:field('TEMPLATE_FAMILY'),templateKeyDefault:field('TEMPLATE_KEY_DEFAULT'),
  includeComment:yes(field('INCLUDE_COMMENT')),requireReason:yes(field('REQUIRE_REASON'))
 };
 return renderWithoutSheets(context=>context.NotificationTestMail20_Render_(eventKey,config,{},timeZone));
}

export function renderWeeklyNotificationHtml20({manager,auditorName,blocks,thresholds,scopeStyles,reportDate}){
 return renderWithoutSheets(context=>manager?context.nrm2_buildMail_(blocks,thresholds,scopeStyles):
  context.nra2_buildMail_(auditorName,blocks,thresholds,scopeStyles),{reportDate});
}

export function renderEcasApprovalDigest20(briefings){
 const eventKey='ECAS_AUDIT_APPROVAL_DIGEST';
 const config={templateFamily:'EXTERNAL_OPERATIONAL'};
 return renderWithoutSheets(context=>{
  const timestamp=new Date(briefings[0]?.renderedAt??NaN);
  if(Number.isFinite(timestamp.getTime()))context.NB_externalOperationalSubject_=()=>
   'Overzicht auditopdrachten Ecert — '+formatDate(timestamp,timeZone,'dd-MM-yyyy HH:mm');
  const items=briefings.map(briefing=>{
   const type=['ECAS_AUDIT_REJECTED_DIGEST','ECAS_AUDIT_CANCELLED_DIGEST'].includes(briefing.eventType)?briefing.eventType:
    briefing.auditorReassigned||briefing.scheduleReadjusted?'ECAS_AUDIT_CHANGED_DIGEST':eventKey;
   const locations=(briefing.locationChanges||[]).map(change=>`${change.date}: locatie ${change.from} → ${change.to}`);
   const ecasComment=locations.length?[briefing.ecasComment,...locations].filter(Boolean).join('\n'):briefing.ecasComment;
   return context.NB_normalizePayload_(type,{...briefing,ecasComment,eventType:type,
    resultStatus:type==='ECAS_AUDIT_CANCELLED_DIGEST'?'Cancelled':'Accepted',
    skipAuditBriefing:true,validation:{},scopePresentation:{},renderTimeZone:timeZone},config);
  });
  return context.NB_renderExternalOperationalDigest_('',items);
 });
}

export async function sendFirestoreNotificationTest20({store,eventKey,testRecipient,apiKey,dedupeKey,fetchImpl}){
 const {headers,rows}=await store.readTable('notification_delivery_settings');
 const devColumn=headers.indexOf('DEV');
 const settings=new Map(rows.map(row=>[row.key,String(row.cells[devColumn]??'').trim()]));
 const recipient=String(testRecipient??'').trim().toLowerCase();
 if(devColumn<0||settings.get('DEV_NOTIFICATION_MODE')!=='TEST_TO_SELF'||
    !yes(settings.get('SEND_NOTIFICATIONS'))||!recipient||settings.get('DEV_TEST_EMAIL')?.toLowerCase()!==recipient)
  return {ok:false,error:'DEV_TEST_DELIVERY_POLICY_REJECTED'};
 const preview=await previewFirestoreNotification20({store,eventKey});
 if(!preview)return {ok:false,error:'UNKNOWN_NOTIFICATION_EVENT'};
 const deliver=createDevModelCResendDelivery20({apiKey,allowedRecipients:[recipient],fetchImpl});
 try{
  const result=await deliver({payload:{recipientEmail:recipient,subject:'[DEV TEST] '+preview.subject,
   body:preview.body,htmlBody:preview.htmlBody}},{dedupeKey});
  return {ok:true,eventKey,deliveryStatus:'PROVIDER_ACCEPTED',providerId:result.providerMessageId};
 }catch(error){
  if(error.permanent)throw error;
  return {ok:true,eventKey,deliveryStatus:'UNCONFIRMED'};
 }
}
