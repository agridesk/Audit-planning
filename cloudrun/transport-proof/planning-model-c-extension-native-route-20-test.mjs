import assert from 'node:assert/strict';
import {createAtomicExtensionService20} from './planning-atomic-extension-service-20.js';
const auditId='audit',obligationId='obligation',companyUid='company',events=[];
const headers=['Audit ID','Company_UID','Status','Extension applied','Extended Expiration Date','Planning window from','Planning window to'];
const row=[auditId,companyUid,'Pending Planning','','2027-01-01','2026-12-01','2027-03-01'];
const scopeChange={obligationId,scopeCode:'GRASP',before:{effectiveExpiry:'2027-01-01'},after:{effectiveExpiry:'2028-01-01',extensionApplied:true}};
const store={
 readOutbox:async()=>null,readAudit:async()=>({revision:2,blocks:[],claimIds:[],snapshot:{auditId,status:'Pending Planning',headers,row}}),
 commit:async input=>{events.push('firestoreCommit');assert.equal(input.nextSnapshot.row[4],'2028-01-01');
  assert.equal(input.nextSnapshot.projectionWrites,undefined);assert.equal(input.modelCExtension.changes[0].obligationId,obligationId);
  assert.deepEqual(input.nativeEvents.map(item=>item.kind),['MODEL_C_AUDIT_TRAIL','MODEL_C_CERTIFICATION_NOTIFICATION']);
  return {state:'PROJECTED',revision:3};},
 markProjected:async()=>{throw Error('Second commit forbidden');}
};
const forbidden=async()=>{throw Error('Unexpected Sheets traffic');};
const service=createAtomicExtensionService20({store,nativeModelCOnly:true,
 gate:{acquire:async()=>({token:'lock'}),release:async()=>events.push('release'),uncertain:forbidden},
 preflight:forbidden,projector:{apply:forbidden,inspect:forbidden},appendProjector:{apply:forbidden,inspect:forbidden},
 buildModelCWriteSet:async({projection})=>{
  assert.equal(projection,undefined);
  return {writeSet:{companyUid,changes:[scopeChange]},aggregateApplied:true,aggregate:{
   earliestExpiry:'2028-01-01',jointWindow:{from:'2027-12-01',to:'2028-03-01'},requiresSeparatePlanning:false}};
 }
});
const result=await service.commit({actor:{role:'manager',auditorId:'manager'},body:{auditId,companyUid,obligationId,
 command:'apply',requestId:'native-test',expectedRevision:0}});
assert.equal(result.projection,'PROJECTED');
assert.deepEqual(events,['firestoreCommit','release']);
console.log('Native Model C extension committed and released without a Sheets call');
