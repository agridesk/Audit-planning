import assert from 'node:assert/strict';
import {createPlanningFirestoreRoster20} from './planning-firestore-roster-20.js';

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
console.log('Planning Firestore UID roster reader: active rows, schema, identity and stale-read guards passed');
