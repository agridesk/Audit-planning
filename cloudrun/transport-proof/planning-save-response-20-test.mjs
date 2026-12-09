import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {classifyPlanningSaveResponse20,handlePlanningSaveResponse20} from './planning-save-response-20.js';

const r5Source=readFileSync(new URL('./server-r5.js',import.meta.url),'utf8');

function runClient(mode,httpOk,payload,wrapped){
 const state={completed:false,locked:false,disabled:false,buttonText:'Save planning',
  status:'',statusClass:'',closeCount:0,reloadCount:0,parent:null};
 const ui={
  setStatus(message,cls){state.status=message;state.statusClass=cls;},
  setSaveState(disabled,label){state.disabled=disabled;state.buttonText=label;},
  markCommitted(){state.completed=true;state.locked=false;},
  lockRetry(){state.locked=true;},
  projectedMessage(result){return 'Saved · '+(result.newStatus||'Approved');},
  notifyParent(receipt){state.parent={commitStatus:receipt.commitStatus,projectionStatus:receipt.projectionStatus,state:receipt.state};},
  closeEditor(){state.closeCount++;},
  reload(){state.reloadCount++;}
 };
 let receipt;
 assert.doesNotThrow(()=>{receipt=handlePlanningSaveResponse20(httpOk,payload,wrapped,ui);},
  mode+' client response path must not throw');
 return {state,receipt};
}

async function runActualSave(mode,payload){
 const helperStart=r5Source.indexOf('function closePlanningEditor20(){');
 const helperEnd=r5Source.indexOf('\nfunction selectedCandidate()',helperStart);
 const saveStart=r5Source.indexOf('async function save(){syncVisibleSlotEditors();');
 const saveEnd=r5Source.indexOf('\n  function loadWorkspace20(){',saveStart);
 assert.ok(helperStart>=0&&helperEnd>helperStart&&saveStart>=0&&saveEnd>saveStart,
  'actual Save functions must be available for execution');
 const source=r5Source.slice(helperStart,helperEnd)+'\n'+r5Source.slice(saveStart,saveEnd);
 const state={calls:[],logs:[],timers:[],parent:null,closed:false,status:'',statusClass:'',error:''};
 const elements={
  '#save':{disabled:false,textContent:'Save planning'},
  '#auditor':{value:'auditor@example.test',selectedOptions:[{textContent:'Test Auditor'}]},
  '#executionExceptionApproved':{checked:false}
 };
 const candidate={auditorId:'auditor-uid-1',name:'Test Auditor'};
 let clock=0;
 const sandbox={
  mode,payload,state,elements,source,handlePlanningSaveResponse20,
  auditId:'AUD-TEST',actorRole:'manager',batchDraft:false,
  composition20:mode==='Single'?null:{
   groupIndex:1,groupDrafts:[{obligationIds:['abc']},{obligationIds:['gap','grasp'],auditorUid:'auditor-uid-1',blocks:[]}],
   mode,sourceRevision:'revision-1',selectedScope:'obligation-1',
   auditorIds:new Map([['auditor@example.test','auditor-uid-1']])
  },
  saveCompleted:false,saveOutcomeBlocked20:false,
  model:{data:{audit:{sourceRevision:'revision-1',companyPlanningSet:[]}}},
  candidate,
  draftBlocks:[{date:'2027-03-12',start:'09:00',end:'10:00'}],
  visitAuditIds:new Set(),auditorUidMap20:new Map([['auditor@example.test','auditor-uid-1']]),
  q(selector){return elements[selector]||(elements[selector]={});},
  syncVisibleSlotEditors(){},
  warningMessages(){return[];},
  selectedCandidate(){return candidate;},
  scopePlanningValid20(){return true;},
  isGroupedPlanning20(){return mode==='GROUPED';},
  captureGroup20(){},
  scopeAllocationDraft20(){return{ok:true,allocations:[]};},
  separateVisitsDraft20(){return[{obligationId:'obligation-1',auditorEmail:'auditor@example.test',
   blocks:[{date:'2027-03-12',start:'09:00',end:'10:00'}]}];},
  setStatus(message,cls){state.status=message;state.statusClass=cls;},
  setTimeout(fn,delay){state.timers.push({fn,delay});return state.timers.length;},
  confirm(){return true;},
  planningTarget(){return 1;},
  plannedHours(){return 1;},
  devLog(event,data){state.logs.push({event,data});},
  performance:{now(){clock+=1;return clock;}},
  location:{origin:'https://planning.example.test',href:''},
  window:{closed:false,opener:{closed:false,postMessage(message){state.parent=message;}},
   close(){state.closed=true;this.closed=true;}},
  async fetch(route,options){state.calls.push({route,options});return{ok:true,json:async()=>payload};}
 };
 const completed=await runInNewContext(`(async()=>{let saveCompleted=false,saveOutcomeBlocked20=false;function  validate(){if(saveCompleted||saveOutcomeBlocked20){elements['#save'].disabled=true;return false;}elements['#save'].disabled=false;return true;}\n${source}\nawait save();const requestsAfterFirst=state.calls.length;await save();return{requestsAfterFirst,requestsAfterSecond:state.calls.length,completed:saveCompleted,blocked:saveOutcomeBlocked20};})()`,sandbox);
 for(const timer of state.timers)timer.fn();
 return{state,completed,elements};
}

