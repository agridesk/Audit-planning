import assert from 'node:assert/strict';
import {COMPANY_SCOPE_HOURS_HEADERS} from './company-scope-hours-storage-20.js';
import {createCompanyScopeFirestore20} from './company-scope-firestore-20.js';

const tables={
 companies:[['Company_UID','Company'],['company-1','Example']],
 company_scopes:[['Company_Scope_ID','Company_UID','ScopeCode','Certification_Body_ID','Active']],
 config_scopes:[['ScopeCode','Active','Archived','Certification_Body_ID','SlotKey','Recurring'],['GRASP','YES','NO','ECAS','SCOPE_04','YES']],
 certification_bodies:[['Certification_Body_ID','Active'],['ECAS','YES']],
 scope_versions:[['ScopeCode','Status','VersionId','Hours_to_plan','Effective_From','Effective_To'],
  ['GRASP','HISTORICAL','GRASP_V1',4,'','2026-10-11T19:38:46.988Z'],
  ['GRASP','CURRENT','GRASP_V2',5,'2026-10-11T19:38:46.988Z','']],
 company_scope_hours:[COMPANY_SCOPE_HOURS_HEADERS]
};
const store={async readTable(table){
 const [headers,...rows]=tables[table];
 return {headers,meta:{updateTime:'version-'+table},rows:rows.map((cells,index)=>({key:String(index),rowIndex:index+2,cells}))};
}};
const calls=[];
const planning={
 async readAudit(auditId){return {auditId,revision:7,snapshot:{headers:['Audit ID']}};},
 async readOutbox(){return null;},
 async commitCompanyScopeAudit(input){calls.push(input);return {auditId:input.auditId};}
};
const app=createCompanyScopeFirestore20(store,{planning,validateDestination:async()=>({}),readAuditHeaders:async()=>['Audit ID']});
const actor={role:'manager',auditorId:'manager-1'};
const body={companyUid:'company-1',scopeCode:'GRASP',sourceAuditId:'gap-1',
 windowFrom:'2027-01-15',windowThrough:'2027-03-20'};
await assert.rejects(app.mutate({actor,command:'assign',body}),/DESTINATION_REQUIRED/);
assert.equal(calls.length,0);
for(const destination of ['NEW','EXISTING'])
 await app.mutate({actor,command:'assign',body:{...body,destination}});
const [created,attached]=calls;
assert.match(created.auditId,/^VIS-CS-/);
assert.equal(attached.auditId,'gap-1');
assert.equal(attached.expectedRevision,7);
assert.notEqual(attached.operationId,created.operationId);
assert.equal(created.obligation.baseExpiry,'');
assert.equal(created.obligation.expirySource,'CERTIFICATE_PENDING');
assert.equal(created.obligation.scopeVersionId,'GRASP_V2');
assert.equal(created.obligation.formalHours,5);

const firstAudit={...body,destination:'NEW',sourceAuditId:'',customHours:'6.25'};
await app.mutate({actor,command:'assign',body:firstAudit});
const first=calls.at(-1);
assert.equal(first.sourceAuditId,'');
assert.deepEqual(first.headers,['Audit ID']);
assert.equal(first.formalHours,6.25);
assert.equal(first.obligation.formalHoursSource,'COMPANY_OVERRIDE');
assert.equal(first.hoursOverride.cells[COMPANY_SCOPE_HOURS_HEADERS.indexOf('Hours')],6.25);
await assert.rejects(app.mutate({actor,command:'assign',body:{...firstAudit,customHours:'6.2'}}),/INVALID_COMPANY_HOURS/);
await assert.rejects(app.mutate({actor,command:'assign',body:{...firstAudit,destination:'EXISTING'}}),/DESTINATION_REQUIRED/);
