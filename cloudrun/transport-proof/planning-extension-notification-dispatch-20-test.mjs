import assert from 'node:assert/strict';
import {createExtensionNotificationDispatch20} from './planning-extension-notification-dispatch-20.js';
let verifyOnly=false, failure='before', writes=0, readback='MISSING', settled=[];
const worker=createExtensionNotificationDispatch20({
 store:{claimExtensionNotification:async()=>({verifyOnly,leaseToken:'lease',intents:[]}),
  assertExtensionNotificationLease:async()=>{},settleExtensionNotification:async(id,token,state)=>{settled.push(state);return {state};},
  listDueExtensionNotifications:async()=>['operation']},
 createProjector:({onWrite})=>({inspect:async()=>({state:readback}),apply:async()=>{
  if(failure==='before')throw Error('read failure');
  writes++;onWrite();
  if(failure==='after')throw Error('write outcome unknown');
  if(failure==='rejected')throw Object.assign(Error('quota exceeded'),{appendWriteRejected:true});
  return {confirmed:true};
 }})
});
await worker.run('operation');assert.equal(settled.at(-1),'RETRY');assert.equal(writes,0);
failure='rejected';await worker.run('operation');assert.equal(settled.at(-1),'RETRY');
failure='after';await worker.run('operation');assert.equal(settled.at(-1),'VERIFY');
verifyOnly=true;await worker.run('operation');assert.equal(settled.at(-1),'VERIFY');assert.equal(writes,2);
readback='MATCH';assert.deepEqual(await worker.scan(),{scanned:1,counts:{DELIVERED:1}});assert.equal(writes,2);
console.log('Notification retries and ambiguous append readback verified');