const single=runClient('Single',true,{ok:true,result:{
 success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED',newStatus:'Approved'
}},true);
assert.equal(single.receipt.state,'PROJECTED');
assert.equal(single.state.completed,true);
assert.equal(single.state.disabled,true);
assert.equal(single.state.buttonText,'Saved');
assert.equal(single.state.status,'Saved · Approved');
assert.equal(single.state.closeCount,1);
assert.equal(single.state.parent.projectionStatus,'PROJECTED');
assert.equal(!single.state.completed&&!single.state.locked,false,
 'a confirmed Single commit cannot be submitted again');

const actualSingle=await runActualSave('Single',{ok:true,result:{
 success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED',newStatus:'Approved'
}});
assert.equal(actualSingle.state.logs.some(x=>x.event==='[SAVE_ERROR]'),false);
assert.equal(actualSingle.completed.requestsAfterFirst,1);
assert.equal(actualSingle.completed.requestsAfterSecond,1);
assert.equal(actualSingle.completed.completed,true);
assert.equal(actualSingle.elements['#save'].disabled,true);
assert.equal(actualSingle.state.parent.projectionStatus,'PROJECTED');
assert.equal(actualSingle.state.closed,true);
assert.equal(JSON.parse(actualSingle.state.calls[0].options.body).auditorUid,'auditor-uid-1');

const actualSinglePending=await runActualSave('Single',{ok:true,result:{
 success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTION_PENDING'
}});
assert.equal(actualSinglePending.state.logs.some(x=>x.event==='[SAVE_ERROR]'),false);
assert.equal(actualSinglePending.completed.requestsAfterSecond,1);
assert.equal(actualSinglePending.state.statusClass,'warn');
assert.equal(actualSinglePending.state.parent.projectionStatus,'PROJECTION_PENDING');
assert.equal(actualSinglePending.state.closed,true);

const together=runClient('Together',true,{
 success:true,commitStatus:'COMMITTED',status:'PROJECTION_PENDING',projection:'PROJECTION_PENDING'
},false);
assert.equal(together.receipt.state,'PROJECTION_PENDING');
assert.equal(together.state.completed,true);
assert.equal(together.state.disabled,true);
assert.equal(together.state.buttonText,'Committed · projection pending');
assert.match(together.state.status,/projection is pending/i);
assert.equal(together.state.parent.projectionStatus,'PROJECTION_PENDING');
assert.equal(together.state.closeCount,1);
assert.equal(!together.state.completed&&!together.state.locked,false,
 'a confirmed Together commit cannot be submitted again');

const actualTogether=await runActualSave('TOGETHER',{
 success:true,commitStatus:'COMMITTED',status:'PROJECTION_PENDING',projection:'PROJECTION_PENDING'
});
assert.equal(actualTogether.state.logs.some(x=>x.event==='[SAVE_ERROR]'),false);
assert.equal(actualTogether.completed.requestsAfterFirst,1);
assert.equal(actualTogether.completed.requestsAfterSecond,1);
assert.equal(actualTogether.completed.completed,true);
assert.equal(actualTogether.state.statusClass,'warn');
assert.equal(actualTogether.state.parent.commitStatus,'COMMITTED');
assert.equal(actualTogether.state.parent.projectionStatus,'PROJECTION_PENDING');
assert.equal(actualTogether.state.closed,true);
assert.equal(JSON.parse(actualTogether.state.calls[0].options.body).auditorUid,'auditor-uid-1');

