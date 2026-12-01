import {readFileSync} from 'node:fs';
import {Script,createContext} from 'node:vm';

let scripts;
export function renderFrozenPlanningNotification20({event,payload,policy}){
 if(!['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR'].includes(event)||
    !policy.rendererRules||!policy.scopeColors||!Array.isArray(payload.blocks)||
    !payload.auditorUid||!payload.companyUid)
  throw Error('NOTIFICATION_FROZEN_RENDER_CONTEXT_REQUIRED');
 if(!scripts){
  const sources=JSON.parse(readFileSync(new URL('./notification-renderer-sources-20.json',import.meta.url),'utf8'));
  scripts=Object.entries(sources).map(([filename,source])=>new Script(source,{filename}));
 }
 // Only trusted, packaged template source is evaluated. No Apps Script data,
 // queue, transport or credential APIs are installed in the renderer context.
 const context=createContext({input:structuredClone({event,payload,policy})},
  {codeGeneration:{strings:false,wasm:false}});
 for(const script of scripts)script.runInContext(context,{timeout:1000});
 const result=new Script(`
  NB_loadScopeColorMap_=function(){return input.policy.scopeColors;};
  NB_getRuleValue_=function(key,fallback){
   return Object.prototype.hasOwnProperty.call(input.policy.rendererRules,key)
    ?input.policy.rendererRules[key]:fallback;
  };
  var p=input.payload,event=input.event;
  var n=Object.assign({},p,{
   eventCode:event,cfg:p.config,
   displayStatus:NB_displayResultStatus_(event,p.resultStatus,p.recipientRole),
   subject:NB_subjectForEvent_(event,p.company,p.auditId),
   nextSteps:NB_nextStepsForEvent_(event,p.recipientRole),
   locations:p.locations||[],companyComments:p.companyComments||''
  });
  JSON.stringify(event==='AUDIT_PLANNED_BY_MANAGER'
   ?NB_renderRichOperational_(n):NB_renderManagerApprovalOperational_(n));
 `).runInContext(context,{timeout:1000});
 return JSON.parse(result);
}
