import assert from 'node:assert/strict';
import {
 assertGasPlanningPreview20,normalizeGasPlanningRequest20,resolveGasPlanningManager20,resolveGasPlanningTarget20
} from './planning-gas-bridge-20.mjs';

const roster=[
 {auditorId:'manager-1',email:'manager@example.test',role:'manager',active:true},
 {auditorId:'auditor-1',email:'auditor@example.test',displayName:'Auditor One',role:'auditor',active:true},
 {auditorId:'inactive-manager',email:'inactive@example.test',role:'manager',active:false}
];
assert.deepEqual(resolveGasPlanningManager20(roster,' Manager@Example.Test '),
 {role:'manager',email:'manager@example.test',auditorId:'manager-1'});
assert.throws(()=>resolveGasPlanningManager20(roster,'inactive@example.test'),
 {message:'PLANNING_GAS_BRIDGE_MANAGER_UNRESOLVED'});
assert.throws(()=>resolveGasPlanningManager20(roster,'auditor@example.test'),
 {message:'PLANNING_GAS_BRIDGE_MANAGER_UNRESOLVED'});
assert.throws(()=>resolveGasPlanningManager20([...roster,
 {auditorId:'manager-2',email:'manager@example.test',role:'manager',active:true}],
 'manager@example.test'),{message:'PLANNING_GAS_BRIDGE_MANAGER_UNRESOLVED'});

const sourceRevision='a'.repeat(24);
const normalized=normalizeGasPlanningRequest20({auditId:'audit-1',auditorUid:'auditor-1',sourceRevision,
 blocks:[{date:'2026-12-10',start:'09:00',end:'11:00',executionLocation:'HQ',comment:'note'}],
 actorEmail:'spoofed@example.test',actorRole:'auditor'});
assert.deepEqual(normalized,{auditId:'audit-1',auditorUid:'auditor-1',sourceRevision,composition:'SINGLE',
 blocks:[{date:'2026-12-10',start:'09:00',end:'11:00',executionType:'ONSITE',execLoc:'HQ',slotComment:'note'}]});
assert.equal(Object.hasOwn(normalized,'actorEmail'),false);
assert.equal(normalized.sourceRevision,sourceRevision);
assert.deepEqual(resolveGasPlanningTarget20(roster,'auditor-1'),
 {auditorId:'auditor-1',email:'auditor@example.test',displayName:'Auditor One'});
for(const body of [
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[]},
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[{date:'2026-02-31',start:'09:00',end:'10:00'}]},
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[{date:'2026-12-10',start:'09:00',end:'10:00'}],visitAuditIds:[]},
 {auditId:'audit-1',auditorUid:'auditor-1',blocks:[{date:'2026-12-10',start:'09:00',end:'10:00'}],composition:'TOGETHER'}
])assert.throws(()=>normalizeGasPlanningRequest20({sourceRevision,...body}));
for(const patch of [{sourceRevision:''},{sourceRevision:'untrusted'},
 {blocks:[{date:'2026-12-10',start:'11:00',end:'10:00'}]},
 {blocks:[{date:'2026-12-10',start:'10:00',end:'11:00',executionType:'UNKNOWN'}]}
])assert.throws(()=>normalizeGasPlanningRequest20({...normalized,...patch}));
assert.equal(normalizeGasPlanningRequest20({...normalized,
 blocks:[{date:'2026-12-10',start:'10:00',end:'11:00',executionType:'OFFSITE'}]
}).blocks[0].executionType,'OFFSITE');
const sixBlocks=Array.from({length:6},(_,i)=>({date:'2026-12-'+(10+Math.floor(i/2)),
 start:i%2?'11:00':'09:00',end:i%2?'12:00':'10:00'}));
assert.equal(normalizeGasPlanningRequest20({...normalized,blocks:sixBlocks}).blocks.length,6);
assert.throws(()=>normalizeGasPlanningRequest20({...normalized,
 blocks:sixBlocks.map((block,i)=>({...block,date:'2026-12-'+(10+i)}))}),/BLOCKS_INVALID/);
const preview={success:true,authorityPreflight:true,auditId:'audit-1',expectedSourceRevision:sourceRevision,
 canonicalSnapshot:{headers:['Audit ID','Auditor_UID'],row:['audit-1','auditor-1']}};
assertGasPlanningPreview20(preview,normalized);
for(const patch of [{authorityPreflight:false},{expectedSourceRevision:'b'.repeat(24)},
 {canonicalSnapshot:{headers:['Audit ID'],row:['audit-1']}},
 {canonicalSnapshot:{headers:['Auditor_UID'],row:['wrong-uid']}}
])assert.throws(()=>assertGasPlanningPreview20({...preview,...patch},normalized));
assert.throws(()=>resolveGasPlanningTarget20(roster,'inactive-manager'),
 {message:'PLANNING_GAS_BRIDGE_AUDITOR_UID_UNRESOLVED'});
console.log('Planning GAS bridge: Firestore manager/target UID resolution and strict single-audit payload passed');
