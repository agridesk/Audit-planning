import assert from 'node:assert/strict';
import {writeModelCComposition20} from './planning-model-c-composition-commit-20.js';
const context={auditId:'source',companyUid:'company',lifecycleStatus:'PENDING_PLANNING',
 obligationIds:['move','remain'],writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'};
const makeObligation=id=>({obligationId:id,auditId:'source',companyUid:'company',linkState:'ACTIVE',
 obligationState:'OPEN',formalHours:4,windowFrom:'2027-01-01',windowTo:'2027-04-01',revision:2});
const data=new Map([['audit:source',{snapshot:{headers:['Company_UID'],row:['company']}}],
 ['modelCAuditContext:source',context],['modelCObligation:move',makeObligation('move')],['modelCObligation:remain',makeObligation('remain')]]);
const entities=[{auditId:'source',remove:false},{auditId:'child',expectedRevision:null,nextSnapshot:{
 status:'Approved',formalMinutes:240,windowSource:'OBLIGATION_CANONICAL',
 headers:['Planning window from','Planning window to'],row:['2027-01-01','2027-04-01']}}];
const composition={sourceAuditId:'source',visits:[{auditId:'child',companyUid:'company',obligationId:'move'}],
 remainingObligationIds:['remain']};
const input={action:'VISIT_COMPOSITION_SEPARATELY',entities,operationId:'split',composition};
function fixture(records=data){
 const writes=new Map();
 return {writes,tx:{get:async(type,id)=>records.has(type+':'+id)?{value:records.get(type+':'+id)}:null,
  set:(type,id,state)=>writes.set(type+':'+id,state)}};
}
let f=fixture();
await writeModelCComposition20(f.tx,input);
assert.equal(f.writes.get('modelCObligation:move').auditId,'child');
assert.equal(f.writes.get('modelCObligation:move').formalHours,4);
assert.equal(f.writes.get('modelCObligation:move').revision,3);
assert.deepEqual(f.writes.get('modelCAuditContext:child').obligationIds,['move']);
assert.deepEqual(f.writes.get('modelCAuditContext:source').obligationIds,['remain']);
assert.equal(f.writes.has('modelCObligation:remain'),false);
f=fixture(new Map(data).set('modelCAuditContext:source',{...context,writerFenceVerified:false}));
await assert.rejects(writeModelCComposition20(f.tx,input),err=>err.writeOutcome==='NOT_COMMITTED'&&/SOURCE_CONTEXT_UNVERIFIED/.test(err.message));
assert.equal(f.writes.size,0);
f=fixture();
const mismatch=structuredClone(input);mismatch.entities[1].nextSnapshot.formalMinutes=300;
await assert.rejects(writeModelCComposition20(f.tx,mismatch),/DESTINATION_CONTEXT_CONFLICT/);
assert.equal(f.writes.size,0);
console.log('Verified split membership, hours, window and rejection without writes');

const groupedInput=structuredClone(input);
groupedInput.composition={
 sourceAuditId:'source',remainingObligationIds:[],scopeDependencies:[['Dependency_ID','Parent_ScopeCode','Child_ScopeCode','Relationship_Type','Must_Audit_Together','Share_Expiry','Active'],['gap-grasp','MPS-GAP','GRASP','ADDON','YES','YES','YES']],
 visits:[{auditId:'child',companyUid:'company',obligationIds:['move','remain']}]
};
groupedInput.entities[0].remove=true;
const groupedVisit=groupedInput.entities[1];
groupedVisit.blocks=[
 {date:'2027-01-05',start:'09:00',end:'17:00'},
 {date:'2027-01-06',start:'09:00',end:'15:00'}
];
Object.assign(groupedVisit.nextSnapshot,{formalMinutes:840,allocations:[
 {blockId:'2027-01-05|09:00|17:00',obligationId:'move',minutes:480},
 {blockId:'2027-01-06|09:00|15:00',obligationId:'move',minutes:120},
 {blockId:'2027-01-06|09:00|15:00',obligationId:'remain',minutes:240}
]});
const groupedData=new Map(data)
 .set('modelCObligation:move',{...makeObligation('move'),scopeCode:'MPS-GAP',formalHours:10})
 .set('modelCObligation:remain',{...makeObligation('remain'),scopeCode:'GRASP'});
f=fixture(groupedData);
await writeModelCComposition20(f.tx,groupedInput);
assert.deepEqual(f.writes.get('modelCAuditContext:child').obligationIds,['move','remain']);
const invalidAllocation=structuredClone(groupedInput);
invalidAllocation.entities[1].nextSnapshot.allocations[0].blockId='wrong-block';
f=fixture(groupedData);
await assert.rejects(writeModelCComposition20(f.tx,invalidAllocation),/SCOPE_ALLOCATION_INVALID/);
assert.equal(f.writes.size,0);
console.log('Verified grouped 14-hour continuation with normalized blocks and wrong-block rejection');
