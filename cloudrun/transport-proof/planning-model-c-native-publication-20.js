const actions=new Set(['PLAN','APPROVE','ACCEPT','CANCEL','TRANSFER','READJUST','EXT_APPLY','EXT_UNDO','COMPLETE','REJECT','VISIT_COMPOSITION_SEPARATELY','BOOK_COMBINED_VISIT']);
const kinds=new Set(['MODEL_C_AUDIT_TRAIL','MODEL_C_CERTIFICATION_NOTIFICATION','MODEL_C_LIFECYCLE_NOTIFICATION']);
const legacyFields=['projectionWrites','projectionPreconditions','appendIntents','projectionEnsureRows'];
export function validateNativeModelCPublication20({nativeEvents,action,nextSnapshot,nativeModelC,legacyIntents}){
 if(nativeEvents===undefined)return false;
 if(!actions.has(action)||!nativeModelC||legacyIntents!==undefined||
    legacyFields.some(field=>nextSnapshot?.[field]!==undefined)||
    !Array.isArray(nativeEvents)||!nativeEvents.length||nativeEvents.length>40||
    nativeEvents.some(event=>!kinds.has(event?.kind)||!event.payload||Array.isArray(event.payload)||
     typeof event.payload!=='object'||legacyFields.some(field=>Object.hasOwn(event.payload,field)))||
    !nativeEvents.some(event=>event.kind==='MODEL_C_AUDIT_TRAIL'))
  throw Object.assign(Error('MODEL_C_NATIVE_PUBLICATION_INVALID'),{writeOutcome:'NOT_COMMITTED'});
 return true;
}
export async function persistNativeModelCPublication20(tx,{operationId,auditId,action,nativeEvents,now}){
 if(await tx.get('nativeModelCEvent',operationId))
  throw Object.assign(Error('MODEL_C_NATIVE_PUBLICATION_CONFLICT'),{writeOutcome:'NOT_COMMITTED'});
 const buffering=action==='EXT_APPLY'||action==='EXT_UNDO';
 const scheduledAt=Date.parse(now);
 const events=buffering?nativeEvents.flatMap(event=>event.kind!=='MODEL_C_CERTIFICATION_NOTIFICATION'?[event]:
  event.payload.changes.map(change=>({...event,payload:{...event.payload,changes:[change]}}))):nativeEvents;
 const suppressedEvents=[];
 if(buffering){
  const previousEdits=new Map();
  for(const [index,event] of events.entries()){
   if(event.kind!=='MODEL_C_CERTIFICATION_NOTIFICATION')continue;
   const [change]=event.payload.changes;
   const {obligationId}=change;
   const pointer=(await tx.get('nativeModelCExtensionNotice',obligationId))?.value;
   if(pointer){
    const previous=previousEdits.get(pointer.operationId)??(await tx.get('nativeModelCEvent',pointer.operationId))?.value;
    const previousChange=previous?.events?.[pointer.index]?.payload?.changes?.[0];
    const inverse=previousChange?.obligationId===obligationId&&previousChange.before===change.after&&previousChange.after===change.before;
    if(inverse&&previous.state==='PENDING'&&previous.attempts===0&&previous.nextAttemptAt>scheduledAt&&
       !previous.suppressedEvents?.includes(pointer.index)){
     previousEdits.set(pointer.operationId,{...previous,suppressedEvents:[...(previous.suppressedEvents??[]),pointer.index]});
     suppressedEvents.push(index);
    }
   }
   tx.set('nativeModelCExtensionNotice',obligationId,{operationId,index});
  }
  for(const [priorId,prior] of previousEdits)tx.set('nativeModelCEvent',priorId,prior);
 }
 const held=events.find(event=>event.payload?.requiresManagerRelease===true);
 if(held){
  const releaseId=operationId+'_ECAS_RELEASE';
  if(await tx.get('nativeModelCEvent',releaseId))
   throw Object.assign(Error('MODEL_C_NATIVE_PUBLICATION_CONFLICT'),{writeOutcome:'NOT_COMMITTED'});
  tx.set('nativeModelCEvent',releaseId,{operationId:releaseId,auditId,action:action==='READJUST'?'READJUST':'TRANSFER',events:[held],
   state:'AWAITING_MANAGER_RELEASE',nextEvent:0,attempts:0,createdAt:now});
 }
 tx.set('nativeModelCEvent',operationId,{operationId,auditId,action,events:held?events.filter(event=>event!==held):events,suppressedEvents,state:'PENDING',
  nextEvent:0,attempts:0,nextAttemptAt:scheduledAt+(buffering||action==='APPROVE'?600_000:0),createdAt:now});
}
