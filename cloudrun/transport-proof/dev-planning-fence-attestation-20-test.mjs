import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const root=new URL('../../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
const guard=read('SystemWriteGuard.js'),attestation=read('DevPlanningFenceAttestation20.js');
const expectedScript='1AcQe5wV9uGwABV-Tv1ZXVaSEgXGHuI_au-WFzN3fh4M0L8ezHnfH93xb';
const expectedWorkbook='1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs';
function fixture(){
 const state={env:'DEV',script:expectedScript,workbook:expectedWorkbook,owner:'CLOUD_RUN',runtime:'DEV',
  values:[['KEY','DEV','PROD'],['ALLOW_DEV_WRITES','TRUE','FALSE'],['DEV_WRITE_MODE','ALLOW_ALL','BLOCK']],
  writes:0,legacyConfigCalls:0,propertyCalls:0,missingSheet:false};
 const write=()=>{state.writes++;throw Error('WRITE_FORBIDDEN');};
 const props={getProperty(name){
  state.propertyCalls++;
  if(state.propertyError||state.propertyCalls===state.propertyFailAt)throw Error('private@example.com');
  if(name==='AUDIT_RUNTIME_ENV')return state.runtime;
  if(name==='AMS_DEV_PLANNING_CANONICAL_OWNER_20')return state.owner;
  throw Error('UNEXPECTED_PROPERTY');
 },setProperty:write,deleteProperty:write};
 const sheet={getDataRange(){return {getValues(){if(state.readError)throw Error('private@example.com');return state.values;},setValues:write};},getRange:write};
 const spreadsheet={getId:()=>state.workbook,getSheetByName(name){assert.equal(name,'System_Config');return state.missingSheet?null:sheet;},insertSheet:write};
 const ctx=vm.createContext({
  SYS_getEnv_:()=>state.env,
  SYS_getConfig_:()=>{state.legacyConfigCalls++;throw Error('LEGACY_GETTER_MAY_CREATE_SHEET');},
  PropertiesService:{getScriptProperties:()=>props},SpreadsheetApp:{getActiveSpreadsheet:()=>spreadsheet},
  ScriptApp:{getScriptId:()=>state.script}
 });
 vm.runInContext(guard,ctx,{filename:'SystemWriteGuard.js'});
 vm.runInContext(attestation,ctx,{filename:'DevPlanningFenceAttestation20.js'});
 const run=()=>JSON.parse(JSON.stringify(ctx.SYS_DEV_PLANNING_FENCE_ATTESTATION_20()));
 return {state,ctx,run};
}
let f=fixture(),r=f.run();
assert.equal(r.verified,true,JSON.stringify(r));assert.equal(r.readOnly,true);assert.equal(r.code,'DEV_CANONICAL_OWNER_GUARD_VERIFIED');
assert.equal(r.guardBuild,'2026-09-22_SYSTEM_WRITE_GUARD_ALLOW_ALL_COMPAT');
assert.equal(r.decisions.length,23);
for(const d of r.decisions)assert.deepEqual({code:d.code,mode:d.mode},{code:'DEV_LEGACY_PLANNING_WRITER_RETIRED',mode:'CLOUD_RUN_CANONICAL_OWNER'});
assert.equal(f.state.writes,0);assert.equal(f.state.legacyConfigCalls,0);
const expectedActions=new Set(r.decisions.map(d=>d.action));
for(const file of ['AuditManagerAvailabilityBridge.js','AuditLifecycleService.js','AuditorV5Backend.js','AuditPlanningEngine.js','AuditPlanningModelCExtensionService.js','AvailabilityService.js','LogRealizedAuditService.js','ManagerPlanningBackend_CORE_SPLIT.js','ModelCAnnualCycleRuntime.js','ModelCRejectLinkWriter.js','RejectedAuditsV5.js','Swap20Bridge20.js']){
 for(const match of read(file).matchAll(/SYS_ENFORCE_WRITE_ALLOWED\('((?:STATUS_|PLANNING_|REJECT_)[A-Z_]+)'/g))
  assert(expectedActions.has(match[1]),file+': '+match[1]);
}
for(const action of ['PLAN','APPROVE','ACCEPT','COMPLETE','CANCEL','DENY','REJECT','REOPEN'])assert(expectedActions.has('STATUS_'+action));
for(const change of [
 s=>{s.env='PROD';},s=>{s.script='wrong';},s=>{s.workbook='wrong';},s=>{s.owner='';},
 s=>{s.runtime='';},s=>{s.runtime='PROD';},s=>{s.propertyError=true;},s=>{s.missingSheet=true;},
 s=>{s.readError=true;},s=>{s.values=[];},s=>{s.values=[['KEY','DEV'],['ALLOW_DEV_WRITES','TRUE']];},
 s=>{s.values=[['KEY','DEV'],['ALLOW_DEV_WRITES','TRUE'],['DEV_WRITE_MODE','ALLOW_ALL'],['DEV_WRITE_MODE','BLOCK']];}
]){
 f=fixture();change(f.state);r=f.run();assert.equal(r.verified,false);assert.equal(f.state.writes,0);
 assert(!JSON.stringify(r).includes('private@example.com'));assert.equal(f.state.legacyConfigCalls,0);
}
f=fixture();f.ctx.SYS_WRITE_GUARD_DECIDE_=undefined;r=f.run();assert.equal(r.verified,false);
f=fixture();f.ctx.SYS_WRITE_GUARD_READ_ONLY_CONFIG_=undefined;r=f.run();assert.equal(r.verified,false);
f=fixture();f.ctx.SYS_WRITE_GUARD_READ_ONLY_DECISION_BUILD_20=undefined;r=f.run();assert.equal(r.verified,false);
f=fixture();f.ctx.SYS_getConfig_=undefined;r=f.run();assert.equal(r.verified,false);
f=fixture();f.state.propertyFailAt=3;r=f.run();assert.equal(r.verified,false);
assert(r.decisions.some(d=>d.code==='DEV_CANONICAL_OWNER_FENCE_UNAVAILABLE'));
assert(!JSON.stringify(r).includes('private@example.com'));
f=fixture();
const genericDecide=f.ctx.SYS_WRITE_GUARD_DECIDE_;
f.ctx.SYS_WRITE_GUARD_DECIDE_=(action,id,options)=>{
 if(action!=='PLANNING_AVAILABILITY_LEGACY')return genericDecide(action,id,options);
 f.state.owner='';f.state.values[1][1]='FALSE';
 const decision=genericDecide(action,id,options);
 f.state.owner='CLOUD_RUN';f.state.values[1][1]='TRUE';
 return decision;
};
r=f.run();assert.equal(r.verified,false);
assert(r.decisions.some(d=>d.action==='PLANNING_AVAILABILITY_LEGACY'&&d.code==='DEV_WRITE_BLOCKED'));
assert.equal(f.state.writes,0);
for(const override of [
 ()=>({allowed:false,env:'DEV',action:'STATUS_PLAN',code:'DEV_WRITE_BLOCKED',mode:'BLOCK'}),
 ()=>({allowed:true,env:'DEV',action:'STATUS_PLAN',code:'DEV_LEGACY_PLANNING_WRITER_RETIRED',mode:'CLOUD_RUN_CANONICAL_OWNER'}),
 ()=>({allowed:false,env:'PROD',action:'STATUS_PLAN',code:'DEV_LEGACY_PLANNING_WRITER_RETIRED',mode:'CLOUD_RUN_CANONICAL_OWNER'}),
 ()=>{throw Error('private@example.com');}
]){
 f=fixture();f.ctx.SYS_WRITE_GUARD_DECIDE_=override;r=f.run();assert.equal(r.verified,false);
 assert.equal(r.decisions.length,23);assert(!JSON.stringify(r).includes('private@example.com'));assert.equal(f.state.writes,0);
}
f=fixture();
const realDecide=f.ctx.SYS_WRITE_GUARD_DECIDE_;
f.ctx.SYS_WRITE_GUARD_DECIDE_=(action,id,options)=>{
 const d=realDecide(action,id,options);
 if(action==='PLANNING_AVAILABILITY_LEGACY')return {...d,mode:'BLOCK'};
 return d;
};
r=f.run();assert.equal(r.verified,false);assert.equal(r.code,'DEV_CANONICAL_OWNER_GUARD_UNVERIFIED');
f=fixture();const decide=f.ctx.SYS_WRITE_GUARD_DECIDE_;let called=0;
f.ctx.SYS_WRITE_GUARD_DECIDE_=(...args)=>{const d=decide(...args);if(++called===23)f.state.owner='';return d;};
r=f.run();assert.equal(r.verified,false);assert.equal(r.code,'ATTESTATION_CONTEXT_CHANGED');
console.log('DEV GAS fence attestation read-only and fail-closed checks passed');
