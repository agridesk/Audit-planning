import {auditBusinessIdentity30,claimAuditBusinessIdentities30} from './audit-business-identity-30.mjs';

const clean=value=>String(value??'').trim();
const unique=values=>new Set(values).size===values.length;
const lifecycleError=code=>Object.assign(Error('PLANNING_MULTI_MODEL_C_'+code),{writeOutcome:'NOT_COMMITTED'});
const isoDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value+'T00:00:00Z').toJSON()?.slice(0,10)===value;

export function modelCLifecycleEvidence20({companyUid,obligationHeaders,closedRows,newRows=[],linkHeaders,newLinks=[]}){
 const column=(headers,key)=>{
  const index=headers.indexOf(key);
  if(index<0||headers.lastIndexOf(key)!==index)throw lifecycleError('SCHEMA');
  return index;
 };
 const get=(row,headers,key)=>clean(row[column(headers,key)]);
 const value=(row,key)=>get(row,obligationHeaders,key);
 const closed=closedRows.map(row=>({obligationId:value(row,'Obligation_ID'),
  companyUid:value(row,'Company_UID'),scopeCode:value(row,'ScopeCode'),closedAt:value(row,'Closed_At')}));
 const created=newRows.map(row=>{
  const hours=value(row,'Formal_Hours');
  return {obligationId:value(row,'Obligation_ID'),auditId:value(row,'Source_Audit_ID'),
   companyUid:value(row,'Company_UID'),scopeCode:value(row,'ScopeCode'),cycleKey:value(row,'Cycle_Key'),
   triggerSource:value(row,'Trigger_Source'),obligationState:value(row,'Obligation_State'),
   baseExpiry:value(row,'Base_Expiry_Date'),effectiveExpiry:value(row,'Effective_Expiry_Date'),
   windowFrom:value(row,'Planning_Window_From'),windowTo:value(row,'Planning_Window_To'),
   formalHours:hours===''?null:Number(hours.replace(',','.'))};
 });
 const links=newLinks.map(row=>({auditId:get(row,linkHeaders,'Audit_ID'),
  obligationId:get(row,linkHeaders,'Obligation_ID'),linkState:get(row,linkHeaders,'Link_State')}));
 return {companyUid,closed,created,links};
}

export async function verifyReusedModelCSuccessors30(tx,companyUid,reused){
 if(!Array.isArray(reused)||reused.length>20||!unique(reused.map(row=>row.obligationId)))
  throw lifecycleError('REUSED_SUCCESSOR_INVALID');
 for(const item of reused){
  const {auditId,obligationId,revision,scopeCode,companyScopeId,cycleKey}=item;
  const identity=auditBusinessIdentity30({companyScopeId,occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:cycleKey});
  const [audit,context,obligation,claim]=await Promise.all(
   [['audit',auditId],['modelCAuditContext',auditId],['modelCObligation',obligationId],['auditBusinessIdentity',identity]]
    .map(async ([kind,id])=>(await tx.get(kind,id))?.value));
  if(!audit?.snapshot?.importOrder||audit.removed||audit.pendingOperationId||
     context?.companyUid!==companyUid||!context.obligationIds?.includes(obligationId)||
     obligation?.auditId!==auditId||obligation.companyUid!==companyUid||obligation.scopeCode!==scopeCode||
     obligation.revision!==revision||obligation.businessIdentity!==identity||obligation.linkState!=='ACTIVE'||
     !['OPEN','LINKED_TO_VISIT'].includes(obligation.obligationState)||obligation.pendingProjectionId||
     claim?.businessIdentity!==identity||claim.auditId!==auditId||claim.obligationId!==obligationId)
   throw lifecycleError('REUSED_SUCCESSOR_CHANGED');
 }
}

