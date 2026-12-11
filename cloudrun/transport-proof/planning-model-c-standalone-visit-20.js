import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {createHash} from 'node:crypto';

const text=value=>String(value??'').trim();
const hash=value=>createHash('sha256').update(value).digest('hex');
const failure=code=>Object.assign(Error('MODEL_C_STANDALONE_'+code),{writeOutcome:'NOT_COMMITTED'});

export async function materializeStandaloneModelCVisit20(tx,{companyUid,obligationId,cycleKey,companyName,scopeCode,scopeSlot,headers}){
 if(![companyUid,obligationId,cycleKey,companyName,scopeCode,scopeSlot].every(value=>typeof value==='string'&&text(value)===value&&value)||
    !/^\d{4}$/.test(cycleKey)||!Array.isArray(headers)||headers.length<8||
    headers.length>250||headers.some(key=>typeof key!=='string'))throw failure('INPUT_INVALID');
 const auditId='VIS-ECAS-'+hash(JSON.stringify([companyUid,cycleKey,obligationId])).slice(0,24).toUpperCase();
 const old=(await tx.get('modelCObligation',obligationId))?.value;
 const audit=(await tx.get('audit',auditId))?.value;
 const context=(await tx.get('modelCAuditContext',auditId))?.value;
 if(!old||old.obligationId!==obligationId||old.companyUid!==companyUid||old.cycleKey!==cycleKey||
    old.scopeCode!==scopeCode||old.triggerSource!=='ECAS')throw failure('OBLIGATION_IDENTITY_MISMATCH');
 if(audit||context){
  if(!audit||!context||audit.removed||context.auditId!==auditId||context.companyUid!==companyUid||
     context.obligationIds?.length!==1||context.obligationIds[0]!==obligationId||
     old.auditId!==auditId||old.linkState!=='ACTIVE')
   throw failure('EXISTING_LINK_CONFLICT');
  return {auditId,obligationId,replayed:true};
 }
 if(old.auditId||old.linkState==='ACTIVE'||old.obligationState!=='OPEN'||old.pendingProjectionId||
    typeof old.writerFreezeEvidenceRef!=='string'||!old.writerFreezeEvidenceRef||
    old.writerFreezeEvidenceRef.endsWith('__PILOT_ONLY')||old.writerFenceVerified!==true||
    !Number.isSafeInteger(old.revision)||old.revision<0||
    !Number.isFinite(old.formalHours)||old.formalHours<=0)
  throw failure('OBLIGATION_NOT_READY');
 const row=Array(headers.length).fill('');
 const set=(name,value)=>{
  const index=headers.indexOf(name);
  if(index<0||headers.lastIndexOf(name)!==index)throw failure('AUDIT_SCHEMA_INVALID');
  row[index]=value;
 };
 const status='Pending Planning';
 set('Audit ID',auditId);
 set('Company_UID',companyUid);
 set('Company',companyName);
 set('Status',status);
 set('Scopes_List',scopeCode);
 set(scopeSlot,'Yes');
 set('Duration '+scopeSlot,old.formalHours);
 set('Total audit time in hours',old.formalHours);
 set('Total audit time in days',old.formalHours/8);
 set('Planning window from',old.windowFrom??'');
 set('Planning window to',old.windowTo??'');
 set('Auditor_UID','');
 const operationId=hash(JSON.stringify(['MODEL_C_STANDALONE_VISIT',auditId]));
 const snapshot={auditId,status,headers,row,companyUid,obligationIds:[obligationId],formalHours:old.formalHours,
  sourceRevision:directLifecycleRowRevision20(headers,row)};
 tx.set('audit',auditId,{auditId,revision:0,snapshot,blocks:[],claimIds:[],
  auditorId:null,pendingOperationId:null,lastOperationId:operationId,removed:false});
 tx.set('modelCObligation',obligationId,{...old,auditId,linkState:'ACTIVE',
  obligationState:'LINKED_TO_VISIT',revision:old.revision+1,lastPlanningOperationId:operationId});
 tx.set('modelCAuditContext',auditId,{auditId,companyUid,lifecycleStatus:'PENDING_PLANNING',
  obligationIds:[obligationId],policyByScope:{},writerFenceVerified:true,writerFreezeEvidenceRef:old.writerFreezeEvidenceRef});
 return {auditId,obligationId,replayed:false};
}
