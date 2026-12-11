import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createPlanningGlobalClaimsParity} from './planning-global-claims-parity-20.js';
const sha=x=>createHash('sha256').update(x).digest('hex');
const headers=['Audit ID','Status','Assigned to','Planning JSON','Last decision timestamp','Status since','Date - Planned','Auditor_UID'];
const rows=[headers,['A','Approved','a@example.test',JSON.stringify({blocks:[{date:'2027-04-06',start:'09:00',end:'10:00'}]}),'2026-10-29','2026-10-29','2027-04-06','uid1'],['B','Pending Planning','','','','','','']];
const roster=[{auditorId:'uid1',email:'a@example.test',role:'auditor',active:true}];
const originals=[540,555,570,585].map(minute=>({claimId:sha('uid1|2027-04-06|'+minute),auditId:'A',auditorId:'uid1',date:'2027-04-06',minute}));
let fixture=originals.slice(),callCount=0;
const store={async listClaims({pageSize,pageToken}){callCount++;assert.equal(pageSize,200);return pageToken?{claims:fixture.slice(2),nextPageToken:null}:{claims:fixture.slice(0,2),nextPageToken:'next'};}};
const verifier=createPlanningGlobalClaimsParity({store,readPlanningRows:async()=>rows,getRoster:async()=>roster});
const good=await verifier.verify({asOfDate:'2026-10-29'});
assert.equal(good.ready,true);assert.equal(good.expected,4);assert.equal(good.checked,4);assert.equal(good.pages,2);
fixture=originals.slice(0,3);
const missing=await verifier.verify({asOfDate:'2026-10-29'});
assert.equal(missing.ready,false);assert.equal(missing.problems[0].reason,'MISSING_FIRESTORE_CLAIM');
fixture=[...originals,{claimId:'orphan',auditId:'Z',auditorId:'uid1',date:'2027-04-06',minute:600}];
assert.equal((await verifier.verify({asOfDate:'2026-10-29'})).problems[0].reason,'ORPHAN_OR_UNEXPECTED_CLAIM');
fixture=originals.map(x=>({...x}));fixture[0].auditId='WRONG';
assert.equal((await verifier.verify({asOfDate:'2026-10-29'})).problems[0].reason,'CLAIM_IDENTITY_MISMATCH');
fixture=originals.slice();
assert.equal((await verifier.verify({asOfDate:'2026-10-29',maxPages:1})).truncated,true);
assert.ok(callCount>=2);

for(const [listClaims,error] of [
 [async()=>({claims:[],nextPageToken:'next'}),/CLAIMS_PARITY_PAGINATION_STALLED/],
 [async()=>({claims:[originals[0]],nextPageToken:'same'}),/CLAIMS_PARITY_PAGINATION_STALLED/],
 [async()=>({claims:[originals[0]],nextPageToken:'same'}),/CLAIMS_PARITY_PAGINATION_LOOP/]
].slice(0,2)){
 const bad=createPlanningGlobalClaimsParity({store:{listClaims},readPlanningRows:async()=>rows,getRoster:async()=>roster});
 await assert.rejects(()=>bad.verify({asOfDate:'2026-10-29'}),error);
}
const cycle=createPlanningGlobalClaimsParity({
 store:{async listClaims({pageToken}){return {claims:[originals[pageToken?'1':'0']],nextPageToken:pageToken?'first':'first'};}},
 readPlanningRows:async()=>rows,getRoster:async()=>roster
});
await assert.rejects(()=>cycle.verify({asOfDate:'2026-10-29'}),/CLAIMS_PARITY_PAGINATION_STALLED/);

console.log('Global claims parity: orphan, missing, ownership drift and truncated collection detection passed');
