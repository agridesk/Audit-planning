import assert from 'node:assert/strict';
import {planFirestoreEcasApprovalBatch20} from './notification-ecas-approval-firestore-20.js';
import {createDevModelCTestDelivery20} from './planning-model-c-dev-resend-delivery-20.js';
import {createNativeModelCEventDispatcher20} from './planning-model-c-native-event-dispatch-20.js';
import {persistNativeModelCPublication20} from './planning-model-c-native-publication-20.js';

const start=Date.UTC(2026,11,8,9);
const minute=60_000;
const note=(id,offset,buffer=10,recipientEmail='ecas@example.test',certificationBodyUid='CB1')=>({
 operationId:id,createdAt:new Date(start-20*minute).toISOString(),ecasReadyAt:new Date(start+offset*minute).toISOString(),nextEvent:0,
 events:[{payload:{recipientEmail,buffer,ecasBriefing:{auditId:id,certificationBodyUid}}}]
});
const notes=[note('B',9,30),note('C',10),note('A',0),note('D',0,15,'ecas2@example.test'),
 note('E',1,10,'ecas@example.test','CB2'),note('F',8,0,'immediate@example.test')];
const calls=[];
const store={
 listDueEcasApprovalSources:async()=>notes,
 bundleEcasApprovalSources:async({sources,operationId})=>calls.push({ids:sources.map(source=>source.operationId),operationId})
};
const run=offset=>planFirestoreEcasApprovalBatch20({store,now:start+offset*minute,
 decide:(event,{createdAt})=>({notBefore:Date.parse(createdAt)+event.payload.buffer*minute}),render:async items=>items});
assert.equal((await run(9)).bundled,1);
assert.deepEqual(calls.splice(0).map(call=>call.ids),[['F']]);
assert.equal((await run(20)).bundled,6);
const first=calls.splice(0);
assert.deepEqual(first.map(call=>call.ids),[['A','B'],['C'],['D'],['E'],['F']]);
assert.equal((await run(20)).bundled,6);
assert.deepEqual(calls,first,'Retry produces the same digest IDs and membership');

const testRecipient='controlled@example.test';
const requests=[];
const deliver=createDevModelCTestDelivery20({apiKey:'mock',testRecipient,fetchImpl:async(_url,request)=>{
 requests.push({mail:JSON.parse(request.body),key:request.headers['Idempotency-Key']});
 return Response.json({id:'simulated-provider-receipt'});
}});
const batchEvent={kind:'DEV_ECAS_APPROVAL_BATCH',payload:{
 recipientEmail:'ecas@example.test',subject:'ECAS digest',body:'Previous auditor → New auditor',
 htmlBody:'<p>Previous auditor → New auditor</p>',closesAt:0
}};
let settled;
const dispatcher=createNativeModelCEventDispatcher20({deliver,decide:()=>({notBefore:0}),store:{
 claimNativeModelCEvent:async()=>settled?null:{leaseToken:'lease',nextEvent:0,events:[batchEvent]},
 beginNativeModelCProviderAttempt:async()=>Date.now(),
 settleNativeModelCEvent:async(...args)=>{settled=args;return {state:'PROVIDER_ACCEPTED'};}
}});
const batchId=first[0].operationId;
assert.equal((await dispatcher.run(batchId)).state,'PROVIDER_ACCEPTED');
assert.deepEqual(settled.slice(2),[1,'ADVANCE','simulated-provider-receipt']);
assert.equal((await dispatcher.run(batchId)).state,'SKIPPED');
assert.equal(requests.length,1);
assert.deepEqual(requests[0].mail.to,[testRecipient]);
assert.equal(requests[0].mail.subject,'[DEV TEST] ECAS digest');
assert.match(requests[0].mail.html,/Previous auditor → New auditor/);
assert.match(requests[0].key,/^ams-model-c-dev\/[a-f0-9]{64}$/);

const pending=note('Held',0);
const pendingPayload=pending.events[0].payload;
pendingPayload.requiresManagerRelease=true;
notes.splice(0,notes.length,pending);
assert.equal((await run(20)).bundled,0);
pendingPayload.managerRelease={actorUid:'manager',releasedAt:new Date(start+20*minute).toISOString(),recipientEmail:'other@example.test'};
assert.equal((await run(30)).bundled,0);
const heldDispatcher=createNativeModelCEventDispatcher20({deliver,store:{
 claimNativeModelCEvent:async()=>({...pending,leaseToken:'lease'}),
 settleNativeModelCEvent:async(_id,_lease,index,state)=>({index,state})
}});
assert.deepEqual(await heldDispatcher.run('Held'),{index:0,state:'DEFER'});
assert.equal(requests.length,1);
pendingPayload.managerRelease.recipientEmail=pendingPayload.recipientEmail;
assert.equal((await run(29)).bundled,0);
assert.equal((await run(30)).bundled,1);

const documents=new Map();
const internalNotice={kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{eventType:'AUDIT_ACCEPTED'}};
await persistNativeModelCPublication20({get:async()=>null,set:(_collection,id,doc)=>documents.set(id,doc)},
 {operationId:'accepted_transfer',auditId:'A1',action:'ACCEPT',nativeEvents:[internalNotice,pending.events[0]],now:new Date(start).toISOString()});
assert.deepEqual(documents.get('accepted_transfer').events,[internalNotice]);
assert.equal(documents.get('accepted_transfer_ECAS_RELEASE').state,'AWAITING_MANAGER_RELEASE');
assert.equal(documents.get('accepted_transfer_ECAS_RELEASE').nextAttemptAt,undefined);
