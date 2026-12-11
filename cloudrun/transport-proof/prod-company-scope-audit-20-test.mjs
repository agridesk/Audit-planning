import assert from 'node:assert/strict';
import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
import {v211ActorCapabilities} from './actor-capabilities-v211.js';
import {createOperationalFirestoreBoundary20} from './operational-firestore-boundary-20.js';

const projectId = 'audit-management-system-2-prod';
const root = 'projects/' + projectId + '/databases/(default)/documents/';
const metadata = 'ams_reference_20_prod_meta/company_scopes';
const relationHeaders = ['Company_Scope_ID', 'Company_UID', 'ScopeCode', 'Certificate_Birthday'];
const fields = {table:'company_scopes', rowCount:0, revision:1, headers:relationHeaders};
const encode = value => Array.isArray(value)?{arrayValue:{values:value.map(encode)}}:
 typeof value==='string'?{stringValue:value}:
 typeof value==='number'?{integerValue:String(value)}:
 {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([key,item])=>[key,encode(item)]))}};
const records = new Map([[metadata, {
 name:root+metadata, updateTime:'v1',
 fields:{payload:encode(fields)}
}]]);
const response = (status, json) => new Response(JSON.stringify(json), {status});
let writes = [];
const boundary = createOperationalFirestoreBoundary20(async (url, init={}) => {
 const parsed = new URL(url);
 assert.equal(parsed.hostname, 'firestore.googleapis.com');
 assert.ok(decodeURIComponent(parsed.pathname).startsWith('/v1/'+root.slice(0,-1)));
 if (parsed.pathname.endsWith(':beginTransaction')) return response(200,{transaction:'prod-audit-test'});
 if (parsed.pathname.endsWith(':commit')) {
  writes = JSON.parse(init.body).writes;
  for (const {update} of writes) {
   assert.ok(update.name.startsWith(root));
   assert.ok(!update.name.includes('_dev_'));
   records.set(update.name.slice(root.length), {...update, updateTime:'v2'});
  }
  return response(200,{commitTime:'2026-12-11T11:00:00Z',writeResults:writes.map(()=>({updateTime:'v2'}))});
 }
 const record = records.get(decodeURIComponent(parsed.pathname).split('/documents/')[1]);
 return record ? response(200,record) : response(404,{});
},{always:true});
const prod = createPlanningAtomicFirestoreStore({
 projectId, prefix:'ams_planning_20_prod', productionNativeWorkflow:true,
 getToken:async ()=>'test', fetchImpl:boundary.fetch
});
const companyUid='COMP_TEST', auditId='VIS-CS-PROD-TEST', scopeCode='MPS-ABC';
const input = {
 destination:'NEW', auditId, obligationId:'OB-PROD-TEST', operationId:'op-1', actorId:'manager-1',
 companyUid, companyName:'TEST_ Scope route', scopeCode, scopeSlot:'SCOPE_01',
 formalHours:5, windowFrom:'2026-12-11', windowThrough:'2026-12-31',
 referenceVersions:[{table:'company_scopes',updateTime:'v1'}],
 relation:{create:true,row:{key:'cs-test',rowIndex:2,cells:['cs-test',companyUid,scopeCode,'','ECAS','YES','CERTIFICATE_RECURRING','2026-12-11','2026-12-11']}},
 obligation:{companyUid,scopeCode,formalHours:5},
 headers:['Audit ID','Company_UID','Company','Status','Scopes_List','SCOPE_01','Duration SCOPE_01',
  'Total audit time in hours','Total audit time in days','Planning window from','Planning window to']
};
await boundary.run('prod-company-scope-test',async()=>{
 await assert.rejects(prod.commitCompanyScopeAudit({...input,referenceVersions:[{table:'company_scopes',updateTime:'stale'}]}),/REFERENCE_CHANGED/);
 assert.equal(writes.length,0);
 assert.equal((await prod.commitCompanyScopeAudit(input)).auditId,auditId);
 const reference = records.get(metadata).fields.payload.mapValue.fields;
 assert.deepEqual(reference.headers.arrayValue.values.map(v=>v.stringValue),
  [...relationHeaders,'Certification_Body_ID','Active','Lifecycle_Type','Created_At','Updated_At']);
 const keys=writes.map(write=>write.update.name.slice(root.length));
 for (const expected of [metadata,'ams_reference_20_prod_company_scopes/cs-test',
  'ams_planning_20_prod_audits/'+auditId,'ams_scope_extension_20_prod_obligation/OB-PROD-TEST',
  'ams_scope_extension_20_prod_auditcontext/'+auditId,'ams_planning_20_prod_outbox/op-1']) assert.ok(keys.includes(expected),expected);
 assert.equal((await prod.commitCompanyScopeAudit(input)).replayed,true);
 assert.equal(await prod.setPreassignedAuditor({auditId,auditorUid:'test-auditor',actorUid:'manager-1',expectedRevision:0}),1);
 assert.equal((await prod.readAudit(auditId)).preassignment.auditorUid,'test-auditor');
 await assert.rejects(prod.setPreassignedAuditor({auditId,auditorUid:'different',actorUid:'manager-1',expectedRevision:0}),/REVISION_CONFLICT/);
});
const view = (auditorUid, status, extra) => v211ActorCapabilities({
 actorRole:'Auditor', actorUid:auditorUid, status, allowSelfPlanning:true, hardEligible:true,...extra
});
assert.ok(view('test-auditor','Pending Planning',{preassignedToUid:'test-auditor'}).capabilities.canPlan);
assert.equal(view('other-auditor','Pending Planning',{preassignedToUid:'test-auditor'}).visible,false);
assert.ok(view('test-auditor','Approved',{assignedToUid:'test-auditor'}).capabilities.canAccept);
assert.equal(view('other-auditor','Approved',{assignedToUid:'test-auditor'}).visible,false);
console.log('PASS: PROD Firestore transaction, replay, preassignment and both Auditor visibility states.');
