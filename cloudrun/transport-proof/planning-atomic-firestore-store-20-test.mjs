import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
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
 if(value.arrayValue){
  if(inArray)return true;
  return (value.arrayValue.values||[]).some(v=>hasDirectNestedArray(v,true));
 }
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
  if(writes.some(w=>Object.values(w.update?.fields||{}).some(v=>hasDirectNestedArray(v))))return response(400,{error:{code:400,status:'INVALID_ARGUMENT',message:'nested array'}});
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
 if(path.endsWith('/documents:batchGet')){
  const input=JSON.parse(init.body);
  return response(200,input.documents.map(name=>{
   const key=name.slice(db.replace('https://firestore.googleapis.com/v1/','').length+1),found=store.get(key);
   return found?{found}:{missing:name};
  }));
 }
 const listed=method==='GET'&&path.match(/\/documents\/(ams_planning_20_dev_(?:claims|audits|outbox))$/);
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
const auditId='A1';
store.set('ams_planning_20_dev_audits/'+auditId,{name:db+'/ams_planning_20_dev_audits/'+auditId,updateTime:'t0',fields:{payload:encode({auditId,revision:0,snapshot:{auditId,status:'Pending Planning',headers:['Company','Company_UID'],row:['Example company','COMPANY-1'],legacy:[{values:['ordinary']}]},claimIds:[],pendingOperationId:null})}});
assert.deepEqual((await authority.readAudit(auditId)).snapshot.row,['Example company','COMPANY-1']);
assert.deepEqual((await authority.readAudit(auditId)).snapshot.legacy,[{values:['ordinary']}]);
const body={auditId,operationId:'op-one',actorId:'manager',expectedRevision:0,nextSnapshot:{auditId,status:'Approved',scope:'GAP',projectionWrites:[{values:[['single','planned']]}],appendIntents:[{values:[['notification','pending']]}]},auditorId:'aud-1',blocks:[{date:'2027-03-02',start:'09:00',end:'10:00'}],action:'APPROVE'};
await assert.rejects(()=>authority.commit({...body,operationId:'op-unknown',expectedRevision:1}),/PLANNING_CANONICAL_REVISION_CONFLICT/);
const committed=await authority.commit(body);
assert.equal(committed.state,'PENDING');assert.equal(committed.revision,1);assert.equal(committed.claimCount,4);
assert.equal((await authority.readAudit(auditId)).pendingOperationId,'op-one');
assert.equal((await authority.readOutbox('op-one')).snapshot.status,'Approved');
assert.deepEqual((await authority.readAudit(auditId)).snapshot,body.nextSnapshot);
assert.equal((await authority.readOutboxWithCreateTime('op-one')).createTime,null);
store.get('ams_planning_20_dev_outbox/op-one').createTime='2026-11-18T21:09:02.999Z';
assert.equal((await authority.readOutboxWithCreateTime('op-one')).createTime,'2026-11-18T21:09:02.999Z');
assert.equal(await authority.readOutboxWithCreateTime('not-present'),null);
assert.equal((await authority.commit(body)).replayed,true);
await assert.rejects(()=>authority.commit({...body,operationId:'op-two',expectedRevision:1}),/PLANNING_PREVIOUS_PROJECTION_UNRESOLVED/);
await authority.markUncertain({auditId,operationId:'op-one',reason:'TIMEOUT'});
assert.equal((await authority.readOutbox('op-one')).state,'UNCERTAIN');
assert.deepEqual((await authority.readOutbox('op-one')).snapshot,body.nextSnapshot);
await assert.rejects(()=>authority.markProjected({auditId,operationId:'op-one',proof:{verified:true,auditId,rowHash:'bad'}}),/PLANNING_PROJECTION_EVIDENCE_REQUIRED/);
const proof={verified:true,auditId,rowHash:'a'.repeat(64)};
assert.equal((await authority.markProjected({auditId,operationId:'op-one',proof})).state,'PROJECTED');
assert.deepEqual((await authority.readOutbox('op-one')).snapshot,body.nextSnapshot);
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
await assert.rejects(()=>authority.commit({...body,operationId:'op-two',expectedRevision:1,nextSnapshot:{auditId,status:'Accepted'}}),/PLANNING_FIRESTORE_COMMIT_OUTCOME_UNKNOWN/);
failCommit=false;
const second=await authority.commit({...body,operationId:'op-two',expectedRevision:1,nextSnapshot:{auditId,status:'Accepted'},blocks:[],auditorId:null,action:'CANCEL'});
assert.equal(second.claimCount,0);
assert.equal([...store.keys()].filter(x=>x.includes('_claims/')).length,0);
assert.equal((await authority.readAudit(auditId)).snapshot.status,'Accepted');
// One Firestore transaction archives parent, creates successor, and shifts claims.
const parent='PARENT',successor='SUCCESSOR';
store.set('ams_planning_20_dev_audits/'+parent,{name:db+'/ams_planning_20_dev_audits/'+parent,updateTime:'t0',fields:{payload:encode({auditId:parent,revision:0,snapshot:{auditId:parent,status:'Accepted',headers:['Company','Company_UID'],row:['Example company','COMPANY-1']},auditorId:'aud-3',blocks:[{date:'2027-09-04',start:'09:00',end:'10:00'}],claimIds:[],pendingOperationId:null})}});
const entities=[
 {auditId:parent,expectedRevision:0,remove:true,nextSnapshot:{auditId:parent,status:'Completed',sourceRevision:'rev-parent',headers:['Company','Count'],row:['Example company',2.5],nested:[[['deep',null,true],[]],{values:['ordinary']},{values:{values:['ordinary']}}],marker:{values:['ordinary']},'strange."key':[[1]]},auditorId:null,blocks:[]},
 {auditId:successor,expectedRevision:null,nextSnapshot:{auditId:successor,status:'Pending Planning',sourceRevision:'rev-child'},auditorId:'aud-3',blocks:[{date:'2027-09-04',start:'09:00',end:'10:00'}]}
];
const parentRealizedAudit=realizedAudit(parent,'aud-3');
const args={operationId:'multi-complete-1',actorId:'manager',action:'COMPLETE',entities,projectionPlan:{projectionWrites:[{range:'Audit planning!A2:B2',values:[['parent','completed']]}],projectionPreconditions:[{range:'Audit planning!A2:B2',before:['parent','accepted']}],appendIntents:[{range:'Notifications!A:B',values:[['notice','queued'],['second','pending']]}],realizedAudit:parentRealizedAudit}};
await assert.rejects(()=>authority.commitMulti({...args,operationId:'multi-missing-event',projectionPlan:{...args.projectionPlan,realizedAudit:undefined}}),/PLANNING_MULTI_REALIZED_AUDIT_REQUIRED/);
const multi=await authority.commitMulti(args);
assert.equal(multi.entities.length,2);assert.equal((await authority.readAudit(parent)).removed,true);
assert.equal((await authority.readAudit(successor)).revision,0);
assert.equal((await authority.readOutbox('multi-complete-1')).auditId,parent);
assert.deepEqual((await authority.readOutbox('multi-complete-1')).snapshot,args.projectionPlan);
assert.deepEqual((await authority.readAudit(parent)).snapshot,entities[0].nextSnapshot);
assert.deepEqual((await authority.batchGetAudits([parent]))[0].value.snapshot,entities[0].nextSnapshot);
assert.deepEqual((await authority.listAudits()).audits.find(x=>x.auditId===parent).snapshot,entities[0].nextSnapshot);
assert.deepEqual((await authority.listOutbox()).entries.find(x=>x.operationId===args.operationId).snapshot,args.projectionPlan);
const rawParent=store.get('ams_planning_20_dev_audits/'+parent);
assert.deepEqual(decode(rawParent.fields.payload).snapshot.headers,['Company','Count']);
assert.deepEqual(decode(rawParent.fields.payload).snapshot.row,['Example company',2.5]);
assert.ok(rawParent.fields.planningCodec);
const savedParent=copy(rawParent);
rawParent.fields.planningCodec=encode({version:2,nestedArrayPaths:['["snapshot","nested",0]']});
await assert.rejects(()=>authority.readAudit(parent),/PLANNING_FIRESTORE_CODEC_CORRUPT/);
await assert.rejects(()=>authority.batchGetAudits([parent]),/PLANNING_FIRESTORE_CODEC_CORRUPT/);
await assert.rejects(()=>authority.listAudits(),/PLANNING_FIRESTORE_CODEC_CORRUPT/);
rawParent.fields.planningCodec=encode({version:1,nestedArrayPaths:['["missing",0]']});
await assert.rejects(()=>authority.readAudit(parent),/PLANNING_FIRESTORE_CODEC_CORRUPT/);
rawParent.fields.planningCodec=encode({version:1,nestedArrayPaths:['["snapshot","nested",0]','["snapshot","nested",0]']});
await assert.rejects(()=>authority.readAudit(parent),/PLANNING_FIRESTORE_CODEC_CORRUPT/);
rawParent.fields.planningCodec=copy(savedParent.fields.planningCodec);
rawParent.fields.payload.mapValue.fields.snapshot.mapValue.fields.nested.arrayValue.values[0]={mapValue:{fields:{values:{stringValue:'not an array'}}}};
await assert.rejects(()=>authority.readAudit(parent),/PLANNING_FIRESTORE_CODEC_CORRUPT/);
store.set('ams_planning_20_dev_audits/'+parent,savedParent);
const parentEventId=createHash('sha256').update(parent).digest('hex');
const parentEvent=store.get('ams_rotation_realized_audit_events_20_dev/'+parentEventId);
assert.ok(parentEvent,'realized audit event must commit in Firestore with the lifecycle transaction');
assert.deepEqual(decode(parentEvent.fields.payload),parentRealizedAudit);
assert.equal((await authority.commitMulti(args)).replayed,true);
await assert.rejects(()=>authority.commitMulti({...args,operationId:'multi-overlap',action:'TRANSFER',
 entities:[{...entities[1],auditId:'other-successor',nextSnapshot:{auditId:'other-successor'}},{...entities[1],auditId:'another-successor',nextSnapshot:{auditId:'another-successor'}}],
 projectionPlan:{projectionWrites:[],projectionPreconditions:[],appendIntents:[]}}),/PLANNING_MULTI_INTERNAL_SLOT_CONFLICT/);
await authority.markUncertain({auditId:parent,operationId:'multi-complete-1',reason:'SHEETS_TIMEOUT'});
assert.deepEqual((await authority.readOutbox('multi-complete-1')).snapshot,args.projectionPlan);
assert.equal((await authority.markProjected({auditId:parent,operationId:'multi-complete-1',proof:{verified:true,auditId:parent,rowHash:'c'.repeat(64)}})).state,'PROJECTED');
assert.deepEqual((await authority.readOutbox('multi-complete-1')).snapshot,args.projectionPlan);
assert.deepEqual((await authority.readAudit(parent)).snapshot,entities[0].nextSnapshot);
assert.equal((await authority.commitMulti(args)).replayed,true);
assert.equal((await authority.readAudit(successor)).pendingOperationId,null);
assert.equal((await authority.readAudit(parent)).pendingOperationId,null);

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
assert.equal(store.get('ams_planning_20_dev_audits/'+accentedId).fields.planningCodec,undefined);
console.log('Multi-document Firestore transaction, replay, occupancy, crash ambiguity and settlement OK');
