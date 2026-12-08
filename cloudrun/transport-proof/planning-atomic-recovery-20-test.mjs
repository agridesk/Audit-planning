import assert from 'node:assert/strict';
import {createPlanningAtomicRecovery} from './planning-atomic-recovery-20.js';
const e={auditId:'a1',operationId:'op1',revision:1,state:'UNCERTAIN',auditorId:'uid1',snapshot:{projectionWrites:[{range:'Audit planning!A2:C2',values:[['a','b','c']]}],projectionPreconditions:[{range:'Audit planning!A2:C2',before:['a','b','d']}],appendIntents:[{range:'Notification Queue!A:M',values:[['2026','PENDING']]}]}};
let matched=true,gateState='UNCERTAIN',settled=0,released=0,leaseReleased=0;
const store={async listOutbox(){return {entries:[e],nextPageToken:null}},async readAudit(){return {revision:1,pendingOperationId:'op1'}},async markProjected(){settled++;}};
const projector={async inspect(){return {state:matched?'MATCH':'READY',detail:[{target:matched}]}}},appendProjector={async inspect(){return {state:'MATCH',count:1}}};
const gate={async read(){return {holder:gateState?{token:'t1',operationId:'op1',state:gateState,
 acquiredAt:new Date(Date.now()-(gateState==='ACTIVE'?5:31)*60*1000).toISOString(),
 uncertainAt:new Date(Date.now()-31*60*1000).toISOString(),
 ...(gateState==='UNCERTAIN'?{reason:'MANUALLY_VERIFIED_TERMINATED_WRITER',
  operatorAttestation:{actorId:'manager-a',evidenceRef:'Cloud Run termination traceID-123456',at:new Date().toISOString()}}:{})}:null}},
 async release(){released++;gateState=null;}};
const availabilityService={async read(){return {planningLease:{token:'lease1',state:'UNCERTAIN',auditId:'a1',uncertainAt:new Date(Date.now()-31*60*1000).toISOString()}}},async reconcilePlanningLease(){leaseReleased++}};
const recovery=createPlanningAtomicRecovery({store,projector,appendProjector,gate,availabilityService});
matched=false;
assert.equal((await recovery.scan()).unresolved,1);assert.equal(settled,0);
matched=true;gateState='ACTIVE';
assert.equal((await recovery.scan()).errors,1);assert.equal(settled,0);
// An orphaned ACTIVE writer cannot be proven dead by wall-clock age alone.
const veryOldActive=createPlanningAtomicRecovery({
 store,projector,appendProjector,
 gate:{async read(){return {holder:{token:'old',operationId:'op1',state:'ACTIVE',acquiredAt:new Date(Date.now()-48*3600000).toISOString()}};}}
});
assert.equal((await veryOldActive.scan()).errors,1);
assert.equal(settled,0);
let ageOnlyReleased=0,ageOnlySettled=0;
const ageOnly=createPlanningAtomicRecovery({
 store:{...store,async markProjected(){ageOnlySettled++;}},
 projector,appendProjector,
 gate:{async read(){return {holder:{token:'age-only',operationId:'op1',state:'UNCERTAIN',
  acquiredAt:new Date(Date.now()-86400000).toISOString(),
  uncertainAt:new Date(Date.now()-3600000).toISOString()}};},
  async release(){ageOnlyReleased++;}}
});
assert.equal((await ageOnly.scan()).errors,1,'age and matching Sheets projection are not termination proof');
assert.equal(ageOnlyReleased,0);assert.equal(ageOnlySettled,0);
gateState='UNCERTAIN';
const gateFresh={state:'UNCERTAIN',uncertainAt:new Date().toISOString()};
const freshRecovery=createPlanningAtomicRecovery({
 store,projector,appendProjector,
 gate:{async read(){return {holder:{token:'fresh',operationId:'op1',acquiredAt:new Date(Date.now()-3600000).toISOString(),...gateFresh}};}}
});
assert.equal((await freshRecovery.scan()).errors,1);
assert.equal(settled,0);
assert.equal((await recovery.scan()).recovered,1);
assert.equal(settled,1);assert.equal(released,1);assert.equal(leaseReleased,1);
assert.equal(gateState,null);
await assert.rejects(()=>recovery.scan({limit:0}),/ATOMIC_RECOVERY_LIMIT_INVALID/);
// Crash after Firestore PROJECTED but before gate.release must not freeze all
// later writes, nor should it mutate an already settled receipt again.
let postAckRelease=0,postAckSettle=0;
const projected={...e,state:'PROJECTED'};
let projectedGate={token:'settled-gate',operationId:'op1',state:'UNCERTAIN',uncertainAt:new Date(Date.now()-3600000).toISOString(),acquiredAt:new Date(Date.now()-3600000).toISOString(),
 reason:'MANUALLY_VERIFIED_TERMINATED_WRITER',operatorAttestation:{actorId:'manager-a',evidenceRef:'Cloud Run termination traceID-123456',at:new Date().toISOString()}};
