import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createPlanningAtomicCommandService} from './planning-atomic-command-service-20.js';
import {createPlanningAtomicRecovery} from './planning-atomic-recovery-20.js';
import {canonicalPlanningRowMatches20} from './planning-canonical-row-parity-20.js';
import {createPlanningNoMailTestConfig} from './planning-no-mail-test-guard-20.js';
const parityHeaders=['Audit ID','Duration','Decision time'];
const parityRow=['audit-1',8,'2026-11-21 18:49:05'];
const paritySnapshot={headers:parityHeaders,row:parityRow};
const parityPreview={canonicalSnapshot:{headers:parityHeaders},sourceRowBefore:parityRow};
assert.equal(canonicalPlanningRowMatches20(paritySnapshot,parityPreview),true);
assert.equal(canonicalPlanningRowMatches20(paritySnapshot,{
 ...parityPreview,sourceRowBefore:['audit-1','8.00','2026-11-21 18:49:05']
}),false,'formatted numeric strings must not compare equal to canonical raw numbers');
assert.equal(canonicalPlanningRowMatches20(paritySnapshot,{
 ...parityPreview,sourceRowBefore:['audit-1',8,'2026-11-21 18:49:06']
}),false,'substantive source drift must remain blocked');
let activeLease=null,activeGate=null,writeCount=0,uncertain=0,preflightCalls=0,postCommitCalls=0,projectorWrites=0,appendWrites=0,failAt='',leaseRequest=null,preflightBody=null;
const headers=['Audit ID','Manager comment (last)'],sourceRow=['audit-1','original note'];
const outbox=new Map(),audit={revision:0,snapshot:{sourceRevision:'r1',headers,row:sourceRow},pendingOperationId:null},blocks=[{date:'2027-03-01',start:'09:00',end:'10:00'}];
const store={
 async readOutbox(id){return structuredClone(outbox.get(id)||null);},
 async readAudit(){return structuredClone(audit);},
 async commit(x){writeCount++;if(failAt==='commit')throw Error('TIMEOUT');audit.revision=1;audit.pendingOperationId=x.operationId;outbox.set(x.operationId,{auditId:x.auditId,actorId:x.actorId,state:'PENDING',revision:1,snapshot:structuredClone(x.nextSnapshot),auditorId:x.auditorId,dispatchMetadata:structuredClone(x.dispatchMetadata),action:'PLAN'});return {revision:1,replayed:false};},
 async markProjected(x){if(failAt==='markProjected')throw Error('TIMEOUT');outbox.get(x.operationId).state='PROJECTED';audit.pendingOperationId=null;return {state:'PROJECTED'};},
 async markUncertain(x){uncertain++;outbox.get(x.operationId).state='UNCERTAIN';}
};
const availability={
 async acquirePlanningLease(input){leaseRequest=input;if(activeLease)throw Error('LEASE_BUSY');activeLease={token:'lease-1',document:{}};return activeLease;},
 async releasePlanningLease(){activeLease=null;},
 async markPlanningLeaseUncertain(){uncertain++;activeLease.state='UNCERTAIN';}
};
const gate={
 async read(){return {holder:structuredClone(activeGate)};},
 async acquire(x){if(activeGate)throw Error('GATE_BUSY');activeGate={token:'gate-1',operationId:x.operationId,state:'ACTIVE'};return activeGate;},
 async handoff(x){if(activeGate?.token!==x.token||activeGate.operationId!==x.operationId||activeGate.state!=='ACTIVE')throw Error('HANDOFF_OWNER_MISMATCH');activeGate.state='DISPATCH_PENDING';return structuredClone(activeGate);},
 async release(){activeGate=null;},
 async uncertain(){uncertain++;activeGate.state='UNCERTAIN';}
};
const preview={success:true,authorityPreflight:true,auditId:'audit-1',expectedSourceRevision:'r1',sourceRowBefore:sourceRow.slice(),canonicalSnapshot:{auditId:'audit-1',sourceRevision:'r2',headers},projectionWrites:[{range:'Audit planning!A2:B2',values:[['a','b']]}],projectionPreconditions:[{range:'Audit planning!A2:B2',before:['a','a']}],notificationIntents:[['2026-10-29','PENDING','PLANNED','','audit-1']]};
const projector={async apply(input){projectorWrites++;assert.equal(input.allowMissingAvailabilityRows,true);if(failAt==='projection')throw Error('TIMEOUT');return {projected:true};},async inspect(){return {state:'MATCH',detail:[{range:'Audit planning!A2:B2',target:true}]};}};
const appendProjector={async apply(){appendWrites++;if(failAt==='append')throw Error('APPEND_TIMEOUT');return {confirmed:true};},async inspect(){return {state:'MATCH',count:1};}};
const service=createPlanningAtomicCommandService({atomicStore:store,gate,availabilityService:availability,hardGate:()=>{},preflight:async({body})=>{preflightCalls++;preflightBody=body;return preview;},projector,appendProjector,roster:async()=>[{role:'auditor',email:'auditor@example.test',auditorId:'uid-1'}],postCommit:async({operationId})=>{postCommitCalls++;return {success:true,operationId};}});
const actor={role:'manager',auditorId:'manager-1'},body={auditId:'audit-1',auditorUid:'uid-1',auditorEmail:'untrusted@example.test',sourceRevision:'r1',blocks};
preview.sourceRowBefore[1]='unreconciled note';
await assert.rejects(()=>service.commit({actor,body}),/PLANNING_ATOMIC_CANONICAL_ROW_PARITY_CONFLICT/);
assert.equal(writeCount,0);assert.equal(activeGate,null);assert.equal(activeLease,null);
await assert.rejects(()=>service.commit({actor,body:{...body,auditorUid:''}}),/PLANNING_ATOMIC_AUDITOR_UID_REQUIRED/);
await assert.rejects(()=>service.commit({actor,body:{...body,auditorUid:'other-uid'}}),/PLANNING_ATOMIC_AUDITOR_UID_UNRESOLVED/);
assert.equal(writeCount,0);
await assert.rejects(()=>service.commit({actor,body:{...body,composition:'SEPARATELY'}}),/SPLIT_ATOMIC_ROUTE_REQUIRED/);
await assert.rejects(()=>service.commit({actor,body:{...body,composition:'TOGETHER'}}),/TOGETHER_PREFLIGHT_REQUIRED/);
assert.equal(writeCount,0);
preview.sourceRowBefore=sourceRow.slice();
preflightCalls=0;
const source=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
const routeStart=source.indexOf("  if(req.method==='POST'&&u.pathname==='/api/v1/planning/commit-handoff'&&planningAtomicCommands){");
const routeEnd=source.indexOf("  if(req.method==='POST'&&u.pathname==='/api/v1/planning/direct-commit'&&planningAtomicCommands){",routeStart);
assert.ok(routeStart>=0&&routeEnd>routeStart);
let routeResponse,routeStatus;
const dispatchedOperationIds=[];
const req={method:'POST',headers:{cookie:'test-session'},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
await runInNewContext('(async()=>{'+source.slice(routeStart,routeEnd)+'})()',{
 req,u:{pathname:'/api/v1/planning/commit-handoff'},planningAtomicCommands:service,runtime:{isDev:true},
 session:async()=>actor,planningCache:{invalidate(){}},
 dispatchAtomicOutbox(operationId){dispatchedOperationIds.push(operationId);return new Promise(()=>{});},
 res:{writeHead(status){routeStatus=status;},end(raw){routeResponse=JSON.parse(raw);}}
});
assert.equal(routeStatus,200);
assert.equal(routeResponse.ok,true);
assert.equal(routeResponse.writeOwner,'CLOUD_RUN_DEV_FIRESTORE_ATOMIC_PLANNING');
const receipt=routeResponse.result;
assert.deepEqual(dispatchedOperationIds,[receipt.operationId]);
assert.equal(receipt.success,true);assert.equal(receipt.status,'PROJECTION_PENDING');
assert.equal(receipt.commitStatus,'COMMITTED');assert.equal(receipt.projection,'PROJECTION_PENDING');
assert.equal(writeCount,1);assert.equal(postCommitCalls,0);assert.equal(activeGate.state,'DISPATCH_PENDING');assert.ok(activeLease);
assert.equal(leaseRequest.auditorId,'uid-1');assert.equal(leaseRequest.auditorEmail,'auditor@example.test');
assert.equal(preflightBody.auditorUid,'uid-1');assert.equal(preflightBody.auditorEmail,'auditor@example.test');
activeGate.state='ACTIVE';
assert.equal((await service.commit({actor,body})).idempotent,true);
assert.equal(activeGate.state,'DISPATCH_PENDING','a replay must finish a committed handoff left ACTIVE');
const emailIndependentReplay=await service.commit({actor,body:{...body,auditorEmail:'changed@example.test'}});
assert.equal(emailIndependentReplay.operationId,receipt.operationId);
assert.equal(emailIndependentReplay.status,'PROJECTION_PENDING');
activeGate.state='UNCERTAIN';
const fencedReplay=await service.commit({actor,body});
assert.equal(fencedReplay.commitStatus,'COMMITTED');
assert.equal(fencedReplay.status,'RECOVERY_REQUIRED','a replay must not claim dispatch is pending without a confirmed dispatch fence');
assert.equal(writeCount,1);assert.equal(postCommitCalls,0);assert.equal(preflightCalls,1);
assert.equal(projectorWrites,0);assert.equal(appendWrites,0);
console.log('Atomic command: Firestore commit is acknowledged before idempotent projection dispatch');

const noMailActor={role:'manager',auditorId:'manager-test'};
const noMailBody={auditId:'fictional-audit',auditorUid:'uid-test',sourceRevision:'source-r1',
 blocks:[{date:'2027-03-01',start:'09:00',end:'10:00'}]};
const noMailOperationBody={...noMailBody,auditorEmail:'auditor@example.test'};
delete noMailOperationBody.auditorEmail;
const noMailOperationId=createHash('sha256').update(JSON.stringify({
 auditId:noMailBody.auditId,auditorId:'uid-test',actorId:noMailActor.auditorId,
 sourceRevision:noMailBody.sourceRevision,body:noMailOperationBody
})).digest('hex');
const validNoMailRuntime={enabledValue:'true',isDev:true,serviceName:'ams-fase12-dev',planningAtomicEnabled:true};
assert.equal(createPlanningNoMailTestConfig({}),null,'no acceptance configuration leaves normal mode disabled');
assert.equal(createPlanningNoMailTestConfig({enabledValue:'false'}),null,'explicitly disabled acceptance mode preserves normal behavior');
assert.throws(()=>createPlanningNoMailTestConfig(validNoMailRuntime),
 /PLANNING_NO_MAIL_TEST_CONFIG_INVALID/,'active mode without credentials or operation ID must fail closed');
assert.throws(()=>createPlanningNoMailTestConfig({...validNoMailRuntime,managerUid:noMailActor.auditorId}),
 /PLANNING_NO_MAIL_TEST_CONFIG_INVALID/,'active mode without an operation ID must fail closed');
assert.throws(()=>createPlanningNoMailTestConfig({...validNoMailRuntime,operationId:noMailOperationId}),
 /PLANNING_NO_MAIL_TEST_CONFIG_INVALID/,'active mode without a Manager UID must fail closed');
assert.throws(()=>createPlanningNoMailTestConfig({...validNoMailRuntime,operationId:'bad',managerUid:noMailActor.auditorId}),
 /PLANNING_NO_MAIL_TEST_CONFIG_INVALID/,'malformed active configuration must fail closed');
assert.throws(()=>createPlanningNoMailTestConfig({...validNoMailRuntime,operationId:noMailOperationId,managerUid:'manager-test '}),
 /PLANNING_NO_MAIL_TEST_CONFIG_INVALID/,'configuration whitespace must not be silently normalized');
for(const invalidRuntime of [
 {isDev:false},
 {serviceName:'another-service'},
 {planningAtomicEnabled:false},
 {enabledValue:'TRUE'}
]){
 assert.throws(()=>createPlanningNoMailTestConfig({
  ...validNoMailRuntime,...invalidRuntime,operationId:noMailOperationId,managerUid:noMailActor.auditorId
 }),/PLANNING_NO_MAIL_TEST_CONFIG_INVALID/,'acceptance mode must be exact and DEV atomic-only');
}
const auditTrailIntent=['2027-02-01','AUDIT_TRAIL','LIFECYCLE_STATUS_CHANGED','','fictional-audit'];
const plannedMailIntent=['2027-02-01','PENDING','AUDIT_PLANNED_BY_MANAGER','auditor@example.test','fictional-audit'];
function noMailHarness(noMailTest=null){
 let revision=0,writeCount=0,leaseWriteCount=0,gateWriteCount=0,holder=null;
 const outbox=new Map(),projectedAppends=[];
 const sourceHeaders=['Audit ID','Manager comment (last)'],sourceRow=['fictional-audit','unchanged'];
 const canonicalAudit={revision:0,pendingOperationId:null,snapshot:{sourceRevision:'source-r1',headers:sourceHeaders,row:sourceRow}};
 const snapshotPreview={
  success:true,authorityPreflight:true,auditId:'fictional-audit',expectedSourceRevision:'source-r1',
  sourceRowBefore:sourceRow.slice(),canonicalSnapshot:{auditId:'fictional-audit',sourceRevision:'source-r2',headers:sourceHeaders},
  projectionWrites:[{range:'Audit planning!A2:B2',values:[['fictional-audit','planned']]}],
  projectionPreconditions:[{range:'Audit planning!A2:B2',before:['fictional-audit','unplanned']}],
  notificationIntents:[auditTrailIntent,plannedMailIntent]
 };
 const store={
  async listOutbox(){return {entries:[...outbox.values()].map(x=>structuredClone(x)),nextPageToken:null};},
  async readOutbox(id){return structuredClone(outbox.get(id)||null);},
  async readAudit(){return structuredClone(canonicalAudit);},
  async commit(input){
   writeCount++;revision++;
   canonicalAudit.revision=revision;canonicalAudit.pendingOperationId=input.operationId;
   outbox.set(input.operationId,{operationId:input.operationId,auditId:input.auditId,actorId:input.actorId,state:'PENDING',revision,
    snapshot:structuredClone(input.nextSnapshot),auditorId:input.auditorId,
    dispatchMetadata:structuredClone(input.dispatchMetadata),action:'PLAN'});
   return {revision,replayed:false};
  },
  async markProjected({operationId}){outbox.get(operationId).state='PROJECTED';canonicalAudit.pendingOperationId=null;
   canonicalAudit.lastProjectedOperationId=operationId;return {state:'PROJECTED'};},
  async markUncertain({operationId}){outbox.get(operationId).state='UNCERTAIN';}
 };
 const availabilityService={
  async acquirePlanningLease(){leaseWriteCount++;return {token:'availability-lease',document:{}};},
  async releasePlanningLease(){},
  async markPlanningLeaseUncertain(){}
 };
 const gate={
  async read(){return {holder:structuredClone(holder)};},
  async acquire({operationId}){gateWriteCount++;holder={token:'planning-gate',operationId,state:'ACTIVE'};return holder;},
  async handoff(){holder.state='DISPATCH_PENDING';return structuredClone(holder);},
  async claimDispatch(){holder.state='DISPATCHING';return structuredClone(holder);},
  async release(){holder=null;},
  async uncertain(){if(holder)holder.state='UNCERTAIN';}
 };
 const projector={
  async apply(){return {projected:true};},
  async inspect(){return {state:'MATCH',detail:[{range:'Audit planning!A2:B2'}]};}
 };
 const appendProjector={
  async apply({intents}){projectedAppends.push(structuredClone(intents));return {confirmed:true};},
  async inspect(intents){return {state:'MATCH',count:intents.reduce((n,x)=>n+(x.values||[]).length,0)};}
 };
 const service=createPlanningAtomicCommandService({
  atomicStore:store,gate,availabilityService,hardGate:()=>{},
  preflight:async()=>structuredClone(snapshotPreview),projector,appendProjector,
  roster:async()=>[{role:'auditor',auditorId:'uid-test',email:'auditor@example.test'}],
  noMailTest
 });
 return {service,store,gate,availabilityService,projector,appendProjector,outbox,projectedAppends,
  get writeCount(){return writeCount;},get leaseWriteCount(){return leaseWriteCount;},
  get gateWriteCount(){return gateWriteCount;}};
}
const noMail=noMailHarness({operationId:noMailOperationId,managerUid:noMailActor.auditorId});
const noMailReceipt=await noMail.service.commit({actor:noMailActor,body:noMailBody});
assert.equal(noMailReceipt.commitStatus,'COMMITTED');
assert.equal(noMail.writeCount,1,'no-mail isolation must retain the Firestore commit');
assert.deepEqual(noMail.outbox.get(noMailOperationId).snapshot.projectionWrites,
 [{range:'Audit planning!A2:B2',values:[['fictional-audit','planned']]}],
 'Sheets projection payload remains intact');
assert.deepEqual(noMail.outbox.get(noMailOperationId).snapshot.appendIntents[0].values,
 [auditTrailIntent],'only the non-mail audit trail is persisted; the planned email intent is absent');
const noMailEntry=noMail.outbox.get(noMailOperationId),safeSnapshot=structuredClone(noMailEntry.snapshot);
noMailEntry.snapshot.appendIntents[0].values.push(plannedMailIntent);
await assert.rejects(()=>noMail.service.commit({actor:noMailActor,body:noMailBody}),
 /PLANNING_NO_MAIL_TEST_REPLAY_UNSAFE/,'an unsafe pre-existing replay must fail closed');
noMailEntry.snapshot=structuredClone(safeSnapshot);
assert.equal((await noMail.service.commit({actor:noMailActor,body:noMailBody})).idempotent,true);
assert.equal(noMail.writeCount,1,'retry must replay the same committed operation without creating a second outbox');
const secondSaveBody={...noMailBody,blocks:[...noMailBody.blocks,{date:'2027-03-02',start:'10:00',end:'11:00'}]};
await assert.rejects(()=>noMail.service.commit({actor:noMailActor,body:secondSaveBody}),
 /PLANNING_NO_MAIL_TEST_OPERATION_NOT_AUTHORIZED/,'a second, distinct Save is not authorized by the one-operation configuration');
assert.equal(noMail.writeCount,1,'a second Save is blocked before any Firestore write');
assert.equal(noMail.leaseWriteCount,1,'a second Save is blocked before creating another availability lease');
assert.equal(noMail.gateWriteCount,1,'a second Save is blocked before acquiring another distributed write fence');
const recovery=createPlanningAtomicRecovery({
 store:noMail.store,projector:noMail.projector,appendProjector:noMail.appendProjector,
 gate:noMail.gate,availabilityService:noMail.availabilityService,
 noMailTest:{operationId:noMailOperationId,managerUid:noMailActor.auditorId}
});
noMailEntry.snapshot.appendIntents[0].values.push(plannedMailIntent);
await assert.rejects(()=>recovery.dispatchOperation(noMailOperationId),
 /PLANNING_NO_MAIL_TEST_REPLAY_UNSAFE/,'recovery must reject an unsafe persisted notification snapshot');
assert.equal(noMail.projectedAppends.length,0,'unsafe recovery must not reach the Sheets append projector');
noMailEntry.snapshot=structuredClone(safeSnapshot);
assert.equal((await recovery.dispatchOperation(noMailOperationId)).state,'PROJECTED');
assert.deepEqual(noMail.projectedAppends[0][0].values,[auditTrailIntent],
 'dispatch/recovery reuses the durable no-mail snapshot rather than reconstructing a notification');
assert.equal((await noMail.service.commit({actor:noMailActor,body:noMailBody})).projectionStatus,'PROJECTED');
assert.equal(noMail.writeCount,1);

const wrongNoMailOperation=noMailHarness({
 operationId:'f'.repeat(64),managerUid:noMailActor.auditorId
});
await assert.rejects(()=>wrongNoMailOperation.service.commit({actor:noMailActor,body:noMailBody}),
 /PLANNING_NO_MAIL_TEST_OPERATION_NOT_AUTHORIZED/,
 'a syntactically valid but incorrect operation ID must not fall through to normal notifications');
assert.equal(wrongNoMailOperation.writeCount,0,'a wrong configured operation ID blocks before Firestore commit');
assert.equal(wrongNoMailOperation.leaseWriteCount,0,'a wrong operation is blocked before availability writes');
assert.equal(wrongNoMailOperation.gateWriteCount,0,'a wrong operation is blocked before distributed-gate writes');
const normalNotifications=noMailHarness(null);
const normalReceipt=await normalNotifications.service.commit({actor:noMailActor,body:noMailBody});
assert.deepEqual(normalNotifications.outbox.get(normalReceipt.operationId).snapshot.appendIntents[0].values,
 [auditTrailIntent,plannedMailIntent],'outside acceptance mode the existing notification behavior is unchanged');
const wrongNoMailAuthorization=noMailHarness({operationId:noMailOperationId,managerUid:'different-manager'});
await assert.rejects(()=>wrongNoMailAuthorization.service.commit({actor:noMailActor,body:noMailBody}),
 /PLANNING_NO_MAIL_TEST_AUTH_REQUIRED/);
assert.equal(wrongNoMailAuthorization.writeCount,0,'unauthorized test operation is rejected before Firestore commit');
assert.equal(wrongNoMailAuthorization.leaseWriteCount,0,'unauthorized test operation creates no availability lease');
assert.equal(wrongNoMailAuthorization.gateWriteCount,0,'unauthorized test operation creates no distributed fence');

const routeSource=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
for(const route of ['batch-commit','commit-handoff','direct-commit','gas-commit']){
 const marker=`if(req.method==='POST'&&u.pathname==='/api/v1/planning/${route}'`;
 const start=routeSource.indexOf(marker);
 const end=start<0?-1:routeSource.indexOf("\n  if(req.method",start+marker.length);
 assert.ok(start>=0,`expected active ${route} route`);
 assert.ok(routeSource.slice(start,end<0?routeSource.length:end).includes('planningAtomicCommands.commit('),
  `${route} must use the shared atomic command service`);
}
const compositionStart=routeSource.indexOf("u.pathname==='/api/v1/planning/visit-composition-atomic'");
assert.ok(compositionStart>=0,'the alternate visit-composition Save route must remain discoverable');
const compositionEnd=routeSource.indexOf('planningAtomicComposition.commit({actor,body})',compositionStart);
assert.ok(compositionEnd>compositionStart&&
 routeSource.slice(compositionStart,compositionEnd).includes('if(planningNoMailTest)throw Error'),
 'the alternate notification-producing visit-composition Save must be blocked in acceptance mode');
assert.ok(routeSource.includes('createPlanningNoMailTestConfig({'));
assert.ok(routeSource.includes('enabledValue:process.env.AMS_DEV_NO_MAIL_TEST_ENABLED'));
assert.ok(routeSource.includes('serviceName:process.env.K_SERVICE'));
const uiSource=readFileSync(new URL('./server-r5.js',import.meta.url),'utf8');
assert.ok(uiSource.includes("'/api/v1/planning/direct-commit'"),
 'the UI handoff converges on the R15 direct-commit route, which uses the shared atomic service');
console.log('Atomic no-mail test: exact Manager operation, normal notifications, retry and outbox recovery passed');
