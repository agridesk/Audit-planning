import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {auditBusinessIdentity30,externalAuditOrderIdentity30,claimAuditBusinessIdentities30,previewAuditBusinessIdentityCoverage30} from './audit-business-identity-30.mjs';
import {writeSheetAuditImport20} from './sheet-import-audits-20.mjs';
import {writeModelCSuccessors20} from './planning-model-c-lifecycle-commit-20.js';

const occurrence={companyScopeId:'company-scope-1',occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:'2027-06-30'};
const key=auditBusinessIdentity30(occurrence);
assert.notEqual(key,auditBusinessIdentity30({...occurrence,occurrenceKey:'2027-11-30'}));
assert.notEqual(key,auditBusinessIdentity30({...occurrence,companyScopeId:'company-scope-2'}));
for(const invalid of ['2027','2027-02-29','2027-05-00'])
 assert.throws(()=>auditBusinessIdentity30({...occurrence,occurrenceKey:invalid}),/CYCLE_DATE_REQUIRED/);
assert.notEqual(externalAuditOrderIdentity30({clientCode:'one',externalOrderId:'a'}),externalAuditOrderIdentity30({clientCode:'two',externalOrderId:'a'}));

const stored=new Map();
const tx=()=>{
 const reads=new Map(),writes=new Map();
 return {businessIdentityEnabled:true,
  async get(type,id){const k=type+'/'+id,value=stored.get(k);reads.set(k,value);return value?{value}:null;},
  set(type,id,value){writes.set(type+'/'+id,value);},
  commit(){
   for(const [k,value] of reads)if(stored.get(k)!==value)throw Error('TRANSACTION_CONFLICT');
   for(const [k,value] of writes)stored.set(k,value);
  }};
};
const importObligation={...occurrence,obligationId:'import-obl',auditId:'import-visit'};
const importPlan={actorUid:'manager',referenceVersions:[],history:[],issues:[],orders:[{
 row:2,auditId:'import-visit',snapshot:{companyUid:'company',importOrder:{requestDigest:'digest'}},obligations:[importObligation]
}]};
const importDigest=createHash('sha256').update(JSON.stringify(importPlan)).digest('hex');
const importWrite=(transaction,previewOnly=false)=>writeSheetAuditImport20(transaction,{...importPlan,digest:importDigest},importDigest,{previewOnly});
const successor={...occurrence,obligationId:'successor-obl',auditId:'successor-visit',companyUid:'company',scopeCode:'TEST',
 cycleKey:'2027-06-30',baseExpiry:'2027-06-30',effectiveExpiry:'2027-06-30',windowFrom:'2027-05-01',windowTo:'2027-06-30',
 triggerSource:'CERTIFICATE_LIFECYCLE',obligationState:'OPEN',formalHours:8};
const complete=(transaction)=>writeModelCSuccessors20(transaction,{companyUid:'company',successors:[{auditId:successor.auditId}],
 created:[successor],links:[{auditId:successor.auditId,obligationId:successor.obligationId,linkState:'ACTIVE'}],
 context:{writerFreezeEvidenceRef:'verified'},operationId:'complete-1'});

const dryRun=tx();await importWrite(dryRun,true);dryRun.commit();assert.equal(stored.size,0);
for(const first of ['import','complete']){
 stored.clear();
 const importTx=tx(),completeTx=tx();
 await Promise.all([importWrite(importTx),complete(completeTx)]);
 if(first==='import'){
  importTx.commit();assert.throws(()=>completeTx.commit(),/TRANSACTION_CONFLICT/);
  await assert.rejects(complete(tx()),/IDENTITY_OCCUPIED/);
  assert.equal(stored.get('auditBusinessIdentity/'+key).obligationId,importObligation.obligationId);
  const retry=tx();assert.equal((await importWrite(retry)).replayed,true);retry.commit();
 }else{
  completeTx.commit();assert.throws(()=>importTx.commit(),/TRANSACTION_CONFLICT/);
  await assert.rejects(importWrite(tx()),/IDENTITY_OCCUPIED/);
  assert.equal(stored.get('auditBusinessIdentity/'+key).obligationId,successor.obligationId);
 }
}
await assert.rejects(claimAuditBusinessIdentities30(tx(),[{...importObligation,occurrenceKey:'2027'}]),/CYCLE_DATE_REQUIRED/);
console.log('PASS cross-origin import/completion claim races, dry run and replay');

const {occurrenceKind,occurrenceKey,...legacySuccessor}=successor;
const coverage=previewAuditBusinessIdentityCoverage30([
 legacySuccessor,importObligation,{...legacySuccessor,obligationId:'year-only',cycleKey:'2027'},
 {...legacySuccessor,obligationId:'other-cycle',cycleKey:'2027-12-31'}
]);
assert.equal(coverage.ready,1);assert.equal(coverage.review,3);
assert.deepEqual(coverage.rows.slice(0,2).map(row=>row.code),Array(2).fill('AUDIT_BUSINESS_IDENTITY_DUPLICATE_IN_SOURCE'));
assert.equal(coverage.rows[2].code,'AUDIT_BUSINESS_CYCLE_DATE_REQUIRED');
console.log('PASS read-only coverage identifies legacy ambiguity and duplicate business occurrences');
