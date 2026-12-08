import assert from 'node:assert/strict';
import {buildModelCExtensionWriteSet20} from './planning-model-c-extension-writeset-20.js';
const header=['Dependency_ID','Parent_ScopeCode','Child_ScopeCode','Relationship_Type',
 'Must_Audit_Together','Share_Expiry','Active'];
const deps=[header,['dep','MPS-GAP','GRASP','ADD_ON','YES','YES','YES']];
const source={auditId:'audit',companyUid:'company',cycleKey:'2027-01-01',baseExpiry:'2027-01-01',
 effectiveExpiry:'2027-01-01',windowFrom:'2026-12-01',windowTo:'2027-03-01',
 extensionApplied:false,extensionMetadata:'',linkState:'ACTIVE',revision:4};
const gap={...source,scopeCode:'MPS-GAP',obligationId:'gap'};
const grasp={...source,scopeCode:'GRASP',obligationId:'grasp'};
const next={effectiveExpiry:'2028-01-01',windowFrom:'2027-12-01',windowTo:'2028-03-01',extensionApplied:true};
const policies=Object.fromEntries(['MPS-GAP','GRASP'].map(scope=>[scope,
 {extensionMonths:12,planningFromMonths:-1,planningToMonths:2}]));
function fixture({members=[gap,grasp],company=members,projectionIds=members.map(member=>member.obligationId),
 after=next,command='apply',prior=null}={}){
 return {auditId:'audit',companyUid:'company',obligationId:'gap',command,actorUid:'manager',operationId:command,
  readContext:async()=>({auditId:'audit',companyUid:'company',lifecycleStatus:'PENDING_PLANNING',policyByScope:policies,obligations:members}),
  readCompanyObligations:async()=>company,readDependencies:async()=>deps,readOutbox:async()=>prior,
  projection:{canonicalSnapshot:{scopeExtension:{obligationChanges:projectionIds.map(obligationId=>({obligationId,expected:after}))}},
   patch:{expiryZ:after.effectiveExpiry,extensionApplied:after.extensionApplied,planningWindowFrom:after.windowFrom,
    planningWindowTo:after.windowTo,requiresSeparatePlanning:false}}};
}
const applied=await buildModelCExtensionWriteSet20(fixture());
assert.deepEqual(applied.changes.map(x=>x.obligationId),['gap','grasp']);
assert.equal(applied.changes[0].after.effectiveExpiry,applied.changes[1].after.effectiveExpiry);
assert.equal(applied.changes[1].expectedRevision,4);
const current=[gap,grasp].map(member=>({...member,...applied.changes.find(x=>x.obligationId===member.obligationId).after,
 revision:5,lastPlanningOperationId:'apply'}));
const prior={auditId:'audit',operationId:'apply',state:'PROJECTED',action:'EXT_APPLY',actorId:'manager',modelCExtension:applied};
const undone=await buildModelCExtensionWriteSet20(fixture({members:current,prior,command:'undo',after:source}));
assert.equal(undone.changes.length,2);
assert.ok(undone.changes.every(change=>change.after.extensionApplied===false&&change.expectedRevision===5));
await assert.rejects(buildModelCExtensionWriteSet20(fixture({projectionIds:['gap']})),/MODEL_C_PROJECTION_MISMATCH/);
await assert.rejects(buildModelCExtensionWriteSet20(fixture({members:[gap],company:[gap,{...grasp,auditId:'other'}]})),/GROUP_LINEAGE_CONFLICT/);
await assert.rejects(buildModelCExtensionWriteSet20(fixture({members:[...current.slice(0,1),{...current[1],lastPlanningOperationId:'other'}],
 prior,command:'undo',after:source})),/UNDO_PROVENANCE_INVALID/);
console.log('Shared extension, group Undo, projection parity and cross-audit rejection passed');
