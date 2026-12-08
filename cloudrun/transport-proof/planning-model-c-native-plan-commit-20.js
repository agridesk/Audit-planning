const error=()=>Object.assign(Error('MODEL_C_NATIVE_PLAN_EVIDENCE_CHANGED'),{writeOutcome:'NOT_COMMITTED'});
export async function writeNativeModelCPlanContext20(tx,{auditId,audit,modelCPlan,nextSnapshot,singleSavePilotAuditId,actorId,auditorId}){
 const context=(await tx.get('modelCAuditContext',auditId))?.value;
 const headers=audit.snapshot?.headers,companyIndex=headers?.indexOf('Company_UID')??-1;
 const {companyUid,obligationRevisions,formalHours,pilotEvidenceRef,selfPlanningActorUid}=modelCPlan;
 if(selfPlanningActorUid!==undefined){
  const row=audit.snapshot?.row??[],normalized=(headers??[]).map(h=>String(h??'').trim().toLowerCase());
  const selfPlanning=String(row[normalized.indexOf('allow self planning')]??'').trim().toLowerCase();
  const assigned=String(row[normalized.indexOf('auditor_uid')]??row[normalized.indexOf('assigned_auditor_uid')]??'').trim();
  const preassigned=audit.preassignment?.auditorUid;
  if(!selfPlanningActorUid||selfPlanningActorUid!==actorId||selfPlanningActorUid!==auditorId||
     nextSnapshot.status!=='Pending Approval'||!['yes','true','1','x','ja'].includes(selfPlanning)||
     (assigned||preassigned)&&selfPlanningActorUid!==assigned&&selfPlanningActorUid!==preassigned)
   throw error();
 }
 const pilotEvidenceMatches=singleSavePilotAuditId===auditId&&audit.snapshot?.devPilot===true&&context?.devPilot===true&&
  typeof pilotEvidenceRef==='string'&&pilotEvidenceRef.endsWith('__PILOT_ONLY')&&pilotEvidenceRef===context.writerFreezeEvidenceRef;
 if(!context||context.auditId!==auditId||context.companyUid!==companyUid||context.lifecycleStatus!=='PENDING_PLANNING'||
    context.writerFenceVerified!==true||typeof context.writerFreezeEvidenceRef!=='string'||
    !context.writerFreezeEvidenceRef||(context.writerFreezeEvidenceRef.endsWith('__PILOT_ONLY')&&!pilotEvidenceMatches)||
    companyIndex<0||headers.lastIndexOf('Company_UID')!==companyIndex||
    String(audit.snapshot.row[companyIndex]??'').trim()!==companyUid||!Array.isArray(context.obligationIds)||
    !context.obligationIds.length||context.obligationIds.length>100||new Set(context.obligationIds).size!==context.obligationIds.length||
    !obligationRevisions||Object.keys(obligationRevisions).length!==context.obligationIds.length||
    !Number.isFinite(formalHours)||formalHours<=0||!['Approved','Pending Approval'].includes(nextSnapshot.status))
  throw error();
 let sum=0;
 for(const id of context.obligationIds){
  const obligation=(await tx.get('modelCObligation',id))?.value;
  if(!Object.hasOwn(obligationRevisions,id)||!obligation||obligation.auditId!==auditId||obligation.companyUid!==companyUid||
     obligation.obligationId!==id||obligation.linkState!=='ACTIVE'||obligation.pendingProjectionId||
     obligation.revision!==obligationRevisions[id]||!Number.isFinite(obligation.formalHours)||obligation.formalHours<=0)
   throw error();
  sum+=obligation.formalHours;
 }
 if(Math.round(sum*100)!==Math.round(formalHours*100))throw error();
 tx.set('modelCAuditContext',auditId,{...context,lifecycleStatus:nextSnapshot.status.toUpperCase().replace(/ +/g,'_')});
}
