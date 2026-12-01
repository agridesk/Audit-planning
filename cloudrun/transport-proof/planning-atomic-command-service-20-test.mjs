import assert from 'node:assert/strict';
import {createPlanningAtomicCommandService} from './planning-atomic-command-service-20.js';
let activeLease=null,activeGate=null,writeCount=0,uncertain=0,preflightCalls=0,postCommitCalls=0,failAt='';
const headers=['Audit ID','Manager comment (last)'],sourceRow=['audit-1','original note'];
const outbox=new Map(),audit={revision:0,snapshot:{sourceRevision:'r1',headers,row:sourceRow},pendingOperationId:null},blocks=[{date:'2027-03-01',start:'09:00',end:'10:00'}];
const store={
 async readOutbox(id){return structuredClone(outbox.get(id)||null);},
 async readAudit(){return structuredClone(audit);},
 async commit(x){writeCount++;if(failAt==='commit')throw Error('TIMEOUT');audit.revision=1;audit.pendingOperationId=x.operationId;outbox.set(x.operationId,{auditId:x.auditId,actorId:x.actorId,state:'PENDING'});return {revision:1,replayed:false};},
 async markProjected(x){if(failAt==='markProjected')throw Error('TIMEOUT');outbox.get(x.operationId).state='PROJECTED';audit.pendingOperationId=null;return {state:'PROJECTED'};},
 async markUncertain(x){uncertain++;outbox.get(x.operationId).state='UNCERTAIN';}
};
const availability={
 async acquirePlanningLease(){if(activeLease)throw Error('LEASE_BUSY');activeLease={token:'lease-1',document:{}};return activeLease;},
 async releasePlanningLease(){activeLease=null;},
 async markPlanningLeaseUncertain(){uncertain++;activeLease.state='UNCERTAIN';}
};
const gate={
 async acquire(x){if(activeGate)throw Error('GATE_BUSY');activeGate={token:'gate-1',operationId:x.operationId};return activeGate;},
 async release(){activeGate=null;},
 async uncertain(){uncertain++;activeGate.state='UNCERTAIN';}
};
const preview={success:true,authorityPreflight:true,auditId:'audit-1',expectedSourceRevision:'r1',sourceRowBefore:sourceRow.slice(),canonicalSnapshot:{auditId:'audit-1',sourceRevision:'r2',headers},projectionWrites:[{range:'Audit planning!A2:B2',values:[['a','b']]}],projectionPreconditions:[{range:'Audit planning!A2:B2',before:['a','a']}],notificationIntents:[['2026-10-29','PENDING','PLANNED','','audit-1']]};
const projector={async apply(input){assert.equal(input.allowMissingAvailabilityRows,true);if(failAt==='projection')throw Error('TIMEOUT');return {projected:true};},async inspect(){return {state:'MATCH',detail:[{range:'Audit planning!A2:B2',target:true}]};}};
const appendProjector={async apply(){if(failAt==='append')throw Error('APPEND_TIMEOUT');return {confirmed:true};},async inspect(){return {state:'MATCH',count:1};}};
const service=createPlanningAtomicCommandService({atomicStore:store,gate,availabilityService:availability,hardGate:()=>{},preflight:async()=>{preflightCalls++;return preview;},projector,appendProjector,roster:async()=>[{role:'auditor',email:'auditor@example.test',auditorId:'uid-1'}],postCommit:async({operationId})=>{postCommitCalls++;return {success:true,operationId};}});
const actor={role:'manager',auditorId:'manager-1'},body={auditId:'audit-1',auditorEmail:'auditor@example.test',sourceRevision:'r1',blocks};
preview.sourceRowBefore[1]='unreconciled note';
await assert.rejects(()=>service.commit({actor,body}),/PLANNING_ATOMIC_CANONICAL_ROW_PARITY_CONFLICT/);
assert.equal(writeCount,0);assert.equal(activeGate,null);assert.equal(activeLease,null);
preview.sourceRowBefore=sourceRow.slice();
preflightCalls=0;
const receipt=await service.commit({actor,body});
assert.equal(receipt.success,true);assert.equal(receipt.projection,'PROJECTED');
assert.equal(receipt.postCommitRepairRequired,false);assert.equal(writeCount,1);assert.equal(postCommitCalls,1);assert.equal(activeGate,null);assert.equal(activeLease,null);
assert.equal((await service.commit({actor,body})).idempotent,true);
assert.equal(writeCount,1);assert.equal(postCommitCalls,2);assert.equal(preflightCalls,1);
await assert.rejects(()=>service.commit({actor,body:{...body,composition:'SEPARATELY'}}),/SPLIT_ATOMIC_ROUTE_REQUIRED/);
await assert.rejects(()=>service.commit({actor,body:{...body,composition:'TOGETHER'}}),/TOGETHER_PREFLIGHT_REQUIRED/);
assert.equal(writeCount,1);
audit.revision=1;audit.snapshot.sourceRevision='r2';preview.expectedSourceRevision='r2';preview.canonicalSnapshot.sourceRevision='r3';
failAt='projection';
await assert.rejects(()=>service.commit({actor,body:{...body,sourceRevision:'r2'}}),/TIMEOUT/);
assert.equal(uncertain,3);assert.equal(activeLease.state,'UNCERTAIN');assert.equal(activeGate.state,'UNCERTAIN');
assert.equal(writeCount,2);
{
 let email='first@example.test',leaseEmail='',projected=null,uidPreflights=0;
 const uidStore={
  async readOutbox(id){return projected?.operationId===id?projected:null;},
  async readAudit(){return {revision:0,snapshot:{sourceRevision:'r1',headers,row:sourceRow}};},
  async commit(x){projected={operationId:x.operationId,auditId:x.auditId,actorId:x.actorId,state:'PENDING'};return {revision:1};},
  async markProjected(){projected.state='PROJECTED';}
 };
 const uidService=createPlanningAtomicCommandService({atomicStore:uidStore,gate:{
  acquire:async()=>({token:'gate'}),release:async()=>{},uncertain:async()=>{}
 },availabilityService:{
  acquirePlanningLease:async x=>{leaseEmail=x.auditorEmail;return {token:'lease',document:{}};},
  releasePlanningLease:async()=>{},markPlanningLeaseUncertain:async()=>{}
 },hardGate:()=>{},preflight:async({body:input})=>{
  uidPreflights++;assert.equal(input.auditorUid,'uid-1');assert.equal(input.auditorEmail,email);
  return {...preview,expectedSourceRevision:'r1',sourceRowBefore:sourceRow,canonicalSnapshot:{auditId:'audit-1',sourceRevision:'r2',headers}};
 },projector,appendProjector,roster:async()=>[{role:'auditor',auditorId:'uid-1',email}]});
 const uidBody={auditId:'audit-1',auditorUid:'uid-1',auditorEmail:'untrusted@example.test',sourceRevision:'r1',blocks};
 await assert.rejects(()=>uidService.commit({actor,body:{...uidBody,auditorUid:''}}),/AUDITOR_UID_REQUIRED/);
 await assert.rejects(()=>uidService.commit({actor,body:{...uidBody,auditorUid:'other'}}),/AUDITOR_UID_UNRESOLVED/);
 failAt='';
 const first=await uidService.commit({actor,body:uidBody});
 assert.equal(leaseEmail,'first@example.test');
 email='changed@example.test';
 const replay=await uidService.commit({actor,body:{...uidBody,auditorEmail:'another-untrusted@example.test'}});
 assert.equal(replay.operationId,first.operationId);
 assert.equal(replay.idempotent,true);
 assert.equal(uidPreflights,1);
}
console.log('Atomic command: Firestore commit before projection, replay and conservative timeout fencing passed');
