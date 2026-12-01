import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createPlanningAtomicCommandService} from './planning-atomic-command-service-20.js';
import {
 assertGasPlanningPreview20,normalizeGasPlanningRequest20,resolveGasPlanningManager20,resolveGasPlanningTarget20
} from './planning-gas-bridge-20.mjs';

const roster=[
 {auditorId:'manager-1',email:'manager@example.test',role:'manager',active:true},
 {auditorId:'auditor-1',email:'auditor@example.test',displayName:'Auditor One',role:'auditor',active:true},
 {auditorId:'inactive-manager',email:'inactive@example.test',role:'manager',active:false}
];
assert.deepEqual(resolveGasPlanningManager20(roster,' Manager@Example.Test '),
 {role:'manager',email:'manager@example.test',auditorId:'manager-1'});
assert.throws(()=>resolveGasPlanningManager20(roster,'inactive@example.test'),
 {message:'PLANNING_GAS_BRIDGE_MANAGER_UNRESOLVED'});
assert.throws(()=>resolveGasPlanningManager20(roster,'auditor@example.test'),
 {message:'PLANNING_GAS_BRIDGE_MANAGER_UNRESOLVED'});
assert.throws(()=>resolveGasPlanningManager20([...roster,
 {auditorId:'manager-2',email:'manager@example.test',role:'manager',active:true}],
 'manager@example.test'),{message:'PLANNING_GAS_BRIDGE_MANAGER_UNRESOLVED'});

const sourceRevision='a'.repeat(24);
const normalized=normalizeGasPlanningRequest20({auditId:'audit-1',auditorUid:'auditor-1',sourceRevision,
 blocks:[{date:'2026-12-10',start:'09:00',end:'11:00',executionLocation:'HQ',comment:'note'}],
 actorEmail:'spoofed@example.test',actorRole:'auditor'});
assert.deepEqual(normalized,{auditId:'audit-1',auditorUid:'auditor-1',sourceRevision,composition:'SINGLE',
 blocks:[{date:'2026-12-10',start:'09:00',end:'11:00',executionType:'ONSITE',execLoc:'HQ',slotComment:'note'}]});
assert.equal(Object.hasOwn(normalized,'actorEmail'),false);
assert.equal(normalized.sourceRevision,sourceRevision);
assert.deepEqual(resolveGasPlanningTarget20(roster,'auditor-1'),
 {auditorId:'auditor-1',email:'auditor@example.test',displayName:'Auditor One'});
for(const body of [
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[]},
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[{date:'2026-02-31',start:'09:00',end:'10:00'}]},
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[{date:'2026-12-10',start:'09:00',end:'10:00'}],visitAuditIds:[]},
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[{date:'2026-12-10',start:'09:00',end:'10:00'}],composition:'TOGETHER'}
])assert.throws(()=>normalizeGasPlanningRequest20({sourceRevision,...body}));
for(const patch of [{sourceRevision:''},{sourceRevision:'untrusted'},
 {blocks:[{date:'2026-12-10',start:'11:00',end:'10:00'}]},
 {blocks:[{date:'2026-12-10',start:'10:00',end:'11:00',executionType:'UNKNOWN'}]}
])assert.throws(()=>normalizeGasPlanningRequest20({...normalized,...patch}));
assert.equal(normalizeGasPlanningRequest20({...normalized,
 blocks:[{date:'2026-12-10',start:'10:00',end:'11:00',executionType:'OFFSITE'}]
}).blocks[0].executionType,'OFFSITE');
const sixBlocks=Array.from({length:6},(_,i)=>({date:'2026-12-'+(10+Math.floor(i/2)),
 start:i%2?'11:00':'09:00',end:i%2?'12:00':'10:00'}));
assert.equal(normalizeGasPlanningRequest20({...normalized,blocks:sixBlocks}).blocks.length,6);
assert.throws(()=>normalizeGasPlanningRequest20({...normalized,
 blocks:sixBlocks.map((block,i)=>({...block,date:'2026-12-'+(10+i)}))}),/BLOCKS_INVALID/);
const preview={success:true,authorityPreflight:true,auditId:'audit-1',expectedSourceRevision:sourceRevision,
 canonicalSnapshot:{headers:['Audit ID','Auditor_UID'],row:['audit-1','auditor-1']}};
assertGasPlanningPreview20(preview,normalized);
for(const patch of [{authorityPreflight:false},{expectedSourceRevision:'b'.repeat(24)},
 {canonicalSnapshot:{headers:['Audit ID'],row:['audit-1']}},
 {canonicalSnapshot:{headers:['Auditor_UID'],row:['wrong-uid']}}
])assert.throws(()=>assertGasPlanningPreview20({...preview,...patch},normalized));
const projectedPreview={...preview,canonicalSnapshot:{...preview.canonicalSnapshot,sourceRow:2},
 projectionWrites:[{range:'Audit planning!A2:B2',values:[['audit-1','auditor-1']]}]};
