import test from 'node:test';
import assert from 'node:assert/strict';
import {planLegacyHardMigration} from './availability-legacy-hard-migration-plan-20.js';
const headers=['Date','Auditor_Email','Available','First_Audit_Start_Time','First_Audit_End_Time','Audit_ID_1','Audit_ID_2','Status_1','Status_2','Auditor_UID'];
const uid='auditor-uid-immutable';
const roster=[{email:'new@example.com',auditorId:uid,role:'auditor',active:true},{email:'manager@example.com',auditorId:'manager-uid',role:'manager',active:true}];
const manual=(rowUid=uid,mail='old@example.com')=>['2026-11-02',mail,'NO','08:00','18:00','','','MANUAL_AUDITOR_BLOCKED_SOFT','USER_MANUAL',rowUid];
test('renamed auditor retains manual HARD block through UID',()=>{
 const result=planLegacyHardMigration({rows:[headers,manual()],roster});
 assert.equal(result.candidates.length,1);
 assert.equal(result.candidates[0].auditorId,uid);
 assert.equal(result.candidates[0].targetState,'HARD');
 assert.equal(result.quarantined.length,0);
 assert.equal(result.writeApplied,false);
});
test('missing UID quarantines despite matching roster email',()=>{
 const result=planLegacyHardMigration({rows:[headers,manual('','new@example.com')],roster});
 assert.equal(result.candidates.length,0);
 assert.deepEqual(result.quarantined[0].problems,['AUDITOR_UID_UNRESOLVED']);
});
test('unknown, non-auditor, inactive and malformed UIDs are quarantined',()=>{
 const inactive=[...roster,{auditorId:'inactive-uid',role:'auditor',active:false}];
 for(const rowUid of ['other-uid','manager-uid','inactive-uid','email@example.com']){
  const result=planLegacyHardMigration({rows:[headers,manual(rowUid,'new@example.com')],roster:inactive});
  assert.equal(result.candidates.length,0);
  assert.deepEqual(result.quarantined[0].problems,['AUDITOR_UID_UNRESOLVED']);
 }
});
test('generated defaults and audit occupancy never become HARD',()=>{
 const generated=['2026-11-03','old@example.com','NO','08:00','18:00','','','DEFAULT_AUDITOR_BLOCKED_SOFT','',uid];
 const occupied=['2026-11-04','old@example.com','NO','08:00','18:00','audit-id','','MANUAL_AUDITOR_BLOCKED_SOFT','USER_MANUAL',uid];
 const result=planLegacyHardMigration({rows:[headers,generated,occupied],roster});
 assert.equal(result.candidates.length,0);
 assert.equal(result.counts.generated,1);
 assert.equal(result.counts.audit,1);
});
test('UID column and unique roster identities are required',()=>{
 assert.throws(()=>planLegacyHardMigration({rows:[headers.slice(0,-1),manual()],roster}),/LEGACY_SCHEMA_MISMATCH/);
 assert.throws(()=>planLegacyHardMigration({rows:[headers,manual()],roster:[roster[0],roster[0]]}),/MIGRATION_ROSTER_AMBIGUOUS/);
});
test('valid non-email Firestore document IDs are accepted',()=>{
 const dotted='auditor.uid';
 const result=planLegacyHardMigration({rows:[headers,manual(dotted)],roster:[{auditorId:dotted,role:'auditor',active:true}]});
 assert.equal(result.candidates[0].auditorId,dotted);
});
