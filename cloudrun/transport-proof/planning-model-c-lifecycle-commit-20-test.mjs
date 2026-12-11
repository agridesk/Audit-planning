import assert from 'node:assert/strict';
import {writeModelCLifecycle20} from './planning-model-c-lifecycle-commit-20.js';
const source={auditId:'old',companyUid:'company',lifecycleStatus:'ACCEPTED',obligationIds:['ob1'],
 writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'};
const old={obligationId:'ob1',auditId:'old',companyUid:'company',scopeCode:'TEST',linkState:'ACTIVE',
 obligationState:'OPEN',revision:4};
const audit={snapshot:{headers:['Company_UID'],row:['company']}};
const child={obligationId:'ob2',auditId:'next',companyUid:'company',scopeCode:'TEST',cycleKey:'2028-01-01',
 triggerSource:'CERTIFICATE_LIFECYCLE',obligationState:'OPEN',baseExpiry:'2028-01-01',effectiveExpiry:'2028-01-01',
 windowFrom:'2027-12-01',windowTo:'2028-03-01',formalHours:8};
const closed=[{obligationId:'ob1',companyUid:'company',scopeCode:'TEST',closedAt:'2026-12-04T12:00:00Z'}];
const entities=[{auditId:'old',remove:true},{auditId:'next',remove:false}];
const evidence={companyUid:'company',closed,created:[child],links:[{auditId:'next',obligationId:'ob2',linkState:'ACTIVE'}]};
function fixture(context=source){
 const records=new Map([['audit:old',audit],['modelCAuditContext:old',context],['modelCObligation:ob1',old]]);
 const writes=new Map();
 return {records,writes,tx:{get:async(type,id)=>records.has(type+':'+id)?{value:records.get(type+':'+id)}:null,
  set:(type,id,value)=>writes.set(type+':'+id,value)}};
}
const good=fixture();
await writeModelCLifecycle20(good.tx,{action:'COMPLETE',entities,operationId:'complete',evidence});
assert.equal(good.writes.get('modelCObligation:ob1').linkState,'INACTIVE');
assert.equal(good.writes.get('modelCObligation:ob1').revision,5);
assert.equal(good.writes.get('modelCObligation:ob2').formalHours,8);
assert.deepEqual(good.writes.get('modelCAuditContext:next').obligationIds,['ob2']);
const rejected=fixture();
await writeModelCLifecycle20(rejected.tx,{action:'REJECT',entities:entities.slice(0,1),operationId:'reject',
 evidence:{companyUid:'company',closed,created:[],links:[]}});
assert.equal(rejected.writes.get('modelCObligation:ob1').obligationState,'REJECTED');
const unfenced=fixture({...source,writerFenceVerified:false});
await assert.rejects(writeModelCLifecycle20(unfenced.tx,{action:'COMPLETE',entities,operationId:'complete',evidence}),
 error=>error.writeOutcome==='NOT_COMMITTED'&&/CONTEXT_UNVERIFIED/.test(error.message));
assert.equal(unfenced.writes.size,0);
const existing=fixture();
existing.records.set('modelCObligation:ob2',child);
await assert.rejects(writeModelCLifecycle20(existing.tx,{action:'COMPLETE',entities,operationId:'complete',evidence}),
 error=>error.writeOutcome==='NOT_COMMITTED'&&/SUCCESSOR_OBLIGATION_CONFLICT/.test(error.message));
console.log('Complete, Reject, successor links and conflict handling verified');
