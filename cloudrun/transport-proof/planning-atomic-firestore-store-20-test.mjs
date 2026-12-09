import {createNativeModelCApprove20} from './planning-model-c-native-approve-20.js';
import {createNativePlanningTransfer20} from './planning-atomic-transfer-service-20.js';
import {createCombinedVisitSave20} from './planning-grouped-visit-save-20.js';
import {createNativeModelCCancel20} from './planning-model-c-native-cancel-20.js';
import {createNativeModelCEventDispatcher20} from './planning-model-c-native-event-dispatch-20.js';
import assert from 'node:assert/strict';
import {buildPlanningValuesFromAudits20} from './planning-firestore-grid-projection-20.js';
import {createHash} from 'node:crypto';
import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
import {createPlanningDistributedGate} from './planning-distributed-gate-20.js';
import {createPlanningLifecycleAtomicService} from './planning-lifecycle-atomic-service-20.js';
import {createPlanningSheetsWritesetProjector} from './planning-sheets-writeset-projector-20.js';
import {createPlanningSheetsAppendProjector} from './planning-sheets-append-projector-20.js';
import {createPlanningAtomicRecovery} from './planning-atomic-recovery-20.js';
const store=new Map(),db='https://firestore.googleapis.com/v1/projects/audit-management-system-dev/databases/(default)/documents';
let clock=0,failCommit=false,conflict=false;
const copy=v=>structuredClone(v);
const encode=v=>{
 if(v===null)return {nullValue:null};
 if(typeof v==='string')return {stringValue:v};
 if(typeof v==='number')return {integerValue:String(v)};
 if(typeof v==='boolean')return {booleanValue:v};
 if(Array.isArray(v))return {arrayValue:{values:v.map(encode)}};
 return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}};
};
const decode=v=>'nullValue'in v?null:'stringValue'in v?v.stringValue:'integerValue'in v?Number(v.integerValue):'doubleValue'in v?Number(v.doubleValue):'booleanValue'in v?v.booleanValue:'arrayValue'in v?(v.arrayValue.values||[]).map(decode):Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));
const response=(status,json)=>({ok:status>=200&&status<300,status,async json(){return copy(json)}});
function hasDirectNestedArray(value,inArray=false){
 if(!value||typeof value!=='object')return false;
 if(value.arrayValue)return inArray||(value.arrayValue.values||[]).some(v=>hasDirectNestedArray(v,true));
 if(value.mapValue)return Object.values(value.mapValue.fields||{}).some(v=>hasDirectNestedArray(v,false));
 return false;
}
const completedAt=new Date().toISOString().slice(0,10);
const realizedAudit=(auditId,auditorUid,companyUid='COMPANY-1')=>({
 auditId,auditorUid,company:'Example company',companyUid,status:'Completed',completedAt,
 year:Number(completedAt.slice(0,4)),scopeSlots:['SCOPE_01']
});
const fetchImpl=async(url,init={})=>{
 const u=new URL(url),path=decodeURIComponent(u.pathname),method=init.method||'GET';
 if(path.endsWith('/documents:beginTransaction'))return response(200,{transaction:'test-transaction'});
 if(path.endsWith('/documents:commit')){
  if(failCommit)throw Error('NETWORK_TIMEOUT');
  const input=JSON.parse(init.body);
  if(conflict){conflict=false;return response(409,{error:'ABORTED'});}
  const writes=input.writes;
  if(writes.some(w=>Object.values(w.update?.fields||{}).some(v=>hasDirectNestedArray(v))))return response(400,{error:'INVALID_ARGUMENT: nested array'});
  for(const w of writes){
   const name=w.update?.name||w.delete;assert.match(name,/^projects\/audit-management-system-dev\/databases\/\(default\)\/documents\//);const key=name.slice(db.replace('https://firestore.googleapis.com/v1/','').length+1),existing=store.get(key),p=w.currentDocument;
   if(p?.exists===false&&existing||p?.updateTime&&p.updateTime!==existing?.updateTime)return response(409,{error:'ABORTED'});
  }
  for(const w of writes){
   const name=w.update?.name||w.delete;assert.match(name,/^projects\/audit-management-system-dev\/databases\/\(default\)\/documents\//);const key=name.slice(db.replace('https://firestore.googleapis.com/v1/','').length+1);
   if(w.delete)store.delete(key);
   else store.set(key,{name:'https://firestore.googleapis.com/v1/'+name,updateTime:'t'+(++clock),fields:copy(w.update.fields)});
  }
  return response(200,{commitTime:'2026-10-29T12:00:00Z',writeResults:writes.map(()=>({updateTime:'t'+clock}))});
 }
 const listed=method==='GET'&&path.match(/\/documents\/(ams_planning_20_dev_(?:claims|audits))$/);
 if(listed){
  const all=[...store.entries()].filter(([key])=>key.startsWith(listed[1]+'/')).map(([,doc])=>doc);
  const offset=u.searchParams.get('pageToken')?Number(u.searchParams.get('pageToken')):0,size=Number(u.searchParams.get('pageSize')||100);
  return response(200,{documents:all.slice(offset,offset+size),...(offset+size<all.length?{nextPageToken:String(offset+size)}:{})});
 }
 if(method==='GET'){
  const key=path.split('/documents/')[1],existing=store.get(key);
  return existing?response(200,existing):response(404,{});
 }
 throw Error('MOCK_HTTP_METHOD');
};
const authority=createPlanningAtomicFirestoreStore({projectId:'audit-management-system-dev',getToken:async()=> 'token',fetchImpl});
{
 const auditId='prod-realized-hours-isolation',record=realizedAudit(auditId,'aud-1');
 const key='ams_rotation_realized_audits_20_prod/'+createHash('sha256').update(auditId).digest('hex');
 const project='audit-management-system-2-prod';
 const observedWrites=[];
 const prod=createPlanningAtomicFirestoreStore({
  projectId:project,prefix:'ams_planning_20_prod',productionRealizedHours:true,getToken:async()=> 'test',
  fetchImpl:async(url,init={})=>{
   const path=decodeURIComponent(new URL(url).pathname);
   assert.ok(path.startsWith('/v1/projects/'+project+'/databases/(default)/documents'));
   assert.ok(!path.includes('_dev'));
   if(path.endsWith(':beginTransaction'))return response(200,{transaction:'prod-isolation'});
   if(path.endsWith(':commit')){
    observedWrites.push(...JSON.parse(init.body).writes);
    for(const write of observedWrites){
     assert.ok(write.update.name.startsWith('projects/'+project+'/databases/(default)/documents/ams_planning_20_prod_'));
    }
    return response(200,{commitTime:'2026-10-29T12:00:00Z',
     writeResults:observedWrites.map(()=>({updateTime:'2026-10-29T12:00:00Z'}))});
   }
   if(path.endsWith('/'+key))return response(200,{
    name:'projects/'+project+'/databases/(default)/documents/'+key,
    updateTime:'2026-10-29T12:00:00Z',fields:{payload:encode(record)}
   });
   return response(404,{});
  }
 });
 assert.deepEqual(Object.keys(prod).sort(),['batchGetAudits','commitRealizedHours','listAuditVersions','listAudits','readAudit','readOutbox']);
 assert.throws(()=>createPlanningAtomicFirestoreStore({
  projectId:'audit-management-system-dev',prefix:'ams_planning_20_prod',productionRealizedHours:true,getToken:async()=> 'test'
 }),/REALIZED_HOURS_PROD_FIRESTORE_BINDING_INVALID/);
 const change={auditId,actorId:'manager',operationId:'prod-hours-isolation',expectedRevision:null,
  oldHours:0,newHours:5.25,projectionPlan:{auditId}};
 await assert.rejects(prod.commitRealizedHours(change),/REALIZED_HOURS_PROD_NATIVE_REQUIRED/);
 assert.equal((await prod.commitRealizedHours({...change,native:true})).state,'PROJECTED');
 assert.equal(observedWrites.length,3);
}
{
 const authority=createPlanningAtomicFirestoreStore({projectId:'audit-management-system-dev',
  getToken:async()=> 'token',fetchImpl,prefix:'ams_swap_reason_test'});
 const auditA='swap-reason-a',auditB='swap-reason-b';
 for(const auditId of [auditA,auditB])
  await authority.seed({auditId,snapshot:{auditId,status:'Accepted',sourceRevision:'0'.repeat(24)},auditorId:null,blocks:[]});
 const proposal={operationId:'swap-reason-test',auditA,auditB,managerUid:'manager',
  status:'AWAITING_ACKNOWLEDGEMENT',originalRevisions:{[auditA]:0,[auditB]:0},
  requiredAuditorUids:['auditor'],acknowledgedAuditorUids:[],
  internalReason:'  Interne afweging  ',ecasComment:'  Externe toelichting  '};
 await assert.rejects(authority.createPlanningSwap({...proposal,ecasComment:'  '}),/SWAP_REASONS_REQUIRED/);
 assert.equal(await authority.readPlanningSwap(proposal.operationId),null);
 await authority.createPlanningSwap(proposal);
 assert.equal((await authority.createPlanningSwap(proposal)).replayed,true);
 await assert.rejects(authority.createPlanningSwap({...proposal,internalReason:'Andere afweging'}),/SWAP_PROPOSAL_CONFLICT/);
 await authority.mutatePlanningSwap({operation:'decision',data:{operationId:proposal.operationId,decision:'ACKNOWLEDGE'},
  actor:{role:'auditor',auditorId:'auditor'}});
 const confirmed=await authority.readPlanningSwap(proposal.operationId);
 assert.equal(confirmed.status,'CONFIRMED');
 assert.equal(confirmed.internalReason,'Interne afweging');
 assert.equal(confirmed.ecasComment,'Externe toelichting');
}
const auditId='A1';
store.set('ams_planning_20_dev_audits/'+auditId,{name:db+'/ams_planning_20_dev_audits/'+auditId,updateTime:'t0',fields:{payload:encode({auditId,revision:0,snapshot:{auditId,status:'Pending Planning',headers:['Company','Company_UID'],row:['Example company','COMPANY-1']},claimIds:[],pendingOperationId:null})}});
const body={auditId,operationId:'op-one',actorId:'manager',expectedRevision:0,nextSnapshot:{auditId,status:'Approved',scope:'GAP'},auditorId:'aud-1',blocks:[{date:'2027-03-02',start:'09:00',end:'10:00'}],action:'APPROVE',
 dispatchMetadata:{actorRole:'manager',availabilityLeaseToken:'lease-one'}};
await assert.rejects(()=>authority.commit({...body,operationId:'op-unknown',expectedRevision:1}),error=>error.message==='PLANNING_CANONICAL_REVISION_CONFLICT'&&error.writeOutcome==='NOT_COMMITTED');
assert.equal((await authority.readAudit(auditId)).revision,0);
assert.equal(await authority.readOutbox('op-unknown'),null);
const committed=await authority.commit(body);
assert.equal(committed.state,'PENDING');assert.equal(committed.revision,1);assert.equal(committed.claimCount,4);
assert.equal((await authority.readAudit(auditId)).pendingOperationId,'op-one');
assert.equal((await authority.readOutbox('op-one')).snapshot.status,'Approved');
assert.deepEqual((await authority.readOutbox('op-one')).dispatchMetadata,body.dispatchMetadata);
assert.equal((await authority.readOutboxWithCreateTime('op-one')).createTime,null);
store.get('ams_planning_20_dev_outbox/op-one').createTime='2026-11-18T21:09:02.999Z';
assert.equal((await authority.readOutboxWithCreateTime('op-one')).createTime,'2026-11-18T21:09:02.999Z');
assert.equal(await authority.readOutboxWithCreateTime('not-present'),null);
assert.equal((await authority.commit(body)).replayed,true);
await assert.rejects(()=>authority.commit({...body,operationId:'op-two',expectedRevision:1}),/PLANNING_PREVIOUS_PROJECTION_UNRESOLVED/);
await authority.markUncertain({auditId,operationId:'op-one',reason:'TIMEOUT'});
assert.equal((await authority.readOutbox('op-one')).state,'UNCERTAIN');
await assert.rejects(()=>authority.markProjected({auditId,operationId:'op-one',proof:{verified:true,auditId,rowHash:'bad'}}),/PLANNING_PROJECTION_EVIDENCE_REQUIRED/);
const proof={verified:true,auditId,rowHash:'a'.repeat(64)};
assert.equal((await authority.markProjected({auditId,operationId:'op-one',proof})).state,'PROJECTED');
assert.equal((await authority.markProjected({auditId,operationId:'op-one',proof})).replayed,true);
await assert.rejects(()=>authority.markProjected({auditId,operationId:'op-one',proof:{...proof,rowHash:'b'.repeat(64)}}),/PLANNING_PROJECTION_PROOF_CONFLICT/);
const scanned=await authority.listClaims({pageSize:2});
assert.equal(scanned.claims.length,2);
assert.ok(scanned.nextPageToken);
const nextClaims=await authority.listClaims({pageSize:2,pageToken:scanned.nextPageToken});
assert.equal(nextClaims.claims.length,2);
assert.equal(nextClaims.nextPageToken,null);
assert.equal((await authority.inspectAuditClaimIndex(auditId)).ok,true);
const other='A2';store.set('ams_planning_20_dev_audits/'+other,{name:db+'/ams_planning_20_dev_audits/'+other,updateTime:'t0',fields:{payload:encode({auditId:other,revision:0,snapshot:{auditId:other},claimIds:[],pendingOperationId:null})}});
await assert.rejects(()=>authority.commit({...body,auditId:other,operationId:'op-other',nextSnapshot:{auditId:other},expectedRevision:0}),/PLANNING_SLOT_ALREADY_CLAIMED/);
const auditPage=await authority.listAudits({pageSize:1});
assert.equal(auditPage.audits.length,1);assert.ok(auditPage.nextPageToken);
const auditRest=await authority.listAudits({pageSize:1,pageToken:auditPage.nextPageToken});
assert.deepEqual([...auditPage.audits,...auditRest.audits].map(x=>x.auditId).sort(),['A1','A2']);
assert.equal(auditRest.nextPageToken,null);
await assert.rejects(()=>authority.listAudits({pageSize:201}),/PLANNING_AUDIT_SCAN_INPUT_INVALID/);
conflict=true;
await assert.rejects(()=>authority.commit({...body,operationId:'op-two',expectedRevision:1,nextSnapshot:{auditId,status:'Accepted'}}),/PLANNING_TRANSACTION_CONFLICT/);
failCommit=true;
await assert.rejects(()=>authority.commit({...body,operationId:'op-two',expectedRevision:1,nextSnapshot:{auditId,status:'Accepted'}}),
 error=>error.message==='PLANNING_FIRESTORE_COMMIT_OUTCOME_UNKNOWN'&&error.writeOutcome==='UNKNOWN');
failCommit=false;
const second=await authority.commit({...body,operationId:'op-two',expectedRevision:1,nextSnapshot:{auditId,status:'Accepted'},blocks:[],auditorId:null,action:'CANCEL'});
assert.equal(second.claimCount,0);
assert.equal([...store.keys()].filter(x=>x.includes('_claims/')).length,0);
assert.equal((await authority.readAudit(auditId)).snapshot.status,'Accepted');
// One Firestore transaction archives parent, creates successor, and shifts claims.
const parent='PARENT',successor='SUCCESSOR';
store.set('ams_planning_20_dev_audits/'+parent,{name:db+'/ams_planning_20_dev_audits/'+parent,updateTime:'t0',fields:{payload:encode({auditId:parent,revision:0,snapshot:{auditId:parent,status:'Accepted',headers:['Company','Company_UID'],row:['Example company','COMPANY-1']},auditorId:'aud-3',blocks:[{date:'2027-09-04',start:'09:00',end:'10:00'}],claimIds:[],pendingOperationId:null})}});
const entities=[
 {auditId:parent,expectedRevision:0,remove:true,nextSnapshot:{auditId:parent,status:'Completed',sourceRevision:'rev-parent'},auditorId:null,blocks:[]},
 {auditId:successor,expectedRevision:null,nextSnapshot:{auditId:successor,status:'Pending Planning',sourceRevision:'rev-child'},auditorId:'aud-3',blocks:[{date:'2027-09-04',start:'09:00',end:'10:00'}]}
];
const parentRealizedAudit=realizedAudit(parent,'aud-3');
const args={operationId:'multi-complete-1',actorId:'manager',action:'COMPLETE',entities,projectionPlan:{projectionWrites:[{range:'Audit planning!A2:B2',values:[['parent','completed']]}],projectionPreconditions:[{range:'Audit planning!A2:B2',before:['parent','accepted']}],appendIntents:[],realizedAudit:parentRealizedAudit}};
await assert.rejects(()=>authority.commitMulti({...args,operationId:'multi-missing-event',projectionPlan:{...args.projectionPlan,realizedAudit:undefined}}),/PLANNING_MULTI_REALIZED_AUDIT_REQUIRED/);
const multi=await authority.commitMulti(args);
assert.equal(multi.entities.length,2);assert.equal((await authority.readAudit(parent)).removed,true);
assert.equal((await authority.readAudit(successor)).revision,0);
assert.equal((await authority.readOutbox('multi-complete-1')).auditId,parent);
assert.deepEqual((await authority.readOutbox('multi-complete-1')).snapshot,args.projectionPlan);
const storedOutbox=store.get('ams_planning_20_dev_outbox/multi-complete-1');
assert.ok(storedOutbox.fields.planningCodec);
const savedCodec=copy(storedOutbox.fields.planningCodec);
storedOutbox.fields.planningCodec=encode({version:1,nestedArrayPaths:['["missing",0]']});
await assert.rejects(()=>authority.readOutbox('multi-complete-1'),/PLANNING_FIRESTORE_CODEC_CORRUPT/);
storedOutbox.fields.planningCodec=savedCodec;
const parentEventId=createHash('sha256').update(parent).digest('hex');
const parentEvent=store.get('ams_rotation_realized_audit_events_20_dev/'+parentEventId);
assert.ok(parentEvent,'realized audit event must commit in Firestore with the lifecycle transaction');
assert.deepEqual(decode(parentEvent.fields.payload),parentRealizedAudit);
assert.equal((await authority.commitMulti(args)).replayed,true);
await assert.rejects(()=>authority.commitMulti({...args,operationId:'multi-overlap',action:'TRANSFER',
 entities:[{...entities[1],auditId:'other-successor',nextSnapshot:{auditId:'other-successor'}},{...entities[1],auditId:'another-successor',nextSnapshot:{auditId:'another-successor'}}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[]}}),/PLANNING_MULTI_INTERNAL_SLOT_CONFLICT/);
await authority.markUncertain({auditId:parent,operationId:'multi-complete-1',reason:'SHEETS_TIMEOUT'});
assert.equal((await authority.markProjected({auditId:parent,operationId:'multi-complete-1',proof:{verified:true,auditId:parent,rowHash:'c'.repeat(64)}})).state,'PROJECTED');
assert.equal((await authority.readAudit(successor)).pendingOperationId,null);
assert.equal((await authority.readAudit(parent)).pendingOperationId,null);

const isolatedPrefix='ams_planning_20_test_isolated';
const isolated=createPlanningAtomicFirestoreStore({projectId:'audit-management-system-dev',getToken:async()=> 'token',fetchImpl,prefix:isolatedPrefix});
const isolatedParent='TEST-PARENT';
store.set(isolatedPrefix+'_audits/'+isolatedParent,{name:db+'/'+isolatedPrefix+'_audits/'+isolatedParent,updateTime:'t0',fields:{payload:encode({auditId:isolatedParent,revision:0,snapshot:{auditId:isolatedParent,status:'Accepted',headers:['Company','Company_UID'],row:['Example company','COMPANY-1']},auditorId:'test-auditor',blocks:[],claimIds:[],pendingOperationId:null})}});
const sharedClaimId=createHash('sha256').update('test-auditor|2099-03-02|540').digest('hex');
store.set('ams_planning_20_dev_claims/'+sharedClaimId,{name:db+'/ams_planning_20_dev_claims/'+sharedClaimId,updateTime:'shared-t0',fields:{payload:encode({auditId:'SHARED-AUDIT',auditorId:'test-auditor',date:'2099-03-02',minute:540})}});
const sharedBefore=new Map([...store].filter(([key])=>!key.startsWith(isolatedPrefix+'_')).map(([key,value])=>[key,copy(value)]));
const isolatedComplete={operationId:'test-complete',actorId:'test-manager',action:'COMPLETE',
 entities:[
  {auditId:isolatedParent,expectedRevision:0,remove:true,nextSnapshot:{auditId:isolatedParent,status:'Completed'},auditorId:null,blocks:[]},
  {auditId:'TEST-SUCCESSOR',expectedRevision:null,nextSnapshot:{auditId:'TEST-SUCCESSOR',status:'Pending Planning'},auditorId:'test-auditor',blocks:[{date:'2099-03-02',start:'09:00',end:'10:00'}]}
 ],
 projectionPlan:{
  projectionWrites:[{range:'Audit planning!A2:B2',values:[[isolatedParent,'Completed']]}],
  projectionPreconditions:[{range:'Audit planning!A2:B2',before:[isolatedParent,'Accepted']}],
  appendIntents:[{range:'Notification Queue!A:M',values:[['2099-03-02','PENDING','AUDIT_COMPLETED','','TEST-PARENT','','','','','','test-hash','','']]}],
  realizedAudit:realizedAudit(isolatedParent,'test-auditor')
 }};
await isolated.commitMulti(isolatedComplete);
assert.deepEqual((await isolated.readOutbox('test-complete')).snapshot,isolatedComplete.projectionPlan);
assert.equal((await isolated.commitMulti(isolatedComplete)).replayed,true);
await assert.rejects(()=>isolated.commitMulti({operationId:'test-overlap',actorId:'test-manager',action:'TRANSFER',
 entities:[{auditId:'TEST-OVERLAP',expectedRevision:null,nextSnapshot:{auditId:'TEST-OVERLAP'},auditorId:'test-auditor',blocks:[{date:'2099-03-02',start:'09:00',end:'10:00'}]}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[]}}),/PLANNING_MULTI_SLOT_CONFLICT/);
assert.deepEqual(new Map([...store].filter(([key])=>!key.startsWith(isolatedPrefix+'_'))),sharedBefore);
assert.ok(store.has(isolatedPrefix+'_rotation_realized_audit_events/'+createHash('sha256').update(isolatedParent).digest('hex')));
assert.ok(store.has(isolatedPrefix+'_claims/'+sharedClaimId));
assert.ok(store.has(isolatedPrefix+'_outbox/test-complete'));

await authority.markProjected({auditId,operationId:'op-two',proof:{verified:true,auditId,rowHash:'d'.repeat(64)}});
await authority.markProjected({auditId,operationId:'op-two',proof:{verified:true,auditId,rowHash:'d'.repeat(64)}});
const auditCanonical=store.get('ams_planning_20_dev_audits/'+auditId);
const auditCanonicalPayload=decode(auditCanonical.fields.payload);
auditCanonical.fields.payload=encode({...auditCanonicalPayload,auditorId:'aud-1',
 snapshot:{...auditCanonicalPayload.snapshot,headers:['Company','Company_UID'],row:['Example company','COMPANY-1']}});
const multiSuccessor='A3';
const auditRealizedAudit=realizedAudit(auditId,'aud-1');
const multiReceiptFixture=await authority.commitMulti({
 operationId:'multiReceiptFixture-one',actorId:'manager',action:'COMPLETE',
 entities:[
  {auditId,expectedRevision:2,nextSnapshot:{auditId,status:'Completed'},auditorId:null,blocks:[],remove:true},
  {auditId:multiSuccessor,expectedRevision:null,nextSnapshot:{auditId:multiSuccessor,status:'Pending Planning'},auditorId:null,blocks:[]}
 ],projectionPlan:{projectionWrites:[{range:'Audit planning!A2:B2',values:[['A1','Completed']]}],projectionPreconditions:[{range:'Audit planning!A2:B2',before:['A1','Accepted']}],appendIntents:[],realizedAudit:auditRealizedAudit}
});
assert.equal(multiReceiptFixture.state,'PENDING');
assert.equal(multiReceiptFixture.entities.length,2);
assert.equal((await authority.readAudit(multiSuccessor)).pendingOperationId,'multiReceiptFixture-one');
assert.equal((await authority.readAudit(auditId)).removed,true);
assert.equal((await authority.commitMulti({
 operationId:'multiReceiptFixture-one',actorId:'manager',action:'COMPLETE',
 entities:[
  {auditId,expectedRevision:2,nextSnapshot:{auditId,status:'Completed'},auditorId:null,blocks:[],remove:true},
  {auditId:multiSuccessor,expectedRevision:null,nextSnapshot:{auditId:multiSuccessor,status:'Pending Planning'},auditorId:null,blocks:[]}
 ],projectionPlan:{projectionWrites:[{range:'Audit planning!A2:B2',values:[['A1','Completed']]}],projectionPreconditions:[{range:'Audit planning!A2:B2',before:['A1','Accepted']}],appendIntents:[],realizedAudit:auditRealizedAudit}
})).replayed,true);
assert.equal((await authority.markProjected({auditId,operationId:'multiReceiptFixture-one',proof:{verified:true,auditId,rowHash:'b'.repeat(64)}})).state,'PROJECTED');
assert.equal((await authority.readAudit(multiSuccessor)).pendingOperationId,null);
assert.equal((await authority.readAudit(auditId)).pendingOperationId,null);
const hours={auditId,operationId:'hours-one',actorId:'manager',expectedRevision:3,oldHours:5,newHours:5.25,projectionPlan:{auditId}};
assert.equal((await authority.commitRealizedHours(hours)).state,'PENDING');
assert.equal((await authority.commitRealizedHours(hours)).replayed,true);
assert.equal((await authority.readAudit(auditId)).removed,true);
assert.equal((await authority.readAudit(auditId)).snapshot.hoursDedicated,5.25);
assert.equal((await authority.readOutbox('hours-one')).state,'PENDING');
await authority.markProjected({auditId,operationId:'hours-one',proof:{verified:true,auditId,rowHash:'f'.repeat(64)}});
await assert.rejects(()=>authority.commitRealizedHours({...hours,operationId:'hours-stale',expectedRevision:4}),/STALE_REALIZED_HOURS/);
await assert.rejects(()=>authority.commitRealizedHours({...hours,operationId:'hours-open',auditId:multiSuccessor,projectionPlan:{auditId:multiSuccessor},expectedRevision:0}),/COMPLETED_REVISION_CONFLICT/);
const transfer=await authority.commitMulti({
 operationId:'transfer-one',actorId:'manager',action:'TRANSFER',
 entities:[{auditId:multiSuccessor,expectedRevision:0,nextSnapshot:{auditId:multiSuccessor,status:'Approved'},auditorId:'aud-2',blocks:[{date:'2027-04-01',start:'10:00',end:'11:00'}]}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[]}
});
assert.equal(transfer.state,'PENDING');
assert.equal((await authority.readAudit(multiSuccessor)).auditorId,'aud-2');
await assert.rejects(()=>authority.commitMulti({
 operationId:'transfer-two',actorId:'manager',action:'TRANSFER',
 entities:[{auditId:multiSuccessor,expectedRevision:1,nextSnapshot:{auditId:multiSuccessor,status:'Approved'},auditorId:'aud-3',blocks:[{date:'2027-04-01',start:'10:00',end:'11:00'}]}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[]}
}),/PLANNING_MULTI_REVISION_CONFLICT/);
// A successor that sorts before its parent cannot hijack the outbox root.
const lateParent='ZZZ_PARENT',earlySuccessor='AAA_SUCCESSOR';
store.set('ams_planning_20_dev_audits/'+lateParent,{name:db+'/ams_planning_20_dev_audits/'+lateParent,updateTime:'t0',fields:{payload:encode({auditId:lateParent,revision:0,snapshot:{auditId:lateParent,status:'Accepted',headers:['Company','Company_UID'],row:['Example company','COMPANY-1']},auditorId:'aud-lexical',claimIds:[],pendingOperationId:null})}});
const lexical=await authority.commitMulti({operationId:'lexical-root',actorId:'manager',action:'COMPLETE',
 entities:[{auditId:lateParent,expectedRevision:0,remove:true,nextSnapshot:{auditId:lateParent,status:'Completed'}},
 {auditId:earlySuccessor,expectedRevision:null,nextSnapshot:{auditId:earlySuccessor,status:'Pending Planning'}}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[],realizedAudit:realizedAudit(lateParent,'aud-lexical')}});
assert.equal(lexical.state,'PENDING');
assert.equal((await authority.readOutbox('lexical-root')).auditId,lateParent);
assert.equal((await authority.markProjected({auditId:lateParent,operationId:'lexical-root',proof:{verified:true,auditId:lateParent,rowHash:'e'.repeat(64)}})).state,'PROJECTED');
assert.equal((await authority.readAudit(earlySuccessor)).pendingOperationId,null);
const conflictRoot='CONFLICT_ROOT',conflictEvent=realizedAudit(conflictRoot,'uid-conflict');
store.set('ams_planning_20_dev_audits/'+conflictRoot,{name:db+'/ams_planning_20_dev_audits/'+conflictRoot,updateTime:'t0',
 fields:{payload:encode({auditId:conflictRoot,revision:0,snapshot:{auditId:conflictRoot,status:'Accepted',headers:['Company','Company_UID'],row:['Example company','COMPANY-1']},auditorId:'uid-conflict',claimIds:[],pendingOperationId:null})}});
const conflictEventId=createHash('sha256').update(conflictRoot).digest('hex');
store.set('ams_rotation_realized_audit_events_20_dev/'+conflictEventId,{
 name:db+'/ams_rotation_realized_audit_events_20_dev/'+conflictEventId,
 updateTime:'t0',fields:{payload:encode({...conflictEvent,company:'Conflicting company'})}
});
const commitsBeforeEventConflict=clock;
await assert.rejects(()=>authority.commitMulti({
 operationId:'conflicting-realized-event',actorId:'manager',action:'COMPLETE',
 entities:[{auditId:conflictRoot,expectedRevision:0,remove:true,nextSnapshot:{auditId:conflictRoot,status:'Completed'}}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[],realizedAudit:conflictEvent}
}),/PLANNING_MULTI_REALIZED_AUDIT_CONFLICT/);
assert.equal(clock,commitsBeforeEventConflict,'conflicting existing event must not partially commit');
assert.equal((await authority.readAudit(conflictRoot)).revision,0);
await assert.rejects(()=>authority.commit({
 auditId:parent,operationId:'retired-plan',actorId:'manager',expectedRevision:1,
 nextSnapshot:{auditId:parent,status:'Approved'},auditorId:null,blocks:[],action:'PLAN'
}),/PLANNING_CANONICAL_IDENTITY_RETIRED/);
await assert.rejects(()=>authority.commitMulti({
 operationId:'retired-multi',actorId:'manager',action:'TRANSFER',
 entities:[{auditId:parent,expectedRevision:1,nextSnapshot:{auditId:parent,status:'Approved'}}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[]}
}),/PLANNING_MULTI_CANONICAL_IDENTITY_RETIRED/);
// Regression: Firestore Write resource names retain commas and UTF-8 characters.
const accentedId='AUDIT, M\u00e9rida';
const accentedSnapshot={auditId:accentedId,sourceRevision:'a'.repeat(24),sourceRow:200};
assert.equal((await authority.seed({auditId:accentedId,snapshot:accentedSnapshot,auditorId:null,blocks:[]})).seeded,true);
assert.equal((await authority.readAudit(accentedId)).snapshot.auditId,accentedId);
assert.ok(store.has('ams_planning_20_dev_audits/'+accentedId));
assert.ok(!store.has('ams_planning_20_dev_audits/'+encodeURIComponent(accentedId)));

// Full local lifecycle uses the real transaction store, gate and projectors;
// all Firestore and Sheets HTTP requests terminate in in-memory adapters.
for(const drift of [false,true]){
 const id=drift?'INTEGRATION_RACE':'INTEGRATION_OK';
 const headers=['Audit ID','Status','Assigned to','Planning JSON','Comment'];
 const blocks=JSON.stringify({blocks:[{date:'2027-02-01',start:'09:00',end:'10:00'}]});
 const before=[id,'Approved','synthetic@example.test',blocks,'original'];
 const after=before.slice();after[1]='Accepted';
 const oldSnapshot={auditId:id,status:'Approved',sourceRevision:'fixture-old',headers,row:before};
 store.set('ams_planning_20_dev_audits/'+id,{name:db+'/ams_planning_20_dev_audits/'+id,updateTime:'t'+(++clock),
  fields:{payload:encode({auditId:id,revision:0,snapshot:oldSnapshot,auditorId:'auditor-'+id,claimIds:[],pendingOperationId:null})}});
 let gateDoc=null,row=before.slice(),notificationRows=[['Stamp','State','Event']],appendCount=0;
 const gate=createPlanningDistributedGate({
  async read(){return structuredClone(gateDoc);},
  async compareAndSwap(_id,version,next){
   if((gateDoc?.version??0)!==version)return false;
   gateDoc=structuredClone(next);return true;
  }
 });
 const verifyFence=async({operationId,gateToken})=>{
  const holder=(await gate.read()).holder;
  if(holder?.operationId!==operationId||holder.token!==gateToken||holder.state!=='ACTIVE')throw Error('FIXTURE_FENCE_LOST');
 };
 const sheetFetch=async(url,init={})=>{
  const u=new URL(url),path=decodeURIComponent(u.pathname),method=init.method||'GET';
  if(method==='GET'&&path.endsWith('/values:batchGet')){
   return response(200,{valueRanges:u.searchParams.getAll('ranges').map(range=>({
    range,
    values:range.startsWith('Notification Queue!')?notificationRows:[row.slice()]
   }))});
  }
  if(method==='GET'&&path.endsWith('/spreadsheets/synthetic'))
   return response(200,{sheets:[{properties:{title:'Notification Queue',sheetId:1,gridProperties:{rowCount:1000}}}]});
  if(method==='POST'&&path.endsWith('/values:batchUpdate')){
   assert.deepEqual(JSON.parse(init.body).data,[{range:'Audit planning!B2:B2',values:[['Accepted']]}]);
   row[1]='Accepted';
   if(drift)row[4]='concurrent edit';
   return response(200,{responses:[{updatedData:{range:'Audit planning!B2',values:[['Accepted']]}}]});
  }
  if(method==='POST'&&path.endsWith('/spreadsheets/synthetic:batchUpdate')){
   for(const item of JSON.parse(init.body).requests[0].appendCells.rows){
    notificationRows.push(item.values.map(({userEnteredValue:v})=>v.stringValue??v.numberValue??v.boolValue??''));
    appendCount++;
   }
   return response(200,{replies:[{}]});
  }
  throw Error('SYNTHETIC_SHEETS_REQUEST_UNEXPECTED');
 };
 const options={spreadsheetId:'synthetic',getToken:async()=> 'synthetic',fetchImpl:sheetFetch,verifyFence};
 const projector=createPlanningSheetsWritesetProjector(options);
 const appendProjector=createPlanningSheetsAppendProjector(options);
 const notification=['now','PENDING','AUDIT_ACCEPTED','','synthetic','','','','','','hash-'+id];
 const preview={success:true,authorityPreflight:true,auditId:id,expectedSourceRevision:'fixture-old',sourceRowBefore:before,
  canonicalSnapshot:{auditId:id,status:'Accepted',assignedTo:'synthetic@example.test',headers,row:after,sourceRevision:'fixture-new'},
  projectionWrites:[{range:'Audit planning!A2:E2',values:[after]}],
  projectionPreconditions:[{range:'Audit planning!A2:E2',before}],
  appendIntents:[{range:'Notification Queue!A:M',values:[notification]}]};
 const service=createPlanningLifecycleAtomicService({atomicStore:authority,gate,projector,appendProjector,
  preflight:async()=>preview,roster:async()=>[{auditorId:'auditor-'+id,email:'synthetic@example.test',role:'auditor'}]});
 const request={actor:{role:'manager',auditorId:'fixture-manager'},body:{auditId:id},action:'ACCEPT'};
 if(!drift){
  const result=await service.commit(request);
  assert.equal(result.projection,'PROJECTED');
  assert.equal((await authority.readOutbox(result.operationId)).state,'PROJECTED');
  assert.equal((await authority.readAudit(id)).pendingOperationId,null);
  assert.equal((await authority.inspectAuditClaimIndex(id)).ok,true);
  assert.equal((await gate.read()).holder,null);
  assert.equal(appendCount,1);
  assert.equal((await service.commit(request)).idempotent,true);
  assert.equal(appendCount,1);
 }else{
  let operationId;
  await assert.rejects(()=>service.commit(request),error=>{
   operationId=error.operationId;
   return error.message==='SHEETS_PROJECTION_VERIFY_FAILED'&&error.writeOutcome==='COMMITTED';
  });
  const outbox=await authority.readOutbox(operationId);
  assert.equal(outbox.state,'UNCERTAIN');
  assert.equal((await authority.readAudit(id)).pendingOperationId,operationId);
  assert.equal((await authority.inspectAuditClaimIndex(id)).ok,true);
  assert.equal((await gate.read()).holder.state,'UNCERTAIN');
  assert.equal(appendCount,0);
  await assert.rejects(()=>service.commit(request),/LIFECYCLE_ATOMIC_RECOVERY_REQUIRED/);
  await assert.rejects(()=>gate.acquire({operationId:'another',actorId:'fixture-manager',kind:'OTHER'}),/PLANNING_GATE_BUSY/);
  const recovery=createPlanningAtomicRecovery({store:authority,projector,appendProjector,gate});
  const result=await recovery.recoverOne(outbox);
  assert.equal(result.state,'UNRESOLVED');
  assert.equal(result.rowState,'CONFLICT');
  assert.equal((await gate.read()).holder.state,'UNCERTAIN');
 }
}
console.log('Multi-document Firestore transaction, replay, occupancy, crash ambiguity and settlement OK');

{
 const auditId='native-split-source',childId='native-split-child',operationId='native-split-op';
 const add=(collection,id,payload)=>store.set(collection+'/'+id,{name:db+'/'+collection+'/'+id,
  updateTime:'seed-'+id,fields:{payload:encode(payload)}});
 const auditCollection='ams_planning_20_dev_audits',contextCollection='ams_scope_extension_20_dev_auditcontext',
  obCollection='ams_scope_extension_20_dev_obligation';
 const headers=['Company_UID','Planning window from','Planning window to'];
 const row=['COMPANY-1','2027-01-01','2027-04-01'];
 add(auditCollection,auditId,{auditId,revision:0,claimIds:[],pendingOperationId:null,snapshot:{auditId,status:'Pending Planning',headers,row}});
 add(contextCollection,auditId,{auditId,companyUid:'COMPANY-1',lifecycleStatus:'PENDING_PLANNING',
  obligationIds:['native-ob'],writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
 add(obCollection,'native-ob',{obligationId:'native-ob',auditId,companyUid:'COMPANY-1',linkState:'ACTIVE',
  obligationState:'OPEN',formalHours:4,windowFrom:row[1],windowTo:row[2],revision:0});
 const entities=[{auditId,expectedRevision:0,remove:true,blocks:[],nextSnapshot:{auditId,status:'Replaced'}},
  {auditId:childId,expectedRevision:null,remove:false,blocks:[],nextSnapshot:{auditId:childId,status:'Approved',
   headers,row,formalMinutes:240,windowSource:'OBLIGATION_CANONICAL'}}];
 const input={operationId,actorId:'manager-1',action:'VISIT_COMPOSITION_SEPARATELY',entities,projectionPlan:{auditId},
  nativeEvents:[{kind:'MODEL_C_AUDIT_TRAIL',payload:{auditId,childId}}],
  modelCComposition:{sourceAuditId:auditId,remainingObligationIds:[],
   visits:[{auditId:childId,companyUid:'COMPANY-1',obligationId:'native-ob'}]}};
 const legacy=structuredClone(input);legacy.projectionPlan.projectionWrites=[];
 await assert.rejects(authority.commitMulti(legacy),/MODEL_C_NATIVE_PUBLICATION_INVALID/);
 const bad=structuredClone(input);bad.entities[1].nextSnapshot.formalMinutes=300;
 await assert.rejects(authority.commitMulti(bad),error=>error.writeOutcome==='NOT_COMMITTED'&&/DESTINATION_CONTEXT_CONFLICT/.test(error.message));
 assert.equal((await authority.readAudit(auditId)).revision,0);assert.equal(await authority.readAudit(childId),null);
 assert.equal(decode(store.get(obCollection+'/native-ob').fields.payload).auditId,auditId);
 await authority.commitMulti(input);
 assert.equal((await authority.readAudit(auditId)).removed,true);
 assert.equal((await authority.readAudit(childId)).pendingOperationId,null);
 assert.equal((await authority.readOutbox(operationId)).publication,'FIRESTORE_ONLY');
 assert.deepEqual(decode(store.get('ams_planning_20_dev_model_c_events/'+operationId).fields.payload).events,input.nativeEvents);
 assert.equal((await authority.readAudit(childId)).snapshot.status,'Approved');
 assert.equal(decode(store.get(obCollection+'/native-ob').fields.payload).auditId,childId);
 assert.deepEqual(decode(store.get(contextCollection+'/'+childId).fields.payload).obligationIds,['native-ob']);
 assert.equal((await authority.commitMulti(input)).replayed,true);
 console.log('Model C visit membership and audit commit together, with safe rejection and replay');
}

{
 const obId='standalone-ob';
 const name='ams_scope_extension_20_dev_obligation/'+obId;
 const obligation={obligationId:obId,triggerSource:'ECAS',companyUid:'COMPANY-1',scopeCode:'GRASP',cycleKey:'2027',
  formalHours:4,linkState:'INACTIVE',obligationState:'OPEN',revision:1,writerFenceVerified:true,
  writerFreezeEvidenceRef:'DEV-verified-freeze'};
 const insert=value=>store.set(name,{name:db+'/'+name,updateTime:'standalone-'+(++clock),fields:{payload:encode(value)}});
 const headers=['Audit ID','Company_UID','Company','Status','Scopes_List','SCOPE_02','Duration SCOPE_02',
  'Total audit time in hours','Total audit time in days','Planning window from','Planning window to','Auditor_UID'];
 const input={companyUid:'COMPANY-1',obligationId:obId,cycleKey:'2027',companyName:'Example company',scopeCode:'GRASP',
  scopeSlot:'SCOPE_02',headers};
 insert({...obligation,writerFenceVerified:false});
 await assert.rejects(authority.createStandaloneModelCVisit(input),error=>error.writeOutcome==='NOT_COMMITTED'&&/OBLIGATION_NOT_READY/.test(error.message));
 assert.equal(decode(store.get(name).fields.payload).linkState,'INACTIVE');
 insert(obligation);
 const result=await authority.createStandaloneModelCVisit(input);
 const {auditId}=result;assert.equal(result.replayed,false);
 const audit=await authority.readAudit(auditId);
 assert.equal(audit.snapshot.status,'Pending Planning');assert.equal(audit.auditorId,null);assert.deepEqual(audit.claimIds,[]);
 assert.equal(audit.snapshot.row[headers.indexOf('Total audit time in hours')],4);
 assert.equal(decode(store.get(name).fields.payload).auditId,auditId);
 assert.equal(decode(store.get('ams_scope_extension_20_dev_auditcontext/'+auditId).fields.payload).obligationIds[0],obId);
 assert.deepEqual(await authority.createStandaloneModelCVisit(input),{...result,replayed:true});
 console.log('Standalone ECAS: Firestore audit, obligation and link are atomic, with safe replay');
}

{
 const companyUid='scope-audit-company',sourceAuditId='scope-audit-source',auditId='scope-audit-new';
 const metaPath='ams_reference_20_dev_meta/company_scopes';
 const contextPath='ams_scope_extension_20_dev_auditcontext/'+sourceAuditId;
 const insert=(name,value)=>store.set(name,{name:db+'/'+name,updateTime:'scope-audit-'+(++clock),fields:{payload:encode(value)}});
 const relationHeaders=['Company_Scope_ID','Company_UID','ScopeCode','Active'];
 insert(metaPath,{table:'company_scopes',revision:1,rowCount:0,headers:relationHeaders});
 insert(contextPath,{auditId:sourceAuditId,companyUid,writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
 const columns=['Audit ID','Company_UID','Company','Status','Scopes_List','SCOPE_02','Duration SCOPE_02',
  'SCOPE_04','Duration SCOPE_04','Total audit time in hours','Total audit time in days',
  'Planning window from','Planning window to','Auditor_UID'];
 const input=(scopeCode,scopeSlot,obligationId,operationId,overrides={})=>({
  destination:'NEW',auditId,obligationId,operationId,actorId:'manager-1',companyUid,companyName:'Scope company',
  sourceAuditId,scopeCode,scopeSlot,headers:columns,formalHours:5,windowFrom:'2027-01-03',windowThrough:'2027-03-25',
  referenceVersions:[{table:'company_scopes',updateTime:store.get(metaPath).updateTime}],
  relation:{create:true,row:{key:'cs-'+scopeCode,rowIndex:1,cells:['cs-'+scopeCode,companyUid,scopeCode,'YES']}},
  obligation:{companyUid,scopeCode,formalHours:5,windowFrom:'2027-01-03',windowTo:'2027-03-25'},...overrides
 });
 const create=input('MPS-GAP','SCOPE_02','scope-audit-gap','scope-audit-op-gap');
 await assert.rejects(authority.commitCompanyScopeAudit({...create,destination:'REGISTER_ONLY'}),/EVIDENCE_REQUIRED|DESTINATION_REQUIRED|STATE_CHANGED/);
 assert.equal(await authority.readAudit(auditId),null);
 await authority.commitCompanyScopeAudit(create);
 assert.equal((await authority.commitCompanyScopeAudit(create)).replayed,true);
 const attach=input('GRASP','SCOPE_04','scope-audit-grasp','scope-audit-op-grasp',{destination:'EXISTING',sourceAuditId:auditId,expectedRevision:0});
 await assert.rejects(authority.commitCompanyScopeAudit({...attach,windowFrom:'2027-04-01',windowThrough:'2027-04-30'}),/WINDOWS_DO_NOT_OVERLAP/);
 assert.equal(store.has('ams_reference_20_dev_company_scopes/cs-GRASP'),false);
 await authority.commitCompanyScopeAudit(attach);
 assert.deepEqual((await authority.readAudit(auditId)).snapshot.obligationIds,['scope-audit-gap','scope-audit-grasp']);
 assert.equal((await authority.readAudit(auditId)).snapshot.formalHours,10);
 assert.equal(decode(store.get(metaPath).fields.payload).rowCount,2);
 const hoursPath='ams_reference_20_dev_meta/company_scope_hours';
 insert(hoursPath,{table:'company_scope_hours',revision:1,rowCount:0,headers:['OverrideId','Hours']});
 const first=input('MPS-ABC','SCOPE_02','scope-audit-first-ob','scope-audit-first-op',{
  auditId:'scope-audit-first',sourceAuditId:'',formalHours:6.25,
  referenceVersions:[{table:'company_scopes',updateTime:store.get(metaPath).updateTime},
   {table:'company_scope_hours',updateTime:store.get(hoursPath).updateTime}],
  hoursOverride:{key:'scope-audit-test-hours',rowIndex:2,cells:['scope-audit-test-hours',6.25]},
  obligation:{companyUid,scopeCode:'MPS-ABC',formalHours:6.25}
 });
 conflict=true;
 await assert.rejects(authority.commitCompanyScopeAudit(first),/TRANSACTION_CONFLICT/);
 assert.equal(await authority.readAudit(first.auditId),null);
 const hoursRow='ams_reference_20_dev_company_scope_hours/'+first.hoursOverride.key;
 assert.equal(store.has(hoursRow),false);
 await authority.commitCompanyScopeAudit(first);
 assert.equal((await authority.readAudit(first.auditId)).snapshot.formalHours,6.25);
 assert.equal(await authority.hasNativePlanWriterFence(first.auditId),true);
 assert.equal(decode(store.get(hoursRow).fields.payload).cells[1],6.25);
 assert.equal(decode(store.get(hoursPath).fields.payload).rowCount,1);
 assert.equal((await authority.commitCompanyScopeAudit(first)).replayed,true);
}

{
 const {createNativeModelCReject20}=await import('./planning-model-c-native-reject-20.js');
 const auditId='native-reject',companyUid='reject-company',obligationId='reject-ob';
 const headers=['Audit ID','Company_UID','Company','Status','Assigned to','Auditor_UID'];
 const add=(collection,id,payload)=>store.set(collection+'/'+id,{name:db+'/'+collection+'/'+id,
  updateTime:'seed-'+id,fields:{payload:encode(payload)}});
 const auditColl='ams_planning_20_dev_audits',obColl='ams_scope_extension_20_dev_obligation';
 const contextColl='ams_scope_extension_20_dev_auditcontext';
 const obligation={obligationId,auditId,companyUid,scopeCode:'GRASP',linkState:'ACTIVE',
  obligationState:'OPEN',formalHours:4,revision:0};
 add(auditColl,auditId,{auditId,revision:0,claimIds:[],pendingOperationId:null,snapshot:{auditId,status:'Pending Planning',
  headers,row:[auditId,companyUid,'Reject company','Pending Planning','',''],sourceRevision:'original',
  ecasIncomingOrder:{verified:true,auditId,reference:'ECAS-TEST-1',company:'Reject company',recipientEmail:'test@example.invalid',mpsNumber:'1234'}}});
 add(obColl,obligationId,obligation);
 add(contextColl,auditId,{auditId,companyUid,obligationIds:[obligationId],writerFenceVerified:true,
  writerFreezeEvidenceRef:'DEV-verified-freeze'});
 const companyMeta={revision:1,headers:['Company_UID','Active Audits']},
  scopesMeta={revision:1,headers:['Company_Scope_ID','Company_UID','ScopeCode','Active','Updated_At']};
 const scopeRow={key:'reject-scope',rowIndex:1,cells:['reject-scope',companyUid,'GRASP','YES','']};
 add('ams_reference_20_dev_meta','companies',companyMeta);add('ams_reference_20_dev_meta','company_scopes',scopesMeta);
 add('ams_reference_20_dev_companies',companyUid,{key:companyUid,rowIndex:1,cells:[companyUid,'Yes']});
 add('ams_reference_20_dev_company_scopes','reject-scope',scopeRow);
 let released=0;
 const service=createNativeModelCReject20({store:authority,gate:{
  acquire:async()=>({token:'reject-gate'}),release:async()=>{released++;},uncertain:async()=>{throw Error('Unexpected lock uncertainty');}},
  readContext:async()=>({auditId,companyUid,obligations:[obligation]}),readCompanyObligations:async()=>[obligation],
  resolveReason:async code=>{assert.equal(code,'NO_CERTIFICATE');return {code,label:'No certificate issued'};},
  readReference:async key=>key==='companies'?{meta:companyMeta,headers:['Number'],rows:[{key:companyUid,cells:['1234']}]}:
   key==='config_scopes'?{headers:['ScopeCode','Provisioning source'],rows:[{cells:['GRASP','ECAS']}]}:
   {meta:scopesMeta,headers:scopesMeta.headers,rows:[scopeRow]}});
 const input={actor:{role:'manager',auditorId:'manager-1'},body:{auditId,options:{reason:'Fixture reason',reasonCode:'NO_CERTIFICATE',expectedRevision:'original',externalReason:'External rejection reason'}}};
 await assert.rejects(service.commit({...input,body:{auditId,options:{reason:'Fixture reason',expectedRevision:'bad'}}}),/AUDIT_REVISION_CONFLICT/);
 assert.equal((await authority.readAudit(auditId)).removed,undefined);
 assert.equal(await authority.readRejectedAudit(auditId),null);
 const receipt=await service.commit(input);
 const rejectEvents=(await authority.readNativeModelCEvent(receipt.operationId)).events;
 assert.equal(rejectEvents[1].payload.ecasBriefing.unplannedEcasReject,true);
 assert.deepEqual(rejectEvents[1].payload.ecasBriefing.scopes,['GRASP']);
 assert.equal(rejectEvents[1].payload.ecasBriefing.ecasComment,'External rejection reason');
 assert.equal(receipt.authority,'FIRESTORE');
 assert.equal((await authority.readAudit(auditId)).removed,true);
 assert.equal((await authority.readAudit(auditId)).pendingOperationId,null);
 assert.equal(decode(store.get(obColl+'/'+obligationId).fields.payload).linkState,'INACTIVE');
 assert.equal(decode(store.get('ams_reference_20_dev_company_scopes/reject-scope').fields.payload).cells[3],'NO');
 assert.equal(decode(store.get('ams_reference_20_dev_companies/'+companyUid).fields.payload).cells[1],'No');
 const archive=await authority.readRejectedAudit(auditId);
 assert.equal(archive.status,'Rejected');
 assert.equal(archive.reason,'Fixture reason');
 assert.equal(archive.reasonCode,'NO_CERTIFICATE');
 assert.equal(archive.reasonLabel,'No certificate issued');
 assert.equal(archive.rejectedByUid,'manager-1');
 assert.equal(archive.operationId,receipt.operationId);
 assert.deepEqual(archive.scopeCodes,['GRASP']);
 assert.equal((await service.commit(input)).replayed,true);assert.equal(released,2);
 assert.deepEqual(await authority.readRejectedAudit(auditId),archive);
 console.log('Native Reject: audit, Model C, company scopes and events committed without Sheets');
}

{
 const {createNativeModelCComplete20}=await import('./planning-model-c-native-complete-20.js');
 const auditId='native-complete',companyUid='complete-company',auditorUid='auditor-5',obligationId='complete-ob',scopeCode='GRASP';
 const headers=['Audit ID','Company_UID','Company','Status','Assigned to','Auditor_UID','Planning window from',
  'Planning window to','Scopes_List','Date - Will Expire','Total audit time in hours','Total audit time in days','SCOPE_01','Duration SCOPE_01'];
 const row=[auditId,companyUid,'Complete company','Accepted','assigned@example.test',auditorUid,'2026-09-01',
  '2026-12-01',scopeCode,'2026-12-31',4,0.5,'Yes',4];
 const add=(collection,id,payload)=>store.set(collection+'/'+id,{name:db+'/'+collection+'/'+id,
  updateTime:'seed-'+id,fields:{payload:encode(payload)}});
 const auditColl='ams_planning_20_dev_audits',obColl='ams_scope_extension_20_dev_obligation',
  contextColl='ams_scope_extension_20_dev_auditcontext';
 const obligation={obligationId,auditId,companyUid,scopeCode,linkState:'ACTIVE',obligationState:'OPEN',
  formalHours:4,revision:0,baseExpiry:'2026-12-31'};
 add(auditColl,auditId,{auditId,auditorId:auditorUid,revision:0,claimIds:[],pendingOperationId:null,
  snapshot:{auditId,status:'Accepted',headers,row,sourceRevision:'original-complete'}});
 add(obColl,obligationId,obligation);
 add(contextColl,auditId,{auditId,companyUid,obligationIds:[obligationId],writerFenceVerified:true,
  writerFreezeEvidenceRef:'DEV-verified-freeze'});
 const ref=(headers,rows)=>({headers,rows:rows.map(cells=>({cells}))});
 const config={
  config_scopes:ref(['SlotKey','ScopeCode','DisplayName','Active','Recurring','Planning from','Planning to'],
   [['SCOPE_01',scopeCode,'GRASP','YES','YES',-3,-1]]),
  company_scopes:ref(['Company_UID','ScopeCode','Active'],[[companyUid,scopeCode,'YES']]),
  company_scope_hours:ref(['Company_UID','ScopeCode'],[]),
  scope_versions:ref(['ScopeCode','Status','VersionId','Hours_to_plan'],[[scopeCode,'CURRENT','V1','5']])
 };
 const dep=[['Dependency_ID','Parent_ScopeCode','Child_ScopeCode','Relationship_Type',
  'Must_Audit_Together','Share_Expiry','Active']];
 let released=0;
 const service=createNativeModelCComplete20({store:authority,gate:{
  acquire:async()=>({token:'complete-gate'}),release:async()=>{released++;},uncertain:async()=>{}},
  readContext:async()=>({auditId,companyUid,obligations:[obligation]}),readCompanyObligations:async()=>[obligation],
  readReference:async key=>config[key],readDependencies:async()=>dep,qualifySuccessor:async()=>false});
 const input={actor:{role:'auditor',auditorId:auditorUid},body:{auditId,options:{hoursDedicated:4.25,expectedRevision:'original-complete'}}};
 await assert.rejects(service.commit({...input,actor:{role:'auditor',auditorId:'wrong'}}),/AUDIT_NOT_ACTIONABLE/);
 assert.equal((await authority.readAudit(auditId)).removed,undefined);
 const receipt=await service.commit(input);assert.equal(receipt.authority,'FIRESTORE');
 assert.equal(receipt.successorAuditIds.length,1);
 const {portalCompletedDate20}=await import('./rotation-realized-audit-firestore-20.mjs');
 const completedSnapshot=(await authority.readAudit(auditId)).snapshot;
 assert.equal(completedSnapshot.portalCompletedByUid,auditorUid);
 assert.equal(portalCompletedDate20({},completedSnapshot),completedSnapshot.portalCompletedAt.slice(0,10));
 assert.equal(portalCompletedDate20({completedAt:'2023-01-18'}),'');
 assert.equal(portalCompletedDate20({completedAt:'2026-12-05',live:true}),'2026-12-05');
 const child=await authority.readAudit(receipt.successorAuditIds[0]);
 assert.equal(child.snapshot.status,'Pending Planning');assert.equal(child.auditorId,null);assert.equal(child.pendingOperationId,null);
 const childOb=decode(store.get(obColl+'/'+child.snapshot.obligationIds[0]).fields.payload);
 assert.equal(childOb.formalHours,5);assert.equal(childOb.windowFrom,'2027-09-30');
 assert.equal((await authority.readAudit(auditId)).snapshot.hoursDedicated,4.25);
 assert.equal(decode(store.get(obColl+'/'+obligationId).fields.payload).linkState,'INACTIVE');
 assert.equal((await service.commit(input)).replayed,true);assert.equal(released,2);
 const manager={role:'manager',auditorId:'manager-1'};
 const historicalStart={actor:manager,body:{auditId,command:'start',scopeCodes:['GRASP'],executedThrough:'2026-10-31'}};
 await assert.rejects(service.settle({...historicalStart,body:{...historicalStart.body,scopeCodes:['UNKNOWN']}}),/CERTIFICATE_SCOPE_NOT_ELIGIBLE/);
 assert.equal((await service.settle(historicalStart)).state,'PENDING');
 assert.equal((await service.settle(historicalStart)).replayed,true);
 const historicalSaved=await service.settle({actor:manager,body:{auditId,command:'confirm',validThrough:{GRASP:'2027-10-31'}}});
 assert.equal(historicalSaved.state,'CONFIRMED');
 const historicalAudit=await authority.readAudit(auditId);
 assert.equal(historicalAudit.snapshot.hoursDedicated,4.25);
 assert.deepEqual((await authority.readOutbox(historicalAudit.lastOperationId)).auditIds,[auditId]);
 assert.equal((await authority.readAudit(receipt.successorAuditIds[0])).snapshot.status,'Pending Planning');
 const {rotationRealizedAuditDocumentId20}=await import('./rotation-realized-audit-firestore-20.mjs');
 const importedId='historical-direct-certificate';
 add('ams_rotation_realized_audits_20_dev',rotationRealizedAuditDocumentId20(importedId),
  {auditId:importedId,company:'Historical company',companyUid,auditorUid,status:'Completed',completedAt:'2026-11-21',
   year:2026,scopeSlots:['SCOPE_01']});
 const companyScopeHeaders=['Company_UID','ScopeCode','Active','Certificate_Birthday'];
 const companyScopeRow={key:'first-certification-relation',rowIndex:2,cells:[companyUid,'GRASP','YES','']};
 config.company_scopes={headers:companyScopeHeaders,rows:[companyScopeRow]};
 add('ams_reference_20_dev_meta','company_scopes',{revision:2,headers:companyScopeHeaders});
 add('ams_reference_20_dev_company_scopes',companyScopeRow.key,companyScopeRow);
 const imported=await service.settle({actor:manager,body:{auditId:importedId,command:'start',
  scopeCodes:['GRASP'],executedThrough:'',validThrough:{GRASP:'2027-10-31'},firstCertificationDates:{GRASP:'2022-10-31'}}});
 assert.equal(imported.state,'CONFIRMED');
 const importedAudit=await authority.readAudit(importedId);
 assert.equal(importedAudit.snapshot.certificateFollowup.validThrough.GRASP,'2027-10-31');
 assert.equal(decode(store.get('ams_reference_20_dev_company_scopes/'+companyScopeRow.key).fields.payload).cells[3],'2022-10-31');
 assert.deepEqual((await authority.readOutbox(importedAudit.lastOperationId)).auditIds,[importedId]);
 for(const command of ['confirm','reject','close']){
  const pendingId='certificate-'+command,obId='certificate-ob-'+command;
  const newRow=[...row];newRow[0]=pendingId;newRow[9]='';
  const pendingOb={...obligation,obligationId:obId,auditId:pendingId,baseExpiry:'',expirySource:'CERTIFICATE_PENDING'};
  add(auditColl,pendingId,{auditId:pendingId,auditorId:auditorUid,revision:0,claimIds:[],
   blocks:[{date:'2026-11-30'}],pendingOperationId:null,
   snapshot:{auditId:pendingId,status:'Accepted',headers,row:newRow,sourceRevision:'original-complete'}});
  add(obColl,obId,pendingOb);
  add(contextColl,pendingId,{auditId:pendingId,companyUid,obligationIds:[obId],writerFenceVerified:true,
   writerFreezeEvidenceRef:'DEV-verified-freeze'});
  const followup=createNativeModelCComplete20({store:authority,gate:{
   acquire:async()=>({token:'certificate-gate'}),release:async()=>{},uncertain:async()=>{throw Error('Unexpected lock uncertainty')}},
   readContext:async()=>({auditId:pendingId,companyUid,obligations:[pendingOb]}),
   readCompanyObligations:async()=>[decode(store.get(obColl+'/'+obId).fields.payload)],
   readReference:async key=>config[key],readDependencies:async()=>dep,qualifySuccessor:async()=>false});
  const completed=await followup.commit({...input,body:{...input.body,auditId:pendingId}});
  assert.deepEqual(completed.successorAuditIds,[]);
  assert.equal((await authority.readAudit(pendingId)).snapshot.certificateFollowup.alertFrom,'2027-02-28');
  const intent={actor:{role:'manager',auditorId:'manager-1'},body:{auditId:pendingId,command:command==='close'?'confirm':command,
   ...(command==='confirm'?{validThrough:{GRASP:'2027-10-31'}}:command==='close'?{closedScopes:{GRASP:'Company stopped this scope'}}:
    {reason:'Certificate declined',reasonCode:'NO_CERTIFICATE'})},
   resolveReason:async code=>({code,label:'No certificate issued'})};
  if(command==='reject'){
   await assert.rejects(followup.settle(intent),/CERTIFICATE_FOLLOWUP_INPUT_INVALID/);
   assert.equal(await authority.readRejectedAudit(pendingId),null);
   assert.equal((await authority.readAudit(pendingId)).snapshot.certificateFollowup.state,'PENDING');
   continue;
  }
  assert.equal((await followup.settle(intent)).state,command==='close'?'CLOSED':'CONFIRMED');
  assert.equal((await followup.settle(intent)).replayed,true);
  const parent=await authority.readAudit(pendingId);
  assert.equal(parent.snapshot.hoursDedicated,4.25);
  const operation=await authority.readOutbox(parent.lastOperationId);
  assert.equal(operation.auditIds.length,command==='close'?1:2);
  if(command==='close'){
   assert.equal(parent.snapshot.status,'Completed');
   assert.equal(await authority.readRejectedAudit(pendingId),null);
   assert.equal(decode(store.get(obColl+'/'+obId).fields.payload).certificateOutcome,'CLOSED');
  }else assert.equal((await authority.readAudit(operation.auditIds[1])).snapshot.row[9],'2027-10-31');
 }
 console.log('Native Complete: rotation history and next-cycle visit committed without Sheets');
}

{
 const auditId='native-single-save',obligationId='native-single-ob',secondObligationId='native-single-ob-2',companyUid='native-plan-company',operationId='native-single-op',auditorId='native-plan-auditor';
 const add=(collection,id,payload)=>store.set(collection+'/'+id,{name:db+'/'+collection+'/'+id,
  updateTime:'seed-'+id,fields:{payload:encode(payload)}});
 const auditColl='ams_planning_20_dev_audits',obColl='ams_scope_extension_20_dev_obligation',
  contextColl='ams_scope_extension_20_dev_auditcontext';
 const headers=['Audit ID','Company_UID','Status','Auditor_UID','Assigned to','Planning window from','Planning window to','Total audit time in hours','Allow self planning'];
 const row=[auditId,companyUid,'Pending Planning','','','2027-01-01','2027-03-01',4,'Yes'];
 add(auditColl,auditId,{auditId,revision:0,claimIds:[],blocks:[],pendingOperationId:null,preassignment:{auditorUid:auditorId},snapshot:{auditId,status:'Pending Planning',headers,row}});
 add(obColl,obligationId,{auditId,obligationId,companyUid,linkState:'ACTIVE',obligationState:'OPEN',formalHours:3,revision:5});
 add(obColl,secondObligationId,{auditId,obligationId:secondObligationId,companyUid,linkState:'ACTIVE',obligationState:'OPEN',formalHours:1,revision:2});
 add(contextColl,auditId,{auditId,companyUid,obligationIds:[obligationId,secondObligationId],lifecycleStatus:'PENDING_PLANNING',
  writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
 for(const action of ['EXT_APPLY','EXT_UNDO']){
  const legacyOp='legacy-'+action;
  await assert.rejects(authority.commit({auditId,operationId:legacyOp,actorId:'manager-1',expectedRevision:0,
   nextSnapshot:{auditId,status:'Pending Planning',headers,row},action}),/MODEL_C_LEGACY_EXTENSION_FENCED/);
  assert.equal(await authority.readOutbox(legacyOp),null);
 }
 assert.equal((await authority.readAudit(auditId)).revision,0);
 const rejectedSnapshot={auditId,status:'Rejected',headers,row};
 await assert.rejects(authority.commitMulti({operationId:'legacy-reject-fenced',actorId:'manager-1',action:'REJECT',
  entities:[{auditId,expectedRevision:0,nextSnapshot:rejectedSnapshot,remove:true,blocks:[]}],
  projectionPlan:{auditId,status:'Rejected'}}),/MODEL_C_LEGACY_PROJECTION_FENCED/);
 assert.equal(await authority.readOutbox('legacy-reject-fenced'),null);
 const input={auditId,operationId,actorId:auditorId,expectedRevision:0,auditorId,action:'PLAN',
  blocks:[{date:'2027-02-01',start:'09:00',end:'13:00',hours:4}],
  nextSnapshot:{auditId,status:'Pending Approval',headers,sourceRevision:'1'.repeat(24),row:[auditId,companyUid,'Pending Approval',auditorId,'auditor@example.test','2027-01-01','2027-03-01',4,'Yes']},
  modelCPlan:{companyUid,formalHours:4,selfPlanningActorUid:auditorId,obligationRevisions:{[obligationId]:5,[secondObligationId]:2}},
  nativeEvents:[{kind:'MODEL_C_AUDIT_TRAIL',payload:{auditId,operationId}},{kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{auditId,auditorId}}]};
 const stale=structuredClone(input);stale.modelCPlan.obligationRevisions[obligationId]=4;
 await assert.rejects(authority.commit(stale),error=>error.writeOutcome==='NOT_COMMITTED'&&/MODEL_C_NATIVE_PLAN_EVIDENCE_CHANGED/.test(error.message));
 assert.equal((await authority.readAudit(auditId)).revision,0);assert.equal(await authority.readOutbox(operationId),null);
 // A mismatched signed-in auditor must fail before any audit, claim or outbox write.
 const denied=structuredClone(input);
 denied.modelCPlan.selfPlanningActorUid='different-auditor';
 denied.nextSnapshot.status='Pending Approval';
 await assert.rejects(authority.commit(denied),/MODEL_C_NATIVE_PLAN_EVIDENCE_CHANGED/);
 assert.equal((await authority.readAudit(auditId)).revision,0);
 assert.equal(await authority.readOutbox(operationId),null);
 assert.equal(await authority.commit(input).then(result=>result.state),'PROJECTED');
 const saved=await authority.readAudit(auditId);
 assert.equal(saved.pendingOperationId,null);assert.equal(saved.claimIds.length,16);
 assert.equal(decode(store.get(contextColl+'/'+auditId).fields.payload).lifecycleStatus,'PENDING_APPROVAL');
 assert.equal((await authority.commit(input)).replayed,true);
 assert.equal((await authority.readAudit(auditId)).claimIds.length,16);
 const notification=decode(store.get('ams_planning_20_dev_model_c_events/'+operationId).fields.payload);
 assert.equal(notification.state,'PENDING');assert.equal((await authority.readOutbox(operationId)).state,'PROJECTED');
 const workerKeys=[];
 const worker=createNativeModelCEventDispatcher20({store:authority,deliver:async(_event,{dedupeKey})=>{
  workerKeys.push(dedupeKey);
  if(workerKeys.length===1)throw Error('Temporary notification failure');
  return {providerMessageId:'dev-provider-acceptance'};
 }});
 const eventKey='ams_planning_20_dev_model_c_events/'+operationId;
 assert.equal((await worker.run(operationId)).state,'PENDING');
 assert.equal((await authority.readAudit(auditId)).claimIds.length,16);
 assert.equal((await authority.readOutbox(operationId)).state,'PROJECTED');
 assert.equal((await worker.run(operationId)).state,'SKIPPED');
 const storedEvent=store.get(eventKey);
 const retry=decode(storedEvent.fields.payload);
 assert.equal(retry.nextEvent,1);
 storedEvent.fields.payload=encode({...retry,nextAttemptAt:Date.now()-1});
 assert.equal((await worker.run(operationId)).state,'PROVIDER_ACCEPTED');
 assert.equal(decode(store.get(eventKey).fields.payload).deliveryReceipts[1],'dev-provider-acceptance');
 assert.equal((await worker.run(operationId)).state,'SKIPPED');
 assert.equal(workerKeys.length,2);
 assert.equal(workerKeys[0],workerKeys[1]);
 const ownCancel=createNativeModelCCancel20({store:authority,gate:{acquire:async()=>({token:'gate'}),
  release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')},
  readRoster:async()=>[{auditorId:'manager-1',role:'manager',email:'manager@example.test'}]});
 const ownInput={actor:{role:'auditor',auditorId},body:{auditId,options:{expectedRevision:saved.snapshot.sourceRevision,reason:'Own plan cancelled'}}};
 await assert.rejects(ownCancel.commit({...ownInput,actor:{role:'auditor',auditorId:'other'}}),/SELF_PLAN_OWNERSHIP_REQUIRED/);
 assert.equal((await authority.readAudit(auditId)).claimIds.length,16);
 const ownResult=await ownCancel.commit(ownInput);
 assert.equal((await authority.readAudit(auditId)).snapshot.status,'Pending Planning');
 assert.equal((await authority.readAudit(auditId)).claimIds.length,0);
 assert.equal((await authority.readOutbox(ownResult.operationId)).publication,'FIRESTORE_ONLY');
 assert.equal((await ownCancel.commit(ownInput)).replayed,true);
 console.log('Native Single Save: verified hours, atomic claims, no partial write, safe replay, independent notifications');
}

{
 const auditId='native-approve-audit',companyUid='native-approve-co',auditorUid='native-approve-auditor',obligationId='native-approve-ob';
 const headers=['Audit ID','Company_UID','Company','Status','Auditor_UID','Planning JSON','Date - Planned','Date - Approved','Date accepted'];
 const blocks=[{date:'2027-09-01',start:'09:00',end:'13:00'}],sourceRevision='1234567890abcdef12345678';
 await authority.seed({auditId,auditorId:auditorUid,blocks,snapshot:{auditId,status:'Pending Approval',headers,
  row:[auditId,companyUid,'Pilot company','Pending Approval',auditorUid,JSON.stringify({blocks}),'2027-09-01','',''],sourceRevision}});
 const add=(collection,id,payload)=>store.set(collection+'/'+id,{name:db+'/'+collection+'/'+id,updateTime:'seed-'+id,fields:{payload:encode(payload)}});
 const contextCollection='ams_scope_extension_20_dev_auditcontext',obligationCollection='ams_scope_extension_20_dev_obligation';
 const readjustId='readjust-same-day',occupiedId='readjust-occupied';
 const readjustAuditor='readjust-auditor';
 const readjustDate=new Date(Date.now()+15*86400000).toISOString().slice(0,10);
 const previousBlocks=[{date:readjustDate,start:'09:00',end:'10:00'}];
 const occupiedBlocks=[{date:readjustDate,start:'11:00',end:'12:00'}];
 const readjustHeaders=[...headers,'Last manager decision','Last decision timestamp','Manager comment (last)'];
 for(const [id,slots] of [[readjustId,previousBlocks],[occupiedId,occupiedBlocks]]){
  await authority.seed({auditId:id,auditorId:readjustAuditor,blocks:slots,snapshot:{auditId:id,status:'Approved',
   sourceRevision,headers:readjustHeaders,row:[id,companyUid,'Pilot company','Approved',readjustAuditor,JSON.stringify({blocks:slots}),readjustDate]}});
  const obligationId=id+'-obligation';
  add(contextCollection,id,{auditId:id,companyUid,lifecycleStatus:'APPROVED',obligationIds:[obligationId],writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
  add(obligationCollection,obligationId,{auditId:id,companyUid,obligationId,linkState:'ACTIVE'});
 }
 const readjust={auditId:readjustId,actorRole:'manager',actorUid:'native-manager',operationId:'readjust-op',expectedRevision:0,
  expectedSourceRevision:sourceRevision,requestedBlocks:[{date:readjustDate,start:'09:30',end:'10:30'}],reason:'Requested later start'};
 assert.deepEqual(await authority.commitReadjustTime({...readjust,requestedBlocks:previousBlocks}),{unchanged:true,replayed:true,revision:0});
 await assert.rejects(authority.commitReadjustTime({...readjust,requestedBlocks:occupiedBlocks}),/PLANNING_SLOT_ALREADY_CLAIMED/);
 assert.equal((await authority.readAudit(readjustId)).revision,0);
 assert.deepEqual(await authority.commitReadjustTime(readjust),{revision:1,replayed:false});
 assert.deepEqual(await authority.commitReadjustTime(readjust),{revision:1,replayed:true});
 await assert.rejects(authority.commitReadjustTime({...readjust,operationId:'readjust-stale'}),/READJUST_REVISION_CONFLICT/);
 assert.equal((await authority.readAudit(readjustId)).snapshot.status,'Approved');
 assert.deepEqual((await authority.readAudit(readjustId)).blocks,readjust.requestedBlocks);
 assert.equal((await authority.readNativeModelCEvent(readjust.operationId)).events[0].payload.reason,readjust.reason);
 assert.equal((await authority.inspectAuditClaimIndex(readjustId,{expectedRevision:1,exactSchedule:true})).ok,true);
 const revised=await authority.readAudit(readjustId),previousOperation='readjust-previous-ecas';
 const readyRow=revised.snapshot.row.slice();readyRow[headers.indexOf('Status')]='Accepted';
 const communicated={...revised,snapshot:{...revised.snapshot,row:readyRow,status:'Accepted'}};
 add(contextCollection,readjustId,{auditId:readjustId,companyUid,lifecycleStatus:'ACCEPTED',writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
 add('ams_planning_20_dev_audits',readjustId,communicated);
 const readyProposal={auditId:readjustId,proposalId:'ready-adjustment-test',actor:{role:'manager',auditorId:'native-manager'},
  baseRevision:communicated.snapshot.sourceRevision,bookingRevision:communicated.revision,
  blocks:[{...communicated.blocks[0],date:'2027-12-01'}],scopes:['MPS-ABC'],externalReason:'New proposed date'};
 const candidateAdjustment=await authority.saveReadyAdjustment(readyProposal);
 assert.equal(candidateAdjustment.state,'AWAITING_ACCEPTANCE');
 const awaitingAdjustment=await authority.readAudit(readjustId);
 assert.deepEqual(awaitingAdjustment.blocks,communicated.blocks);
 assert.deepEqual(awaitingAdjustment.claimIds,communicated.claimIds);
 assert.equal(awaitingAdjustment.snapshot.status,'Accepted');
 const [adjustmentHeaders,...adjustmentRows]=buildPlanningValuesFromAudits20([awaitingAdjustment],{includePreassignment:true});
 const adjustmentCell=adjustmentHeaders.indexOf('Firestore Ready Adjustment');
 assert.deepEqual(JSON.parse(adjustmentRows.at(-1)[adjustmentCell]),{proposalId:readyProposal.proposalId,state:'AWAITING_ACCEPTANCE',
  currentDates:[readjustDate],proposedDates:['2027-12-01'],proposedScopes:['MPS-ABC']});
 const changedBooking={...awaitingAdjustment,revision:awaitingAdjustment.revision+1};
 assert.equal(buildPlanningValuesFromAudits20([changedBooking],{includePreassignment:true})[0].includes('Firestore Ready Adjustment'),false);
 await assert.rejects(authority.declineReadyAdjustment({...readyProposal,actor:{role:'auditor',auditorId:'other-auditor'}}),/ADJUSTMENT_WRONG_AUDITOR/);
 assert.equal((await authority.declineReadyAdjustment({...readyProposal,actor:{role:'auditor',auditorId:readjustAuditor}})).state,'DECLINED');
 assert.deepEqual((await authority.readAudit(readjustId)).blocks,communicated.blocks);
 add('ams_planning_20_dev_audits',readjustId,communicated);
 await assert.rejects(authority.commitReadjustTime({...readjust,operationId:'ready-no-ecas-receipt',expectedRevision:communicated.revision,
  expectedSourceRevision:communicated.snapshot.sourceRevision,requestedBlocks:previousBlocks,externalReason:'Start time corrected'}),/READJUST_ECAS_EVIDENCE_UNVERIFIED/);
 add('ams_planning_20_dev_audits',readjustId,{...communicated,ecasApprovalOperationId:previousOperation});
 add('ams_planning_20_dev_model_c_events',previousOperation,{operationId:previousOperation,state:'PROVIDER_ACCEPTED',
  deliveryReceipts:{0:{providerMessageId:'previous-receipt'}},events:[{kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{
   eventType:'ECAS_AUDIT_APPROVAL_DIGEST',ecasBriefing:{auditId:readjustId,companyUid,auditorUid:readjustAuditor,blocks:communicated.blocks}}}]});
 const externalChange={...readjust,operationId:'readjust-external',expectedRevision:communicated.revision,
  expectedSourceRevision:communicated.snapshot.sourceRevision,requestedBlocks:previousBlocks};
 const automaticStore=createPlanningAtomicFirestoreStore({projectId:'audit-management-system-dev',
  getToken:async()=> 'token',fetchImpl,automaticReadjustEcas:true});
 const saveAutomatic=async(operationId,requestedBlocks,externalReason)=>{
  const current=await automaticStore.readAudit(readjustId);
  return automaticStore.commitReadjustTime({...externalChange,operationId,requestedBlocks,externalReason,
   expectedRevision:current.revision,expectedSourceRevision:current.snapshot.sourceRevision});
 };
 assert.equal((await saveAutomatic('readjust-auto-first',previousBlocks,'First change')).ecasQueued,true);
 const firstId='readjust-auto-first_ECAS_RELEASE';
 const firstNotice=await automaticStore.readNativeModelCEvent(firstId);
 assert.equal(firstNotice.nextAttemptAt-Date.parse(firstNotice.createdAt),600_000);
 assert.equal(await automaticStore.claimNativeModelCEvent(firstId),null);
 const correctedBlocks=[{date:readjustDate,start:'10:00',end:'11:00'}];
 assert.equal((await saveAutomatic('readjust-auto-corrected',correctedBlocks,'Corrected change')).ecasQueued,true);
 assert.equal((await automaticStore.readNativeModelCEvent(firstId)).state,'SUPPRESSED');
 const correctedId='readjust-auto-corrected_ECAS_RELEASE';
 const correctedNotice=await automaticStore.readNativeModelCEvent(correctedId);
 assert.deepEqual(correctedNotice.events[0].payload.ecasBriefing.previousBlocks,communicated.blocks);
 assert.equal(correctedNotice.events[0].payload.ecasBriefing.ecasComment,'Corrected change');
 assert.equal((await saveAutomatic('readjust-auto-restored',communicated.blocks,'Restore booking')).ecasQueued,undefined);
 assert.equal((await automaticStore.readNativeModelCEvent(correctedId)).state,'SUPPRESSED');
 assert.equal((await automaticStore.readAudit(readjustId)).ecasApprovalOperationId,previousOperation);
 add('ams_planning_20_dev_audits',readjustId,communicated);
 assert.equal((await saveAutomatic('legacy-readjust-first',previousBlocks,'Legacy change')).ecasQueued,true);
 const legacyNotice=await automaticStore.readNativeModelCEvent('legacy-readjust-first_ECAS_RELEASE');
 assert.equal(legacyNotice.baselineOperationId,null);
 assert.equal(legacyNotice.events[0].payload.ecasBriefing.legacyReadjustBaseline,true);
 assert.equal((await saveAutomatic('legacy-readjust-restored',communicated.blocks,'Restore booking')).ecasQueued,undefined);
 assert.equal((await automaticStore.readAudit(readjustId)).ecasApprovalOperationId,null);
 add('ams_planning_20_dev_audits',readjustId,{...communicated,ecasApprovalOperationId:previousOperation});
 await assert.rejects(authority.commitReadjustTime(externalChange),/READJUST_ECAS_REASON_REQUIRED/);
 assert.deepEqual(await authority.commitReadjustTime({...externalChange,externalReason:'Start time corrected'}),
  {revision:2,replayed:false,ecasReviewQueued:true});
 const readjustReleaseId=externalChange.operationId+'_ECAS_RELEASE';
 const readjustDraft=await authority.readNativeModelCEvent(readjustReleaseId);
 assert.equal(readjustDraft.state,'AWAITING_MANAGER_RELEASE');
 assert.equal(await authority.claimNativeModelCEvent(readjustReleaseId),null);
 assert.equal(readjustDraft.events[0].payload.ecasBriefing.ecasComment,'Start time corrected');
 assert.deepEqual(readjustDraft.events[0].payload.ecasBriefing.previousBlocks,communicated.blocks);
 assert.deepEqual(await authority.releaseEcasTransfer({operationId:readjustReleaseId,actorUid:'native-manager',
  recipientEmail:'ecas@example.test',reason:'Confirmed start time correction'}),{replayed:false});
 const replan=createNativeModelCCancel20({store:authority,readjust:true,readRoster:async()=>[
  {auditorId:readjustAuditor,role:'auditor',email:'auditor@example.test'}],
  gate:{acquire:async()=>({token:'gate'}),release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')}});
 const reopen={actor:{role:'manager',auditorId:'native-manager'},body:{auditId:occupiedId,expectedRevision:sourceRevision,
  options:{reason:'Change audit date'}}};
 await assert.rejects(replan.commit(reopen),/INPUT_INVALID/);
 const reopened=await replan.commit({...reopen,body:{...reopen.body,confirmPendingPlanning:true}});
 assert.equal(reopened.newStatus,'Pending Planning');
 const afterReopen=await authority.readAudit(occupiedId);
 assert.equal(afterReopen.snapshot.status,'Pending Planning');
 assert.deepEqual(afterReopen.claimIds,[]);
 assert.equal((await authority.readNativeModelCEvent(reopened.operationId)).events[0].payload.action,'READJUST');
 assert.equal((await authority.readNativeModelCEvent(reopened.operationId)).events[0].payload.beforeBlocks.length,1);
 await assert.rejects(replan.commit({...reopen,body:{...reopen.body,auditId:readjustId,confirmPendingPlanning:true,
  expectedRevision:(await authority.readAudit(readjustId)).snapshot.sourceRevision}}),/READJUST_REOPEN_REVIEW_REQUIRED/);
 const readyForDateChange=await authority.readAudit(readjustId);
 const {ecasApprovalOperationId,...withoutReceipt}=readyForDateChange;
 add('ams_planning_20_dev_audits',readjustId,withoutReceipt);
 const newDate=new Date(Date.now()+18*86400000).toISOString().slice(0,10);
 const newBlocks=withoutReceipt.blocks.map(block=>({...block,date:newDate}));
 await automaticStore.saveReadyAdjustment({...readyProposal,proposalId:'ready-date-acceptance',
  baseRevision:withoutReceipt.snapshot.sourceRevision,bookingRevision:withoutReceipt.revision,blocks:newBlocks});
 const acceptance=await automaticStore.commitReadjustTime({auditId:readjustId,operationId:'ready-date-commit',
  readyProposalId:'ready-date-acceptance',actorRole:'auditor',actorUid:readjustAuditor,expectedRevision:withoutReceipt.revision,
  expectedSourceRevision:withoutReceipt.snapshot.sourceRevision,requestedBlocks:newBlocks,reason:'Accept proposed appointment',externalReason:readyProposal.externalReason});
 assert.equal(acceptance.ecasQueued,true);
 const replaced=await automaticStore.readAudit(readjustId);
 assert.equal(replaced.snapshot.row[headers.indexOf('Date - Planned')],newDate);
 assert.deepEqual(replaced.blocks,newBlocks);
 assert.equal(replaced.snapshot.readyAdjustment.state,'ECAS_PENDING');
 assert.equal((await automaticStore.inspectAuditClaimIndex(readjustId,{expectedRevision:acceptance.revision,exactSchedule:true})).ok,true);
 const readyEcasId=replaced.snapshot.readyAdjustment.ecasOperationId;
 const readyNotice=await automaticStore.readNativeModelCEvent(readyEcasId);
 add('ams_planning_20_dev_model_c_events',readyEcasId,{...readyNotice,nextAttemptAt:Date.now()-1});
 const readyDelivery=await automaticStore.claimNativeModelCEvent(readyEcasId);
 await automaticStore.settleNativeModelCEvent(readyEcasId,readyDelivery.leaseToken,1,'ADVANCE','test-provider-receipt');
 const delivered=await automaticStore.readAudit(readjustId);
 assert.equal(delivered.snapshot.readyAdjustment.state,'ECAS_SENT');
 assert.equal(buildPlanningValuesFromAudits20([delivered],{includePreassignment:true})[0].includes('Firestore Ready Adjustment'),false);
 add(contextCollection,auditId,{auditId,companyUid,lifecycleStatus:'PENDING_APPROVAL',obligationIds:[obligationId],writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
 add(obligationCollection,obligationId,{auditId,companyUid,obligationId,linkState:'ACTIVE'});
 const actors=[{auditorId:'native-manager',role:'manager',email:'manager@example.test'},
  {auditorId:auditorUid,role:'auditor',email:'auditor@example.test',displayName:'Paco Pelota'}];
 const approve=createNativeModelCApprove20({store:authority,gate:{acquire:async()=>({token:'gate'}),
  release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')},readRoster:async()=>actors});
 const actor=actors[0];
 await assert.rejects(approve.commit({actor,body:{auditId,expectedRevision:'stale'}}),/SOURCE_REVISION_CONFLICT/);
 assert.equal((await authority.readAudit(auditId)).revision,0);
 const input={actor,body:{auditId,expectedRevision:sourceRevision}};
 const result=await approve.commit(input);
 assert.equal(result.newStatus,'Accepted');
 const after=await authority.readAudit(auditId);
 assert.equal(after.status??after.snapshot.status,'Accepted');
 assert.equal(after.claimIds.length,16);
 assert.equal(decode(store.get(contextCollection+'/'+auditId).fields.payload).lifecycleStatus,'ACCEPTED');
 assert.equal((await authority.readOutbox(result.operationId)).publication,'FIRESTORE_ONLY');
 const event=decode(store.get('ams_planning_20_dev_model_c_events/'+result.operationId).fields.payload);
 assert.deepEqual(event.events.slice(1).map(item=>item.payload.eventType),['AUDIT_APPROVED','ECAS_AUDIT_APPROVAL_DIGEST']);
 assert.equal(event.nextAttemptAt-Date.parse(event.createdAt),600000);
 assert.equal((await approve.commit(input)).replayed,true);
 assert.equal((await authority.readAudit(auditId)).revision,1);
 const cancel=createNativeModelCCancel20({store:authority,gate:{acquire:async()=>({token:'gate'}),
  release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')},readRoster:async()=>actors});
 const cancelInput={actor,body:{auditId,options:{expectedRevision:after.snapshot.sourceRevision,reason:'DEV test'}}};
 await assert.rejects(cancel.commit({...cancelInput,actor:actors[1]}),/SELF_PLAN_OWNERSHIP_REQUIRED/);
 assert.equal((await authority.readAudit(auditId)).claimIds.length,16);
 const cancelled=await cancel.commit(cancelInput),final=await authority.readAudit(auditId);
 assert.equal(final.snapshot.status,'Pending Planning');
 assert.equal(final.auditorId,null);
 assert.deepEqual(final.claimIds,[]);
 assert.equal(decode(store.get(contextCollection+'/'+auditId).fields.payload).lifecycleStatus,'PENDING_PLANNING');
 assert.equal((await authority.readOutbox(cancelled.operationId)).publication,'FIRESTORE_ONLY');
 assert.equal((await cancel.commit(cancelInput)).replayed,true);
 assert.equal((await authority.readAudit(auditId)).revision,2);
 const acceptId='native-auditor-accept',acceptOb='native-accept-ob';
 const acceptBlocks=[{date:'2027-09-02',start:'09:00',end:'13:00'}];
 await authority.seed({auditId:acceptId,auditorId:auditorUid,blocks:acceptBlocks,snapshot:{
  auditId:acceptId,status:'Approved',headers,sourceRevision,
  row:[acceptId,companyUid,'Pilot company','Approved',auditorUid,JSON.stringify({blocks:acceptBlocks}),'2027-09-02','2027-08-20','']}});
 add(contextCollection,acceptId,{auditId:acceptId,companyUid,lifecycleStatus:'APPROVED',obligationIds:[acceptOb],writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
 add(obligationCollection,acceptOb,{auditId:acceptId,companyUid,obligationId:acceptOb,linkState:'ACTIVE',scopeCode:'GRASP'});
 add('ams_reference_20_dev_meta','companies',{headers:['Company_UID','Number']});
 add('ams_reference_20_dev_companies',companyUid,{key:companyUid,cells:[companyUid,'MPS-TEST-1']});
 const accept=createNativeModelCApprove20({action:'ACCEPT',store:authority,gate:{acquire:async()=>({token:'gate'}),
  release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')},readRoster:async()=>actors});
 const acceptBody={auditId:acceptId,expectedRevision:sourceRevision};
 await assert.rejects(accept.commit({actor:{role:'auditor',auditorId:'other'},body:acceptBody}),/AUDITOR_UID_MISMATCH/);
 assert.equal((await authority.readAudit(acceptId)).revision,0);
 // A reservation that was recorded before its visit date must survive acceptance after that date.
 const ActualDate=globalThis.Date;
 let acceptResult;
 try{
  globalThis.Date=class extends ActualDate{
   constructor(...args){super(...(args.length?args:['2027-09-03T12:00:00Z']));}
   static now(){return ActualDate.parse('2027-09-03T12:00:00Z');}
  };
  acceptResult=await accept.commit({actor:actors[1],body:acceptBody});
 }finally{globalThis.Date=ActualDate;}
 const accepted=await authority.readAudit(acceptId);
 assert.equal(accepted.snapshot.status,'Accepted');
 assert.equal(accepted.claimIds.length,16);
 assert.equal(accepted.snapshot.row[7],'2027-08-20');
 assert.equal((await authority.readOutbox(acceptResult.operationId)).publication,'FIRESTORE_ONLY');
 const acceptEvents=decode(store.get('ams_planning_20_dev_model_c_events/'+acceptResult.operationId).fields.payload).events;
 assert.deepEqual(acceptEvents.slice(1).map(event=>event.payload.eventType),['AUDIT_ACCEPTED','ECAS_AUDIT_APPROVAL_DIGEST']);
 assert.ok(acceptEvents[1].payload.body.includes('2027-09-02'));
 assert.deepEqual(acceptEvents[2].payload.ecasBriefing.scopes,['GRASP']);
 assert.equal(acceptEvents[2].payload.ecasBriefing.mpsNumber,'MPS-TEST-1');
 assert.equal((await accept.commit({actor:actors[1],body:acceptBody})).replayed,true);
 const toUid='auditor-transfer-target';
 const transfer=createNativePlanningTransfer20({store:authority,gate:{acquire:async()=>({token:'gate'}),
  release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')},
  readCandidates:async()=>({sourceRevision:accepted.snapshot.sourceRevision,sourceEmail:'auditor@example.test',
   eligible:[{auditorUid:toUid,email:'new@example.test'}]})});
 const request={actor,body:{auditId:acceptId,fromUid:auditorUid,toUid,
  expectedRevision:accepted.snapshot.sourceRevision,reason:'Qualification withdrawal'}};
 await assert.rejects(transfer.commit({...request,body:{...request.body,toUid:'ineligible'}}),/TRANSFER_TARGET_INELIGIBLE/);
 assert.equal((await authority.readAudit(acceptId)).claimIds.length,16);
 const transferred=await transfer.commit(request);
 const next=await authority.readAudit(acceptId);
 assert.equal(next.snapshot.status,'Pending Planning');
 assert.equal(next.auditorId,null);
 assert.equal(next.preassignment.auditorUid,toUid);
 assert.deepEqual(next.claimIds,[]);
 assert.equal(decode(store.get(contextCollection+'/'+acceptId).fields.payload).lifecycleStatus,'PENDING_PLANNING');
 assert.equal((await authority.readOutbox(transferred.operationId)).publication,'FIRESTORE_ONLY');
 const replanEvents=(await authority.readNativeModelCEvent(transferred.operationId)).events;
 assert.equal(replanEvents[0].payload.toAuditorUid,toUid);
 assert.deepEqual(replanEvents.slice(1).map(event=>event.payload.recipientEmail),['new@example.test','auditor@example.test']);
 assert.match(replanEvents[1].payload.body,/A new appointment needs to be planned/);
 assert.doesNotMatch(replanEvents[1].payload.body,/accept this audit/);
 assert.equal((await transfer.commit(request)).idempotent,true);

 const keptId='native-kept-transfer',keptOb='native-kept-transfer-ob';
 await authority.seed({auditId:keptId,auditorId:auditorUid,blocks:acceptBlocks,snapshot:{
  auditId:keptId,status:'Accepted',headers,sourceRevision,
  row:[keptId,companyUid,'Pilot company','Accepted',auditorUid,JSON.stringify({blocks:acceptBlocks}),'2027-09-02','2027-08-20','2027-08-21']}});
 add(contextCollection,keptId,{auditId:keptId,companyUid,lifecycleStatus:'ACCEPTED',obligationIds:[keptOb],
  writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
 add(obligationCollection,keptOb,{auditId:keptId,companyUid,obligationId:keptOb,linkState:'ACTIVE',scopeCode:'GRASP'});
 const reorderedTransferStore={...authority,readAudit:async id=>{
  const audit=await authority.readAudit(id);
  return {...audit,blocks:audit.blocks.map(block=>Object.fromEntries(Object.entries(block).reverse()))};
 }};
 const keep=createNativePlanningTransfer20({store:reorderedTransferStore,gate:{acquire:async()=>({token:'gate'}),
  release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')},
  readCandidates:async()=>({sourceRevision,sourceName:'Paco Pelota',sourceEmail:'auditor@example.test',
   eligible:[{auditorUid:toUid,email:'new@example.test',name:'Isália Cruz'}]}),
  availabilityService:{acquirePlanningLease:async()=>({token:'availability'}),releasePlanningLease:async()=>{}},hardGate:()=>{}});
 const keepRequest={actor,body:{auditId:keptId,fromUid:auditorUid,toUid,expectedRevision:sourceRevision,reason:'Handover',externalReason:'Agreed with ECAS',bookingMode:'KEEP'}};
 const kept=await keep.commit(keepRequest),keptAudit=await authority.readAudit(keptId);
 assert.equal(keptAudit.snapshot.status,'Approved');
 assert.equal(keptAudit.auditorId,toUid);
 assert.deepEqual(keptAudit.blocks,acceptBlocks);
 assert.equal(keptAudit.claimIds.length,16);
 assert.equal(keptAudit.snapshot.row[8],'');
 const transferEvents=(await authority.readNativeModelCEvent(kept.operationId)).events;
 assert.equal(transferEvents[0].payload.actorRole,'manager');
 assert.deepEqual(transferEvents.slice(1).map(event=>[event.payload.eventType,event.payload.recipientEmail]),[
  ['AUDIT_TRANSFERRED_TO_AUDITOR','new@example.test'],['AUDIT_TRANSFERRED_FROM_AUDITOR','auditor@example.test']]);
 for(const event of transferEvents.slice(1))assert.match(event.payload.body,/Internal reason: Handover/);
 assert.ok(transferEvents.every(event=>event.payload.eventType!=='ECAS_AUDIT_APPROVAL_DIGEST'));
 assert.equal(keptAudit.snapshot.transferFollowup.acceptanceOperationId,undefined);
 assert.equal(keptAudit.snapshot.transferFollowup.fromName,'Paco Pelota');
 assert.equal(keptAudit.snapshot.transferFollowup.toName,'Isália Cruz');
 assert.equal((await keep.commit(keepRequest)).idempotent,true);
 const targetActor={role:'auditor',auditorId:toUid,email:'new@example.test',displayName:'Isália Cruz'};
 const acceptTransfer=createNativeModelCApprove20({action:'ACCEPT',store:authority,gate:{acquire:async()=>({token:'gate'}),
  release:async()=>{},uncertain:async()=>assert.fail('unexpected uncertain outcome')},readRoster:async()=>[...actors,targetActor]});
 await assert.rejects(acceptTransfer.commit({actor,body:{auditId:keptId,options:{expectedRevision:keptAudit.snapshot.sourceRevision,
  confirmedOnBehalf:true}}}),/TRANSFER_REQUIRES_AUDITOR_ACCEPTANCE/);
 const acceptedTransfer=await acceptTransfer.commit({actor:targetActor,body:{auditId:keptId,expectedRevision:keptAudit.snapshot.sourceRevision}});
 assert.equal((await authority.readAudit(keptId)).snapshot.transferFollowup.acceptanceOperationId,acceptedTransfer.operationId);
 const releaseId=acceptedTransfer.operationId+'_ECAS_RELEASE';
 const draft=await authority.readNativeModelCEvent(releaseId);
 assert.equal(draft.state,'AWAITING_MANAGER_RELEASE');
 assert.equal(await authority.claimNativeModelCEvent(releaseId),null);
 const ecasEvents=draft.events
  .filter(event=>event.payload.eventType==='ECAS_AUDIT_APPROVAL_DIGEST');
 assert.equal(ecasEvents.length,1);
 assert.equal(ecasEvents[0].payload.ecasBriefing.auditorReassigned,true);
 assert.equal(ecasEvents[0].payload.ecasBriefing.ecasComment,
  'Eerder toegewezen aan Paco Pelota. De audit is overgedragen aan Isália Cruz.\nAgreed with ECAS');
 const release={operationId:releaseId,actorUid:'manager',recipientEmail:'ecas@example.test',reason:'Manager-approved transfer reason'};
 assert.deepEqual(await authority.releaseEcasTransfer(release),{replayed:false});
 assert.deepEqual(await authority.releaseEcasTransfer(release),{replayed:true});
 await assert.rejects(authority.releaseEcasTransfer({...release,reason:'Another reason'}),/ECAS_RELEASE_ALREADY_PROCESSED/);
 const released=await authority.readNativeModelCEvent(releaseId);
 assert.equal(released.state,'PENDING');
 assert.equal(released.events[0].payload.ecasBriefing.ecasComment,release.reason);
 assert.equal(released.events[0].payload.recipientEmail,release.recipientEmail);
 const sendAttempts=[];
 const releaseWorker=createNativeModelCEventDispatcher20({store:authority,decide:()=>({notBefore:0}),
  deliver:async event=>{sendAttempts.push(event.payload.ecasBriefing.ecasComment);return {providerMessageId:'transfer-test-receipt'};}});
 assert.equal((await releaseWorker.run(releaseId)).state,'PROVIDER_ACCEPTED');
 assert.equal((await releaseWorker.run(releaseId)).state,'SKIPPED');
 assert.deepEqual(sendAttempts,[release.reason]);

 const visitIds=['combined-gap','combined-grasp'],scopeCodes=['MPS-GAP','GRASP'],hours=[9,5];
 const combinedSources=new Map();
 for(const [index,id] of visitIds.entries()){
  const obligationId=id+'-obligation',scopeCode=scopeCodes[index],formalHours=hours[index];
  await authority.seed({auditId:id,snapshot:{auditId:id,status:'Pending Planning',headers,sourceRevision,
   row:[id,companyUid,'Pilot company','Pending Planning','','','','','']}});
  add(contextCollection,id,{auditId:id,companyUid,lifecycleStatus:'PENDING_PLANNING',obligationIds:[obligationId],
   writerFenceVerified:true,writerFreezeEvidenceRef:'DEV-verified-freeze'});
  add(obligationCollection,obligationId,{auditId:id,companyUid,obligationId,linkState:'ACTIVE',scopeCode,formalHours,revision:0});
  combinedSources.set(id,{obligations:[['Obligation_ID','ScopeCode'],[obligationId,scopeCode]],
   modelCPlan:{companyUid,formalHours,obligationRevisions:{[obligationId]:0}}});
 }
 let blockSecond=true;
 const saveCombined=createCombinedVisitSave20({store:authority,gate:{acquire:async()=>({token:'gate'}),release:async()=>{},
  uncertain:async()=>assert.fail('unexpected uncertain outcome')},readRoster:async()=>actors,
  readSource:async({auditId})=>combinedSources.get(auditId),availabilityService:{
   acquirePlanningLease:async()=>({token:'availability'}),releasePlanningLease:async()=>{}},hardGate:()=>{},
  validateVisit:async({body,groupedNativeSource})=>{
   assert.equal(groupedNativeSource.combinedVisitBlocks.length,2);
   if(blockSecond&&body.auditId===visitIds[1])throw Error('GRASP_CRITICAL_PERIOD_MISMATCH');
   const planningJson=JSON.stringify({blocks:body.blocks});
   return {success:true,expectedSourceRevision:sourceRevision,canonicalSnapshot:{auditId:body.auditId,status:'Approved',
    headers,row:[body.auditId,companyUid,'Pilot company','Approved',auditorUid,planningJson,'2027-09-10','',''],
    planningJson,blocks:body.blocks},notificationIntents:[Object.assign([],{1:'AUDIT_TRAIL',12:JSON.stringify({payload:{auditId:body.auditId}})})]};
  }});
 const requestVisit={actor,body:{auditId:visitIds[0],visitAuditIds:visitIds,
  visitMembers:visitIds.map(auditId=>({auditId,sourceRevision})),auditorUid,auditorEmail:actors[1].email,
  blocks:[{date:'2027-09-10',start:'09:00',end:'17:00'},{date:'2027-09-11',start:'09:00',end:'15:00'}]}};
 await assert.rejects(saveCombined(requestVisit),/GRASP_CRITICAL_PERIOD_MISMATCH/);
 assert.deepEqual(await Promise.all(visitIds.map(id=>authority.readAudit(id).then(audit=>audit.snapshot.status))),['Pending Planning','Pending Planning']);
 blockSecond=false;
 const booked=await saveCombined(requestVisit);
 const records=await Promise.all(visitIds.map(id=>authority.readAudit(id)));
 assert.deepEqual(records.map(audit=>audit.claimIds.length),[36,20]);
 assert.ok(records.every(audit=>audit.snapshot.status==='Approved'&&audit.snapshot.combinedVisitId===booked.operationId));
 assert.deepEqual(records.map(audit=>audit.blocks.at(-1).end),['10:00','15:00']);
 assert.equal((await saveCombined(requestVisit)).replayed,true);
}

{
 const collection='ams_planning_20_dev_model_c_events';
 const now=Date.now();
 const sources=['ecas-test-source-a','ecas-test-source-b'].map(operationId=>({
  operationId,state:'PENDING',nextEvent:0,attempts:0,createdAt:new Date(now-600_000).toISOString(),nextAttemptAt:now-1,
  events:[{kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{eventType:'ECAS_AUDIT_APPROVAL_DIGEST',ecasBriefing:{auditId:operationId}}}]
 }));
 for(const source of sources)store.set(collection+'/'+source.operationId,{name:db+'/'+collection+'/'+source.operationId,
  updateTime:'seed-'+source.operationId,fields:{payload:encode(source)}});
 const operationId='ECAS_BATCH_'+'a'.repeat(64);
 const reordered=sources.map(source=>({...source,events:source.events.map(({kind,payload})=>({
  payload:{ecasBriefing:payload.ecasBriefing,eventType:payload.eventType},kind
 }))}));
 const input={operationId,sources:reordered,rendered:{subject:'ECAS',body:'Two source audits',htmlBody:'<p>Two source audits</p>'}};
 assert.deepEqual(await authority.bundleEcasApprovalSources(input),{replayed:false});
 assert.deepEqual(await authority.bundleEcasApprovalSources(input),{replayed:true});
 await assert.rejects(authority.bundleEcasApprovalSources({...input,operationId:'ECAS_BATCH_'+'b'.repeat(64)}),/SOURCE_CHANGED/);
 for(const source of sources){
  const saved=decode(store.get(collection+'/'+source.operationId).fields.payload);
  assert.equal(saved.state,'BUNDLED');
  assert.equal(saved.batchOperationId,operationId);
  assert.equal(await authority.claimNativeModelCEvent(source.operationId),null);
 }
 const batch=decode(store.get(collection+'/'+operationId).fields.payload);
 assert.deepEqual(batch.events[0].payload.sourceOperationIds,sources.map(source=>source.operationId));
 console.log('ECAS batch transaction consumes each source exactly once and persists one stable digest');
}

{
 const auditId='preassignment-test',headers=['Audit ID','Status','Preassigned Auditor','Auditor_UID'];
 await authority.seed({auditId,auditorId:null,snapshot:{auditId,status:'Pending Planning',sourceRevision:'0'.repeat(24),headers,row:[auditId,'Pending Planning','old@example.com','']}});
 const update={auditId,auditorUid:'auditor-new',expectedRevision:0,actorUid:'manager-1'};
 assert.equal(await authority.setPreassignedAuditor(update),1);
 assert.equal(await authority.setPreassignedAuditor(update),1);
 await assert.rejects(()=>authority.setPreassignedAuditor({...update,auditorUid:'auditor-other'}),/PREASSIGNMENT_REVISION_CONFLICT/);
 const selected=await authority.readAudit(auditId);
 assert.equal(selected.snapshot.status,'Pending Planning');
 assert.equal(selected.auditorId,null);
 assert.equal(selected.snapshot.row[2],'old@example.com');
 assert.equal(buildPlanningValuesFromAudits20([selected],{includePreassignment:true})[1].at(-1),'auditor-new');
 assert.deepEqual(buildPlanningValuesFromAudits20([selected])[0],headers);
 assert.equal(await authority.setPreassignedAuditor({...update,auditorUid:'',expectedRevision:1}),2);
 const cleared=await authority.readAudit(auditId);
 assert.equal(buildPlanningValuesFromAudits20([cleared],{includePreassignment:true})[1].at(-1),'');
}

{
 const auditId='self-planning-native-no-sheet-row';
 const headers=['Audit ID','Status','Allow self planning'];
 const snapshot={auditId,status:'Pending Planning',sourceRevision:'0'.repeat(24),headers,row:[auditId,'Pending Planning','No']};
 await authority.seed({auditId,auditorId:null,snapshot});
 const change={auditId,operationId:'native-toggle-yes',actorId:'manager-1',expectedRevision:0,
  expectedSourceRevision:snapshot.sourceRevision,expectedValue:false,value:true};
 assert.equal((await authority.setAllowSelfPlanning(change)).revision,1);
 assert.equal((await authority.setAllowSelfPlanning(change)).replayed,true);
 assert.equal((await authority.readOutbox(change.operationId)).publication,'FIRESTORE_ONLY');
 const after=await authority.readAudit(auditId);
 assert.deepEqual(after.snapshot.row,[auditId,'Pending Planning','Yes']);
 assert.equal(after.pendingOperationId,null);
 await assert.rejects(authority.setAllowSelfPlanning({...change,operationId:'native-stale',expectedRevision:1}),/STALE_SELF_PLANNING_VALUE/);
 assert.equal(await authority.readOutbox('native-stale'),null);
 const undo={...change,operationId:'native-toggle-no',expectedRevision:1,expectedValue:true,value:false};
 assert.equal((await authority.setAllowSelfPlanning(undo)).revision,2);
 assert.deepEqual((await authority.readAudit(auditId)).snapshot.row,snapshot.row);
}

{
 const auditId='historical-realized-hours',record=realizedAudit(auditId,'aud-1');
 const key='ams_rotation_realized_audits_20_dev/'+createHash('sha256').update(auditId).digest('hex');
 const archived={name:db+'/'+key,updateTime:'hours-archive',fields:{payload:encode(record)}};
 store.set(key,archived);
 const change={auditId,actorId:'manager',operationId:'native-hours-1',expectedRevision:null,
  oldHours:0,newHours:5.25,projectionPlan:{auditId},native:true};
 assert.equal((await authority.commitRealizedHours(change)).state,'PROJECTED');
 assert.equal((await authority.readAudit(auditId)).snapshot.hoursDedicated,5.25);
 assert.equal((await authority.readOutbox(change.operationId)).publication,'FIRESTORE_ONLY');
 assert.equal((await authority.commitRealizedHours(change)).replayed,true);
 await assert.rejects(authority.commitRealizedHours({...change,operationId:'native-hours-stale'}),/STALE_REALIZED_HOURS/);
 assert.equal(await authority.readOutbox('native-hours-stale'),null);
 assert.deepEqual(store.get(key),archived);
 const contenders=[6.25,7.5].map((newHours,index)=>({
  ...change,operationId:'native-hours-concurrent-'+index,oldHours:5.25,newHours
 }));
 const outcomes=await Promise.allSettled(contenders.map(input=>authority.commitRealizedHours(input)));
 assert.equal(outcomes.filter(result=>result.status==='fulfilled').length,1);
 const winner=contenders[outcomes.findIndex(result=>result.status==='fulfilled')];
 const loser=contenders.find(input=>input!==winner);
 assert.equal((await authority.readAudit(auditId)).snapshot.hoursDedicated,winner.newHours);
 assert.equal(await authority.readOutbox(loser.operationId),null);
 assert.equal((await authority.commitRealizedHours(winner)).replayed,true);
 const trails=[...store.entries()].filter(([name])=>name.startsWith('ams_planning_20_dev_model_c_events/'));
 assert.equal(trails.filter(([,doc])=>JSON.stringify(doc.fields).includes(winner.operationId)).length,1);
 assert.equal(trails.filter(([,doc])=>JSON.stringify(doc.fields).includes(loser.operationId)).length,0);
}
