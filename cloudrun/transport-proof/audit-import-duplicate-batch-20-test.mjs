import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {planSheetAuditImport20,writeSheetAuditImport20} from './sheet-import-audits-20.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rows=[
 {tab:'Realized audits',row:2,data:{Audit_UID:'audit-1',Company_UID:'company-1',Auditor_UID:'auditor-1',Scope_Codes:['SCOPE'],Completed_On:'2026-03-01',Executed_On:'2026-03-01'}},
 {tab:'Realized audits',row:3,data:{Audit_UID:'audit-1',Company_UID:'company-1',Auditor_UID:'auditor-1',Scope_Codes:['SCOPE'],Completed_On:'2026-03-01',Executed_On:'2026-03-01'}}
];
const tables={
 companies:{headers:['Company'],rows:[{key:'company-1',cells:['Example']}]},
 auditors:{headers:['Active','Role'],rows:[{key:'manager-1',cells:['true','Manager']},{key:'auditor-1',cells:['true','Auditor']}]},
 config_scopes:{headers:['ScopeCode','SlotKey'],rows:[{key:'scope-1',cells:['SCOPE','SCOPE_01']}]}
};
const store={async readTable(table){return {meta:{updateTime:'v1'},...(tables[table]??{headers:[],rows:[]})};}};
const planned=await planSheetAuditImport20({store,preview:{ready:true,rows,digest:digest(rows)},actorUid:'manager-1'});
assert.equal(planned.history.length,1);
assert.deepEqual(planned.issues,[{tab:'Realized audits',row:3,code:'IMPORT_HISTORY_DUPLICATE_IN_BATCH'}]);

const strictTx={get(){assert.fail('duplicate plan must fail before reading');},set(){assert.fail('duplicate plan must fail before writing');}};
for(const candidate of [
 {orders:[{auditId:'A'},{auditId:'A'}],history:[]},
 {orders:[],history:[{record:{auditId:'A'}},{record:{auditId:'A'}}]},
 {orders:[{auditId:'A'}],history:[{record:{auditId:'A'}}]}
]){
 const payload={...candidate,referenceVersions:[],issues:[]}, hash=digest(payload);
 for(const previewOnly of [true,false]){
  await assert.rejects(writeSheetAuditImport20(strictTx,{...payload,digest:hash},hash,{previewOnly}),/IMPORT_AUDIT_DUPLICATE_IN_BATCH/);
 }
}
console.log('PASS audit import rejects duplicate rows before transaction reads or writes');