export async function writeModelCLifecycle20(tx,{action,entities,operationId,evidence}){
 const parent=entities[0],auditId=parent?.auditId;
 const {companyUid,closed,created,links,reused=[]}=evidence??{};
 if(!['COMPLETE','REJECT'].includes(action)||!parent?.remove||!companyUid||
    !Array.isArray(closed)||!closed.length||!Array.isArray(created)||!Array.isArray(links)||
    closed.length+created.length>100||created.length!==links.length||
    !unique([...closed,...created].map(row=>row.obligationId))||
    !unique(links.map(row=>row.obligationId)))throw lifecycleError('INPUT_INVALID');
 const priorAudit=(await tx.get('audit',auditId))?.value;
 const headers=priorAudit?.snapshot?.headers;
 const companyColumn=headers?.indexOf('Company_UID')??-1;
 const context=(await tx.get('modelCAuditContext',auditId))?.value;
 if(companyColumn<0||headers.lastIndexOf('Company_UID')!==companyColumn||
    clean(priorAudit.snapshot.row?.[companyColumn])!==companyUid||
    !context||context.auditId!==auditId||context.companyUid!==companyUid||
    context.writerFenceVerified!==true||!context.writerFreezeEvidenceRef||
    context.writerFreezeEvidenceRef.endsWith('__PILOT_ONLY')||
    !Array.isArray(context.obligationIds)||!unique(context.obligationIds)||context.obligationIds.length!==closed.length||
    !context.obligationIds.every(id=>closed.some(row=>row.obligationId===id)))
  throw lifecycleError('CONTEXT_UNVERIFIED');
 if(reused.length&&action!=='COMPLETE')throw lifecycleError('REUSED_SUCCESSOR_INVALID');
 await verifyReusedModelCSuccessors30(tx,companyUid,reused);
 const status=action==='COMPLETE'?'COMPLETED':'REJECTED';
 for(const item of closed){
  const existing=(await tx.get('modelCObligation',item.obligationId))?.value;
  if(!existing||existing.auditId!==auditId||existing.companyUid!==companyUid||
     item.companyUid!==companyUid||existing.scopeCode!==item.scopeCode||existing.linkState!=='ACTIVE'||
     !['OPEN','LINKED_TO_VISIT'].includes(existing.obligationState)||existing.pendingProjectionId||
     !Number.isSafeInteger(existing.revision)||!Number.isFinite(Date.parse(item.closedAt)))
   throw lifecycleError('ACTIVE_LINK_CONFLICT');
  tx.set('modelCObligation',item.obligationId,{...existing,linkState:'INACTIVE',obligationState:status,
   closedAt:item.closedAt,revision:existing.revision+1,lastPlanningOperationId:operationId});
 }
 tx.set('modelCAuditContext',auditId,{...context,lifecycleStatus:status,obligationIds:[]});
 const successors=entities.slice(1);
 if((action==='REJECT'&&successors.length)||created.some(row=>!successors.some(entity=>entity.auditId===row.auditId)))
  throw lifecycleError('SUCCESSOR_INVALID');
 await writeModelCSuccessors20(tx,{companyUid,successors,created,links,context,operationId});
}

export async function writeModelCSuccessors20(tx,{companyUid,successors,created,links,context,operationId}){
 const identities=tx.businessIdentityEnabled&&created.length?await claimAuditBusinessIdentities30(tx,created.map(row=>({
  ...row,occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:row.cycleKey
 }))):[];
 const identityByObligation=new Map(created.map((row,index)=>[row.obligationId,identities[index]]));
 for(const successor of successors){
  const obligations=created.filter(row=>row.auditId===successor.auditId);
  if(!obligations.length||(await tx.get('modelCAuditContext',successor.auditId)))
   throw lifecycleError('SUCCESSOR_CONTEXT_CONFLICT');
  for(const row of obligations){
   if(row.companyUid!==companyUid||!row.scopeCode||!row.cycleKey||row.obligationState!=='OPEN'||
      row.triggerSource!=='CERTIFICATE_LIFECYCLE'||!Number.isFinite(row.formalHours)||row.formalHours<0||
      ![row.baseExpiry,row.effectiveExpiry,row.windowFrom,row.windowTo].every(isoDate)||
      row.windowFrom>row.windowTo||!links.some(link=>link.auditId===row.auditId&&link.obligationId===row.obligationId&&link.linkState==='ACTIVE')||
      await tx.get('modelCObligation',row.obligationId))
    throw lifecycleError('SUCCESSOR_OBLIGATION_CONFLICT');
   const businessIdentity=identityByObligation.get(row.obligationId);
   tx.set('modelCObligation',row.obligationId,{...row,...(businessIdentity?{businessIdentity}:{}),linkState:'ACTIVE',revision:0,extensionApplied:false,
    extensionMetadata:'',lastPlanningOperationId:operationId});
  }
  tx.set('modelCAuditContext',successor.auditId,{auditId:successor.auditId,companyUid,lifecycleStatus:'PENDING_PLANNING',
   obligationIds:obligations.map(row=>row.obligationId),policyByScope:context.policyByScope??{},
   writerFenceVerified:true,writerFreezeEvidenceRef:context.writerFreezeEvidenceRef});
 }
}
