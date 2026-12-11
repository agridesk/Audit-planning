const fail=code=>Object.assign(Error('MODEL_C_NATIVE_REJECT_'+code),{writeOutcome:'NOT_COMMITTED'});
const clean=x=>String(x??'').trim();
const terminal=new Set(['COMPLETED','CANCELLED','REJECTED']);
const column=(headers,key)=>{
 const index=headers?.indexOf(key)??-1;
 if(index<0||headers.lastIndexOf(key)!==index)throw fail('REFERENCE_SCHEMA');
 return index;
};
export async function writeNativeRejectCompanyState20(tx,{action,evidence,modelCLifecycle,now,production=false}){
 if(action!=='REJECT'||!evidence||evidence.companyUid!==modelCLifecycle?.companyUid||
    !Array.isArray(evidence.companyObligations)||!Array.isArray(evidence.relations)||
    !production&&!evidence.relations.length||evidence.companyObligations.length>200)
  throw fail('STATE_EVIDENCE_INVALID');
 const {companyUid,companyObligations,relations}=evidence;
 const closed=new Set(modelCLifecycle.closed.map(row=>row.obligationId));
 const scopeCodes=new Set(modelCLifecycle.closed.map(row=>row.scopeCode));
 if(new Set(relations.map(x=>x.scopeCode)).size!==relations.length||!production&&relations.length!==scopeCodes.size||
    relations.some(relation=>!scopeCodes.has(relation.scopeCode))||!closed.size||
    new Set(companyObligations.map(x=>x.obligationId)).size!==companyObligations.length)
  throw fail('RELATIONSHIP_MEMBERSHIP_MISMATCH');
 let remaining=false;
 const found=new Set();
 for(const item of companyObligations){
  const obligation=(await tx.get('modelCObligation',item.obligationId))?.value;
  if(!obligation||obligation.companyUid!==companyUid||obligation.revision!==item.revision||obligation.pendingProjectionId)
   throw fail('OBLIGATION_VERSION_CHANGED');
  found.add(item.obligationId);
  if(!closed.has(item.obligationId)&&!terminal.has(obligation.obligationState))remaining=true;
 }
 if([...closed].some(id=>!found.has(id)))throw fail('OBLIGATION_MEMBERSHIP_CHANGED');
 const cm=(await tx.get('referenceMeta','companies'))?.value,sm=(await tx.get('referenceMeta','company_scopes'))?.value;
 if(!cm||!sm||cm.stale||sm.stale||cm.revision!==evidence.companiesRevision||sm.revision!==evidence.scopesRevision)
  throw fail('REFERENCE_VERSION_CHANGED');
 const company=(await tx.get('companyReference',companyUid))?.value;
 if(company?.key!==companyUid||clean(company.cells?.[column(cm.headers,'Company_UID')])!==companyUid)
  throw fail('COMPANY_IDENTITY_MISMATCH');
 const updates=[];
 for(const relation of relations){
  const current=(await tx.get('companyScopeReference',relation.id))?.value;
  if(current?.key!==relation.id||clean(current.cells?.[column(sm.headers,'Company_Scope_ID')])!==relation.id||
     clean(current.cells?.[column(sm.headers,'Company_UID')])!==companyUid||
     clean(current.cells?.[column(sm.headers,'ScopeCode')])!==relation.scopeCode)
   throw fail('COMPANY_SCOPE_IDENTITY_MISMATCH');
  const cells=current.cells.slice();
  cells[column(sm.headers,'Active')]='NO';
  cells[column(sm.headers,'Updated_At')]=now;
  updates.push({id:relation.id,value:{...current,cells}});
 }
 const companyCells=company.cells.slice();
 companyCells[column(cm.headers,'Active Audits')]=remaining?'Yes':'No';
 tx.set('companyReference',companyUid,{...company,cells:companyCells});
 tx.set('referenceMeta','companies',{...cm,revision:cm.revision+1,lastWriter:'MODEL_C_NATIVE_REJECT'});
 for(const update of updates)tx.set('companyScopeReference',update.id,update.value);
 if(updates.length)tx.set('referenceMeta','company_scopes',{...sm,revision:sm.revision+1,lastWriter:'MODEL_C_NATIVE_REJECT'});
}
