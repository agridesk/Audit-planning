import {createHash} from 'node:crypto';
import {auditBusinessIdentity30,claimAuditBusinessIdentities30} from './audit-business-identity-30.mjs';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {prepareCompanyScopeAuditDestination20} from './company-scope-audit-destination-20.js';
import {companyScopeEffectiveDay20,resolveCompanyScopeHours20} from './company-scope-hours-resolver-20.js';
import {isValidRotationRealizedAudit20,rotationRealizedAuditDocumentId20} from './rotation-realized-audit-firestore-20.mjs';

const clean=value=>String(value??'').trim();
const yes=value=>/^(yes|true|1|x)$/i.test(clean(value));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const importTables=['companies','auditors','config_scopes','company_scopes','scope_versions','company_scope_hours','certification_bodies'];

function exactlyOne(rows,predicate,code){
 const found=rows.filter(predicate);
 if(found.length!==1)throw Error(code);
 return found[0];
}

export async function planSheetAuditImport20({store,planning,preview,actorUid,headers,verifiedOccurrences=new Map()}){
 if(!preview.ready||preview.digest!==digest(preview.rows))throw Error('IMPORT_PREVIEW_NOT_READY');
 const input=preview.rows.filter(row=>['Audit orders','Realized audits'].includes(row.tab));
 if(!input.length||input.length>20)throw Error('IMPORT_AUDIT_BATCH_REQUIRES_1_TO_20_ROWS');
 const tables=await Promise.all(importTables.map(async name=>{
  const table=await store.readTable(name);
  if(!table?.meta?.updateTime||table.meta.stale)throw Error('IMPORT_REFERENCE_UNAVAILABLE_'+name);
  return [name,table];
 }));
 const refs=Object.fromEntries(tables.map(([name,table])=>[name,table.rows.map(row=>({
  ...Object.fromEntries(table.headers.map((header,i)=>[header,row.cells[i]??''])),key:row.key
 }))]));
 const manager=exactlyOne(refs.auditors,row=>row.key===actorUid&&yes(row.Active)&&clean(row.Role).toLowerCase()==='manager',
  'IMPORT_ACTIVE_MANAGER_REQUIRED');
 const pending=input.some(row=>row.tab==='Audit orders');
 if(pending&&!headers){
  const first=await planning.listAudits({pageSize:20});
  headers=first.audits?.find(audit=>Array.isArray(audit.snapshot?.headers))?.snapshot.headers;
  if(!headers)throw Error('IMPORT_CANONICAL_PLANNING_SCHEMA_UNAVAILABLE');
 }
 const orders=[],history=[],issues=[],seenOrders=new Set(),seenHistory=new Set();
 for(const item of input){
  const data=item.data;
  try{
   const company=exactlyOne(refs.companies,row=>row.key===data.Company_UID,'IMPORT_COMPANY_NOT_FOUND');
   const scopeRows=data.Scope_Codes.map(code=>exactlyOne(refs.config_scopes,row=>
    clean(row.ScopeCode).toUpperCase()===code&&/^SCOPE_(0[1-9]|1\d|20)$/.test(row.SlotKey),'IMPORT_SCOPE_NOT_FOUND'));
   if(item.tab==='Realized audits'){
    if(seenHistory.has(data.Audit_UID))throw Error('IMPORT_HISTORY_DUPLICATE_IN_BATCH');
    seenHistory.add(data.Audit_UID);
    exactlyOne(refs.auditors,row=>row.key===data.Auditor_UID,'IMPORT_AUDITOR_NOT_FOUND');
    const record={auditId:data.Audit_UID,companyUid:company.key,company:clean(company.Company),auditorUid:data.Auditor_UID,
     status:'Completed',completedAt:data.Completed_On,year:Number(data.Completed_On.slice(0,4)),
     scopeSlots:scopeRows.map(scope=>scope.SlotKey).sort()};
    if(!isValidRotationRealizedAudit20(record))throw Error('IMPORT_HISTORY_RECORD_INVALID');
    history.push({row:item.row,record,details:{executedOn:data.Executed_On,...(
     data.Hours_Dedicated===undefined?{}:{hoursDedicated:data.Hours_Dedicated})}});
    continue;
   }
   if(data.Location_Code){
    const locations=JSON.parse(company.Locations_JSON||'[]');
    exactlyOne(locations,location=>location.code===data.Location_Code,'IMPORT_LOCATION_NOT_FOUND');
   }
   if(!Array.isArray(item.key)||item.key.length!==2||item.key.some(value=>typeof value!=='string'||!clean(value)))
    throw Error('IMPORT_ORDER_IDENTITY_REQUIRED');
   const auditId='VIS-IMP-'+digest(item.key).slice(0,32);
   if(seenOrders.has(auditId))throw Error('IMPORT_ORDER_DUPLICATE_IN_BATCH');
   seenOrders.add(auditId);
   const requestDigest=digest({...data,Client_Code:item.key[0]});
   const obligations=[];
   let snapshot;
   for(const scope of scopeRows){
    const scopeCode=scope.ScopeCode;
    if(!yes(scope.Active)||yes(scope.Archived))throw Error('IMPORT_SCOPE_INACTIVE');
    const relation=exactlyOne(refs.company_scopes,row=>row.Company_UID===company.key&&row.ScopeCode===scopeCode,
     'IMPORT_COMPANY_SCOPE_REQUIRED');
    const bodyId=scope.Certification_Body_ID;
    exactlyOne(refs.certification_bodies,row=>row.key===bodyId&&yes(row.Active),'IMPORT_CERTIFICATION_BODY_INACTIVE');
    if(relation.Certification_Body_ID&&relation.Certification_Body_ID!==bodyId)throw Error('IMPORT_COMPANY_SCOPE_BODY_CONFLICT');
    const windowFrom=data.Planning_From,windowTo=data.Planning_Through;
    const day=value=>companyScopeEffectiveDay20(value,windowFrom);
    const terms=resolveCompanyScopeHours20({companyId:company.key,scopeCode,effectiveDate:windowFrom,companyScopes:[relation],
     overrides:refs.company_scope_hours.filter(row=>row.Company_UID===company.key&&row.ScopeCode===scopeCode)
      .map(row=>({...row,EffectiveFrom:day(row.EffectiveFrom),EffectiveTo:day(row.EffectiveTo)})),
     scopeVersions:refs.scope_versions.filter(row=>row.ScopeCode===scopeCode)
      .map(row=>({...row,Effective_From:day(row.Effective_From),Effective_To:day(row.Effective_To)}))});
    const obligationId='OB-IMP-'+digest([auditId,scopeCode]).slice(0,32);
    ({snapshot}=prepareCompanyScopeAuditDestination20({destination:snapshot?'EXISTING':'NEW',
     audit:snapshot?{auditId,snapshot,revision:0}:null,auditId,companyUid:company.key,companyName:clean(company.Company),
     headers,scopeCode,scopeSlot:scope.SlotKey,formalHours:terms.formalHours,obligationId,windowFrom,windowThrough:windowTo}));
    const occurrence=verifiedOccurrences.get(JSON.stringify([...item.key,scopeCode]));
    if(occurrence&&occurrence.companyScopeId!==relation.key)throw Error('IMPORT_OCCURRENCE_COMPANY_SCOPE_CONFLICT');
    obligations.push({...(occurrence?{occurrenceKind:occurrence.occurrenceKind,occurrenceKey:occurrence.occurrenceKey}:{}),obligationId,auditId,companyUid:company.key,scopeCode,companyScopeId:relation.key,
     certificationBodyId:bodyId,scopeVersionId:terms.scopeVersionId,formalHours:terms.formalHours,formalHoursSource:terms.source,
     ...(terms.overrideId?{hoursOverrideId:terms.overrideId}:{}),
     cycleKey:windowTo.slice(0,4),windowFrom,windowTo,baseExpiry:'',effectiveExpiry:'',
     expirySource:yes(scope.Recurring)?'CERTIFICATE_PENDING':'',triggerSource:'COMPANY_SCOPE'});
   }
   if(data.Location_Code){
    const locationIndex=headers.indexOf('Location');
    if(locationIndex<0)throw Error('IMPORT_PLANNING_LOCATION_COLUMN_MISSING');
    snapshot.row[locationIndex]=data.Location_Code;
   }
   snapshot.sourceRevision=directLifecycleRowRevision20(headers,snapshot.row);
   const importOrder={clientCode:item.key[0],externalOrderId:item.key[1],requestDigest};
   orders.push({row:item.row,auditId,snapshot:{...snapshot,importOrder},obligations});
  }catch(error){issues.push({tab:item.tab,row:item.row,code:error.message});}
 }
 const orderIds=new Set(orders.map(order=>order.auditId));
 for(const entry of history)if(orderIds.has(entry.record.auditId))
  issues.push({tab:'Realized audits',row:entry.row,code:'IMPORT_HISTORY_AUDIT_IS_ACTIVE'});
 const referenceVersions=tables.map(([table,{meta}])=>({table,updateTime:meta.updateTime}));
 const plan={actorUid:manager.key,referenceVersions,orders,history,issues,sourceDigest:preview.digest};
 return {...plan,digest:digest(plan)};
}