const separately=runClient('Separately',true,{
 success:true,authority:'FIRESTORE',projection:'PROJECTED',operationId:'op-1'
},false);
assert.equal(separately.receipt.state,'PROJECTED');
assert.equal(separately.receipt.commitStatus,'COMMITTED');
assert.equal(separately.state.completed,true);
assert.equal(separately.state.closeCount,1);
assert.equal(separately.state.parent.commitStatus,'COMMITTED');
assert.equal(separately.state.parent.projectionStatus,'PROJECTED');

const actualSeparately=await runActualSave('SEPARATELY',{
 success:true,authority:'FIRESTORE',projection:'PROJECTED',operationId:'op-1',auditIds:['visit-1']
});
assert.equal(actualSeparately.state.logs.some(x=>x.event==='[SAVE_ERROR]'),false);
assert.equal(actualSeparately.completed.requestsAfterFirst,1);
assert.equal(actualSeparately.completed.requestsAfterSecond,1);
assert.equal(actualSeparately.completed.completed,true);
assert.equal(actualSeparately.state.statusClass,'ok');
assert.equal(actualSeparately.state.parent.commitStatus,'COMMITTED');
assert.equal(actualSeparately.state.parent.projectionStatus,'PROJECTED');
assert.equal(actualSeparately.state.closed,true);
assert.equal(JSON.parse(actualSeparately.state.calls[0].options.body).visits[0].auditorUid,'auditor-uid-1');

const actualSeparateReplay=await runActualSave('SEPARATELY',{
 success:true,idempotent:true,sourceAuditId:'AUD-TEST',operationId:'op-replay'
});
assert.equal(actualSeparateReplay.state.logs.some(x=>x.event==='[SAVE_ERROR]'),false);
assert.equal(actualSeparateReplay.completed.completed,true);
assert.equal(actualSeparateReplay.state.parent.projectionStatus,'PROJECTED');
assert.equal(actualSeparateReplay.state.closed,true);

const actualSeparateUnknown=await runActualSave('SEPARATELY',{
 success:true,operationId:'op-unknown'
});
assert.equal(actualSeparateUnknown.state.logs.some(x=>x.event==='[SAVE_ERROR]'),false);
assert.equal(actualSeparateUnknown.completed.requestsAfterFirst,1);
assert.equal(actualSeparateUnknown.completed.requestsAfterSecond,1);
assert.equal(actualSeparateUnknown.completed.completed,false);
assert.equal(actualSeparateUnknown.completed.blocked,true);
assert.equal(actualSeparateUnknown.state.statusClass,'warn');
assert.equal(actualSeparateUnknown.state.parent,null);
assert.equal(actualSeparateUnknown.state.closed,false);

for(const code of ['PLANNING_ATOMIC_SOURCE_REVISION_CONFLICT','PLANNING_SOURCE_REVISION_CONFLICT']){
 const conflict=runClient('Single conflict',false,{ok:false,error:code},true);
 assert.equal(conflict.receipt.state,'REVISION_CONFLICT');
 assert.equal(conflict.state.reloadCount,1);
 assert.equal(conflict.state.closeCount,0);
 assert.equal(conflict.state.completed,false);
}

const pending=classifyPlanningSaveResponse20(true,{ok:true,result:{
 success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTION_PENDING'
}});
assert.equal(pending.state,'PROJECTION_PENDING');
assert.equal(pending.fullSuccess,false);
assert.equal(pending.closeEditor,true);
assert.match(pending.message,/projection is pending/i);

const recovery=classifyPlanningSaveResponse20(true,{ok:true,result:{
 success:true,commitStatus:'COMMITTED',projectionStatus:'RECOVERY_REQUIRED'
}});
assert.equal(recovery.state,'RECOVERY_REQUIRED');
assert.equal(recovery.fullSuccess,false);
assert.equal(recovery.closeEditor,true);