assertGasPlanningPreview20(projectedPreview,normalized,{requireProjectionWrites:true});
for(const writes of [
 [{range:'Audit planning!A2:B2',values:[['audit-1','other-uid']]}],
 [{range:'Audit planning!A2:A2',values:[['audit-1','auditor-1']]}],
 [{range:'Audit planning!A3:B3',values:[['audit-1','auditor-1']]}],
 [...projectedPreview.projectionWrites,...projectedPreview.projectionWrites]
])assert.throws(()=>assertGasPlanningPreview20({...projectedPreview,projectionWrites:writes},
 normalized,{requireProjectionWrites:true}),/PROJECTION_UID_CONFLICT/);
assert.throws(()=>resolveGasPlanningTarget20(roster,'inactive-manager'),
 {message:'PLANNING_GAS_BRIDGE_AUDITOR_UID_UNRESOLVED'});
{
 const r15=await readFile(new URL('./server-r15.js',import.meta.url),'utf8');
 const start=r15.indexOf('async function planningAtomicPreflight20('),end=r15.indexOf('const planningAtomicAppendProjector=',start);
 assert.ok(start>=0&&end>start);
 const headers=['Audit ID','Auditor_UID'],before=['audit-1',''];
 let after=['audit-1','wrong-uid'],write=['audit-1','wrong-uid'],scopeAllocation;
 let commits=0,projections=0,locked=false;
 const context=vm.createContext({innerPort:8081,assertGasPlanningPreview20,
  fetch:async()=>{assert.equal(locked,true);return {ok:true,json:async()=>({
   success:true,authorityPreflight:true,auditId:'audit-1',expectedSourceRevision:sourceRevision,
   sourceRowBefore:before,canonicalSnapshot:{auditId:'audit-1',sourceRow:2,headers,row:after,
    scopeAllocations:scopeAllocation?.allocations},visitCompositionCanonical:!!scopeAllocation,
   projectionWrites:[{range:'Audit planning!A2:B2',values:[write]}],
   projectionPreconditions:[],notificationIntents:[['notification']],scopeAllocation
  })};}});
 vm.runInContext(r15.slice(start,end),context);
 const service=createPlanningAtomicCommandService({
  atomicStore:{readOutbox:async()=>null,readAudit:async()=>({revision:0,snapshot:{headers,row:before,sourceRevision}}),
   commit:async()=>{commits++;return {revision:1};},markProjected:async()=>{}},
  gate:{acquire:async()=>{locked=true;return {token:'gate'};},release:async()=>{locked=false;},uncertain:async()=>{}},
  availabilityService:{acquirePlanningLease:async()=>({token:'lease',document:{}}),releasePlanningLease:async()=>{},markPlanningLeaseUncertain:async()=>{}},
  hardGate:()=>{},preflight:context.planningAtomicPreflight20,
  projector:{apply:async()=>{projections++;},inspect:async()=>({state:'MATCH',detail:[]})},
  appendProjector:{apply:async()=>{},inspect:async()=>({state:'MATCH',count:1})},roster:async()=>roster
 });
 await assert.rejects(()=>service.commit({actor:{role:'manager',auditorId:'manager-1'},body:normalized}),/PROJECTION_UID_CONFLICT/);
 after=['audit-1','auditor-1'];
 await assert.rejects(()=>service.commit({actor:{role:'manager',auditorId:'manager-1'},body:normalized}),/PROJECTION_UID_CONFLICT/);
 assert.equal(commits,0);assert.equal(projections,0);assert.equal(locked,false);
 write=after;
 await service.commit({actor:{role:'manager',auditorId:'manager-1'},body:normalized});
 scopeAllocation={auditId:'audit-1',composition:'TOGETHER',
  obligations:[{obligationId:'o1',auditId:'audit-1',linkState:'ACTIVE',requiredMinutes:60},
   {obligationId:'o2',auditId:'audit-1',linkState:'ACTIVE',requiredMinutes:60}],
  blocks:[{blockId:'block-1',date:'2026-12-10',start:'09:00',end:'11:00'}],
  allocations:[{blockId:'block-1',obligationId:'o1',minutes:60},
   {blockId:'block-1',obligationId:'o2',minutes:60}]};
 await service.commit({actor:{role:'manager',auditorId:'manager-1'},body:{...normalized,composition:'TOGETHER'}});
 assert.equal(commits,2);assert.equal(projections,2);assert.equal(locked,false);
}
console.log('Planning GAS bridge: Firestore manager/target UID resolution and strict single-audit payload passed');
