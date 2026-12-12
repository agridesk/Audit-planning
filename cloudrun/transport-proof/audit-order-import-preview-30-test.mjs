import assert from 'node:assert/strict';
import {AUDIT_ORDER_CSV_HEADERS,prepareAuditOrderCsv30,previewAuditOrderCsv30} from './audit-order-import-preview-30.mjs';
import {planSheetAuditImport20} from './sheet-import-audits-20.mjs';

const clientCode='DEMO';
const header=AUDIT_ORDER_CSV_HEADERS.join(',');
const good='ORDER-7,C1,GAP,2027-01-01,2027-02-01,';
const csv=[header,good,good,'ORDER-8,C1,GAP,2027-02-30,2027-03-01,','ORDER-9,MISSING,GAP,2027-01-01,2027-02-01,'].join('\n');
assert.throws(()=>prepareAuditOrderCsv30({csv:'Unknown\nabc',clientCode}),/IMPORT_CSV_HEADER_INVALID/);
assert.throws(()=>prepareAuditOrderCsv30({csv:header+'\n"unterminated',clientCode}),/IMPORT_CSV_MALFORMED/);
assert.throws(()=>prepareAuditOrderCsv30({csv:[header,...Array(21).fill(good)].join('\n'),clientCode}),/1_TO_20_ROWS/);
assert.throws(()=>prepareAuditOrderCsv30({csv:'a'.repeat(65537),clientCode}),/IMPORT_CSV_INVALID/);
const quoted=prepareAuditOrderCsv30({
 csv:'\uFEFF'+AUDIT_ORDER_CSV_HEADERS.join(';')+'\r\n"ORD;ER ""7""";C1; gap ;2027-01-01;2027-01-02;\r\n',
 clientCode,delimiter:';'
});
assert.deepEqual(quoted.rows[0].key,['DEMO','ORD;ER "7"']);
assert.deepEqual(quoted.rows[0].data.Scope_Codes,['GAP']);

const tables={
 companies:{headers:['Company'],rows:[{key:'C1',cells:['Example']}]},
 auditors:{headers:['Active','Role'],rows:[{key:'M1',cells:['true','Manager']}]},
 config_scopes:{headers:['ScopeCode','SlotKey','Active','Certification_Body_ID'],rows:[{key:'GAP',cells:['GAP','SCOPE_01','true','B1']}]},
 company_scopes:{headers:['Company_UID','ScopeCode','Status'],rows:[{key:'CS1',cells:['C1','GAP','ACTIVE']}]},
 scope_versions:{headers:['ScopeCode','VersionId','Hours_to_plan','Status'],rows:[{key:'V1',cells:['GAP','V1','5','CURRENT']}]},
 certification_bodies:{headers:['Active'],rows:[{key:'B1',cells:['true']}]}
};
const headers=[
 'Audit ID','Company_UID','Company','Status','Scopes_List','SCOPE_01','Duration SCOPE_01',
 'Planning window from','Planning window to','Total audit time in hours','Total audit time in days'
];
const store={
 async readTable(table){return {meta:{updateTime:'v1'},...(tables[table]??{headers:[],rows:[]})};}
};
let existing=null;
const reads=[];
const planning={
 async listAudits(){return {audits:[{snapshot:{headers}}]};},
 async readAudit(id){reads.push(id);return existing;}
};
const actorUid='M1';
const preview=()=>previewAuditOrderCsv30({store,planning,actorUid,input:{csv,clientCode}});
assert.deepEqual((await preview()).rows.map(({row,disposition,code})=>[row,disposition,code]),[
 [2,'REVIEW','IMPORT_OBLIGATION_MATCH_PENDING'],
 [3,'BLOCK','IMPORT_ORDER_DUPLICATE_IN_BATCH'],
 [4,'BLOCK','IMPORT_ORDER_PLANNING_WINDOW_INVALID'],
 [5,'BLOCK','IMPORT_COMPANY_NOT_FOUND']
]);
assert.equal(reads.length,1);
const parsed=prepareAuditOrderCsv30({csv:header+'\n'+good,clientCode});
const plan=await planSheetAuditImport20({store,planning,preview:{ready:true,...parsed},actorUid});
const [{auditId,snapshot}]=plan.orders;
assert.equal(reads[0],auditId);
existing={snapshot};
const replay=await preview();
assert.equal(replay.readOnly,true);
assert.equal(replay.rows[0].disposition,'SKIP');
existing={snapshot:{...snapshot,importOrder:{...snapshot.importOrder,requestDigest:'changed'}}};
assert.equal((await preview()).rows[0].code,'IMPORT_ORDER_EXISTING_CONFLICT');
await assert.rejects(previewAuditOrderCsv30({store,planning,actorUid:'auditor',input:{csv,clientCode}}),/IMPORT_ACTIVE_MANAGER_REQUIRED/);
console.log('PASS audit-order portal previews synthetic CSV with authoritative Firestore adapters and no writes');