const failureState={completed:false,closed:false,disabled:true,status:''};
assert.throws(()=>handlePlanningSaveResponse20(false,{ok:false,error:'PLANNING_ATOMIC_PREFLIGHT_FAILED'},true,{
 setStatus(message){failureState.status=message;},
 setSaveState(disabled){failureState.disabled=disabled;},
 markCommitted(){failureState.completed=true;},
 lockRetry(){},
 projectedMessage(){return'';},notifyParent(){},closeEditor(){failureState.closed=true;},reload(){}
}),/Planning Save failed: PLANNING_ATOMIC_PREFLIGHT_FAILED/);
assert.equal(failureState.completed,false);
assert.equal(failureState.closed,false);

const unknown=runClient('Unknown',true,{success:true,commitStatus:'UNKNOWN',outcomeUnconfirmed:true},false);
assert.equal(unknown.receipt.state,'OUTCOME_UNCONFIRMED');
assert.equal(unknown.state.locked,true);
assert.equal(unknown.state.disabled,true);
assert.equal(unknown.state.closeCount,0);

for(const code of ['PLANNING_COMMIT_OUTCOME_UNCERTAIN','VISIT_COMPOSITION_RECOVERY_REQUIRED']){
 const uncertain=classifyPlanningSaveResponse20(false,{ok:false,error:code});
 assert.equal(uncertain.state,'OUTCOME_UNCONFIRMED');
 assert.equal(uncertain.closeEditor,false);
}

const flat=classifyPlanningSaveResponse20(true,{success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED'});
assert.equal(flat.state,'ERROR','commit-handoff still requires its established {ok,result} envelope');

const r5=r5Source;
const r15=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
const r9=readFileSync(new URL('./server-r9.js',import.meta.url),'utf8');
const manager=readFileSync(new URL('./manager-portal.js',import.meta.url),'utf8');
const scopeStart=r5.indexOf('async function saveScopePlanning20(){');
const scopeEnd=r5.indexOf('\nfunction selectedCandidate()',scopeStart);
assert.ok(r5.includes('handlePlanningSaveResponse20(r.ok,x,true,planningSaveUi20())'),
 'Single must use the shared response handler');
assert.ok(scopeStart>=0&&scopeEnd>scopeStart&&
 r5.slice(scopeStart,scopeEnd).includes('handlePlanningSaveResponse20(r.ok,result,false,planningSaveUi20())'),
 'Together and Separately must use the same response handler');
assert.ok(r5.includes('&&!saveCompleted&&!saveOutcomeBlocked20&&(visitAuditIds.size>1||scopePlanningValid20())'),
 'committed and unknown outcomes must prevent a second Save');
assert.match(r5,/renderPlanningConstraints\(\);renderWarnings\(\);return !q\('#save'\)\.disabled\}/,
 'the click handler and visible Save button must share the same validation outcome');
assert.ok(!r5.includes("'Saved '+dot+"),
 'the projected-success path must not reference the removed undefined separator');
assert.ok(r5.includes('commitStatus:receipt.commitStatus,projectionStatus:receipt.projectionStatus'));
assert.ok(r15.includes('JSON.stringify({ok:true,result,writeOwner:'));
const r4Workspace=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
const r8Workspace=readFileSync(new URL('./server-r8.js',import.meta.url),'utf8');
assert.match(r4Workspace,/requiredHours:z\.requiredHours,\.\.\.\(readToolkitBase\?\{sourceRevision:directRowRevision\(x\.h,x\.row\)\}:\{\}\)/);
assert.match(r8Workspace,/function enrichWorkspaceJson\(obj\)\{if\(obj\?\.proof==='AMS_DEV_FIRESTORE_WORKSPACE'\)return obj;/);
assert.ok(r9.includes('responseBody?.ok===true&&responseBody?.result?.success===true'),
 'the existing R9 consumer requires the wrapped response');
assert.ok(manager.includes("msg.projectionStatus!=='PROJECTED'"),
 'the parent must not optimistically mark a pending projection as fully updated');

console.log('Planning Save client outcomes PASS: Single, Together, Separately, pending, conflicts, errors, and unknown receipts');

const selectedGroup=await runActualSave('GROUPED',{success:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED',reloadGrid:true});
assert.equal(selectedGroup.completed.completed,true);
assert.equal(selectedGroup.state.parent.reloadGrid,true);
assert.equal(selectedGroup.state.calls[0].route,'/api/v1/planning/grouped-visit-save');
assert.deepEqual(JSON.parse(selectedGroup.state.calls[0].options.body).visits.map(visit=>visit.obligationIds),[['gap','grasp']]);
