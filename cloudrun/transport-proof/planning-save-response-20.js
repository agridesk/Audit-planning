export function classifyPlanningSaveResponse20(httpOk,envelope){
 const result=envelope&&envelope.result&&typeof envelope.result==='object'?envelope.result:null;
 const error=String(result?.error||result?.message||envelope?.detail||envelope?.error||'').trim();
 if(error.includes('PLANNING_ATOMIC_SOURCE_REVISION_CONFLICT')||
    error.includes('PLANNING_SOURCE_REVISION_CONFLICT'))
  return {state:'REVISION_CONFLICT',message:'Planning changed while this editor was open. Reloading current planning…',reload:true,closeEditor:false};
 if(/(?:OUTCOME_UNCERTAIN|RECOVERY_REQUIRED|PROJECTION_PENDING|COMMIT_IN_PROGRESS)$/.test(error))
  return {state:'OUTCOME_UNCONFIRMED',message:'Save status requires verification. Do not retry. ('+error+')',closeEditor:false};
 if(result&&(result.commitStatus==='IN_PROGRESS'||result.commitStatus==='UNKNOWN'||result.outcomeUnconfirmed===true))
  return {state:'OUTCOME_UNCONFIRMED',message:'Save outcome is not confirmed. Do not retry until the operation status is checked.',closeEditor:false};
 if(result?.commitStatus==='COMMITTED'&&(!httpOk||envelope?.ok!==true||result.success!==true))
  return {state:'OUTCOME_UNCONFIRMED',message:'The server reports a committed operation, but its Save receipt is incomplete. Do not retry.',closeEditor:false};
 const projection=String(result?.projectionStatus||result?.projection||result?.status||'').toUpperCase();
 if(httpOk&&envelope?.ok===true&&result?.success===true){
  // The composition service returns this minimal receipt only for a PROJECTED replay.
  const compositionReplayProjected=result.idempotent===true&&!!result.sourceAuditId&&
   !!result.operationId&&!result.commitStatus&&!projection;
  const fireStoreProjected=(result.authority==='FIRESTORE'&&projection==='PROJECTED'&&!result.commitStatus)||
   compositionReplayProjected;
  const committed=result.commitStatus==='COMMITTED'||fireStoreProjected;
  if(committed&&(projection==='PROJECTED'||compositionReplayProjected))
   return {state:'PROJECTED',result,fullSuccess:true,closeEditor:true,
    commitStatus:'COMMITTED',projectionStatus:'PROJECTED'};
  if(committed&&projection==='PROJECTION_PENDING')
   return {state:'PROJECTION_PENDING',result,fullSuccess:false,closeEditor:true,
    commitStatus:'COMMITTED',projectionStatus:'PROJECTION_PENDING',
    message:'Committed to Firestore; Google Sheets projection is pending. Do not retry.'};
  if(committed&&projection==='RECOVERY_REQUIRED')
   return {state:'RECOVERY_REQUIRED',result,fullSuccess:false,closeEditor:true,
    commitStatus:'COMMITTED',projectionStatus:'RECOVERY_REQUIRED',
    message:'Committed to Firestore; projection recovery is required. Do not retry.'};
  return {state:'OUTCOME_UNCONFIRMED',message:'The Save response does not confirm the commit and projection status. Do not retry until the operation status is checked.',closeEditor:false};
 }
 return {state:'ERROR',message:'Planning Save failed: '+(error||'the server did not confirm a committed operation.'),closeEditor:false};
}

export function handlePlanningSaveResponse20(httpOk,payload,wrapped,ui){
 const envelope=wrapped?payload:{ok:httpOk,result:payload};
 const receipt=classifyPlanningSaveResponse20(httpOk,envelope);
 if(receipt.state==='REVISION_CONFLICT'){
  ui.setStatus(receipt.message,'warn');
  ui.reload();
  return receipt;
 }
 if(receipt.state==='ERROR')throw new Error(receipt.message);
 if(receipt.state==='OUTCOME_UNCONFIRMED'){
  ui.lockRetry();
  ui.setSaveState(true,'Save status pending');
  ui.setStatus(receipt.message,'warn');
  return receipt;
 }
 const projected=receipt.state==='PROJECTED';
 const buttonText=projected?'Saved':
  receipt.state==='PROJECTION_PENDING'?'Committed · projection pending':'Committed · recovery required';
 ui.markCommitted();
 ui.setSaveState(true,buttonText);
 ui.setStatus(projected?ui.projectedMessage(receipt.result):receipt.message,projected?'ok':'warn');
 ui.notifyParent(receipt);
 if(receipt.closeEditor)ui.closeEditor();
 return receipt;
}
