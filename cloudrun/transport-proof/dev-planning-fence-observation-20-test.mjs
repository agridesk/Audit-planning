import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../../DevPlanningFenceObservation20.js',import.meta.url),'utf8');
function fixture(){
 const state={script:'1AcQe5wV9uGwABV-Tv1ZXVaSEgXGHuI_au-WFzN3fh4M0L8ezHnfH93xb',
  workbook:'1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs',writes:0,propertyReads:0,sheetReads:0,
  properties:{AUDIT_RUNTIME_ENV:'DEV',AMS_SWAP20_COMMIT_ENABLED:'true'},
  logs:[],table:[['KEY','DEV','PROD'],['ALLOW_DEV_WRITES','TRUE','FALSE'],['DEV_WRITE_MODE','ALLOW_ALL','BLOCK']]};
 const write=()=>{state.writes++;throw Error('WRITE_FORBIDDEN');};
 const props={getProperty(key){state.propertyReads++;if(state.propertyError)throw Error('private@example.com');return state.properties[key]??null;},setProperty:write,deleteProperty:write};
 const sheet={getLastRow:()=>state.rowLimit??state.table.length,getLastColumn:()=>state.table[0].length,
  getRange(r,c,rows,cols){assert.deepEqual([r,c,rows,cols],[1,1,state.table.length,state.table[0].length]);return {
   getValues(){state.sheetReads++;if(state.readError)throw Error('private@example.com');if(state.change&&state.sheetReads===2)state.properties.AMS_SWAP20_COMMIT_ENABLED='false';return structuredClone(state.table);},
   setValue:write,setValues:write};},appendRow:write};
 const ss={getId:()=>state.workbook,getSheetByName:()=>state.missing?null:sheet,insertSheet:write};
 const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>props},SpreadsheetApp:{getActiveSpreadsheet:()=>ss},
  ScriptApp:{getScriptId:()=>state.script},Logger:{log:value=>state.logs.push(value)},
  SYS_WRITE_GUARD_BUILD:'2026-09-22_SYSTEM_WRITE_GUARD_ALLOW_ALL_COMPAT',
  SYS_WRITE_GUARD_DECIDE_:write,SYS_getEnv_:write,SYS_getConfig_:write});
 vm.runInContext(source,ctx);
 return {state,run:()=>JSON.parse(JSON.stringify(ctx.RUN_DEV_PLANNING_FENCE_OBSERVATION_20()))};
}
let f=fixture(),r=f.run();
assert.deepEqual(r,{code:'OBSERVATION_CAPTURED_UNVERIFIED',readOnly:true,guardDecisionObserved:false,
 writerFenceVerified:false,coversOtherDeployments:false,coversOtherWriters:false,
 runtimeProperty:'DEV',activeEnv:'UNSET',auditActiveEnv:'UNSET',envProperty:'UNSET',planningOwner:'UNSET',
 swapCommit:'true',swapAuthority:'UNSET',allowDevWrites:'TRUE',devWriteMode:'ALLOW_ALL',guardBuild:'KNOWN_BUILD_LABEL'});
assert.equal(f.state.writes,0);assert.equal(f.state.sheetReads,2);
assert.deepEqual(JSON.parse(f.state.logs[0]),r);
for(const patch of [
 s=>{s.script='wrong';},s=>{s.workbook='wrong';},s=>{s.missing=true;},s=>{s.propertyError=true;},
 s=>{s.readError=true;},s=>{s.rowLimit=201;},s=>{s.table[0][1]='PROD';},
 s=>{s.table.push(['DEV_WRITE_MODE','BLOCK','BLOCK']);},s=>{s.table[1][1]='';}
]){
 f=fixture();patch(f.state);r=f.run();assert.notEqual(r.code,'OBSERVATION_CAPTURED_UNVERIFIED');
 assert.equal(r.writerFenceVerified,false);assert.equal(f.state.writes,0);assert(!JSON.stringify(r).includes('private@example.com'));
}
f=fixture();f.state.change=true;r=f.run();
assert.equal(r.code,'OBSERVATION_CHANGED');assert.equal(r.writerFenceVerified,false);assert.equal(f.state.writes,0);
f=fixture();f.state.properties.AMS_DEV_PLANNING_CANONICAL_OWNER_20='CLOUD_RUN';
f.state.properties.AMS_SWAP20_WRITE_AUTHORITY='FIRESTORE';r=f.run();
assert.equal(r.planningOwner,'CLOUD_RUN');assert.equal(r.swapAuthority,'FIRESTORE');assert.equal(r.writerFenceVerified,false);
f=fixture();f.state.properties.AMS_SWAP20_WRITE_AUTHORITY='private@example.com';r=f.run();
assert.equal(r.swapAuthority,'OTHER');assert(!JSON.stringify(r).includes('private@example.com'));
console.log('DEV planning fence observation: read-only, bounded, redacted and unverified');
