import {createHash} from 'node:crypto';
import {ecasAwaitingManagerRelease20} from './notification-ecas-approval-firestore-20.js';

export function createNativeModelCEventDispatcher20({store,deliver,decide=null,holdForEcasBatch=null,prepareSwap=null}){
 if(typeof deliver!=='function')throw Error('MODEL_C_EVENT_DELIVERY_REQUIRED');

 async function run(operationId){
  const job=await store.claimNativeModelCEvent(operationId);
  if(!job)return {state:'SKIPPED'};
  let index=job.nextEvent;
  for(;index<job.events.length;index++){
   const event=job.events[index];
   const dedupeKey=createHash('sha256').update(JSON.stringify([operationId,index])).digest('hex');
   let providerMessageId;
   try{
    if(event.kind!=='MODEL_C_AUDIT_TRAIL'&&!job.suppressedEvents?.includes(index)){
     if(ecasAwaitingManagerRelease20(event))
      return store.settleNativeModelCEvent(operationId,job.leaseToken,index,'DEFER',Date.now()+60_000);
     const createdAt=event.payload?.requiresManagerRelease===true?event.payload.managerRelease.releasedAt:job.createdAt;
     const decision=decide?await decide(event,{createdAt}):true;
     if(!decision){
      const settlement=await store.settleNativeModelCEvent(operationId,job.leaseToken,index+1,'SUPPRESS');
      if(index+1===job.events.length)return settlement;
      continue;
     }
     if(holdForEcasBatch?.(event,job,index))
      return store.settleNativeModelCEvent(operationId,job.leaseToken,index,'DEFER',Date.now()+60_000);
     if(decision.notBefore>Date.now())
      return store.settleNativeModelCEvent(operationId,job.leaseToken,index,'DEFER',decision.notBefore);
     let prepared=event;
     if(event.kind==='DEV_ECAS_SWAP'){
      if(!decide||!prepareSwap)throw Object.assign(Error('ECAS_SWAP_FIRESTORE_POLICY_REQUIRED'),{permanent:true});
      prepared=await prepareSwap(event);
      if(!prepared)return store.settleNativeModelCEvent(operationId,job.leaseToken,index,'DEFER',Date.now()+600_000);
     }
     const deliveryStarted=decide&&typeof store.beginNativeModelCProviderAttempt==='function'?
      await store.beginNativeModelCProviderAttempt(operationId,job.leaseToken,index):Date.parse(job.createdAt);
     if(Date.now()-deliveryStarted>=23*60*60_000)
      return store.settleNativeModelCEvent(operationId,job.leaseToken,index,'BLOCKED');
     ({providerMessageId}=(await deliver(prepared,{dedupeKey,operationId}))??{});
    }
   }catch(error){
    return store.settleNativeModelCEvent(operationId,job.leaseToken,index,error?.permanent===true?'BLOCKED':'RETRY');
   }
   const settlement=await store.settleNativeModelCEvent(operationId,job.leaseToken,index+1,'ADVANCE',providerMessageId);
   if(index+1===job.events.length)return settlement;
  }
  throw Error('MODEL_C_EVENT_CURSOR_INVALID');
 }

 async function scan({limit=20}={}){
  const operations=await store.listDueNativeModelCEvents({limit});
  const counts={};
  for(const operationId of operations){
   let state;
   try{({state}=await run(operationId));}catch{state='ERROR';}
   counts[state]=(counts[state]||0)+1;
  }
  return {scanned:operations.length,counts};
 }
 return Object.freeze({run,scan});
}
