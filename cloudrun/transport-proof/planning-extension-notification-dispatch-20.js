export function createExtensionNotificationDispatch20({store,createProjector}){
 async function run(operationId){
  const job=await store.claimExtensionNotification(operationId);
  if(!job)return {state:'SKIPPED'};
  let writeAttempted=false,outcome='VERIFY';
  try{
   const projector=createProjector({
    verifyFence:async()=>store.assertExtensionNotificationLease(operationId,job.leaseToken),
    onWrite:()=>{writeAttempted=true;}
   });
   if(job.verifyOnly){
    const proof=await projector.inspect(job.intents);
    if(proof.state==='MATCH')outcome='DELIVERED';
   }else{
    const proof=await projector.apply({operationId,gateToken:job.leaseToken,intents:job.intents});
    if(proof.confirmed)outcome='DELIVERED';
   }
  }catch(error){
   if(!job.verifyOnly&&(!writeAttempted||error?.appendWriteRejected===true))outcome='RETRY';
  }
  return store.settleExtensionNotification(operationId,job.leaseToken,outcome);
 }
 async function scan({limit=20}={}){
  const due=await store.listDueExtensionNotifications({limit}),counts={};
  for(const id of due){
   let state;
   try{({state}=await run(id));}catch{state='ERROR';}
   counts[state]=(counts[state]||0)+1;
  }
  return {scanned:due.length,counts};
 }
 return Object.freeze({run,scan});
}
