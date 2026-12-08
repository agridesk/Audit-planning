const state=value=>String(value??'').trim().toUpperCase().replace(/ +/g,'_');
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;

export async function writeModelCExtensionInPlanningTransaction20(tx,{auditId,audit,operationId,action,changeSet}){
 if(!['EXT_APPLY','EXT_UNDO'].includes(action)||!changeSet||
  state(audit.snapshot?.status)!=='PENDING_PLANNING'||audit.auditorId||
  !Array.isArray(audit.blocks)||audit.blocks.length||!Array.isArray(audit.claimIds)||audit.claimIds.length)
  throw Error('EXT_ATOMIC_MODEL_C_ACTION_INVALID');
 const {companyUid,changes}=changeSet;
 const context=(await tx.get('modelCAuditContext',auditId))?.value;
 const headers=audit.snapshot?.headers,companyColumn=headers?.indexOf('Company_UID')??-1;
 if(companyColumn<0||headers.lastIndexOf('Company_UID')!==companyColumn||
  String(audit.snapshot.row?.[companyColumn]??'').trim()!==companyUid||
  !context||context.auditId!==auditId||context.companyUid!==companyUid||
  context.lifecycleStatus!=='PENDING_PLANNING'||context.writerFenceVerified!==true||
  context.writerFreezeEvidenceRef?.endsWith('__PILOT_ONLY')===true||
  !Array.isArray(context.obligationIds)||new Set(context.obligationIds).size!==context.obligationIds.length||!Array.isArray(changes)||!changes.length||changes.length>100)
  throw Error('EXT_ATOMIC_MODEL_C_CONTEXT_UNVERIFIED');
 const {contextRevisions}=changeSet;
 const currentObligations=new Map();
 if(contextRevisions!==undefined){
  if(Object.keys(contextRevisions).length!==context.obligationIds.length||
     context.obligationIds.some(id=>!Object.hasOwn(contextRevisions,id)))
   throw Error('EXT_ATOMIC_MODEL_C_CONTEXT_CHANGED');
  for(const id of context.obligationIds){
   const current=(await tx.get('modelCObligation',id))?.value;
   if(!current||current.obligationId!==id||current.auditId!==auditId||current.companyUid!==companyUid||
      current.pendingProjectionId||current.revision!==contextRevisions[id])
    throw Error('EXT_ATOMIC_MODEL_C_CONTEXT_CHANGED');
   currentObligations.set(id,current);
  }
 }
 const seen=new Set(),updates=[];
 for(const change of changes){
  const {obligationId,expectedRevision,before,after}=change;
  if(seen.has(obligationId)||!context.obligationIds.includes(obligationId)||
   !Number.isSafeInteger(expectedRevision)||!before||!after)
   throw Error('EXT_ATOMIC_MODEL_C_CHANGE_INVALID');
  seen.add(obligationId);
  const old=currentObligations.get(obligationId)??(await tx.get('modelCObligation',obligationId))?.value;
  if(!old||old.obligationId!==obligationId||old.auditId!==auditId||old.companyUid!==companyUid||
   old.linkState!=='ACTIVE'||old.pendingProjectionId||old.revision!==expectedRevision||
   ['baseExpiry','effectiveExpiry','windowFrom','windowTo','extensionApplied','extensionMetadata']
    .some(field=>old[field]!==before[field]))
   throw Error('EXT_ATOMIC_MODEL_C_REVISION_CONFLICT');
  if(action==='EXT_UNDO'){
   const previousOperation=old.lastPlanningOperationId
    ?(await tx.get('outbox',old.lastPlanningOperationId))?.value:null;
   const previousChange=previousOperation?.modelCExtension?.changes?.find(item=>item.obligationId===obligationId);
   const fields=['baseExpiry','effectiveExpiry','windowFrom','windowTo','extensionApplied','extensionMetadata'];
   if(previousOperation?.auditId!==auditId||previousOperation.action!=='EXT_APPLY'||!previousChange||
      fields.some(field=>previousChange.after?.[field]!==before[field]||previousChange.before?.[field]!==after[field]))
    throw Error('EXT_ATOMIC_MODEL_C_UNDO_PROVENANCE_INVALID');
  }
  if(![after.effectiveExpiry,after.windowFrom,after.windowTo].every(date)||
   after.baseExpiry!==old.baseExpiry||after.windowFrom>after.windowTo||after.extensionApplied!==(action==='EXT_APPLY')||
   old.extensionApplied===after.extensionApplied||typeof after.extensionMetadata!=='string')
   throw Error('EXT_ATOMIC_MODEL_C_CHANGE_INVALID');
  updates.push({obligationId,value:{...old,effectiveExpiry:after.effectiveExpiry,windowFrom:after.windowFrom,windowTo:after.windowTo,
   extensionApplied:after.extensionApplied,extensionMetadata:after.extensionMetadata,revision:expectedRevision+1,
   lastPlanningOperationId:operationId}});
 }
 for(const {obligationId,value} of updates)tx.set('modelCObligation',obligationId,value);
}
