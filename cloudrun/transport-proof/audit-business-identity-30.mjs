import {createHash} from 'node:crypto';

const required=value=>typeof value==='string'&&value.length>0&&value===value.trim();
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function auditBusinessIdentity30({companyScopeId,occurrenceKind,occurrenceKey}={}){
 if(!required(companyScopeId)||!required(occurrenceKey)||
    !['CERTIFICATE_CYCLE','BUSINESS_OCCURRENCE'].includes(occurrenceKind))
  throw Error('AUDIT_BUSINESS_IDENTITY_INCOMPLETE');
 if(occurrenceKind==='CERTIFICATE_CYCLE'){
  const date=new Date(occurrenceKey+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(occurrenceKey)||!Number.isFinite(date.getTime())||
     date.toISOString().slice(0,10)!==occurrenceKey)throw Error('AUDIT_BUSINESS_CYCLE_DATE_REQUIRED');
 }
 return 'aob-v1-'+hash([companyScopeId,occurrenceKind,occurrenceKey]);
}

export function externalAuditOrderIdentity30({clientCode,externalOrderId}={}){
 if(!required(clientCode)||!required(externalOrderId))throw Error('AUDIT_EXTERNAL_ORDER_IDENTITY_INCOMPLETE');
 return 'aor-v1-'+hash([clientCode,externalOrderId]);
}

export async function assertAuditBusinessIdentityClaim30(tx,entry){
 const {obligationId,auditId}=entry;
 if(!required(obligationId)||!required(auditId))throw Error('AUDIT_BUSINESS_CLAIM_OWNER_REQUIRED');
 const businessIdentity=auditBusinessIdentity30(entry);
 const current=(await tx.get('auditBusinessIdentity',businessIdentity))?.value;
 if(current&&(current.businessIdentity!==businessIdentity||current.obligationId!==obligationId||
    current.auditId!==auditId))throw Error('AUDIT_BUSINESS_IDENTITY_OCCUPIED');
 return {businessIdentity,current};
}

export async function claimAuditBusinessIdentities30(tx,entries,{previewOnly=false}={}){
 const keys=new Set();
 const claims=[];
 for(const entry of entries){
  const {businessIdentity,current}=await assertAuditBusinessIdentityClaim30(tx,entry);
  if(keys.has(businessIdentity))throw Error('AUDIT_BUSINESS_IDENTITY_DUPLICATE_IN_BATCH');
  keys.add(businessIdentity);
  claims.push({businessIdentity,current,obligationId:entry.obligationId,auditId:entry.auditId});
 }
 if(!previewOnly)for(const {businessIdentity,current,obligationId,auditId} of claims){
  if(!current)tx.set('auditBusinessIdentity',businessIdentity,{businessIdentity,obligationId,auditId});
 }
 return claims.map(claim=>claim.businessIdentity);
}

export function previewAuditBusinessIdentityCoverage30(obligations){
 if(!Array.isArray(obligations))throw Error('AUDIT_BUSINESS_COVERAGE_INPUT_INVALID');
 const rows=[],groups=new Map();
 for(const entry of obligations){
  try{
   if(!required(entry?.auditId)||!required(entry?.obligationId))
    throw Error('AUDIT_BUSINESS_CLAIM_OWNER_REQUIRED');
   const occurrence=entry.occurrenceKind?entry:entry.triggerSource==='CERTIFICATE_LIFECYCLE'?
    {...entry,occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:entry.cycleKey}:entry;
   const businessIdentity=auditBusinessIdentity30(occurrence);
   const row={auditId:entry.auditId,obligationId:entry.obligationId,businessIdentity,disposition:'READY'};
   rows.push(row);
   if(!groups.has(businessIdentity))groups.set(businessIdentity,[]);
   groups.get(businessIdentity).push(row);
  }catch(error){
   rows.push({auditId:entry?.auditId??null,obligationId:entry?.obligationId??null,
    disposition:'REVIEW',code:error.message});
  }
 }
 for(const matches of groups.values())if(matches.length>1)for(const row of matches){
  row.disposition='REVIEW';
  row.code='AUDIT_BUSINESS_IDENTITY_DUPLICATE_IN_SOURCE';
 }
 return {rows,ready:rows.filter(row=>row.disposition==='READY').length,
  review:rows.filter(row=>row.disposition==='REVIEW').length};
}