const settledRecovery=createPlanningAtomicRecovery({
 store:{
  async listOutbox(){return {entries:[projected],nextPageToken:null};},
  async readAudit(){return {revision:1,pendingOperationId:null,lastProjectedOperationId:'op1'};},
  async markProjected(){postAckSettle++;throw Error('NO_DOUBLE_SETTLEMENT');}
 },
 projector,appendProjector,
 gate:{
  async read(){return {holder:projectedGate};},
  async release({verified}){assert.equal(verified,true);postAckRelease++;projectedGate=null;}
 }
});
assert.equal((await settledRecovery.scan()).recovered,1);
assert.equal(postAckRelease,1);assert.equal(postAckSettle,0);
assert.equal((await settledRecovery.scan()).recovered,0);
// Uncertain gate without its transition timestamp is not safe to release:
let legacyReleased=0;
const unknownAge=createPlanningAtomicRecovery({
 store,projector,appendProjector,
 gate:{async read(){return {holder:{token:'legacy',operationId:'op1',state:'UNCERTAIN',acquiredAt:new Date(Date.now()-86400000).toISOString()}};},
 async release(){legacyReleased++;}}
});
assert.equal((await unknownAge.scan()).errors,1);
assert.equal(legacyReleased,0);
// Fairness: 100 already settled receipts in the first page must not starve
// an uncertain operation on the following page across periodic scans.
const seenTokens=[],scannedBatches=[];
const fairness=createPlanningAtomicRecovery({
 store:{
  async listOutbox({pageToken}){seenTokens.push(pageToken);return pageToken?{entries:[e],nextPageToken:null}:{entries:[{...e,operationId:'already',state:'PROJECTED'}],nextPageToken:'page-2'};},
  async readAudit(){return {revision:1,pendingOperationId:'op1'};},
  async markProjected(){scannedBatches.push('SETTLED');}
 },
 projector,appendProjector,
 gate:{async read(){return {holder:null}}}
});
assert.equal((await fairness.scan({limit:1})).truncated,true);
assert.equal((await fairness.scan({limit:1})).truncated,false);
assert.deepEqual(seenTokens,['','page-2']);
assert.equal(scannedBatches.length,0); // missing fence forbids settling PENDING
assert.equal((await fairness.scan({limit:1})).truncated,true);
// After Firestore settlement and global-fence release, a failed auditor lease
// cleanup must still be discoverable and retried without re-projecting writes.
let orphanReconciled=0;
const orphanRecovery=createPlanningAtomicRecovery({
 store:{
  async listOutbox(){return {entries:[projected],nextPageToken:null};},
  async readAudit(){return {revision:1,lastProjectedOperationId:'op1',pendingOperationId:null};},
  async markProjected(){throw Error('NO_SECOND_SETTLEMENT');}
 },
 projector,appendProjector,
 gate:{async read(){return {holder:null};}},
 availabilityService:{
  async read(){return {planningLease:{token:'orphan',auditId:'a1',state:'UNCERTAIN',uncertainAt:new Date(Date.now()-31*60*1000).toISOString()}};},
  async reconcilePlanningLease({verifiedProjectionProof}){assert.match(verifiedProjectionProof,/^[0-9a-f]{64}$/);orphanReconciled++;}
 }
});
assert.equal((await orphanRecovery.scan()).recovered,1);
assert.equal(orphanReconciled,1);

for(const [listOutbox,expected] of [
 [async()=>({entries:Array.from({length:2},()=>e),nextPageToken:null}),'ATOMIC_RECOVERY_SCAN_INVALID'],
 [async()=>({entries:[],nextPageToken:'next'}),'ATOMIC_RECOVERY_EMPTY_PAGE'],
]){
 const invalid=createPlanningAtomicRecovery({
  store:{...store,listOutbox},
  projector,appendProjector,gate
 });
 await assert.rejects(()=>invalid.scan({limit:1}),new RegExp(expected));
}

