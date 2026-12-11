import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';

export function companyScopeAuditReferenceHeaders20(headers) {
 const legacy=['Company_Scope_ID','Company_UID','ScopeCode','Certificate_Birthday'];
 if(headers.length!==legacy.length||!legacy.every((name,index)=>headers[index]===name))return headers;
 return [...headers,'Certification_Body_ID','Active','Lifecycle_Type','Created_At','Updated_At'];
}

const fail=code=>Object.assign(Error('COMPANY_SCOPE_AUDIT_'+code),{writeOutcome:'NOT_COMMITTED'});
const clean=value=>String(value??'').trim();
const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&
 new Date(value).toISOString().slice(0,10)===value;

export function prepareCompanyScopeAuditDestination20({
 destination,audit,auditId,companyUid,companyName,scopeCode,scopeSlot,obligationId,
 formalHours,windowFrom,windowThrough,headers
}){
 if(!['NEW','EXISTING'].includes(destination))throw fail('DESTINATION_REQUIRED');
 if(![auditId,companyUid,companyName,scopeCode,scopeSlot,obligationId].every(clean)||
    !Number.isFinite(formalHours)||formalHours<=0||!day(windowFrom)||!day(windowThrough)||windowFrom>windowThrough)
  throw fail('INPUT_INVALID');
 const existing=destination==='EXISTING';
 if(existing&&(!audit||audit.auditId!==auditId||audit.removed||audit.pendingOperationId||
     audit.snapshot?.status!=='Pending Planning'||audit.auditorId||audit.blocks?.length||audit.claimIds?.length||
     !Number.isSafeInteger(audit.revision)))throw fail('TARGET_NOT_UNPLANNED');
 if(!existing&&audit)throw fail('TARGET_ALREADY_EXISTS');
 const columns=existing?audit.snapshot.headers:headers;
 if(!Array.isArray(columns)||!columns.length)
  throw fail('SCHEMA_INVALID');
 const row=existing?[...audit.snapshot.row]:Array(columns.length).fill('');
 const at=name=>{
  const index=columns.indexOf(name);
  if(index<0||columns.lastIndexOf(name)!==index)throw fail('SCHEMA_INVALID');
  return index;
 };
 const read=name=>row[at(name)];
 const set=(name,value)=>{row[at(name)]=value;};
 if(existing&&clean(read('Company_UID'))!==companyUid)throw fail('COMPANY_MISMATCH');
 const scopes=clean(read('Scopes_List')).split(/[,;|\n]+/).map(clean).filter(Boolean);
 if(scopes.includes(scopeCode)||/^(yes|true|1|x)$/i.test(clean(read(scopeSlot))))
  throw fail('SCOPE_ALREADY_IN_AUDIT');
 const from=existing?clean(read('Planning window from')):windowFrom;
 const through=existing?clean(read('Planning window to')):windowThrough;
 if(!day(from)||!day(through)||from>through)throw fail('TARGET_WINDOW_UNVERIFIED');
 const effectiveFrom=from>windowFrom?from:windowFrom;
 const effectiveThrough=through<windowThrough?through:windowThrough;
 if(effectiveFrom>effectiveThrough)throw fail('WINDOWS_DO_NOT_OVERLAP');
 const priorHours=existing?Number(read('Total audit time in hours')):0;
 if(!Number.isFinite(priorHours)||priorHours<0)throw fail('TARGET_HOURS_INVALID');
 const total=priorHours+formalHours;
 for(const [name,value] of [
  ['Audit ID',auditId],['Company_UID',companyUid],['Company',companyName],['Status','Pending Planning'],
  ['Scopes_List',[...scopes,scopeCode].join(', ')],[scopeSlot,'Yes'],['Duration '+scopeSlot,formalHours],
  ['Planning window from',effectiveFrom],['Planning window to',effectiveThrough],
  ['Total audit time in hours',total],['Total audit time in days',total/8]
 ])set(name,value);
 return {snapshot:{...audit?.snapshot,auditId,companyUid,status:'Pending Planning',headers:columns,row,
  formalHours:total,sourceRevision:directLifecycleRowRevision20(columns,row)},windowFrom:effectiveFrom,
  windowThrough:effectiveThrough};
}
