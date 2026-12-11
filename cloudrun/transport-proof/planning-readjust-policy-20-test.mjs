import assert from 'node:assert/strict';
import {classifyPlanningReadjust20} from './planning-readjust-policy-20.js';
import {createNativeReadjustTimeService20,prepareNativeReadjustTime20} from './planning-native-readjust-20.js';
import {isPlanningDocumentId20} from './planning-atomic-firestore-store-20.js';
import {enforceAvailabilityHardGate20} from './availability-planning-hard-gate-20.js';

const block={date:'2027-01-21',start:'09:00',end:'13:00'};
const before={auditorUid:'UID-1',blocks:[block],scopeCodes:['MPS-GAP','GRASP'],locationCodes:['HQ']};
const classify=(patch={},input={})=>classifyPlanningReadjust20({actorRole:'manager',status:'Accepted',
 sourceRevision:'revision-one',expectedSourceRevision:'revision-one',before,after:{...before,...patch},...input});

assert.equal(classify({scopeCodes:['GRASP','MPS-GAP']}).outcome,'UNCHANGED');
assert.equal(classify({blocks:[{...block,start:'08:00',end:'12:00'}]}).nextStatus,'ACCEPTED');
assert.equal(classify({locationCodes:['SITE-2']},{status:'Pending Approval'}).nextStatus,'PENDING_APPROVAL');
assert.equal(classify({blocks:[{...block,date:'2027-01-22'}]}).nextStatus,'PENDING_PLANNING');
assert.equal(classify({scopeCodes:['MPS-GAP'],auditorUid:'UID-2'}).outcome,'REPLAN');
assert.equal(classify({auditorUid:'UID-2'}).nextStatus,'APPROVED');
assert.equal(classify({auditorUid:'UID-2'}).requiresAuditorAcceptance,true);
assert.equal(classify({auditorUid:'UID-2'},{status:'Pending Approval'}).nextStatus,'PENDING_APPROVAL');
assert.throws(()=>classify({},{status:'Completed'}),/READJUST_NOT_ALLOWED/);
assert.throws(()=>classify({},{actorRole:'auditor'}),/READJUST_NOT_ALLOWED/);
assert.throws(()=>classify({},{expectedSourceRevision:'outdated'}),/READJUST_REVISION_CONFLICT/);
assert.throws(()=>classify({blocks:[{...block,date:'2027-02-29'}]}),/READJUST_BLOCK_INVALID/);

const date=new Date(Date.now()+15*86400000).toISOString().slice(0,10);
const planned=[{date,start:'09:00',end:'13:00'}],requestedBlocks=[{date,start:'10:00',end:'14:00'}];
const audit={auditId:'AUD1',auditorId:'UID-1',revision:2,blocks:planned,snapshot:{status:'Accepted',sourceRevision:'rev',
 headers:['Planning JSON','Last manager decision','Last decision timestamp','Manager comment (last)'],row:[JSON.stringify(planned),'','','']}};
const input={actor:{role:'manager',auditorId:'manager-1'},body:{auditId:audit.auditId,expectedRevision:2,
 expectedSourceRevision:'rev',requestedBlocks,reason:'Later start'}};
assert.equal(isPlanningDocumentId20('AUD_RaizdaTerra,lda_HQ_1777531729483_70'),true);
assert.equal(isPlanningDocumentId20('audit/another-document'),false);
assert.throws(()=>prepareNativeReadjustTime20({...input.body,audit,actorRole:'manager',actorUid:'manager-1',
 now:new Date(Date.now()+16*86400000).toISOString()}),/READJUST_BOOKING_IN_PAST/);
const siteChange=prepareNativeReadjustTime20({...input.body,audit,actorRole:'manager',actorUid:'manager-1',
 now:new Date().toISOString(),requestedBlocks:[{...planned[0],execLoc:'SITE-2'}]});
assert.equal(siteChange.nextSnapshot.status,'Accepted');
assert.equal(siteChange.locationChanged,true);
assert.equal(JSON.parse(siteChange.nextSnapshot.planningJson)[0].execLoc,'SITE-2');
const calls=[];
let allowed=false,commitError,availabilityBlocks=[];
const run=createNativeReadjustTimeService20({
 store:{readOutbox:async()=>null,readAudit:async()=>audit,commitReadjustTime:async()=>{
  calls.push('commit');if(commitError)throw commitError;return {revision:3};}},
 gate:{acquire:async()=>({token:'gate'}),release:async()=>calls.push('gate-release'),uncertain:async()=>calls.push('gate-uncertain')},
 availabilityService:{acquirePlanningLease:async()=>({token:'lease',document:{blocks:availabilityBlocks,baselineExceptions:[],baselineReleases:[]}}),
  releasePlanningLease:async()=>calls.push('lease-release'),markPlanningLeaseUncertain:async()=>calls.push('lease-uncertain')},
 hardGate:input=>{calls.push('hard-check');enforceAvailabilityHardGate20(input);},
 readRoster:async()=>[{auditorId:'UID-1',role:'auditor',email:'auditor@example.test'}],
 validateVisit:async()=>allowed
});
await assert.rejects(run(input),/VISIT_NOT_ELIGIBLE/);
assert.deepEqual(calls.splice(0),['hard-check','lease-release','gate-release']);
allowed=true;
availabilityBlocks=[{id:'hard-1',state:'HARD',fromDate:date,toDate:date,start:'13:00',end:'14:00'}];
await assert.rejects(run(input),/AVAILABILITY_HARD_BLOCK/);
assert.deepEqual(calls.splice(0),['hard-check','lease-release','gate-release']);
availabilityBlocks=[];
assert.deepEqual(await run(input),{revision:3});
assert.deepEqual(calls.splice(0),['hard-check','commit','lease-release','gate-release']);
commitError=Error('timeout');
await assert.rejects(run(input),/timeout/);
assert.deepEqual(calls,['hard-check','commit','lease-uncertain','gate-uncertain']);
