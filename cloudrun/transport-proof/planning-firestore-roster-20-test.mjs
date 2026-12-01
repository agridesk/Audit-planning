import assert from 'node:assert/strict';
import {createPlanningFirestoreRoster20} from './planning-firestore-roster-20.js';
import {resolveGasPlanningManager20} from './planning-gas-bridge-20.mjs';

const table={headers:['Auditor_UID','E-mail','Role','Active','Name'],rows:[
 {key:'UID-1',cells:['UID-1','a@example.test','Auditor','YES','Auditor One']},
 {key:'UID-2',cells:['UID-2','b@example.test','Auditor','No','Auditor Two']},
 {key:'MANAGER-1',cells:['MANAGER-1','manager@example.test','Manager','Yes','Manager One']}
]};
let requestedTable='';
const roster=await createPlanningFirestoreRoster20(async name=>{
 requestedTable=name;return table;
}).list();
assert.equal(requestedTable,'auditors');
assert.deepEqual(roster,[{auditorId:'UID-1',email:'a@example.test',displayName:'Auditor One',role:'auditor',active:true},
 {auditorId:'MANAGER-1',email:'manager@example.test',displayName:'Manager One',role:'manager',active:true}]);

await assert.rejects(createPlanningFirestoreRoster20(async()=>({headers:['Auditor_UID','Email'],rows:[]})).list(),
 /PLANNING_FIRESTORE_ROSTER_SCHEMA_INVALID/);
await assert.rejects(createPlanningFirestoreRoster20(async()=>({headers:table.headers,rows:[
 {key:'UID-1',cells:['UID-2','a@example.test','Auditor','YES','Auditor One']}
]})).list(),/PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID/);
await assert.rejects(createPlanningFirestoreRoster20(async()=>({headers:table.headers,rows:[
 {key:'UID-1',cells:['UID-1','a@example.test','Auditor','YES','Auditor One']},
 {key:'UID-2',cells:['UID-2','a@example.test','Auditor','YES','Auditor Two']}
]})).list(),/PLANNING_FIRESTORE_ROSTER_DUPLICATE_IDENTITY/);
await assert.rejects(createPlanningFirestoreRoster20(async()=>{throw Error('REFERENCE_TABLE_STALE');}).list(),
 /REFERENCE_TABLE_STALE/);
{
 const targetMissing={headers:table.headers,rows:table.rows.map(row=>({key:row.key,cells:row.cells.slice()}))};
 targetMissing.rows[0].cells[1]='';
 const reader=createPlanningFirestoreRoster20(async()=>targetMissing);
 const auth=await reader.listForManagerAuth('UID-1');
 assert.equal(resolveGasPlanningManager20(auth,'manager@example.test').auditorId,'MANAGER-1');
 await assert.rejects(()=>reader.list(),/PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID/);
 assert.equal(resolveGasPlanningManager20(await reader.listForManagerAuth('UID-1'),'manager@example.test').auditorId,'MANAGER-1');
 await assert.rejects(()=>reader.listForManagerAuth('UID-2'),/PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID/);
 targetMissing.rows[1].cells[1]='invalid-email';
 await assert.rejects(()=>reader.listForManagerAuth('UID-1'),/PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID/);
 targetMissing.rows[1].cells[1]='manager@example.test';
 await assert.rejects(()=>reader.listForManagerAuth('UID-1'),/PLANNING_FIRESTORE_ROSTER_DUPLICATE_IDENTITY/);
 targetMissing.rows[1].cells[1]='b@example.test';
 targetMissing.rows[1].key='wrong-key';
 await assert.rejects(()=>reader.listForManagerAuth('UID-1'),/PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID/);
 targetMissing.rows[1].key='UID-2';
 targetMissing.rows[0].cells[2]='Manager';
 await assert.rejects(()=>reader.listForManagerAuth('UID-1'),/PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID/);
 targetMissing.rows[0].cells[2]='Auditor';
 await assert.rejects(()=>createPlanningFirestoreRoster20(async()=>({headers:['Auditor_UID'],rows:[]})).listForManagerAuth('UID-1'),
  /PLANNING_FIRESTORE_ROSTER_SCHEMA_INVALID/);
 targetMissing.rows[2].cells[1]='';
 targetMissing.rows[0].cells[1]='a@example.test';
 await assert.rejects(()=>reader.listForManagerAuth('MANAGER-1'),/PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID/);
 targetMissing.rows[0].cells[1]='';
 targetMissing.rows[2].cells[1]='manager@example.test';
 targetMissing.rows[2].cells[3]='No';
 const inactiveManagerRoster=await reader.listForManagerAuth('UID-1');
 assert.throws(()=>resolveGasPlanningManager20(inactiveManagerRoster,'manager@example.test'),/MANAGER_UNRESOLVED/);
}
console.log('Planning Firestore UID roster reader: active rows, schema, identity and stale-read guards passed');
