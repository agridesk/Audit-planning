import {readFileSync} from 'node:fs';
import {Script,createContext} from 'node:vm';

let scripts;
export function renderFrozenPlanningNotification20({event,payload,policy,items,createdAt}){
 const payloads=items||[payload];
 if(!policy.rendererRules||!policy.scopeColors||payloads.some(item=>
    !item||!Array.isArray(item.blocks)||!item.company||
    (!item.auditorUid&&(!/^CB_EXTENSION_(APPLIED|UNDONE)$/.test(item.eventType||'')||
     !item.companyUid||!item.obligationId||!item.actorUid)))||
    (items&&(!createdAt||!policy.timeZone)))
  throw Error('NOTIFICATION_FROZEN_RENDER_CONTEXT_REQUIRED');
 if(!scripts){
  const sources=JSON.parse(readFileSync(new URL('./notification-renderer-sources-20.json',import.meta.url),'utf8'));
  scripts=Object.entries(sources).map(([filename,source])=>new Script(source,{filename}));
 }
 // Only trusted, packaged template source is evaluated. No Apps Script data,
 // queue, transport or credential APIs are installed in the renderer context.
 const clock=createdAt||'2000-01-01T00:00:00Z';
 class FrozenDate extends Date{constructor(...args){super(...(args.length?args:[clock]));}}
 const formatDate=(date,timeZone,format)=>{
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone,
   day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
   .formatToParts(date).map(part=>[part.type,part.value]));
  const day=parts.day+'-'+parts.month+'-'+parts.year,time=parts.hour+':'+parts.minute;
  if(format==='dd-MM-yyyy')return day;
  if(format==='HH:mm')return time;
  if(format==='dd-MM-yyyy HH:mm')return day+' '+time;
  throw Error('NOTIFICATION_DATE_FORMAT_UNSUPPORTED');
 };
 let forbiddenRead=false;
 const spreadsheet=new Proxy({getSpreadsheetTimeZone:()=>policy.timeZone},{get(target,key){
  if(key in target)return target[key];
  forbiddenRead=true;throw Error('NOTIFICATION_RENDERER_DATA_READ_FORBIDDEN');
 }});
 const context=createContext({input:structuredClone({event,payload,policy,payloads}),
  Date:FrozenDate,Utilities:{formatDate},SpreadsheetApp:{getActiveSpreadsheet:()=>spreadsheet}},
  {codeGeneration:{strings:false,wasm:false}});
 for(const script of scripts)script.runInContext(context,{timeout:1000});
 const result=new Script(`
  NB_loadScopeColorMap_=function(){return input.policy.scopeColors;};
  NB_getRuleValue_=function(key,fallback){
   return Object.prototype.hasOwnProperty.call(input.policy.rendererRules,key)
    ?input.policy.rendererRules[key]:fallback;
  };
  var normalized=input.payloads.map(function(p){
   var event=p.eventType||p.type||input.event;
   return Object.assign({},p,{
    eventCode:event,cfg:p.config,title:NB_titleForEvent_(event),
    displayStatus:NB_displayResultStatus_(event,p.resultStatus,p.recipientRole),
    subject:NB_subjectForEvent_(event,p.company,p.auditId),
    nextSteps:NB_nextStepsForEvent_(event,p.recipientRole),
    locations:p.locations||[],scopes:p.scopes||[],companyComments:p.companyComments||'',
    includeComment:p.config.includeComment===true
   });
  });
  var first=normalized[0],profile=first.config.templateFamily,rendered;
  if(/^CB_EXTENSION_(APPLIED|UNDONE)$/.test(first.eventType||'')){
   if(normalized.length!==1)throw Error('NOTIFICATION_CB_GROUP_UNSUPPORTED');
   first.payload=input.payloads[0];
   if(first.payload.certificationBodyId==='ECAS')
    rendered=NB_renderEcasExtensionDigest_(first.recipientEmail,first);
   else {
    var table=CBN20_values_(null,input.policy.cbTemplates,
     ['TEMPLATE_KEY','ACTIVE','SUBJECT_TEMPLATE','TEXT_BODY']);
    rendered=CBN20_template_(table,'CB_EXTENSION_NOTIFICATION',first.payload.extensionDetails);
    rendered.htmlBody='<pre>'+rendered.body.replace(/[&<>"]/g,function(c){
     return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];
    })+'</pre>';
   }
  }
  else if(profile==='EXTERNAL_OPERATIONAL')
   rendered=NB_renderExternalOperationalDigest_(first.recipientEmail,normalized);
  else if(profile==='COMPACT_LIFECYCLE')
   rendered=NB_renderLifecycleDigest_(first.recipientEmail,normalized);
  else if(input.payloads.length>1)rendered=NB_renderOperationalDigest_(first.recipientEmail,normalized);
  else if(normalized.length!==1)throw Error('NOTIFICATION_IMMEDIATE_GROUP_UNSUPPORTED');
  else if(profile==='RICH_OPERATIONAL')rendered=NB_renderRichOperational_(first);
  else if(profile==='MANAGER_APPROVAL_OPERATIONAL')rendered=NB_renderManagerApprovalOperational_(first);
  else throw Error('NOTIFICATION_TEMPLATE_UNSUPPORTED');
  JSON.stringify(rendered);
 `).runInContext(context,{timeout:1000});
 if(forbiddenRead)throw Error('NOTIFICATION_RENDERER_DATA_READ_FORBIDDEN');
 return JSON.parse(result);
}