const loopRecovery=createPlanningAtomicRecovery({
 store:{...store,async listOutbox({pageToken}){return {entries:[e],nextPageToken:pageToken||'same'};}},
 projector,appendProjector,gate
});
await assert.rejects(()=>loopRecovery.scan({limit:2}),/ATOMIC_RECOVERY_PAGINATION_LOOP/);
// Issue #87: a split Visit may reserve more than one distinct Auditor.
// Recovery must release neither the global fence nor one lease on incomplete proof.
const twoAuditors={...e,action:'VISIT_COMPOSITION_SEPARATELY',multi:true,
 entities:[{auditId:'a1',revision:1},{auditId:'new-1',revision:0}],
 snapshot:{...e.snapshot,availabilityLeaseAuditors:['uid1','uid2']}};
let twoFence=true,twoReleased=0,secondRecent=true,twoSettled=0;
const old=new Date(Date.now()-31*60*1000).toISOString(),recent=new Date().toISOString();
const multiRecovery=createPlanningAtomicRecovery({
 store:{async listOutbox(){return {entries:[twoAuditors],nextPageToken:null};},
  async readAudit(id){return {revision:id==='a1'?1:0,pendingOperationId:'op1'};},
  async markProjected(){twoSettled++;}},
 projector,appendProjector,
 gate:{async read(){return {holder:twoFence?{token:'tg',operationId:'op1',state:'UNCERTAIN',
  acquiredAt:old,uncertainAt:old,reason:'MANUALLY_VERIFIED_TERMINATED_WRITER',
  operatorAttestation:{actorId:'manager-a',evidenceRef:'Cloud Run termination traceID-123456',at:new Date().toISOString()}}:null};},
  async release(){twoFence=false;}},
 availabilityService:{
  async read(actor,id){return {planningLease:{token:id, auditId:'a1',state:'UNCERTAIN',
   acquiredAt:old,uncertainAt:id==='uid2'&&secondRecent?recent:old}};},
  async reconcilePlanningLease({auditorId,verifiedAuditId,verifiedProjectionProof}){
   assert.equal(verifiedAuditId,'a1');assert.match(verifiedProjectionProof,/^[0-9a-f]{64}$/);
   twoReleased++;assert.ok(['uid1','uid2'].includes(auditorId));}
 }
});
assert.equal((await multiRecovery.scan()).unresolved,1);
assert.equal(twoReleased,0);assert.equal(twoFence,true);
secondRecent=false;
assert.equal((await multiRecovery.scan()).recovered,1);
assert.equal(twoReleased,2);assert.equal(twoFence,false);assert.equal(twoSettled,2);
// No implicit fallback to a single-auditor recovery when roster is missing.
const missingRoster=createPlanningAtomicRecovery({
 store:{...store,async listOutbox(){return {entries:[{...twoAuditors,snapshot:e.snapshot}],nextPageToken:null};}},
 projector,appendProjector,
 gate:{async read(){return {holder:{token:'t',operationId:'op1',state:'UNCERTAIN',
  acquiredAt:old,uncertainAt:old,reason:'MANUALLY_VERIFIED_TERMINATED_WRITER',
  operatorAttestation:{actorId:'manager-a',evidenceRef:'Cloud Run termination traceID-123456',at:new Date().toISOString()}}};}},
 availabilityService
});
assert.equal((await missingRoster.scan()).errors,1);

// A failed auditor lease reconciliation must NOT unlock the global gate.
let blockedRelease=0,leaseAttempt=0;
const leaseConflictRecovery=createPlanningAtomicRecovery({
 store:{
  async listOutbox(){return {entries:[e],nextPageToken:null};},
  async readAudit(){return {revision:1,pendingOperationId:'op1'};},
  async markProjected(){return {state:'PROJECTED'};}
 },
 projector:{async inspect(){return {state:'MATCH',detail:[]};}},
 appendProjector:{async inspect(){return {state:'MATCH',count:1};}},
 gate:{
  async read(){return {holder:{token:'guard',operationId:'op1',state:'UNCERTAIN',
   acquiredAt:new Date(Date.now()-3600000).toISOString(),
   uncertainAt:new Date(Date.now()-3600000).toISOString(),
   reason:'MANUALLY_VERIFIED_TERMINATED_WRITER',
   operatorAttestation:{actorId:'manager-a',evidenceRef:'Cloud Run termination traceID-123456',at:new Date().toISOString()}}};},
  async release(){blockedRelease++;}
 },
 availabilityService:{
  async read(){return {planningLease:{token:'lease-conflict',auditId:'a1',state:'UNCERTAIN',
   uncertainAt:new Date(Date.now()-3600000).toISOString()}};},
  async reconcilePlanningLease(){leaseAttempt++;throw Error('LEASE_CAS_CONFLICT');}
 }
});
assert.equal((await leaseConflictRecovery.scan()).errors,1);
assert.equal(leaseAttempt,1);
assert.equal(blockedRelease,0);
console.log('Atomic recovery: no blind retries, verified projection and uncertain fence release passed');