export async function writeSheetAuditImport20(tx,plan,expectedDigest,{previewOnly=false}={}){
 const {digest:planDigest,...payload}=plan;
 if(expectedDigest!==planDigest||digest(payload)!==expectedDigest||plan.issues.length||!plan.orders.length&&!plan.history.length)
  throw Error('IMPORT_AUDIT_PLAN_NOT_APPROVED');
 const orderIds=plan.orders.map(entry=>entry.auditId);
 const historyIds=plan.history.map(entry=>entry.record.auditId);
 if(new Set([...orderIds,...historyIds]).size!==orderIds.length+historyIds.length)
  throw Error('IMPORT_AUDIT_DUPLICATE_IN_BATCH');
 for(const {table,updateTime} of plan.referenceVersions){
  const meta=await tx.get('referenceMeta',table);
  if(meta?.updateTime!==updateTime||meta?.value.stale)throw Error('IMPORT_REFERENCE_CHANGED_'+table);
 }
 const obligationsToClaim=plan.orders.flatMap(order=>order.obligations??[]);
 if(tx.businessIdentityEnabled&&obligationsToClaim.length)
  await claimAuditBusinessIdentities30(tx,obligationsToClaim,{previewOnly});
 const result={created:[],unchanged:[]},now=new Date().toISOString();
 for(const entry of plan.orders){
  const {auditId,snapshot,obligations}=entry;
  const outboxId=digest(['AUDIT_ORDER_IMPORT',auditId]);
  const [audit,context,log]=await Promise.all([tx.get('audit',auditId),tx.get('modelCAuditContext',auditId),tx.get('outbox',outboxId)]);
  if(audit){
   if(log?.value.action!=='AUDIT_ORDER_IMPORT'||log.value.requestDigest!==snapshot.importOrder.requestDigest)
    throw Error('IMPORT_ORDER_CHANGED_'+entry.row);
   result.unchanged.push(auditId);
   continue;
  }
  if(context)throw Error('IMPORT_ORDER_CONTEXT_CONFLICT_'+entry.row);
  const marker='NATIVE_FIRESTORE_IMPORT:'+expectedDigest;
  const obligationIds=obligations.map(item=>item.obligationId);
  if(log)throw Error('IMPORT_ORDER_LOG_CONFLICT_'+entry.row);
  for(const item of obligations){
   if(await tx.get('modelCObligation',item.obligationId))throw Error('IMPORT_ORDER_OBLIGATION_CONFLICT_'+entry.row);
   if(!previewOnly)tx.set('modelCObligation',item.obligationId,{...item,...(tx.businessIdentityEnabled?{businessIdentity:auditBusinessIdentity30(item)}:{}),revision:0,linkState:'ACTIVE',
    obligationState:'LINKED_TO_VISIT',writerFenceVerified:true,writerFreezeEvidenceRef:marker});
  }
  if(!previewOnly){
   tx.set('audit',auditId,{auditId,revision:0,snapshot:{...snapshot,obligationIds},removed:false,blocks:[],claimIds:[],
    auditorId:null,pendingOperationId:null,lastOperationId:outboxId,updatedAt:now});
   tx.set('modelCAuditContext',auditId,{auditId,companyUid:snapshot.companyUid,lifecycleStatus:'PENDING_PLANNING',
    obligationIds,writerFenceVerified:true,writerFreezeEvidenceRef:marker});
   tx.set('outbox',outboxId,{operationId:outboxId,auditId,actorId:plan.actorUid,action:'AUDIT_ORDER_IMPORT',
    state:'PROJECTED',publication:'FIRESTORE_ONLY',requestDigest:snapshot.importOrder.requestDigest,createdAt:now});
  }
  result.created.push(auditId);
 }
 for(const entry of plan.history){
  const {record,details}=entry;
  const {auditId}=record,id=rotationRealizedAuditDocumentId20(auditId);
  const [audit,live,baseline]=await Promise.all([tx.get('audit',auditId),tx.get('rotation',id),tx.get('rotationImported',id)]);
  const prior=live?.value??baseline?.value;
  if(audit&&!audit.value.removed)throw Error('IMPORT_HISTORY_AUDIT_IS_ACTIVE_'+entry.row);
  if(prior){
   const same=prior.companyUid===record.companyUid&&prior.auditorUid===record.auditorUid&&
    prior.completedAt===record.completedAt&&prior.scopeSlots?.slice().sort().join()===record.scopeSlots.join();
   if(!same||prior.sheetImport&&(prior.sheetImport.executedOn!==details.executedOn||
    prior.sheetImport.hoursDedicated!==details.hoursDedicated))throw Error('IMPORT_HISTORY_CONFLICT_'+entry.row);
   if(prior.sheetImport){result.unchanged.push(auditId);continue;}
   if(live||audit)throw Error('IMPORT_HISTORY_NATIVE_RECORD_'+entry.row);
  }
  if(!previewOnly)tx.set('rotation',id,{...(prior??record),sheetImport:{...details,actorUid:plan.actorUid,at:now}});
  result.created.push(auditId);
 }
 return {...result,replayed:result.created.length===0};
}
