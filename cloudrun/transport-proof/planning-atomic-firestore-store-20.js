import {writePlanningSwap20,verifiedNativeEcasApprovalReceipt20} from './planning-native-swap-20.js';
import {prepareReadyAdjustment20,resolveReadyAdjustment20} from './planning-ready-adjustment-20.js';
import {prepareNativeReadjustTime20,readjustLocation20,readjustOnsite20} from './planning-native-readjust-20.js';
import {writeNativeModelCCancel20} from './planning-model-c-native-cancel-20.js';
import {writeNativeModelCApproval20} from './planning-model-c-native-approve-20.js';
import {writeNativeModelCPlanContext20} from './planning-model-c-native-plan-commit-20.js';
import {writeNativeRejectCompanyState20} from './planning-model-c-native-reject-state-20.js';
import {persistNativeModelCPublication20,validateNativeModelCPublication20} from './planning-model-c-native-publication-20.js';
import {materializeStandaloneModelCVisit20} from './planning-model-c-standalone-visit-20.js';
import {writeSheetAuditImport20} from './sheet-import-audits-20.mjs';
import {companyScopeAuditReferenceHeaders20,prepareCompanyScopeAuditDestination20} from './company-scope-audit-destination-20.js';
import {writeModelCExtensionInPlanningTransaction20} from './planning-model-c-extension-commit-20.js';
import {writeModelCComposition20} from './planning-model-c-composition-commit-20.js';
import {writeModelCLifecycle20,writeModelCSuccessors20,verifyReusedModelCSuccessors30} from './planning-model-c-lifecycle-commit-20.js';
/** DEV-only multi-document Firestore planning authority.
 * Commit boundary: canonical audit snapshot + all 15-minute occupancy claims
 * + immutable projection outbox are written in ONE Firestore transaction.
 * Do not enable until existing canonical rows and claims are backfilled.
 * External availability/lifecycle writers MUST be fenced at the same authority.
 */
import {randomUUID,createHash} from 'node:crypto';
import {isValidRotationRealizedAudit20,rotationRealizedAuditDocumentId20} from './rotation-realized-audit-firestore-20.mjs';
import {companyFirstCertificationDate20} from './company-management-readmodel-20.js';
const clone=x=>structuredClone(x);
function snapshotWithClientAttribution(next,previous){
 const snapshot=clone(next);
 if(!previous)return snapshot;
 for(const field of ['clientAttribution','importOrder']){
  if(Object.hasOwn(previous,field))snapshot[field]=clone(previous[field]);
  else delete snapshot[field];
 }
 return snapshot;
}
const str=x=>String(x??'').trim();
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!/[\\/]/.test(x)&&x!=='.'&&x!=='..';
export const isPlanningDocumentId20=validId;
const hex=x=>createHash('sha256').update(x).digest('hex');
const outcomeError=(code,writeOutcome)=>Object.assign(Error(code),{writeOutcome});
const stableRotationAudit=value=>JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(key=>[key,key==='scopeSlots'?[...value[key]].sort():value[key]])));
// Only paths recorded in the document codec identify wrappers; ordinary maps remain data.
function encode(v,paths=[],path=[],inArray=false){
 if(v===null)return {nullValue:null};
 if(typeof v==='string')return {stringValue:v};
 if(typeof v==='boolean')return {booleanValue:v};
 if(typeof v==='number'&&Number.isSafeInteger(v))return {integerValue:String(v)};
 if(typeof v==='number'&&Number.isFinite(v))return {doubleValue:v};
 if(Array.isArray(v)){
  if(inArray){
   paths.push(JSON.stringify(path));
   return {mapValue:{fields:{values:encode(v,paths,path,false)}}};
  }
  return {arrayValue:{values:v.map((x,i)=>encode(x,paths,[...path,i],true))}};
 }
 if(v&&typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>[k,encode(x,paths,[...path,k],false)]))}};
 throw Error('PLANNING_FIRESTORE_INVALID_VALUE');
}
function decode(v,paths=null,path=[],inArray=false){
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
 if(paths&&Object.keys(v).length!==1)throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
 const key=JSON.stringify(path);
 if(paths?.has(key)){
  const fields=v.mapValue?.fields;
  if(!inArray||Object.keys(v).length!==1||!fields||Object.keys(fields).length!==1||!fields.values?.arrayValue)throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
  paths.delete(key);
  return decode(fields.values,paths,path,false);
 }
 if('nullValue'in v)return null;
 if('stringValue'in v)return v.stringValue;
 if('booleanValue'in v)return v.booleanValue;
 if('integerValue'in v)return Number(v.integerValue);
 if('doubleValue'in v)return Number(v.doubleValue);
 if('arrayValue'in v){
  if(!v.arrayValue||typeof v.arrayValue!=='object'||inArray&&paths)throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
  const values=v.arrayValue.values??[];
  if(!Array.isArray(values))throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
  return values.map((x,i)=>decode(x,paths,[...path,i],true));
 }
 if('mapValue'in v){
  const fields=v.mapValue?.fields??{};
  if(!v.mapValue||typeof fields!=='object'||Array.isArray(fields))throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
  return Object.fromEntries(Object.entries(fields).map(([k,x])=>[k,decode(x,paths,[...path,k],false)]));
 }
 throw Error('PLANNING_FIRESTORE_DECODE_INVALID');
}
const decodeDoc=raw=>{
 if(!raw)return null;
 if(!raw.fields?.payload||!raw.updateTime)throw Error('PLANNING_FIRESTORE_CORRUPT');
 let paths=null;
 if(raw.fields.planningCodec!==undefined){
  const codec=decode(raw.fields.planningCodec);
  if(!codec||typeof codec!=='object'||Array.isArray(codec)||Object.keys(codec).length!==2||codec.version!==1||!Array.isArray(codec.nestedArrayPaths)||!codec.nestedArrayPaths.length)throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
  paths=new Set();
  for(const entry of codec.nestedArrayPaths){
   let path;
   try{path=JSON.parse(entry);}catch{throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');}
   if(typeof entry!=='string'||!Array.isArray(path)||!path.length||path.some(x=>typeof x!=='string'&&(!Number.isSafeInteger(x)||x<0))||JSON.stringify(path)!==entry||paths.has(entry))throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
   paths.add(entry);
  }
 }
 const value=decode(raw.fields.payload,paths);
 if(paths?.size)throw Error('PLANNING_FIRESTORE_CODEC_CORRUPT');
 return {value,updateTime:raw.updateTime,createTime:raw.createTime};
};
const time=x=>{if(!/^\d\d:\d\d$/.test(str(x)))throw Error('PLANNING_TIME_INVALID');const [h,m]=x.split(':').map(Number);const n=h*60+m;if(h>23||m>59||n%15)throw Error('PLANNING_TIME_INVALID');return n;};
function claimsFor(blocks,auditorId,{includePast=false}={}){
 if(!Array.isArray(blocks)||blocks.length>50)throw Error('PLANNING_CLAIMS_INVALID');
 if(blocks.length&&!validId(auditorId))throw Error('PLANNING_AUDITOR_REQUIRED');
 const result=new Map();
 for(const block of blocks){
  const date=str(block?.date);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw Error('PLANNING_DATE_INVALID');
  const start=time(block.start),end=time(block.end);if(end<=start)throw Error('PLANNING_INTERVAL_INVALID');
  // Past appointments remain in the canonical snapshot, not the live capacity index.
  // This also prevents historical cross-company overlaps from blocking DEV backfill.
  if(!includePast&&date<new Date().toISOString().slice(0,10))continue;
  for(let minute=start;minute<end;minute+=15){
   const key=hex(auditorId+'|'+date+'|'+minute);
   if(result.has(key))throw Error('PLANNING_SELF_OVERLAP');
   result.set(key,{claimId:key,auditorId,date,minute});
   if(result.size>300)throw Error('PLANNING_TOO_MANY_CLAIMS');
  }
 }
 return [...result.values()].sort((a,b)=>a.claimId.localeCompare(b.claimId));
}
export function createPlanningAtomicFirestoreStore({projectId,getToken,fetchImpl=fetch,databaseId='(default)',prefix='ams_planning_20_dev',singleSavePilotAuditId='',productionRealizedHours=false,productionManagerLifecycle=false,productionNativeWorkflow=false,productionEventDelivery=false,productionNativeReadjust=false,automaticReadjustEcas=false,auditBusinessIdentityVerified=false}={}){
 const production=productionRealizedHours||productionManagerLifecycle||productionNativeWorkflow;
 if(productionNativeWorkflow&&(productionRealizedHours||productionManagerLifecycle))throw Error('PLANNING_FIRESTORE_PROD_MODE_CONFLICT');
 if(productionEventDelivery&&!productionNativeWorkflow)throw Error('PLANNING_FIRESTORE_PROD_EVENT_MODE_INVALID');
 if(productionNativeReadjust&&!productionNativeWorkflow)throw Error('PLANNING_FIRESTORE_PROD_READJUST_MODE_INVALID');
 if(production&&(projectId!=='audit-management-system-2-prod'||prefix!=='ams_planning_20_prod'||!['(default)','ams-release-check'].includes(databaseId)))
  throw Error('REALIZED_HOURS_PROD_FIRESTORE_BINDING_INVALID');
 const nativeDev=projectId==='audit-management-system-dev'&&prefix==='ams_planning_20_dev';
 const nativeWorkflow=nativeDev||productionNativeWorkflow;
 if(singleSavePilotAuditId&&(projectId!=='audit-management-system-dev'||prefix!=='ams_planning_20_dev'||typeof singleSavePilotAuditId!=='string'))
  throw Error('MODEL_C_SINGLE_PILOT_FENCE_CONFIG_INVALID');
 const assertPilotWrite=(auditIds,allowNativeSave=false)=>{
  if(singleSavePilotAuditId&&auditIds.includes(singleSavePilotAuditId)&&!allowNativeSave)
   throw Object.assign(Error('MODEL_C_SINGLE_PILOT_LEGACY_WRITER_FENCED'),{writeOutcome:'NOT_COMMITTED'});
 };
 const rotation=production?'ams_rotation_realized_audit_events_20_prod':
  prefix==='ams_planning_20_dev'?'ams_rotation_realized_audit_events_20_dev':prefix+'_rotation_realized_audit_events';
 if(!/^[a-z][a-z0-9-]{4,62}$/.test(projectId||'')||typeof getToken!=='function'||!validId(prefix)||!validId(rotation)||!databaseId)throw Error('PLANNING_FIRESTORE_CONFIG_INVALID');
 const base='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(projectId)+'/databases/'+encodeURIComponent(databaseId)+'/documents';
 const coll={referenceMeta:'ams_reference_20_dev_meta',companyReference:'ams_reference_20_dev_companies',companyScopeReference:'ams_reference_20_dev_company_scopes',rejectedAudit:prefix+'_rejected_audits',nativeModelCEvent:prefix+'_model_c_events',nativeModelCExtensionNotice:prefix+'_model_c_extension_notices',planningSwap:prefix+'_swap_proposals',modelCObligation:'ams_scope_extension_20_dev_obligation',modelCAuditContext:'ams_scope_extension_20_dev_auditcontext',audit:prefix+'_audits',claim:prefix+'_claims',outbox:prefix+'_outbox',rotation,rotationImported:'ams_rotation_realized_audits_20_dev',notification:prefix+'_extension_notifications'};
 coll.migratedRotation=productionRealizedHours?'ams_rotation_realized_audits_20_prod':coll.rotationImported;
 if(productionRealizedHours)coll.rotationImported=coll.migratedRotation;
 coll.companyScopeHoursReference='ams_reference_20_dev_company_scope_hours';
 coll.companyScopeAuditTrail='ams_reference_20_dev_change_log';
 const businessIdentityEnabled=projectId==='audit-management-system-dev'&&auditBusinessIdentityVerified===true;
 coll.auditBusinessIdentity=prefix+'_audit_business_identities';
 coll.companyScopeAuditSeries=prefix+'_company_scope_audit_series';
 if(productionManagerLifecycle||productionNativeWorkflow){
  coll.referenceMeta='ams_reference_20_prod_meta';
  coll.companyReference='ams_reference_20_prod_companies';
  coll.companyScopeReference='ams_reference_20_prod_company_scopes';
  coll.companyScopeHoursReference='ams_reference_20_prod_company_scope_hours';
  coll.companyScopeAuditTrail='ams_reference_20_prod_change_log';
  coll.rotationImported='ams_rotation_realized_audits_20_prod';
  coll.modelCObligation='ams_scope_extension_20_prod_obligation';
  coll.modelCAuditContext='ams_scope_extension_20_prod_auditcontext';
 }
 const doc=(type,id)=>{if(!coll[type]||!validId(id))throw Error('PLANNING_FIRESTORE_ID_INVALID');return base+'/'+coll[type]+'/'+encodeURIComponent(id)};
 // Firestore Write.update.name / Write.delete require a resource name, not an HTTP URL.
 const writeName=(type,id)=>{
  if(!coll[type]||!validId(id))throw Error('PLANNING_FIRESTORE_ID_INVALID');
  // Write names are Firestore resource identifiers, NOT URI components.
  // Encoding commas or non-ASCII chars here creates a different document ID.
  return 'projects/'+projectId+'/databases/'+databaseId+'/documents/'+coll[type]+'/'+id;
 };
 async function request(url,method='GET',body){
  const token=await getToken();if(!token)throw Error('PLANNING_FIRESTORE_TOKEN_REQUIRED');
  return fetchImpl(url,{method,headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 }
 async function get(type,id,tx){
  const url=new URL(doc(type,id));if(tx)url.searchParams.set('transaction',tx);
  const r=await request(url.toString());
  if(r.status===404)return null;
  if(!r.ok)throw Error('PLANNING_FIRESTORE_READ_'+r.status);
  return decodeDoc(await r.json());
 }
 async function listOutbox({pageSize=100,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')throw Error('PLANNING_OUTBOX_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.outbox);
  u.searchParams.set('pageSize',String(pageSize));
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_OUTBOX_SCAN_'+r.status);
  const data=await r.json(),docs=(data.documents||[]).map(doc=>{
   const id=String(doc.name||'').split('/').at(-1);
   const decoded=decodeDoc(doc);
   if(!validId(id)||decoded?.value?.operationId!==id)throw Error('PLANNING_OUTBOX_SCAN_CORRUPT');
   return decoded.value;
  });
  return {entries:docs,nextPageToken:data.nextPageToken||null};
 }
 async function readCalendarClaims({fromDate,toDate}){
  if(![fromDate,toDate].every(value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))||toDate<fromDate)
   throw Error('PLANNING_CLAIM_PERIOD_INVALID');
  const field={fieldPath:'payload.date'},limit=12001;
  const response=await request(base+':runQuery','POST',{structuredQuery:{
   from:[{collectionId:coll.claim}],
   where:{compositeFilter:{op:'AND',filters:[
    {fieldFilter:{field,op:'GREATER_THAN_OR_EQUAL',value:{stringValue:fromDate}}},
    {fieldFilter:{field,op:'LESS_THAN_OR_EQUAL',value:{stringValue:toDate}}}
   ]}},limit
  }});
  if(!response.ok)throw Error('PLANNING_CLAIM_PERIOD_READ_'+response.status);
  const items=await response.json();
  if(!Array.isArray(items))throw Error('PLANNING_CLAIM_PERIOD_CORRUPT');
  const claims=items.filter(item=>item.document).map(({document})=>{
   const id=String(document.name||'').split('/').at(-1),value=decodeDoc(document)?.value;
   if(!value||value.claimId!==id||!validId(value.auditId)||!validId(value.auditorId)||
      !Number.isInteger(value.minute)||value.minute<0||value.minute>=1440||value.minute%15||
      value.date<fromDate||value.date>toDate)
    throw Error('PLANNING_CLAIM_PERIOD_CORRUPT');
   return value;
  });
  if(claims.length>=limit)throw Error('PLANNING_CLAIM_PERIOD_TRUNCATED');
  return claims;
 }
 async function listClaims({pageSize=100,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')throw Error('PLANNING_CLAIM_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.claim);u.searchParams.set('pageSize',String(pageSize));
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_CLAIM_SCAN_'+r.status);
  const data=await r.json(),claims=(data.documents||[]).map(raw=>{
   const key=decodeURIComponent(String(raw.name||'').split('/').at(-1)||'');
   const decoded=decodeDoc(raw);
   if(!validId(key)||decoded?.value?.claimId!==key)throw Error('PLANNING_CLAIM_SCAN_CORRUPT');
   return decoded.value;
  });
  return {claims,nextPageToken:data.nextPageToken||null};
 }
 async function listStrategicObligations30({pageSize=100,pageToken=''}={}){
  if(projectId!=='audit-management-system-dev'||databaseId!=='(default)'||
     !Number.isInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')
   throw Error('STRATEGIC_OBLIGATION_SCAN_INVALID');
  const url=new URL(base+'/'+coll.modelCObligation);
  url.searchParams.set('pageSize',String(pageSize));
  if(pageToken)url.searchParams.set('pageToken',pageToken);
  const response=await request(url.toString());
  if(!response.ok)throw Error('STRATEGIC_OBLIGATION_SCAN_'+response.status);
  const {documents=[],nextPageToken=null}=await response.json();
  const obligations=documents.map(document=>{
   const id=String(document.name??'').split('/').at(-1);
   const value=decodeDoc(document)?.value;
   if(!validId(id)||value?.obligationId!==id)throw Error('STRATEGIC_OBLIGATION_SCAN_CORRUPT');
   return value;
  });
  return {obligations,nextPageToken};
 }
 async function listAudits({pageSize=100,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||typeof pageToken!=='string')throw Error('PLANNING_AUDIT_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.audit);u.searchParams.set('pageSize',String(pageSize));
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_AUDIT_SCAN_'+r.status);
  const data=await r.json(),audits=(data.documents||[]).map(raw=>{
   const key=decodeURIComponent(String(raw.name||'').split('/').at(-1)||'');
   const decoded=decodeDoc(raw);
   if(!validId(key)||decoded?.value?.auditId!==key)throw Error('PLANNING_AUDIT_SCAN_CORRUPT');
   return decoded.value;
  });
  return {audits,nextPageToken:data.nextPageToken||null};
 }
 /** Cheap change detection: audit IDs with updateTime only (field mask, ~1% of full payload). */
 async function listAuditVersions({pageSize=300,pageToken=''}={}){
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>300||typeof pageToken!=='string')throw Error('PLANNING_AUDIT_SCAN_INPUT_INVALID');
  const u=new URL(base+'/'+coll.audit);u.searchParams.set('pageSize',String(pageSize));u.searchParams.set('mask.fieldPaths','payload.revision');
  if(pageToken)u.searchParams.set('pageToken',pageToken);
  const r=await request(u.toString());
  if(!r.ok)throw Error('PLANNING_AUDIT_SCAN_'+r.status);
  const data=await r.json(),versions=(data.documents||[]).map(raw=>{
   const auditId=decodeURIComponent(String(raw.name||'').split('/').at(-1)||'');
   if(!validId(auditId)||!str(raw.updateTime))throw Error('PLANNING_AUDIT_SCAN_CORRUPT');
   return {auditId,updateTime:raw.updateTime};
  });
  return {versions,nextPageToken:data.nextPageToken||null};
 }
 async function batchGetAudits(auditIds){
  if(!Array.isArray(auditIds)||auditIds.length>100||auditIds.some(id=>!validId(id)))throw Error('PLANNING_AUDIT_BATCH_INPUT_INVALID');
  if(!auditIds.length)return [];
  const r=await request(base+':batchGet','POST',{documents:auditIds.map(id=>writeName('audit',id))});
  if(!r.ok)throw Error('PLANNING_AUDIT_BATCH_'+r.status);
  const found=[];
  for(const item of await r.json()){
   if(!item.found)continue;
   const auditId=decodeURIComponent(String(item.found.name||'').split('/').at(-1)||''),decoded=decodeDoc(item.found);
   if(!auditIds.includes(auditId)||decoded?.value?.auditId!==auditId)throw Error('PLANNING_AUDIT_BATCH_CORRUPT');
   found.push({auditId,updateTime:decoded.updateTime,value:decoded.value});
  }
  return found;
 }
 async function readRejectedAudit(auditId){return clone((await get('rejectedAudit',auditId))?.value??null);}
 async function readAudit(auditId){return clone((await get('audit',auditId))?.value??null);}
 async function saveReadyAdjustment({auditId,actor,proposalId,baseRevision,bookingRevision,blocks,scopes,externalReason}){
  if(!(nativeDev||productionNativeReadjust)||actor?.role!=='manager'||![auditId,actor.auditorId,proposalId].every(validId))throw Error('ADJUSTMENT_REQUEST_FORBIDDEN');
  return transaction(async tx=>{
   const audit=(await tx.get('audit',auditId))?.value;
   const context=(await tx.get('modelCAuditContext',auditId))?.value;
   if(!hasVerifiedModelCWriterFence(auditId,context)||context.lifecycleStatus!=='ACCEPTED')
    throw Error('ADJUSTMENT_CONTEXT_UNVERIFIED');
   if(audit?.revision!==bookingRevision)throw Error('ADJUSTMENT_BOOKING_CHANGED');
   const proposal=prepareReadyAdjustment20({audit,proposalId,baseRevision,blocks,scopes,auditorUid:audit.auditorId,
    externalReason,now:new Date().toISOString()});
   tx.set('audit',auditId,{...audit,snapshot:{...audit.snapshot,readyAdjustment:{...proposal,createdBy:actor.auditorId}}});
   return proposal;
  });
 }
 async function declineReadyAdjustment({auditId,actor,proposalId}){
  if(!(nativeDev||productionNativeReadjust)||actor?.role!=='auditor'||![auditId,actor.auditorId,proposalId].every(validId))throw Error('ADJUSTMENT_REQUEST_FORBIDDEN');
  return transaction(async tx=>{
   const audit=(await tx.get('audit',auditId))?.value;
   const proposal=resolveReadyAdjustment20({audit,proposalId,actorUid:actor.auditorId,decision:'DECLINE',now:new Date().toISOString()});
   tx.set('audit',auditId,{...audit,snapshot:{...audit.snapshot,readyAdjustment:proposal}});
   return proposal;
  });
 }
 function hasVerifiedModelCWriterFence(auditId,context){
  const evidence=context?.writerFreezeEvidenceRef;
  return context?.auditId===auditId&&context.writerFenceVerified===true&&
   typeof evidence==='string'&&evidence.length>0&&!evidence.endsWith('__PILOT_ONLY');
 }
 async function pendingReadjustNotice(audit,read,at){
  if(!automaticReadjustEcas||!audit.ecasApprovalOperationId)return null;
  const notice=(await read('nativeModelCEvent',audit.ecasApprovalOperationId))?.value;
  return notice?.auditId===audit.auditId&&notice.state==='PENDING'&&notice.attempts===0&&notice.nextAttemptAt>at&&
   notice.events?.[0]?.payload?.automaticReadjust===true?notice:null;
 }
 async function readReadjustEcasBriefing(audit,read=get,at=Date.now()){
  const pending=await pendingReadjustNotice(audit,read,at);
  const importedEcas=audit.snapshot.clientAttribution;
  const legacyBaselineAllowed=nativeDev||productionNativeReadjust&&importedEcas?.clientCode==='ECAS'&&
   importedEcas.source==='OWNER_CONFIRMED_PROD_1_0_CUTOVER';
  if(automaticReadjustEcas&&legacyBaselineAllowed&&audit.snapshot.status==='Accepted'&&
   (!audit.ecasApprovalOperationId||pending?.baselineOperationId===null)){
   if(pending)return pending.events[0].payload.ecasBriefing;
   const {headers,row}=audit.snapshot;
   const company=String(row[headers.indexOf('Company')]||'').trim();
   const companyUid=String(row[headers.indexOf('Company_UID')]||'').trim();
   if(company&&companyUid&&audit.auditorId&&audit.blocks?.length)return {company,companyUid,auditId:audit.auditId,
    auditorUid:audit.auditorId,blocks:audit.blocks,legacyReadjustBaseline:true};
  }
  if(!audit.ecasApprovalOperationId)return null;
  const source=(await read('nativeModelCEvent',pending?.baselineOperationId||audit.ecasApprovalOperationId))?.value;
  const batch=source?.batchOperationId?(await read('nativeModelCEvent',source.batchOperationId))?.value:null;
  const companyIndex=audit.snapshot.headers.indexOf('Company_UID');
  const companyUid=audit.snapshot.row[companyIndex];
  const prior={auditId:audit.auditId,companyUid,auditorUid:audit.auditorId,
   previousBlocks:pending?.events[0].payload.ecasBriefing.previousBlocks||audit.blocks};
  if(audit.snapshot.status!=='Accepted'||!verifiedNativeEcasApprovalReceipt20(prior,source,batch))
   throw Object.assign(Error('READJUST_ECAS_EVIDENCE_UNVERIFIED'),{writeOutcome:'NOT_COMMITTED'});
  for(const event of source.events){
   const briefing=event.payload?.ecasBriefing??event.payload?.ecasSwapBriefings?.find(item=>item.auditId===audit.auditId);
   if(briefing?.auditId===audit.auditId)return briefing;
  }
  throw Object.assign(Error('READJUST_ECAS_EVIDENCE_UNVERIFIED'),{writeOutcome:'NOT_COMMITTED'});
 }
 async function commitReadjustTime({auditId,operationId,actorRole,actorUid,expectedRevision,expectedSourceRevision,requestedBlocks,reason,externalReason,readyProposalId}){
  if(!(nativeDev||productionNativeReadjust)||(readyProposalId?(actorRole!=='auditor'||!validId(readyProposalId)):actorRole!=='manager')||
   ![auditId,operationId,actorUid].every(validId)||!Number.isSafeInteger(expectedRevision))
   throw Error('READJUST_REQUEST_INVALID');
  const requestDigest=hex(JSON.stringify([auditId,actorUid,expectedRevision,expectedSourceRevision,requestedBlocks,reason,externalReason,
   ...(readyProposalId?[readyProposalId]:[])]));
  return transaction(async tx=>{
   const replay=(await tx.get('outbox',operationId))?.value;
   if(replay){
    if(replay.action!=='READJUST'||replay.requestDigest!==requestDigest)throw Error('READJUST_REPLAY_CONFLICT');
    return {revision:replay.revision,replayed:true,...(replay.ecasReviewQueued?{ecasReviewQueued:true}:{}),
     ...(replay.ecasQueued?{ecasQueued:true}:{})};
   }
   const audit=(await tx.get('audit',auditId))?.value;
   if(!audit||audit.revision!==expectedRevision)throw Error('READJUST_REVISION_CONFLICT');
   const now=new Date().toISOString();
   const adjustment=readyProposalId?resolveReadyAdjustment20({audit,proposalId:readyProposalId,actorUid,decision:'ACCEPT',now}):null;
   if(adjustment&&(!isDeepStrictEqual(requestedBlocks,adjustment.blocks)||externalReason!==adjustment.externalReason))
    throw Error('ADJUSTMENT_PROPOSAL_CHANGED');
   const change=prepareNativeReadjustTime20({audit,actorRole:adjustment?'manager':actorRole,actorUid,expectedSourceRevision,requestedBlocks,reason,now,
    allowDateChange:Boolean(adjustment)});
   if(change.unchanged)return {unchanged:true,replayed:true,revision:audit.revision};
   if(adjustment)change.trail.actorRole='auditor';
   const context=(await tx.get('modelCAuditContext',auditId))?.value;
   if(!hasVerifiedModelCWriterFence(auditId,context)||context.lifecycleStatus!==audit.snapshot.status.toUpperCase().replace(/ /g,'_'))
    throw Error('READJUST_CONTEXT_UNVERIFIED');
   const ecasComment=typeof externalReason==='string'?externalReason.trim():'';
   const ready=audit.snapshot.status==='Accepted';
   if(ready&&(!ecasComment||ecasComment.length>2000))throw Error('READJUST_ECAS_REASON_REQUIRED');
   const previousEcas=await readReadjustEcasBriefing(audit,tx.get,Date.parse(now));
   if(ready&&!previousEcas)throw Error('READJUST_ECAS_EVIDENCE_UNVERIFIED');
   const oldClaims=claimsFor(audit.blocks,audit.auditorId);
   const nextClaims=claimsFor(change.blocks,audit.auditorId);
   const oldIds=new Set(oldClaims.map(claim=>claim.claimId)),nextIds=new Set(nextClaims.map(claim=>claim.claimId));
   const allIds=new Set([...oldIds,...nextIds]);
   if(!oldIds.size||oldIds.size!==audit.claimIds?.length||audit.claimIds.some(id=>!oldIds.has(id))||allIds.size>350)
    throw Error('READJUST_EXISTING_CLAIMS_UNVERIFIED');
   for(const id of allIds){
    const claim=(await tx.get('claim',id))?.value;
    if(oldIds.has(id)&&(!claim||claim.auditId!==auditId||claim.auditorId!==audit.auditorId))
     throw Error('READJUST_EXISTING_CLAIMS_UNVERIFIED');
    if(!oldIds.has(id)&&claim)throw Error('PLANNING_SLOT_ALREADY_CLAIMED');
   }
   const revision=audit.revision+1;
   const nativeEvents=[{kind:'MODEL_C_AUDIT_TRAIL',payload:change.trail}];
   let nextEcasOperationId;
   let ecasQueued=false;
   if(previousEcas){
    const {auditorReassigned,...prior}=previousEcas;
    const automatic=automaticReadjustEcas&&(nativeDev||productionNativeReadjust);
    const pending=automatic?await pendingReadjustNotice(audit,tx.get,Date.parse(now)):null;
    const previousBlocks=pending?.events[0].payload.ecasBriefing.previousBlocks||change.trail.beforeBlocks;
    const baselineOperationId=pending?pending.baselineOperationId:(audit.ecasApprovalOperationId||null);
    const locationChanges=change.trail.afterBlocks.flatMap((block,index)=>{
     const previous=previousBlocks[index];
     return readjustOnsite20(block)&&readjustLocation20(previous)!==readjustLocation20(block)?
      [{date:block.date,from:readjustLocation20(previous),to:readjustLocation20(block)}]:[];
    });
    const event={kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{eventType:'ECAS_AUDIT_APPROVAL_DIGEST',
     ...(automatic?{automaticReadjust:true}:{requiresManagerRelease:true}),deliveryProfile:'BUFFERED_EXTERNAL',
     ecasBriefing:{...prior,previousBlocks,blocks:change.trail.afterBlocks,scheduleReadjusted:true,ecasComment,locationChanges,renderedAt:now}}};
    nextEcasOperationId=operationId+'_ECAS_RELEASE';
    if(automatic){
     const schedule=blocks=>blocks.map(({date,start,end})=>[date,start,end]);
     const restored=pending&&!locationChanges.length&&isDeepStrictEqual(schedule(previousBlocks),schedule(change.trail.afterBlocks));
     if(pending){
      const {nextAttemptAt,...settled}=pending;
      tx.set('nativeModelCEvent',pending.operationId,{...settled,state:'SUPPRESSED'});
     }
     if(restored)nextEcasOperationId=baselineOperationId;
     else{
      if(await tx.get('nativeModelCEvent',nextEcasOperationId))throw Error('MODEL_C_NATIVE_PUBLICATION_CONFLICT');
      tx.set('nativeModelCEvent',nextEcasOperationId,{operationId:nextEcasOperationId,auditId,action:'READJUST',
       baselineOperationId,events:[event],state:'PENDING',nextEvent:0,attempts:0,createdAt:now,nextAttemptAt:Date.parse(now)+600_000});
      ecasQueued=true;
     }
    }else nativeEvents.push(event);
   }
   await persistNativeModelCPublication20(tx,{operationId,auditId,action:'READJUST',now,
    nativeEvents});
   for(const id of oldIds)if(!nextIds.has(id))tx.remove('claim',id);
   for(const claim of nextClaims)tx.set('claim',claim.claimId,{...claim,auditId,operationId,revision});
   const snapshot=adjustment?{...change.nextSnapshot,readyAdjustment:{...adjustment,baseRevision:change.nextSnapshot.sourceRevision,
    bookingRevision:revision,currentDates:[...new Set(audit.blocks.map(block=>block.date))],ecasOperationId:nextEcasOperationId}}:change.nextSnapshot;
   tx.set('audit',auditId,{...audit,snapshot,blocks:change.blocks,claimIds:[...nextIds],revision,updatedAt:now,lastOperationId:operationId,
    ...(nextEcasOperationId!==undefined?{ecasApprovalOperationId:nextEcasOperationId}:{})});
   const ecasReview=ecasQueued?{ecasQueued:true}:previousEcas&&!automaticReadjustEcas?{ecasReviewQueued:true}:{};
   tx.set('outbox',operationId,{auditId,operationId,actorId:actorUid,action:'READJUST',revision,requestDigest,state:'PROJECTED',publication:'FIRESTORE_ONLY',createdAt:now,...ecasReview});
   return {revision,replayed:false,...ecasReview};
  });
 }
 async function hasNativePlanWriterFence(auditId){
  return validId(auditId)&&hasVerifiedModelCWriterFence(auditId,(await get('modelCAuditContext',auditId))?.value);
 }
 async function inspectAuditClaimIndex(auditId,{expectedRevision,exactSchedule=false}={}){
  const audit=await readAudit(auditId);
  if(!audit)return {ok:false,reason:'AUDIT_MISSING',checked:0};
  const ids=audit.claimIds;
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!validId(id)))return {ok:false,reason:'INVALID_CLAIM_INDEX',checked:0};
  if(expectedRevision!==undefined&&audit.revision!==expectedRevision)return {ok:false,reason:'AUDIT_REVISION_CHANGED',checked:0};
  if(exactSchedule){
   const expected=claimsFor(audit.blocks,audit.auditorId,{includePast:true});
   if(expected.length!==ids.length||expected.some(claim=>!ids.includes(claim.claimId)))
    return {ok:false,reason:'CLAIM_SCHEDULE_MISMATCH',checked:0};
  }
  for(const id of ids){
   const document=(await get('claim',id))?.value;
   if(!document||document.claimId!==id||document.auditId!==auditId||document.auditorId!==audit.auditorId||document.revision!==audit.revision&&document.operationId!==audit.lastOperationId&&document.operationId!=='BACKFILL'){
    return {ok:false,reason:'CLAIM_INTEGRITY_MISMATCH',checked:ids.indexOf(id)};
   }
  }
  return {ok:true,checked:ids.length};
 }
 async function readOutbox(operationId){return clone((await get('outbox',operationId))?.value??null);}
 async function readOutboxWithCreateTime(operationId){
  const record=await get('outbox',operationId);
  return record?{value:clone(record.value),createTime:record.createTime??null}:null;
 }
 async function transaction(fn){
  let started;
  try{started=await request(base+':beginTransaction','POST',{options:{readWrite:{}}});}
  catch{throw outcomeError('PLANNING_FIRESTORE_BEGIN_OUTCOME_UNKNOWN','NOT_COMMITTED');}
  if(!started.ok)throw outcomeError('PLANNING_FIRESTORE_BEGIN_'+started.status,'NOT_COMMITTED');
  let tx;
  try{({transaction:tx}=await started.json());}
  catch{throw outcomeError('PLANNING_FIRESTORE_TRANSACTION_MISSING','NOT_COMMITTED');}
  if(!tx)throw outcomeError('PLANNING_FIRESTORE_TRANSACTION_MISSING','NOT_COMMITTED');
  const reads=new Map();
  const getInTx=async(type,id)=>{
   const key=type+':'+id;
   if(reads.has(key))return reads.get(key);
   const item=await get(type,id,tx);reads.set(key,item);return item;
  };
  const writes=[];
  const set=(type,id,value)=>{
   const target=writeName(type,id),seen=reads.get(type+':'+id);
   if(seen===undefined)throw Error('PLANNING_TX_WRITE_WITHOUT_READ');
   const paths=[],payload=encode(value,paths);
   const fields={payload};
   if(paths.length)fields.planningCodec=encode({version:1,nestedArrayPaths:paths});
   const update={name:target,fields};
   writes.push({update,currentDocument:seen?{updateTime:seen.updateTime}:{exists:false}});
  };
  const remove=(type,id)=>{
   const target=writeName(type,id),seen=reads.get(type+':'+id);
   if(seen===undefined)throw Error('PLANNING_TX_DELETE_WITHOUT_READ');
   if(seen)writes.push({delete:target,currentDocument:{updateTime:seen.updateTime}});
  };
  const rollback=()=>request(base+':rollback','POST',{transaction:tx}).catch(()=>null);
  let result;
  try{result=await fn({get:getInTx,set,remove,businessIdentityEnabled});}
  catch(error){await rollback();if(error&&typeof error==='object')error.writeOutcome='NOT_COMMITTED';throw error;}
  if(!writes.length){
   // A replay still holds Firestore read locks until the transaction closes.
   await rollback();
   if(result?.replayed===true||result?.unchanged===true||result?.seeded===false&&result?.idempotent===true)return result;
   throw outcomeError('PLANNING_TX_EMPTY_WRITESET','NOT_COMMITTED');
  }
  if(writes.length>500){
   await rollback();
   throw outcomeError('PLANNING_FIRESTORE_WRITE_LIMIT','NOT_COMMITTED');
  }
  let committed;
  try{committed=await request(base+':commit','POST',{transaction:tx,writes});}
  catch{throw outcomeError('PLANNING_FIRESTORE_COMMIT_OUTCOME_UNKNOWN','UNKNOWN');}
  if([409,412].includes(committed.status))throw outcomeError('PLANNING_TRANSACTION_CONFLICT','NOT_COMMITTED');
  if(!committed.ok){
   // Structured metadata only: never emit audit IDs, token, payload or document paths.
   const failure=await committed.json().catch(()=>({}));
   const cloudError=failure?.error||{};
   const cause=String(cloudError.message||'').toLowerCase();
   const category=cause.includes('transaction')?'TRANSACTION':
    cause.includes('document')?'DOCUMENT':
    cause.includes('field')?'FIELD':
    cause.includes('size')||cause.includes('large')?'SIZE':
    cause.includes('write')?'WRITE':'OTHER';
   console.error('[AMS_DEV_FIRESTORE_COMMIT_REJECTED]',JSON.stringify({
    status:committed.status,
    cloudCode:Number.isInteger(cloudError.code)?cloudError.code:null,
    cloudStatus:String(cloudError.status||'').replace(/[^A-Z_]/g,'').slice(0,45),
    category,
    writeCount:writes.length,
    mutationTypes:{audit:writes.filter(w=>w.update?.name?.includes('/'+coll.audit+'/')).length,
     claim:writes.filter(w=>w.update?.name?.includes('/'+coll.claim+'/')).length,
     outbox:writes.filter(w=>w.update?.name?.includes('/'+coll.outbox+'/')).length,
     realizedAudit:writes.filter(w=>w.update?.name?.includes('/'+coll.rotation+'/')).length}
   }));
   throw outcomeError('PLANNING_FIRESTORE_COMMIT_'+committed.status,committed.status>=500?'UNKNOWN':'NOT_COMMITTED');
  }
  let receipt;
  try{receipt=await committed.json();}
  catch{throw outcomeError('PLANNING_FIRESTORE_COMMIT_RECEIPT_UNKNOWN','UNKNOWN');}
  if(!receipt.commitTime||!Array.isArray(receipt.writeResults)||receipt.writeResults.length!==writes.length)throw outcomeError('PLANNING_FIRESTORE_COMMIT_RECEIPT_UNKNOWN','UNKNOWN');
  return result;
 }
 async function commit({auditId,operationId,actorId,expectedRevision,nextSnapshot,auditorId,blocks=[],action='PLAN',dispatchMetadata=null,deferredNotificationIntents,modelCExtension,nativeEvents,modelCPlan,modelCApproval,modelCCancel}){
  assertPilotWrite([auditId],action==='PLAN'&&Array.isArray(nativeEvents)&&Boolean(modelCPlan));
  const publishedNatively=validateNativeModelCPublication20({nativeEvents,action,nextSnapshot,
   nativeModelC:Boolean(modelCExtension||modelCPlan||modelCApproval||modelCCancel),legacyIntents:deferredNotificationIntents});
  const nativeManagerAction=action==='APPROVE'&&modelCApproval&&!modelCCancel||action==='CANCEL'&&modelCCancel&&!modelCApproval;
  const nativeExtensionAction=['EXT_APPLY','EXT_UNDO'].includes(action);
  if(productionManagerLifecycle&&(!nativeManagerAction||!publishedNatively||modelCExtension||modelCPlan||deferredNotificationIntents!==undefined))
   throw outcomeError('PROD_NATIVE_MANAGER_LIFECYCLE_REQUIRED','NOT_COMMITTED');
  if(productionNativeWorkflow&&(!publishedNatively||
     !(['PLAN','APPROVE','ACCEPT','CANCEL'].includes(action)||
       nativeExtensionAction&&modelCExtension||action==='TRANSFER'&&modelCCancel?.transfer?.keepBooking===true)))
   throw outcomeError('PROD_NATIVE_WORKFLOW_REQUIRED','NOT_COMMITTED');
  const keptTransfer=modelCCancel?.transfer?.keepBooking===true;
  if((modelCCancel!==undefined)!==(publishedNatively&&['CANCEL','TRANSFER','READJUST'].includes(action))||
     modelCCancel&&Boolean(modelCCancel.transfer)!==(action==='TRANSFER')||
     modelCCancel&&Boolean(modelCCancel.readjust)!==(action==='READJUST')||
     modelCCancel&&((!nativeWorkflow&&!productionManagerLifecycle)||
      (keptTransfer?auditorId!==modelCCancel.transfer.toUid||!blocks.length||nextSnapshot?.status!=='Approved':
       auditorId||blocks.length||nextSnapshot?.status!=='Pending Planning')))
   throw outcomeError('MODEL_C_NATIVE_CANCEL_EVIDENCE_REQUIRED','NOT_COMMITTED');
  if((modelCApproval!==undefined)!==(publishedNatively&&['APPROVE','ACCEPT'].includes(action))||
     modelCApproval&&!nativeWorkflow&&!productionManagerLifecycle)
   throw outcomeError('LIFECYCLE_NATIVE_APPROVE_EVIDENCE_REQUIRED','NOT_COMMITTED');
  if((modelCPlan!==undefined)!==(publishedNatively&&action==='PLAN')||
     modelCPlan&&!nativeWorkflow)
   throw outcomeError('MODEL_C_NATIVE_PLAN_EVIDENCE_REQUIRED','NOT_COMMITTED');
  if(modelCExtension!==undefined&&(!nativeExtensionAction||auditorId||blocks.length||
     (productionNativeWorkflow?!publishedNatively:
      projectId!=='audit-management-system-dev'||databaseId!=='(default)'||prefix!=='ams_planning_20_dev')))
   throw outcomeError('EXT_ATOMIC_MODEL_C_TARGET_INVALID','NOT_COMMITTED');
  if(deferredNotificationIntents!==undefined&&(
   projectId!=='audit-management-system-dev'||prefix!=='ams_planning_20_dev'||
   !['EXT_APPLY','EXT_UNDO'].includes(action)||!Array.isArray(deferredNotificationIntents)||
   deferredNotificationIntents.length!==1||deferredNotificationIntents[0]?.range!=='CB_Extension_Outbox!A:P'||
   !Array.isArray(deferredNotificationIntents[0]?.values)||!deferredNotificationIntents[0].values.length||
   !Array.isArray(nextSnapshot?.appendIntents)||nextSnapshot.appendIntents.length))
   throw outcomeError('EXT_DEFERRED_NOTIFICATION_INVALID','NOT_COMMITTED');
  if(!validId(auditId)||!validId(operationId)||!validId(actorId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!nextSnapshot||typeof nextSnapshot!=='object'||Array.isArray(nextSnapshot)||!str(action))throw Error('PLANNING_TRANSACTION_INPUT_INVALID');
  if(nextSnapshot.auditId!==auditId)throw Error('PLANNING_SNAPSHOT_AUDIT_MISMATCH');
  if(dispatchMetadata!==null&&(!dispatchMetadata||typeof dispatchMetadata!=='object'||Array.isArray(dispatchMetadata)||
     !['manager','auditor'].includes(dispatchMetadata.actorRole)||typeof dispatchMetadata.availabilityLeaseToken!=='string'||
     !dispatchMetadata.availabilityLeaseToken.trim()))throw Error('PLANNING_DISPATCH_METADATA_INVALID');
  const liveClaims=claimsFor(blocks,auditorId),requestDigest=hex(JSON.stringify({...(publishedNatively?{nativeEvents}:{}),...(modelCPlan===undefined?{}:{modelCPlan}),...(modelCApproval===undefined?{}:{modelCApproval}),...(modelCCancel===undefined?{}:{modelCCancel}),...(modelCExtension===undefined?{}:{modelCExtension}),...(deferredNotificationIntents===undefined?{}:{deferredNotificationIntents}),auditId,actorId,expectedRevision,nextSnapshot,auditorId,blocks,action,dispatchMetadata}));
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId);
   const replay=await tx.get('outbox',operationId);
   if(replay){
    if(replay.value.requestDigest!==requestDigest||replay.value.auditId!==auditId)throw Error('PLANNING_IDEMPOTENCY_KEY_REUSED');
    return {operationId,replayed:true,state:replay.value.state,revision:replay.value.revision};
   }
   if(!old)throw Error('PLANNING_CANONICAL_BACKFILL_REQUIRED');
   if(!publishedNatively){
    const context=(await tx.get('modelCAuditContext',auditId))?.value;
    if(hasVerifiedModelCWriterFence(auditId,context))
     throw Error(['EXT_APPLY','EXT_UNDO'].includes(action)?'MODEL_C_LEGACY_EXTENSION_FENCED':'MODEL_C_LEGACY_PROJECTION_FENCED');
   }
   if(!Number.isSafeInteger(old.value.revision)||old.value.revision!==expectedRevision)throw Error('PLANNING_CANONICAL_REVISION_CONFLICT');
   if(old.value.removed===true||old.value.snapshot?.identityRetired===true)
    throw Error('PLANNING_CANONICAL_IDENTITY_RETIRED');
   if(old.value.pendingOperationId)throw Error('PLANNING_PREVIOUS_PROJECTION_UNRESOLVED');
   const oldIds=old.value.claimIds||[];
   if(!Array.isArray(oldIds)||oldIds.some(id=>!validId(id)))throw Error('PLANNING_CLAIM_INDEX_CORRUPT');
   const nextClaims=modelCApproval?claimsFor(blocks,auditorId,{includePast:true})
    .filter(claim=>oldIds.includes(claim.claimId)||liveClaims.some(live=>live.claimId===claim.claimId)):liveClaims;
   const newIds=nextClaims.map(x=>x.claimId),ids=[...new Set([...oldIds,...newIds])].sort();
   if(keptTransfer){
    const expectedOldIds=new Set(claimsFor(old.value.blocks,old.value.auditorId).map(claim=>claim.claimId));
    if(!isDeepStrictEqual(blocks,old.value.blocks)||!newIds.length||newIds.length!==oldIds.length||
       expectedOldIds.size!==oldIds.length||oldIds.some(id=>!expectedOldIds.has(id)))
     throw outcomeError('TRANSFER_BOOKING_CLAIMS_CHANGED','NOT_COMMITTED');
   }
   if(modelCApproval&&(newIds.length!==oldIds.length||newIds.some(id=>!oldIds.includes(id))))
    throw Error('LIFECYCLE_NATIVE_APPROVE_OCCUPANCY_CHANGED');
   if(ids.length>350)throw Error('PLANNING_TOO_MANY_CLAIMS');
   const oldClaims=new Map();
   for(const id of ids)oldClaims.set(id,await tx.get('claim',id));
   for(const claim of nextClaims){
    const existing=oldClaims.get(claim.claimId)?.value;
    if(modelCApproval&&(!existing||existing.auditId!==auditId||existing.auditorId!==auditorId||
       existing.date!==claim.date||existing.minute!==claim.minute))throw Error('LIFECYCLE_NATIVE_APPROVE_CLAIM_MISMATCH');
    if(existing&&existing.auditId!==auditId)throw Error('PLANNING_SLOT_ALREADY_CLAIMED');
   }
   for(const id of oldIds){
    const existing=oldClaims.get(id)?.value;
    if(!existing||existing.auditId!==auditId)throw Error('PLANNING_EXISTING_CLAIM_CORRUPT');
   }
   const nextRevision=expectedRevision+1,now=new Date().toISOString();
   const snapshot=snapshotWithClientAttribution(nextSnapshot,old?.value?.snapshot);
   const canonical={...(old?.value?.preassignment?{preassignment:old.value.preassignment}:{}),auditId,revision:nextRevision,snapshot,auditorId:auditorId||null,blocks:clone(blocks),claimIds:newIds,pendingOperationId:publishedNatively?null:operationId,updatedAt:now,lastOperationId:operationId};
   const outbox={auditId,operationId,actorId,action,revision:nextRevision,requestDigest,snapshot,auditorId:auditorId||null,blocks:clone(blocks),...(dispatchMetadata?{dispatchMetadata:clone(dispatchMetadata)}:{}),state:publishedNatively?'PROJECTED':'PENDING',createdAt:now,...(publishedNatively?{publication:'FIRESTORE_ONLY'}:{})};
   if(publishedNatively&&action==='ACCEPT'&&nativeEvents.some(event=>event.payload.ecasBriefing))
    canonical.ecasApprovalOperationId=nativeEvents.some(event=>event.payload.requiresManagerRelease===true)?operationId+'_ECAS_RELEASE':operationId;
   if(modelCCancel?.transfer){
    if(keptTransfer)delete canonical.preassignment;
    else canonical.preassignment={auditorUid:modelCCancel.transfer.toUid,actorUid:actorId,updatedAt:now};
   }
   tx.set('audit',auditId,canonical);
   for(const id of oldIds.filter(id=>!newIds.includes(id)))tx.remove('claim',id);
   for(const c of nextClaims)tx.set('claim',c.claimId,{...c,auditId,revision:nextRevision,operationId});
   if(modelCExtension!==undefined){
    await writeModelCExtensionInPlanningTransaction20(tx,{auditId,audit:old.value,operationId,action,changeSet:modelCExtension});
    outbox.modelCExtension=clone(modelCExtension);
   }
   if(deferredNotificationIntents!==undefined){
    if(await tx.get('notification',operationId))throw Error('EXT_NOTIFICATION_ALREADY_EXISTS');
    tx.set('notification',operationId,{operationId,auditId,intents:clone(deferredNotificationIntents),
     state:'PENDING',attempts:0,nextAttemptAt:Date.now(),createdAt:now});
   }
   let externalScopes;
   if(modelCCancel!==undefined){
    const scopes=await writeNativeModelCCancel20(tx,{audit:old.value,nextSnapshot,evidence:modelCCancel,actorId});
    if(nativeEvents.some(event=>event.payload.ecasBriefing))externalScopes=scopes;
    if(action==='CANCEL'&&externalScopes&&old.value.ecasApprovalOperationId){
     const priorId=old.value.ecasApprovalOperationId;
     const previous=(await tx.get('nativeModelCEvent',priorId))?.value;
     if(previous?.auditId===auditId&&['PENDING','AWAITING_MANAGER_RELEASE'].includes(previous.state)){
      const superseded=previous.events.flatMap((event,index)=>
       index>=previous.nextEvent&&event.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST'&&
       !previous.providerAttemptStartedAt?.[index]?[index]:[]);
      if(superseded.length)tx.set('nativeModelCEvent',priorId,{...previous,
       suppressedEvents:[...new Set([...(previous.suppressedEvents??[]),...superseded])],
       ...(previous.state==='AWAITING_MANAGER_RELEASE'?{state:'SUPPRESSED',settledAt:now}:{})});
     }
    }
   }
   let publicationEvents=nativeEvents;
   if(modelCApproval!==undefined){
    externalScopes=await writeNativeModelCApproval20(tx,{audit:old.value,nextSnapshot,modelCApproval,auditorId,actorId,action});
   }
   if(externalScopes){
    const companyUid=modelCApproval?.companyUid??nativeEvents.find(event=>event.payload.ecasBriefing).payload.ecasBriefing.companyUid;
    const meta=(await tx.get('referenceMeta','companies'))?.value;
    const company=(await tx.get('companyReference',companyUid))?.value;
    const numberColumn=meta?.headers?.indexOf('Number')??-1;
    const mpsNumber=meta?.stale||company?.key!==companyUid||numberColumn<0?'':company.cells?.[numberColumn]??'';
    publicationEvents=nativeEvents.map(event=>event.payload.ecasBriefing?{...event,payload:{...event.payload,
     ecasBriefing:{...event.payload.ecasBriefing,scopes:externalScopes,mpsNumber}}}:event);
   }
   if(modelCPlan!==undefined)await writeNativeModelCPlanContext20(tx,{auditId,audit:old.value,modelCPlan,nextSnapshot,singleSavePilotAuditId,actorId,auditorId});
   if(publishedNatively)await persistNativeModelCPublication20(tx,{operationId,auditId,action,nativeEvents:publicationEvents,now});
   tx.set('outbox',operationId,outbox);
   return {operationId,replayed:false,state:publishedNatively?'PROJECTED':'PENDING',revision:nextRevision,claimCount:newIds.length};
  });
 }
 /** Atomic multi-audit lifecycle (completion successor audits / transfer).
  * Writes every affected audit, ownership claim and one projection outbox in
  * the SAME Firestore transaction. No Sheets mutation occurs inside this call.
  */
 async function commitMulti({operationId,actorId,action,entities,projectionPlan,modelCLifecycle,modelCComposition,nativeEvents,nativeRejectState}){
  assertPilotWrite(Array.isArray(entities)?entities.map(entity=>entity?.auditId):[]);
  if(!validId(operationId)||!validId(actorId)||!str(action)||!Array.isArray(entities)||!entities.length||entities.length>15||!projectionPlan||typeof projectionPlan!=='object')throw Error('PLANNING_MULTI_INPUT_INVALID');
  if(modelCLifecycle!==undefined&&(!nativeWorkflow||databaseId!=='(default)'))
   throw Error('PLANNING_MULTI_MODEL_C_DEV_REQUIRED');
  const combinedBooking=action==='BOOK_COMBINED_VISIT';
  const groupedScopeBooking=action==='VISIT_COMPOSITION_SEPARATELY'&&
   modelCComposition?.scopeDependencies!==undefined&&modelCLifecycle===undefined;
  if(combinedBooking&&(!nativeWorkflow||entities.length<2||modelCLifecycle||modelCComposition||!Array.isArray(nativeEvents)||
   entities.some(e=>e.remove||e.expectedRevision===null||!e.modelCPlan||!e.blocks?.length||!e.auditorId||
    e.nextSnapshot?.status!=='Approved'||e.nextSnapshot?.combinedVisitId!==operationId||
    e.auditorId!==entities[0].auditorId||e.modelCPlan.companyUid!==entities[0].modelCPlan?.companyUid)))
   throw outcomeError('COMBINED_VISIT_TRANSACTION_EVIDENCE_REQUIRED','NOT_COMMITTED');
  const publishedNatively=validateNativeModelCPublication20({nativeEvents,action,nextSnapshot:projectionPlan,
   nativeModelC:Boolean(modelCLifecycle||modelCComposition||combinedBooking)});
  if(productionNativeWorkflow&&(!publishedNatively||!combinedBooking&&!groupedScopeBooking&&(!modelCLifecycle||!['COMPLETE','REJECT'].includes(action))))
   throw outcomeError('PROD_NATIVE_WORKFLOW_REQUIRED','NOT_COMMITTED');
  if((nativeRejectState!==undefined)!==(publishedNatively&&action==='REJECT'))throw outcomeError('MODEL_C_NATIVE_REJECT_STATE_REQUIRED','NOT_COMMITTED');
  if(modelCComposition?.scopeDependencies!==undefined&&!publishedNatively)
   throw outcomeError('COMPOSITION_GROUP_FIRESTORE_ONLY_REQUIRED','NOT_COMMITTED');
  if(modelCComposition!==undefined&&!(productionNativeWorkflow&&groupedScopeBooking)&&
     (projectId!=='audit-management-system-dev'||databaseId!=='(default)'||prefix!=='ams_planning_20_dev'))
   throw Error('COMPOSITION_MODEL_C_DEV_REQUIRED');
  const realizedAudit=projectionPlan.realizedAudit;
  if(action==='COMPLETE'&&(!isValidRotationRealizedAudit20(realizedAudit)||realizedAudit.auditId!==entities[0]?.auditId||entities[0]?.remove!==true))throw outcomeError('PLANNING_MULTI_REALIZED_AUDIT_REQUIRED','NOT_COMMITTED');
  if(action!=='COMPLETE'&&realizedAudit!==undefined)throw Error('PLANNING_MULTI_REALIZED_AUDIT_UNEXPECTED');
  const auditIds=entities.map(e=>e?.auditId);
  if(new Set(auditIds).size!==auditIds.length||auditIds.some(x=>!validId(x)))throw Error('PLANNING_MULTI_AUDIT_ID_INVALID');
  for(const e of entities){
   if(!e.nextSnapshot||e.nextSnapshot.auditId!==e.auditId||!(e.expectedRevision===null||Number.isSafeInteger(e.expectedRevision)&&e.expectedRevision>=0)||e.remove!==undefined&&typeof e.remove!=='boolean')throw Error('PLANNING_MULTI_ENTITY_INVALID');
  }
  const sorted=entities.slice().sort((a,b)=>a.auditId.localeCompare(b.auditId));
  const digest=hex(JSON.stringify({operationId,actorId,action,entities:sorted,projectionPlan,...(publishedNatively?{nativeEvents}:{}),...(nativeRejectState===undefined?{}:{nativeRejectState}),...(modelCLifecycle===undefined?{}:{modelCLifecycle}),...(modelCComposition===undefined?{}:{modelCComposition})}));
  return transaction(async tx=>{
   const previous=await tx.get('outbox',operationId);
   if(previous){
    if(previous.value.requestDigest!==digest||previous.value.action!==action)throw Error('PLANNING_MULTI_REPLAY_CONFLICT');
    return {operationId,replayed:true,state:previous.value.state,entities:previous.value.entities};
   }
   const existing=new Map(),newClaimGroups=new Map(),oldIds=new Set(),newIds=new Set();
   for(const e of sorted){
    const old=await tx.get('audit',e.auditId);
    if(!publishedNatively){
     const context=(await tx.get('modelCAuditContext',e.auditId))?.value;
     if(hasVerifiedModelCWriterFence(e.auditId,context))
      throw Error('MODEL_C_LEGACY_PROJECTION_FENCED');
    }
    if(e.expectedRevision===null){if(old)throw Error('PLANNING_MULTI_SUCCESSOR_ALREADY_EXISTS');}
    else if(!old||old.value.revision!==e.expectedRevision||old.value.pendingOperationId)throw Error('PLANNING_MULTI_REVISION_CONFLICT');
   if(old&&(old.value.removed===true||old.value.snapshot?.identityRetired===true))
    throw Error('PLANNING_MULTI_CANONICAL_IDENTITY_RETIRED');
    existing.set(e.auditId,old);
    if(e.remove&&e.blocks?.length)throw Error('PLANNING_MULTI_REMOVE_WITH_BLOCKS');
    const nextClaims=e.remove?[]:claimsFor(e.blocks||[],e.auditorId||null);
    newClaimGroups.set(e.auditId,nextClaims);
    for(const c of nextClaims){if(newIds.has(c.claimId))throw Error('PLANNING_MULTI_INTERNAL_SLOT_CONFLICT');newIds.add(c.claimId);}
    for(const id of old?.value?.claimIds||[])oldIds.add(id);
   }
   if(realizedAudit){
    const root=existing.get(entities[0].auditId);
    if(!root?.value?.auditorId||root.value.auditorId!==realizedAudit.auditorUid)throw Error('PLANNING_MULTI_REALIZED_AUDIT_OWNER_MISMATCH');
    const sourceHeaders=root.value.snapshot?.headers,sourceRow=root.value.snapshot?.row;
    if(!Array.isArray(sourceHeaders)||!Array.isArray(sourceRow))throw Error('PLANNING_MULTI_REALIZED_AUDIT_COMPANY_SOURCE_INVALID');
    const norm=value=>str(value).toLowerCase().replace(/[\s_-]+/g,'');
    const companyColumns=sourceHeaders.map((value,index)=>norm(value)==='company'?[index]:[]).flat();
    const companyUidColumns=sourceHeaders.map((value,index)=>norm(value)==='companyuid'?[index]:[]).flat();
    if(companyColumns.length!==1||companyUidColumns.length!==1||
       str(sourceRow[companyColumns[0]])!==realizedAudit.company||
       str(sourceRow[companyUidColumns[0]])!==realizedAudit.companyUid)
     throw Error('PLANNING_MULTI_REALIZED_AUDIT_COMPANY_MISMATCH');
    const eventId=rotationRealizedAuditDocumentId20(realizedAudit.auditId);
    const priorEvent=await tx.get('rotation',eventId);
    if(priorEvent){
     const priorValue=priorEvent.value;
     if(!isValidRotationRealizedAudit20(priorValue)||stableRotationAudit(priorValue)!==stableRotationAudit(realizedAudit))throw Error('PLANNING_MULTI_REALIZED_AUDIT_CONFLICT');
    }else tx.set('rotation',eventId,realizedAudit);
   }
   const ids=[...new Set([...oldIds,...newIds])].sort();
   if(ids.length>450)throw Error('PLANNING_MULTI_CLAIMS_TOO_MANY');
   const claims=new Map();
   for(const id of ids)claims.set(id,await tx.get('claim',id));
   for(const e of sorted){
    for(const id of existing.get(e.auditId)?.value?.claimIds||[]){
     if(claims.get(id)?.value?.auditId!==e.auditId)throw Error('PLANNING_MULTI_EXISTING_CLAIM_CORRUPT');
    }
   }
   for(const e of sorted)for(const c of newClaimGroups.get(e.auditId)){
    const holder=claims.get(c.claimId)?.value;
    if(holder&&holder.auditId!==e.auditId&&!auditIds.includes(holder.auditId))throw Error('PLANNING_MULTI_SLOT_CONFLICT');
    if(holder&&holder.auditId!==e.auditId){
     const transferred=sorted.find(x=>x.auditId===holder.auditId);
     if(newClaimGroups.get(transferred.auditId).some(x=>x.claimId===c.claimId))throw Error('PLANNING_MULTI_SLOT_CONFLICT');
    }
   }
   if(modelCLifecycle!==undefined)await writeModelCLifecycle20(tx,{action,entities,operationId,evidence:modelCLifecycle});
   if(modelCComposition!==undefined)await writeModelCComposition20(tx,{action,entities,operationId,composition:modelCComposition});
   if(combinedBooking)for(const e of sorted){
    const audit=existing.get(e.auditId)?.value;
    if(audit?.snapshot?.status!=='Pending Planning'||audit.blocks?.length||audit.claimIds?.length)
     throw Error('COMBINED_VISIT_SOURCE_STATE_CHANGED');
    await writeNativeModelCPlanContext20(tx,{auditId:e.auditId,audit,modelCPlan:e.modelCPlan,
     nextSnapshot:e.nextSnapshot,actorId,auditorId:e.auditorId});
   }
   const now=new Date().toISOString(),receipts=[];
   if(nativeRejectState!==undefined)await writeNativeRejectCompanyState20(tx,{action,evidence:nativeRejectState,
    modelCLifecycle,now,production:productionNativeWorkflow});
   if(nativeRejectState!==undefined){
    if(sorted.length!==1||!sorted[0].remove||sorted[0].nextSnapshot.status!=='Rejected')
     throw Error('MODEL_C_REJECT_ARCHIVE_TARGET_INVALID');
    const {auditId,nextSnapshot}=sorted[0],prior=existing.get(auditId)?.value;
    const archived=await tx.get('rejectedAudit',auditId);
    if(!prior||archived)throw Error('MODEL_C_REJECT_ARCHIVE_CONFLICT');
    const {headers,row,status}=prior.snapshot;
    const cell=(...keys)=>str(row[headers.findIndex(h=>keys.includes(str(h).toLowerCase()))]);
    const rejection=nextSnapshot.rejection;
    if(rejection?.actorId!==actorId||!str(rejection.reason)||!Number.isFinite(Date.parse(rejection.at)))
     throw Error('MODEL_C_REJECT_ARCHIVE_EVIDENCE_INVALID');
    tx.set('rejectedAudit',auditId,{
     auditId,companyUid:nativeRejectState.companyUid,company:cell('company'),location:cell('location','company location'),
     scopeCodes:[...new Set(modelCLifecycle.closed.map(ob=>ob.scopeCode))],
     preassignedAuditorUid:prior.preassignment?.auditorUid??cell('preassigned_auditor_uid','preassigned auditor uid'),
     assignedAuditorUid:prior.auditorId??cell('auditor_uid','assigned_auditor_uid'),
     plannedDate:cell('date - planned','date planned'),approvedDate:cell('date - approved','date approved'),
     previousStatus:status,status:'Rejected',reason:rejection.reason,
     ...(rejection.reasonCode?{reasonCode:rejection.reasonCode,reasonLabel:rejection.reasonLabel}:{}),
     rejectedAt:rejection.at,rejectedByUid:actorId,operationId
    });
   }
   for(const e of sorted){
    const old=existing.get(e.auditId),revision=(old?.value?.revision??-1)+1,claimIds=newClaimGroups.get(e.auditId).map(c=>c.claimId);
    const attributionSource=old?.value?.snapshot??
     (groupedScopeBooking?existing.get(modelCComposition.sourceAuditId)?.value?.snapshot:undefined);
    const snapshot=snapshotWithClientAttribution(e.nextSnapshot,attributionSource);
    const canonical={...(old?.value?.preassignment?{preassignment:old.value.preassignment}:{}),auditId:e.auditId,revision,snapshot,auditorId:e.remove?null:e.auditorId||null,blocks:e.remove?[]:clone(e.blocks||[]),claimIds,pendingOperationId:publishedNatively?null:operationId,removed:e.remove===true,updatedAt:now,lastOperationId:operationId};
    tx.set('audit',e.auditId,canonical);
    receipts.push({auditId:e.auditId,revision,removed:e.remove===true});
   }
   for(const id of oldIds)if(!newIds.has(id))tx.remove('claim',id);
   for(const e of sorted)for(const c of newClaimGroups.get(e.auditId))tx.set('claim',c.claimId,{...c,auditId:e.auditId,revision:receipts.find(x=>x.auditId===e.auditId).revision,operationId});
   // The public operation identity is the initiating audit, not the lexically
   // first sorted audit. Sorting is only a deadlock-prevention detail.
   if(publishedNatively)await persistNativeModelCPublication20(tx,{operationId,auditId:entities[0].auditId,action,nativeEvents,now});
   tx.set('outbox',operationId,{operationId,auditId:entities[0].auditId,auditIds,entities:receipts,actorId,action,requestDigest:digest,snapshot:clone(projectionPlan),state:publishedNatively?'PROJECTED':'PENDING',createdAt:now,...(publishedNatively?{publication:'FIRESTORE_ONLY'}:{}),multi:true,...(modelCLifecycle===undefined?{}:{modelCLifecycle:clone(modelCLifecycle)})});
   return {operationId,replayed:false,state:publishedNatively?'PROJECTED':'PENDING',entities:receipts};
  });
 }
 async function commitRealizedHours({auditId,operationId,actorId,expectedRevision,oldHours,newHours,projectionPlan,native=false}){
  assertPilotWrite([auditId]);
  if(!validId(auditId)||!validId(operationId)||!validId(actorId)||!(expectedRevision===null||Number.isSafeInteger(expectedRevision)&&expectedRevision>=0)||
     !Number.isFinite(oldHours)||!Number.isFinite(newHours)||newHours<=0||!Number.isInteger(newHours*4)||!native&&oldHours===newHours||
     projectionPlan?.auditId!==auditId)throw Error('REALIZED_HOURS_TRANSACTION_INPUT_INVALID');
  if(productionRealizedHours&&!native)throw Error('REALIZED_HOURS_PROD_NATIVE_REQUIRED');
  if(native&&!productionRealizedHours&&(projectId!=='audit-management-system-dev'||prefix!=='ams_planning_20_dev'))
   throw Error('REALIZED_HOURS_NATIVE_DEV_REQUIRED');
  const action='REALIZED_HOURS',requestDigest=hex(JSON.stringify({auditId,actorId,expectedRevision,oldHours,newHours,projectionPlan}));
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId),replay=await tx.get('outbox',operationId);
   if(replay){
    if(replay.value.requestDigest!==requestDigest||replay.value.action!==action)throw Error('REALIZED_HOURS_REPLAY_CONFLICT');
    return {operationId,replayed:true,state:replay.value.state,revision:replay.value.revision};
   }
   const current=old?.value;
   if(current?(current.removed!==true||current.snapshot?.status!=='Completed'||current.snapshot?.identityRetired===true||
      current.claimIds?.length||current.pendingOperationId||!native&&current.revision!==expectedRevision):expectedRevision!==null)
    throw Error('REALIZED_HOURS_COMPLETED_REVISION_CONFLICT');
   if(native){
    const key=rotationRealizedAuditDocumentId20(auditId);
    const archive=(await tx.get('rotation',key))?.value??(await tx.get('migratedRotation',key))?.value;
    if(!isValidRotationRealizedAudit20(archive)||archive.auditId!==auditId)
     throw Error('REALIZED_HOURS_ARCHIVE_REQUIRED');
    if((current?.snapshot.hoursDedicated??0)!==oldHours)throw Error('STALE_REALIZED_HOURS');
    if(oldHours===newHours)return {operationId,state:'PROJECTED',changed:false};
    const revision=(current?.revision??-1)+1,now=new Date().toISOString();
    const snapshot={...current?.snapshot,auditId,status:'Completed',hoursDedicated:newHours};
    const archived=current??{auditId,removed:true,auditorId:null,blocks:[],claimIds:[]};
    const payload={auditId,actorId,oldHoursDedicated:oldHours,newHoursDedicated:newHours,
     companyUid:archive.companyUid,completedAt:archive.completedAt,type:'COMPLETED_HOURS_OVERRIDE'};
    await persistNativeModelCPublication20(tx,{operationId,auditId,action,now,
     nativeEvents:[{kind:'MODEL_C_AUDIT_TRAIL',payload}]});
    tx.set('audit',auditId,{...archived,revision,snapshot,pendingOperationId:null,lastOperationId:operationId,updatedAt:now});
    tx.set('outbox',operationId,{auditId,operationId,actorId,action,revision,requestDigest,snapshot,
     state:'PROJECTED',publication:'FIRESTORE_ONLY',createdAt:now});
    return {operationId,state:'PROJECTED',revision};
   }
   if(current?.snapshot.hoursDedicated!==undefined&&current.snapshot.hoursDedicated!==oldHours)
    throw Error('STALE_REALIZED_HOURS');
   const revision=(expectedRevision??-1)+1,now=new Date().toISOString();
   const archived=current??{auditId,removed:true,auditorId:null,blocks:[],claimIds:[],snapshot:{auditId,status:'Completed'}};
   tx.set('audit',auditId,{...archived,revision,snapshot:{...archived.snapshot,hoursDedicated:newHours},pendingOperationId:operationId,lastOperationId:operationId,updatedAt:now});
   tx.set('outbox',operationId,{auditId,operationId,actorId,action,revision,requestDigest,snapshot:clone(projectionPlan),state:'PENDING',createdAt:now});
   return {operationId,replayed:false,state:'PENDING',revision};
  });
 }
 async function seed({auditId,snapshot,auditorId,blocks=[]}){
  if(!validId(auditId)||!snapshot||typeof snapshot!=='object'||snapshot.auditId!==auditId||!/^([a-f0-9]{24})$/.test(str(snapshot.sourceRevision)))throw Error('PLANNING_BACKFILL_SOURCE_INVALID');
  const newClaims=claimsFor(blocks,auditorId),ids=newClaims.map(x=>x.claimId);
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId);
   if(old){
    if(old.value.revision===0&&old.value.snapshot?.sourceRevision===snapshot.sourceRevision&&JSON.stringify(old.value.snapshot)===JSON.stringify(snapshot)&&JSON.stringify(old.value.claimIds||[])===JSON.stringify(ids))return {seeded:false,idempotent:true};
    throw Error('PLANNING_BACKFILL_EXISTING_CANONICAL');
   }
   for(const claim of newClaims){
    if(await tx.get('claim',claim.claimId))throw Error('PLANNING_BACKFILL_SLOT_COLLISION');
   }
   const canonical={auditId,revision:0,snapshot:clone(snapshot),auditorId:auditorId||null,blocks:clone(blocks),claimIds:ids,pendingOperationId:null,backfilledAt:new Date().toISOString(),lastOperationId:null};
   tx.set('audit',auditId,canonical);
   for(const claim of newClaims)tx.set('claim',claim.claimId,{...claim,auditId,revision:0,operationId:'BACKFILL'});
   return {seeded:true,idempotent:false,claimCount:ids.length};
  });
 }
 /** DEV shape upgrade for legacy snapshots: adds Grid headers/row/sourceRow only.
  * Revision, claims, blocks and lastOperationId stay untouched; no outbox, so no Sheets projection.
  */
 async function upgradeSnapshotShape({auditId,expectedRevision,sourceRow,headers,row}){
  if(!validId(auditId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!Number.isSafeInteger(sourceRow)||sourceRow<2||
     !Array.isArray(headers)||!headers.length||!Array.isArray(row)||!row.length)throw Error('PLANNING_SHAPE_UPGRADE_INPUT_INVALID');
  return transaction(async tx=>{
   const old=await tx.get('audit',auditId),current=old?.value,s=current?.snapshot;
   if(!current||current.auditId!==auditId||s?.auditId!==auditId)throw Error('PLANNING_SHAPE_UPGRADE_AUDIT_MISSING');
   if(current.revision!==expectedRevision)throw Error('PLANNING_SHAPE_UPGRADE_REVISION_CONFLICT');
   if(Array.isArray(s.headers)&&Array.isArray(s.row)){
    if(s.sourceRow===sourceRow&&JSON.stringify(s.headers)===JSON.stringify(headers)&&JSON.stringify(s.row)===JSON.stringify(row))return {upgraded:false,seeded:false,idempotent:true};
    throw Error('PLANNING_SHAPE_UPGRADE_ALREADY_SHAPED');
   }
   if(current.removed===true||s.identityRetired===true||current.pendingOperationId)throw Error('PLANNING_SHAPE_UPGRADE_STATE_INVALID');
   tx.set('audit',auditId,{...current,snapshot:{...s,headers:clone(headers),row:clone(row),sourceRow,shapeUpgradedAt:new Date().toISOString()}});
   return {upgraded:true};
  });
 }
 async function setAllowSelfPlanning({auditId,operationId,actorId,expectedRevision,expectedSourceRevision,expectedValue,value}){
  if(!(productionNativeWorkflow||nativeDev&&databaseId==='(default)')||
     !validId(auditId)||!validId(operationId)||!validId(actorId)||!Number.isSafeInteger(expectedRevision)||
     !str(expectedSourceRevision)||typeof expectedValue!=='boolean'||typeof value!=='boolean')
   throw outcomeError('SELF_PLANNING_NATIVE_INPUT_INVALID','NOT_COMMITTED');
  const requestDigest=hex(JSON.stringify([auditId,actorId,expectedSourceRevision,expectedValue,value]));
  return transaction(async tx=>{
   const prior=(await tx.get('outbox',operationId))?.value;
   if(prior){
    if(prior.requestDigest!==requestDigest||prior.action!=='SELF_PLANNING'||prior.publication!=='FIRESTORE_ONLY')
     throw Error('SELF_PLANNING_NATIVE_REPLAY_CONFLICT');
    return {revision:prior.revision,replayed:true,state:'PROJECTED'};
   }
   const current=(await tx.get('audit',auditId))?.value;
   const snapshot=current?.snapshot;
   if(!current||current.removed||snapshot?.identityRetired||current.pendingOperationId||
      current.revision!==expectedRevision||snapshot?.status!=='Pending Planning'||
      snapshot.sourceRevision!==expectedSourceRevision||current.blocks?.length||current.claimIds?.length||
      !Array.isArray(snapshot.row)||!Array.isArray(snapshot.headers))
    throw Error('SELF_PLANNING_NATIVE_AUDIT_STATE_CHANGED');
   const columns=snapshot.headers.map((header,index)=>/^(allow )?self planning$/i.test(str(header))?index:-1).filter(index=>index>=0);
   if(columns.length!==1)throw Error('SELF_PLANNING_NATIVE_COLUMN_INVALID');
   const [column]=columns;
   const existing=['x','yes','true','1','ja'].includes(str(snapshot.row[column]).toLowerCase());
   if(existing!==expectedValue)throw Error('STALE_SELF_PLANNING_VALUE');
   if(existing===value)return {revision:current.revision,sourceRevision:expectedSourceRevision,unchanged:true,state:'PROJECTED'};
   const row=[...snapshot.row];row[column]=value?'Yes':'No';
   const revision=current.revision+1,now=new Date().toISOString();
   tx.set('audit',auditId,{...current,revision,snapshot:{...snapshot,row},updatedAt:now,lastOperationId:operationId});
   tx.set('outbox',operationId,{auditId,operationId,actorId,action:'SELF_PLANNING',revision,requestDigest,
    state:'PROJECTED',publication:'FIRESTORE_ONLY',createdAt:now,allowSelfPlanning:value});
   return {revision,state:'PROJECTED'};
  });
 }
 async function setPreassignedAuditor({auditId,auditorUid,expectedRevision,actorUid}){
  if(!validId(auditId)||!validId(actorUid)||typeof auditorUid!=='string'||
     auditorUid&&!validId(auditorUid)||!Number.isSafeInteger(expectedRevision))
   throw Error('PREASSIGNMENT_INPUT_INVALID');
  const result=await transaction(async tx=>{
   const current=(await tx.get('audit',auditId))?.value;
   if(!current||current.removed||current.snapshot?.status!=='Pending Planning'||current.pendingOperationId)
    throw Error('PREASSIGNMENT_AUDIT_STATE_CHANGED');
   if(current.revision!==expectedRevision){
    if(current.revision===expectedRevision+1&&current.preassignment?.auditorUid===auditorUid&&current.preassignment?.actorUid===actorUid)
     return {revision:current.revision,replayed:true};
    throw Error('PREASSIGNMENT_REVISION_CONFLICT');
   }
   if(current.preassignment?.auditorUid===auditorUid)return {revision:current.revision,replayed:true};
   const revision=current.revision+1;
   tx.set('audit',auditId,{...current,revision,preassignment:{auditorUid,actorUid,updatedAt:new Date().toISOString()}});
   return {revision};
  });
  return result.revision;
 }
 async function confirmFirstAddOn({auditId,scopeCode,expectedRevision,actorUid}){
  if(!validId(auditId)||!validId(actorUid)||!validId(scopeCode)||!Number.isSafeInteger(expectedRevision))
   throw Error('ADD_ON_CONFIRMATION_INPUT_INVALID');
  return transaction(async tx=>{
   const current=(await tx.get('audit',auditId))?.value;
   if(!current||current.removed||current.pendingOperationId||current.snapshot?.status!=='Pending Planning')
    throw Error('ADD_ON_CONFIRMATION_AUDIT_STATE_CHANGED');
   if(Object.hasOwn(current.snapshot.firstAddOnConfirmations??{},scopeCode))return current.revision;
   if(current.revision!==expectedRevision)throw Error('ADD_ON_CONFIRMATION_REVISION_CONFLICT');
   const revision=current.revision+1;
   tx.set('audit',auditId,{...current,revision,snapshot:{...current.snapshot,firstAddOnConfirmations:{
    ...current.snapshot.firstAddOnConfirmations,[scopeCode]:{actorUid,at:new Date().toISOString()}
   }}});
   return revision;
  });
 }
 async function markProjected({auditId,operationId,proof}){
  if(!validId(auditId)||!validId(operationId)||proof?.verified!==true||proof?.auditId!==auditId||typeof proof?.rowHash!=='string'||!/^[a-f0-9]{64}$/.test(proof.rowHash))throw Error('PLANNING_PROJECTION_EVIDENCE_REQUIRED');
  return transaction(async tx=>{
   const audit=await tx.get('audit',auditId),outbox=await tx.get('outbox',operationId);
   if(!audit||!outbox||outbox.value.auditId!==auditId)throw Error('PLANNING_PROJECTION_RECORD_MISSING');
   if(outbox.value.state==='PROJECTED'){
    if(outbox.value.proof?.rowHash!==proof.rowHash)throw Error('PLANNING_PROJECTION_PROOF_CONFLICT');
    return {state:'PROJECTED',replayed:true};
   }
   if(!['PENDING','UNCERTAIN'].includes(outbox.value.state)||audit.value.pendingOperationId!==operationId)throw Error('PLANNING_PROJECTION_STATE_CONFLICT');
   const related=outbox.value.multi===true?outbox.value.entities:[{auditId,revision:outbox.value.revision}];
   if(!Array.isArray(related)||!related.length||related.some(x=>!validId(x.auditId)||!Number.isSafeInteger(x.revision)))throw Error('PLANNING_MULTI_PROJECTION_INDEX_CORRUPT');
   const audited=new Map([[auditId,audit]]);
   for(const item of related)if(item.auditId!==auditId)audited.set(item.auditId,await tx.get('audit',item.auditId));
   for(const item of related){
    const row=audited.get(item.auditId);
    if(!row||row.value.pendingOperationId!==operationId||row.value.revision!==item.revision)throw Error('PLANNING_MULTI_PROJECTION_STATE_CONFLICT');
   }
   const now=new Date().toISOString();
   for(const item of related){
    const row=audited.get(item.auditId);
    tx.set('audit',item.auditId,{...row.value,pendingOperationId:null,lastProjectedOperationId:operationId,lastProjectedAt:now});
   }
   tx.set('outbox',operationId,{...outbox.value,state:'PROJECTED',projectedAt:now,proof:clone(proof)});
   return {state:'PROJECTED',replayed:false};
  });
 }
 async function markUncertain({auditId,operationId,reason}){
  if(!validId(auditId)||!validId(operationId))throw Error('PLANNING_OUTBOX_ID_REQUIRED');
  return transaction(async tx=>{
   const audit=await tx.get('audit',auditId),outbox=await tx.get('outbox',operationId);
   if(!audit||!outbox||outbox.value.auditId!==auditId||audit.value.pendingOperationId!==operationId)throw Error('PLANNING_OUTBOX_STATE_CONFLICT');
   if(outbox.value.state==='UNCERTAIN')return {state:'UNCERTAIN',replayed:true};
   if(outbox.value.state!=='PENDING')throw Error('PLANNING_OUTBOX_STATE_CONFLICT');
   tx.set('outbox',operationId,{...outbox.value,state:'UNCERTAIN',uncertainAt:new Date().toISOString(),reason:String(reason??'UNKNOWN').slice(0,120)});
   return {state:'UNCERTAIN',replayed:false};
  });
 }
  async function listDueExtensionNotifications({limit=20}={}){
  if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('EXT_NOTIFICATION_LIMIT_INVALID');
  const response=await request(base+':runQuery','POST',{structuredQuery:{
   from:[{collectionId:coll.notification}],
   where:{fieldFilter:{field:{fieldPath:'payload.nextAttemptAt'},op:'LESS_THAN_OR_EQUAL',value:{integerValue:String(Date.now())}}},
   orderBy:[{field:{fieldPath:'payload.nextAttemptAt'},direction:'ASCENDING'}],limit
  }});
  if(!response.ok)throw Error('EXT_NOTIFICATION_LIST_'+response.status);
  return (await response.json()).filter(row=>row.document).map(row=>decodeDoc(row.document).value.operationId);
 }
 async function claimExtensionNotification(operationId){
  return transaction(async tx=>{
   const note=(await tx.get('notification',operationId))?.value;
   if(!note||!Number.isSafeInteger(note.nextAttemptAt)||note.nextAttemptAt>Date.now())return {replayed:true};
   const operation=(await tx.get('outbox',operationId))?.value;
   if(operation?.state!=='PROJECTED'||operation.auditId!==note.auditId){
    tx.set('notification',operationId,{...note,nextAttemptAt:Date.now()+60_000});
    return null;
   }
   const leaseToken=randomUUID();
   const claim={...note,leaseToken,state:'DELIVERING',attempts:note.attempts+1,nextAttemptAt:Date.now()+5*60_000};
   tx.set('notification',operationId,claim);
   return {...claim,verifyOnly:note.state!=='PENDING'};
  }).then(claim=>claim?.replayed?null:claim);
 }
 async function assertExtensionNotificationLease(operationId,leaseToken){
  const note=(await get('notification',operationId))?.value;
  if(!leaseToken||note?.state!=='DELIVERING'||note.leaseToken!==leaseToken||note.nextAttemptAt<=Date.now())
   throw Error('EXT_NOTIFICATION_LEASE_LOST');
 }
 async function settleExtensionNotification(operationId,leaseToken,outcome){
  if(!['DELIVERED','RETRY','VERIFY'].includes(outcome))throw Error('EXT_NOTIFICATION_OUTCOME_INVALID');
  return transaction(async tx=>{
   const note=(await tx.get('notification',operationId))?.value;
   if(note?.state!=='DELIVERING'||note.leaseToken!==leaseToken)throw Error('EXT_NOTIFICATION_LEASE_LOST');
   const {leaseToken:token,nextAttemptAt,...content}=note;
   const next=outcome==='DELIVERED'?{...content,state:'DELIVERED',deliveredAt:new Date().toISOString()}:
    {...content,state:outcome==='RETRY'?'PENDING':'VERIFY',nextAttemptAt:Date.now()+Math.min(60,2**Math.min(note.attempts,6))*60_000};
   tx.set('notification',operationId,next);
   return {state:next.state};
  });
 }
 async function listNativeNotificationOverview(){
  const items=[];
  let pageToken='';
  for(let page=0;page<50;page++){
   const url=new URL(base+'/'+coll.nativeModelCEvent);
   url.searchParams.set('pageSize','100');
   for(const field of ['operationId','action','state','createdAt','nextAttemptAt','nextEvent','events','suppressedEvents','deliveryReceipts'])
    url.searchParams.append('mask.fieldPaths','payload.'+field);
   if(pageToken)url.searchParams.set('pageToken',pageToken);
   const response=await request(url.toString());
   if(!response.ok)throw Error('MODEL_C_EVENT_OVERVIEW_'+response.status);
   const data=await response.json();
   for(const doc of data.documents??[]){
    const note=decodeDoc(doc).value;
    for(const [index,event] of (note.events??[]).entries()){
     if(event.kind==='MODEL_C_AUDIT_TRAIL')continue;
     const {eventType,action,changes}=event.payload??{};
     const receipt=Boolean(note.deliveryReceipts?.[index]);
     const prior=index<(note.nextEvent??0);
     const suppressed=note.suppressedEvents?.includes(index);
     const state=receipt?'PROVIDER_ACCEPTED':suppressed?'SUPPRESSED':prior?'PROCESSED':
      note.state==='BLOCKED'&&index!==note.nextEvent?'BLOCKED_AFTER_PREVIOUS':note.state;
     const review=state==='AWAITING_MANAGER_RELEASE'?{operationId:note.operationId,auditId:event.payload.ecasBriefing.auditId,
      company:event.payload.ecasBriefing.company,reason:event.payload.ecasBriefing.ecasComment,action:note.action}:null;
     items.push({id:note.operationId+'_'+index,createdAt:note.createdAt,state,...(review?{review}:{}),
      notBefore:state==='PENDING'&&Number.isFinite(note.nextAttemptAt)?new Date(note.nextAttemptAt).toISOString():'',
      eventType:eventType||(action==='REJECT'?'AUDIT_REJECTED_BY_MANAGER':action==='EXT_APPLY'?'CB_EXTENSION_APPLIED':
       action==='EXT_UNDO'?'CB_EXTENSION_UNDONE':event.kind),
      scopeCode:event.kind==='MODEL_C_CERTIFICATION_NOTIFICATION'?changes?.[0]?.scopeCode??'':''});
    }
   }
   pageToken=data.nextPageToken||'';
   if(!pageToken)return items;
  }
  throw Error('MODEL_C_EVENT_OVERVIEW_TRUNCATED');
 }
 async function releaseEcasTransfer({operationId,actorUid,recipientEmail,reason}){
  if(projectId!=='audit-management-system-dev'||prefix!=='ams_planning_20_dev')throw Error('ECAS_RELEASE_DEV_REQUIRED');
  return transaction(async tx=>{
   const note=(await tx.get('nativeModelCEvent',operationId))?.value;
   const event=note?.events?.[0],payload=event?.payload;
   if(payload?.requiresManagerRelease!==true||!['TRANSFER','READJUST'].includes(note.action))throw Error('ECAS_RELEASE_NOT_FOUND');
   if(note.state!=='AWAITING_MANAGER_RELEASE'){
    if(payload.managerRelease?.actorUid===actorUid&&payload.recipientEmail===recipientEmail&&payload.ecasBriefing.ecasComment===reason)return {replayed:true};
    throw Error('ECAS_RELEASE_ALREADY_PROCESSED');
   }
   const audit=(await tx.get('audit',note.auditId))?.value;
   if(audit?.snapshot?.status!=='Accepted'||(note.action==='READJUST'?audit.ecasApprovalOperationId!==operationId:
    audit.snapshot.transferFollowup?.acceptanceOperationId+'_ECAS_RELEASE'!==operationId))
    throw Error('ECAS_RELEASE_AUDIT_CHANGED');
   const now=Date.now(),releasedAt=new Date(now).toISOString();
   const released={...payload,recipientEmail,managerRelease:{actorUid,recipientEmail,releasedAt},
    ecasBriefing:{...payload.ecasBriefing,ecasComment:reason}};
   tx.set('nativeModelCEvent',operationId,{...note,state:'PENDING',nextAttemptAt:now,ecasReadyAt:releasedAt,events:[{...event,payload:released}]});
   return {replayed:false};
  });
 }
 async function enqueueWeeklyDevNotification({role,dedupeKey,payload}={}){
  if(projectId!=='audit-management-system-dev'||prefix!=='ams_planning_20_dev'||
     !['MANAGER','AUDITOR'].includes(role)||!/^[a-f0-9]{64}$/.test(dedupeKey??'')||
     !payload?.subject?.startsWith('[DEV TEST] ')||typeof payload.body!=='string'||typeof payload.htmlBody!=='string'||
     Buffer.byteLength(JSON.stringify(payload),'utf8')>800_000)throw Error('WEEKLY_DIGEST_QUEUE_INPUT_INVALID');
  const operationId='WEEKLY_DEV_'+dedupeKey;
  return transaction(async tx=>{
   if(await tx.get('nativeModelCEvent',operationId))return {replayed:true};
   const now=Date.now();
   tx.set('nativeModelCEvent',operationId,{
    operationId,action:'WEEKLY_DIGEST',state:'PENDING',createdAt:new Date(now).toISOString(),nextAttemptAt:now,
    nextEvent:0,attempts:0,providerHistoryTracked:true,
    events:[{kind:'DEV_WEEKLY_NOTIFICATION',payload:{...payload,eventType:'WEEKLY_'+role+'_DIGEST',role}}]
   });
   return {replayed:false};
  });
 }
 async function listDueNativeModelCEvents({limit=20}={}){
  if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('MODEL_C_EVENT_LIMIT_INVALID');
  const response=await request(base+':runQuery','POST',{structuredQuery:{
   from:[{collectionId:coll.nativeModelCEvent}],
   where:{fieldFilter:{field:{fieldPath:'payload.nextAttemptAt'},op:'LESS_THAN_OR_EQUAL',value:{integerValue:String(Date.now())}}},
   orderBy:[{field:{fieldPath:'payload.nextAttemptAt'},direction:'ASCENDING'}],limit
  }});
  if(!response.ok)throw Error('MODEL_C_EVENT_LIST_'+response.status);
  return (await response.json()).filter(row=>row.document).map(row=>decodeDoc(row.document).value.operationId);
 }
 async function listDueEcasApprovalSources({limit=40}={}){
  const ids=await listDueNativeModelCEvents({limit});
  const notes=await Promise.all(ids.map(async id=>(await get('nativeModelCEvent',id))?.value));
  return notes.filter(note=>{
   const event=note?.events?.[note.nextEvent];
   return note?.state==='PENDING'&&note.nextAttemptAt<=Date.now()&&Array.isArray(note.events)&&note.nextEvent===note.events.length-1&&
    event?.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST'&&event.payload.ecasBriefing&&
    !note.suppressedEvents?.includes(note.nextEvent)&&!note.providerAttemptStartedAt?.[note.nextEvent];
  });
 }
 async function bundleEcasApprovalSources({sources,operationId,rendered,closesAt}={}){
  if(projectId!=='audit-management-system-dev'||prefix!=='ams_planning_20_dev'||
     !/^ECAS_BATCH_[a-f0-9]{64}$/.test(operationId??'')||!Array.isArray(sources)||!sources.length||sources.length>40||
     new Set(sources.map(note=>note.operationId)).size!==sources.length||
     (closesAt!==undefined&&(!Number.isSafeInteger(closesAt)||closesAt>Date.now()))||
     !rendered?.subject||!rendered?.body||!rendered?.htmlBody||Buffer.byteLength(JSON.stringify(rendered))>800_000)
   throw Error('ECAS_APPROVAL_BATCH_INVALID');
  return transaction(async tx=>{
   if(await tx.get('nativeModelCEvent',operationId))return {replayed:true};
   const current=await Promise.all(sources.map(note=>tx.get('nativeModelCEvent',note.operationId)));
   const now=Date.now();
   for(const [index,entry] of current.entries()){
    const note=entry?.value,expected=sources[index];
    const event=note?.events?.[note.nextEvent];
    if(!note||note.state!=='PENDING'||note.nextAttemptAt>now||note.nextEvent!==expected.nextEvent||
       note.nextEvent!==note.events?.length-1||event?.payload?.eventType!=='ECAS_AUDIT_APPROVAL_DIGEST'||!event.payload.ecasBriefing||
     note.attempts!==expected.attempts||note.ecasReadyAt!==expected.ecasReadyAt||note.providerAttemptStartedAt?.[note.nextEvent]||
       note.suppressedEvents?.includes(note.nextEvent)||
       !isDeepStrictEqual(note.events[note.nextEvent],expected.events[expected.nextEvent]))
     throw Error('ECAS_APPROVAL_BATCH_SOURCE_CHANGED');
   }
   for(const {value:note} of current){
    const {nextAttemptAt,...source}=note;
    tx.set('nativeModelCEvent',note.operationId,{...source,state:'BUNDLED',batchOperationId:operationId});
   }
   tx.set('nativeModelCEvent',operationId,{
    operationId,action:'ECAS_APPROVAL_BATCH',state:'PENDING',createdAt:sources[0].createdAt,nextAttemptAt:now,
    nextEvent:0,attempts:0,providerHistoryTracked:true,
    events:[{kind:'DEV_ECAS_APPROVAL_BATCH',payload:{...rendered,eventType:'ECAS_AUDIT_APPROVAL_DIGEST',
     ...(closesAt===undefined?{}:{closesAt}),
     sourceOperationIds:sources.map(note=>note.operationId)}}]
   });
   return {replayed:false};
  });
 }
 async function claimNativeModelCEvent(operationId){
  return transaction(async tx=>{
   const note=(await tx.get('nativeModelCEvent',operationId))?.value;
   const now=Date.now();
   if(!note||!['PENDING','DELIVERING'].includes(note.state)||!Number.isSafeInteger(note.nextAttemptAt)||note.nextAttemptAt>now)
    return {replayed:true};
   const claim={...note,leaseToken:randomUUID(),state:'DELIVERING',attempts:note.attempts+1,nextAttemptAt:now+5*60_000};
   tx.set('nativeModelCEvent',operationId,claim);
   return claim;
  }).then(claim=>claim?.replayed?null:claim);
 }
 async function readNativeModelCEvent(operationId){
  return clone((await get('nativeModelCEvent',operationId))?.value??null);
 }
 async function beginNativeModelCProviderAttempt(operationId,leaseToken,index){
  return transaction(async tx=>{
   const note=(await tx.get('nativeModelCEvent',operationId))?.value,now=Date.now();
   if(!leaseToken||note?.state!=='DELIVERING'||note.leaseToken!==leaseToken||
      note.nextAttemptAt<=now||note.nextEvent!==index)throw Error('MODEL_C_EVENT_LEASE_LOST');
   const first=note.providerAttemptStartedAt?.[index];
   if(Number.isFinite(first))return first;
   const start=note.attempts===1||note.providerHistoryTracked===true?now:Date.parse(note.createdAt);
   if(!Number.isFinite(start))throw Error('MODEL_C_EVENT_PROVIDER_START_INVALID');
   tx.set('nativeModelCEvent',operationId,{...note,providerAttemptStartedAt:{...note.providerAttemptStartedAt,[index]:start}});
   return start;
  });
 }
 async function settleNativeModelCEvent(operationId,leaseToken,nextEvent,outcome,providerMessageId){
  if(!['ADVANCE','SUPPRESS','RETRY','BLOCKED','DEFER'].includes(outcome))throw Error('MODEL_C_EVENT_OUTCOME_INVALID');
  return transaction(async tx=>{
   const note=(await tx.get('nativeModelCEvent',operationId))?.value;
   if(!leaseToken||note?.state!=='DELIVERING'||note.leaseToken!==leaseToken||note.nextAttemptAt<=Date.now())
    throw Error('MODEL_C_EVENT_LEASE_LOST');
   const advance=outcome==='ADVANCE'||outcome==='SUPPRESS';
   if(nextEvent!==note.nextEvent+(advance?1:0)||nextEvent>note.events.length)
    throw Error('MODEL_C_EVENT_CURSOR_INVALID');
   const {leaseToken:token,nextAttemptAt,...content}=note;
   const deliveryReceipts=outcome==='ADVANCE'&&providerMessageId?{...note.deliveryReceipts,[note.nextEvent]:providerMessageId}:note.deliveryReceipts;
   const receipts=deliveryReceipts?{deliveryReceipts}:{};
   const suppressedEvents=outcome==='SUPPRESS'?[...(note.suppressedEvents??[]),note.nextEvent]:note.suppressedEvents??[];
   const nextIsEcas=advance&&note.events[nextEvent]?.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST'&&
    note.events[nextEvent]?.payload?.ecasBriefing;
   const advanced={...note,...receipts,nextEvent,suppressedEvents,...(nextIsEcas?{ecasReadyAt:new Date().toISOString()}: {})};
   let next=advanced;
   if(advance&&nextEvent===note.events.length){
    const suppressedNotice=suppressedEvents.length>0&&note.events.every((event,index)=>
     event.kind==='MODEL_C_AUDIT_TRAIL'||suppressedEvents.includes(index));
    next={...content,...receipts,nextEvent,suppressedEvents,
     state:suppressedNotice?'SUPPRESSED':deliveryReceipts?'PROVIDER_ACCEPTED':'PROCESSED',settledAt:new Date().toISOString()};
   }
   if(outcome==='RETRY')
    next={...content,state:'PENDING',nextAttemptAt:Date.now()+Math.min(60,2**Math.min(note.attempts,6))*60_000};
   if(outcome==='DEFER'){
    const now=Date.now();
    if(!Number.isSafeInteger(providerMessageId)||providerMessageId<=now||providerMessageId>now+86400_000)
     throw Error('MODEL_C_EVENT_DEFER_INVALID');
    next={...content,state:'PENDING',nextAttemptAt:providerMessageId,
     providerHistoryTracked:note.providerHistoryTracked===true||note.attempts===1};
   }
   if(outcome==='BLOCKED')
    next={...content,state:'BLOCKED'};
   if(next.state==='PROVIDER_ACCEPTED'&&note.events[note.nextEvent]?.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST'){
    const sourceIds=note.events[note.nextEvent].payload.sourceOperationIds;
    const sources=Array.isArray(sourceIds)?await Promise.all(sourceIds.map(async id=>(await tx.get('nativeModelCEvent',id))?.value)):[note];
    for(const source of sources){
     if(source?.action!=='READJUST'||!source.auditId)continue;
     const audit=(await tx.get('audit',source.auditId))?.value;
     const adjustment=audit?.snapshot?.readyAdjustment;
     if(adjustment?.state==='ECAS_PENDING'&&adjustment.ecasOperationId===source.operationId)
      tx.set('audit',source.auditId,{...audit,snapshot:{...audit.snapshot,readyAdjustment:{...adjustment,state:'ECAS_SENT'}}});
    }
   }
   tx.set('nativeModelCEvent',operationId,next);
   return {state:next.state};
  });
 }
 async function createStandaloneModelCVisit(input){
  if(projectId!=='audit-management-system-dev'||databaseId!=='(default)'||prefix!=='ams_planning_20_dev')
   throw outcomeError('MODEL_C_STANDALONE_DEV_REQUIRED','NOT_COMMITTED');
  return transaction(tx=>materializeStandaloneModelCVisit20(tx,input));
 }
 async function readCertificateFollowupCompany(auditId){
  if(!validId(auditId))return '';
  const key=rotationRealizedAuditDocumentId20(auditId);
  const record=(await get('rotation',key))?.value??(await get('rotationImported',key))?.value;
  const {sheetImport,...base}=record??{};
  return isValidRotationRealizedAudit20(base)&&base.auditId===auditId?base.companyUid:'';
 }
 async function saveFirstCertificationDates(tx,companyUid,items){
  if(!items.length)return;
  const meta=(await tx.get('referenceMeta','company_scopes'))?.value;
  const fields=['Company_UID','ScopeCode','Certificate_Birthday'];
  const columns=fields.map(field=>meta?.headers?.indexOf(field)??-1);
  if(meta?.stale||columns.some(index=>index<0)||!Number.isSafeInteger(meta.revision))
   throw Error('FIRST_CERTIFICATION_SOURCE_UNAVAILABLE');
  let changed=false;
  for(const item of items){
   const current=await tx.get('companyScopeReference',item.id);
   const cells=current?.value.cells;
   if(cells?.[columns[0]]!==companyUid||cells[columns[1]]!==item.scopeCode)
    throw Error('FIRST_CERTIFICATION_SCOPE_CHANGED');
   const recorded=companyFirstCertificationDate20(cells[columns[2]]);
   if(recorded&&recorded!==item.date)throw Error('FIRST_CERTIFICATION_DATE_ALREADY_SET');
   if(recorded)continue;
   const next=cells.slice();next[columns[2]]=item.date;
   tx.set('companyScopeReference',item.id,{...current.value,cells:next});
   changed=true;
  }
  if(changed)tx.set('referenceMeta','company_scopes',{...meta,revision:meta.revision+1,lastWriter:'CLOUD_RUN_CERTIFICATE_FOLLOWUP'});
 }
 async function startHistoricalCertificateFollowup({auditId,actorId,operationId,scopes,executedThrough,alertFrom,validThrough={},closedScopes={},firstCertifications=[]}){
  if(!(productionNativeWorkflow||(nativeDev&&databaseId==='(default)'))||
     ![auditId,actorId,operationId].every(validId)||!Array.isArray(scopes)||!scopes.length||
     scopes.some(({code,slot})=>!validId(code)||!validId(slot)))throw Error('CERTIFICATE_FOLLOWUP_INPUT_INVALID');
  const action='CERTIFICATE_FOLLOWUP_STARTED';
  return transaction(async tx=>{
   const replay=(await tx.get('outbox',operationId))?.value;
   if(replay){
    if(replay.action!==action||replay.auditId!==auditId||replay.actorId!==actorId)throw Error('CERTIFICATE_FOLLOWUP_REPLAY_CONFLICT');
    return {auditId,state:replay.followupState,replayed:true};
   }
   const historyId=rotationRealizedAuditDocumentId20(auditId);
   const [parent,live,imported]=await Promise.all([
    tx.get('audit',auditId),tx.get('rotation',historyId),tx.get('rotationImported',historyId)
   ]);
   if(live&&imported&&stableRotationAudit(live.value)!==stableRotationAudit(imported.value))
    throw Error('CERTIFICATE_HISTORICAL_AUDIT_HISTORY_CONFLICT');
   const audit=parent?.value,realized=live?.value??imported?.value;
   const {sheetImport,...baseRealized}=realized??{};
   if(!isValidRotationRealizedAudit20(baseRealized)||realized.auditId!==auditId||!realized.companyUid||
      scopes.some(({slot})=>!realized.scopeSlots.includes(slot))||audit&&(!audit.removed||audit.snapshot?.status!=='Completed'||
       audit.snapshot.certificateFollowup||audit.pendingOperationId))
    throw Error('CERTIFICATE_HISTORICAL_AUDIT_INELIGIBLE');
   const at=new Date().toISOString(),state=scopes.some(({code})=>!Object.hasOwn(validThrough,code)&&!Object.hasOwn(closedScopes,code))?'PENDING':
    Object.keys(validThrough).length?'CONFIRMED':'CLOSED';
   await saveFirstCertificationDates(tx,realized.companyUid,firstCertifications);
   const source=audit??{auditId,removed:true,blocks:[],claimIds:[],auditorId:null,pendingOperationId:null};
   tx.set('audit',auditId,{...source,revision:(audit?.revision??-1)+1,lastOperationId:operationId,updatedAt:at,
    snapshot:{auditId,status:'Completed',...audit?.snapshot,certificateFollowup:{
     state,mode:'HISTORICAL_RECORD_ONLY',companyUid:realized.companyUid,scopeCodes:scopes.map(({code})=>code),
     executedThrough,alertFrom,validThrough,closedScopes,actorId,at}}});
   tx.set('outbox',operationId,{auditId,actorId,operationId,action,state:'PROJECTED',publication:'FIRESTORE_ONLY',
    followupState:state,auditIds:[auditId],...(firstCertifications.length?{firstCertifications}:{}),createdAt:at});
   return {auditId,state,replayed:false};
  });
 }
 async function settleCertificateFollowup({auditId,actorId,operationId,expectedRevision,validThrough,closedScopes={},successors=[],created=[],links=[],reused=[],firstCertifications=[]}){
  if(!(productionNativeWorkflow||(nativeDev&&databaseId==='(default)'))||
     ![auditId,actorId,operationId].every(validId))throw Error('CERTIFICATE_FOLLOWUP_INPUT_INVALID');
  const action='CERTIFICATE_CONFIRMED';
  return transaction(async tx=>{
   const replay=(await tx.get('outbox',operationId))?.value;
   if(replay){
    if(replay.action!==action||replay.auditId!==auditId||replay.actorId!==actorId)throw Error('CERTIFICATE_FOLLOWUP_REPLAY_CONFLICT');
    return {auditId,state:replay.followupState,replayed:true};
   }
   const [parent,context]=await Promise.all([tx.get('audit',auditId),tx.get('modelCAuditContext',auditId)]);
   const audit=parent?.value,followup=audit?.snapshot?.certificateFollowup,companyUid=followup?.companyUid;
   if(!audit||audit.revision!==expectedRevision||!audit.removed||audit.snapshot.status!=='Completed'||followup?.state!=='PENDING')
    throw Error('CERTIFICATE_FOLLOWUP_STATE_CHANGED');
   const at=new Date().toISOString(),state=followup.scopeCodes.some(code=>!Object.hasOwn(validThrough,code)&&!Object.hasOwn(closedScopes,code))?'PENDING':
    Object.keys(validThrough).length?'CONFIRMED':'CLOSED';
   await saveFirstCertificationDates(tx,companyUid,firstCertifications);
   if(followup.mode==='HISTORICAL_RECORD_ONLY'){
    if(successors.length||created.length||links.length||reused.length)throw Error('CERTIFICATE_HISTORICAL_RENEWAL_REQUIRES_REVIEW');
   }else{
    if(!hasVerifiedModelCWriterFence(auditId,context?.value)||context.value.lifecycleStatus!=='COMPLETED'||context.value.companyUid!==companyUid)
     throw Error('CERTIFICATE_FOLLOWUP_STATE_CHANGED');
    for(const id of followup.obligationIds){
     const current=(await tx.get('modelCObligation',id))?.value;
     if(!current||current.auditId!==auditId||current.companyUid!==companyUid||current.obligationState!=='COMPLETED')
      throw Error('CERTIFICATE_FOLLOWUP_OBLIGATION_CHANGED');
     const certificateDate=validThrough[current.scopeCode],closure=closedScopes[current.scopeCode];
     if(certificateDate||closure)tx.set('modelCObligation',id,{...current,
      ...(certificateDate?{certificateValidThrough:certificateDate}:{certificateOutcome:'CLOSED',certificateClosureReason:closure}),
      revision:current.revision+1,lastPlanningOperationId:operationId});
    }
    await verifyReusedModelCSuccessors30(tx,companyUid,reused);
    for(const child of successors){
     if(await tx.get('audit',child.auditId))throw Error('CERTIFICATE_FOLLOWUP_SUCCESSOR_EXISTS');
     tx.set('audit',child.auditId,{auditId:child.auditId,revision:0,removed:false,blocks:[],claimIds:[],
      auditorId:null,pendingOperationId:null,lastOperationId:operationId,updatedAt:at,snapshot:child.nextSnapshot});
    }
    await writeModelCSuccessors20(tx,{companyUid,successors,created,links,context:context.value,operationId});
   }
   tx.set('audit',auditId,{...audit,revision:audit.revision+1,lastOperationId:operationId,updatedAt:at,
    snapshot:{...audit.snapshot,certificateFollowup:{...followup,state,validThrough,closedScopes,actorId,at}}});
   tx.set('outbox',operationId,{auditId,actorId,operationId,action,state:'PROJECTED',publication:'FIRESTORE_ONLY',
    followupState:state,auditIds:[auditId,...successors.map(item=>item.auditId)],
    ...(firstCertifications.length?{firstCertifications}:{}),createdAt:at});
   return {auditId,state,replayed:false};
  });
 }
 async function commitSheetAuditImport(plan,digest,{previewOnly=false}={}){
  if(!['audit-management-system-dev','audit-management-system-2-prod'].includes(projectId)||
     databaseId!=='ams-release-check'||(!nativeDev&&!productionNativeWorkflow))
   throw outcomeError('AUDIT_IMPORT_REHEARSAL_DATABASE_REQUIRED','NOT_COMMITTED');
  if(previewOnly)return writeSheetAuditImport20({get,businessIdentityEnabled},plan,digest,{previewOnly:true});
  return transaction(tx=>writeSheetAuditImport20(tx,plan,digest));
 }
 async function commitCompanyScopeAudit(input){
  if(!nativeWorkflow||databaseId!=='(default)')
   throw outcomeError('COMPANY_SCOPE_AUDIT_NATIVE_DATABASE_REQUIRED','NOT_COMMITTED');
  const {operationId,actorId,auditId,obligationId:seriesId,companyUid,scopeCode,destination,sourceAuditId,
   expectedRevision,referenceVersions,relation,obligation,hoursOverride}=input;
  const requiredIds=[operationId,actorId,auditId,seriesId,companyUid,scopeCode,relation?.row?.key,...(sourceAuditId?[sourceAuditId]:[])];
  if(requiredIds.some(id=>!validId(id))||!['NEW','EXISTING'].includes(destination)||
     destination==='EXISTING'&&sourceAuditId!==auditId||!Array.isArray(referenceVersions)||!referenceVersions.length||
     obligation?.scopeCode!==scopeCode||obligation?.companyUid!==companyUid)
   throw outcomeError('COMPANY_SCOPE_AUDIT_EVIDENCE_REQUIRED','NOT_COMMITTED');
  const requestDigest=hex(JSON.stringify(input));
  return transaction(async tx=>{
   const replay=(await tx.get('outbox',operationId))?.value;
   if(replay){
    if(replay.requestDigest!==requestDigest)throw Error('COMPANY_SCOPE_AUDIT_REPLAY_CONFLICT');
    return {auditId,obligationId:replay.obligationId??seriesId,replayed:true};
   }
   const [target,context,source,originalObligation,series,existingRelation,priorTrail,existingOverride]=await Promise.all([
    tx.get('audit',auditId),tx.get('modelCAuditContext',auditId),sourceAuditId?tx.get('modelCAuditContext',sourceAuditId):null,
    tx.get('modelCObligation',seriesId),nativeDev?tx.get('companyScopeAuditSeries',seriesId):null,
    tx.get('companyScopeReference',relation.row.key),
    tx.get('companyScopeAuditTrail',operationId),
    hoursOverride?tx.get('companyScopeHoursReference',hoursOverride.key):null
   ]);
   const references=new Map();
   for(const {table,updateTime} of referenceVersions){
    const ref=await tx.get('referenceMeta',table);
    if(!ref||ref.updateTime!==updateTime||ref.value.stale)throw Error('COMPANY_SCOPE_AUDIT_REFERENCE_CHANGED');
    references.set(table,ref.value);
   }
   const reference=references.get('company_scopes');
   const relationHeaders=reference&&companyScopeAuditReferenceHeaders20(reference.headers);
   if(reference&&relationHeaders!==reference.headers&&(reference.rowCount!==0||!relation.create))
    throw Error('COMPANY_SCOPE_RELATION_SCHEMA_UNVERIFIED');
   const field=(row,name)=>row?.cells?.[relationHeaders?.indexOf(name)];
   const canonicalRelation=existingRelation?.value??relation.row;
   if(!reference||field(canonicalRelation,'Company_UID')!==companyUid||field(canonicalRelation,'ScopeCode')!==scopeCode||
      field(canonicalRelation,'Active')!=='YES'||Boolean(existingRelation)===relation.create||
      sourceAuditId&&(!hasVerifiedModelCWriterFence(sourceAuditId,source?.value)||source.value.companyUid!==companyUid)||
      Boolean(target)!==(destination==='EXISTING')||Boolean(context)!==Boolean(target)||
      target&&target.value.revision!==expectedRevision||!nativeDev&&originalObligation||priorTrail)
    throw Error('COMPANY_SCOPE_AUDIT_STATE_CHANGED');
   if(target&&(context.value.lifecycleStatus!=='PENDING_PLANNING'||context.value.companyUid!==companyUid||
      !hasVerifiedModelCWriterFence(auditId,context.value)||!Array.isArray(context.value.obligationIds)))
    throw Error('COMPANY_SCOPE_AUDIT_TARGET_CONTEXT_UNVERIFIED');
   const latestId=series?.value?.obligationId;
   if(series&&(!validId(latestId)||series.value.companyUid!==companyUid||series.value.scopeCode!==scopeCode||!originalObligation))
    throw Error('COMPANY_SCOPE_AUDIT_STATE_CHANGED');
   const previous=series?await tx.get('modelCObligation',latestId):originalObligation;
   if(series&&!previous)throw Error('COMPANY_SCOPE_AUDIT_STATE_CHANGED');
   let obligationId=seriesId;
   if(previous){
    const item=previous.value;
    if(item.companyUid!==companyUid||item.scopeCode!==scopeCode)throw Error('COMPANY_SCOPE_AUDIT_STATE_CHANGED');
    if(item.linkState!=='INACTIVE'||item.pendingProjectionId||
       !['COMPLETED','CANCELLED','REJECTED'].includes(item.obligationState))
     throw Error('COMPANY_SCOPE_AUDIT_ALREADY_OPEN');
    obligationId='OB-CS-'+hex(JSON.stringify([seriesId,operationId])).slice(0,32);
    if(await tx.get('modelCObligation',obligationId))throw Error('COMPANY_SCOPE_AUDIT_STATE_CHANGED');
   }
   const writerFreezeEvidenceRef=source?.value.writerFreezeEvidenceRef??'NATIVE_FIRESTORE_COMPANY_SCOPE_AUDIT:'+operationId;
   const {snapshot}=prepareCompanyScopeAuditDestination20({...input,audit:target?.value});
   const obligationIds=[...(context?.value?.obligationIds??[]),obligationId];
   const revision=(target?.value?.revision??-1)+1,createdAt=new Date().toISOString();
   if(relation.create){
    tx.set('companyScopeReference',relation.row.key,relation.row);
    tx.set('referenceMeta','company_scopes',{...reference,headers:relationHeaders,rowCount:reference.rowCount+1,
     revision:reference.revision+1,lastWriter:'CLOUD_RUN_COMPANY_SCOPE_AUDIT'});
   }
   if(hoursOverride){
    const metadata=references.get('company_scope_hours');
    if(!metadata||existingOverride||!validId(hoursOverride.key))throw Error('COMPANY_HOURS_SCHEMA_UNAVAILABLE');
    tx.set('companyScopeHoursReference',hoursOverride.key,hoursOverride);
    tx.set('referenceMeta','company_scope_hours',{...metadata,rowCount:metadata.rowCount+1,
     revision:metadata.revision+1,lastWriter:'CLOUD_RUN_COMPANY_SCOPE_AUDIT'});
   }
   tx.set('audit',auditId,{...target?.value,auditId,revision,snapshot:{...snapshot,obligationIds},removed:false,
    blocks:[],claimIds:[],auditorId:null,pendingOperationId:null,lastOperationId:operationId,updatedAt:createdAt});
   tx.set('modelCObligation',obligationId,{...obligation,obligationId,auditId,revision:0,linkState:'ACTIVE',
    obligationState:'LINKED_TO_VISIT',writerFenceVerified:true,writerFreezeEvidenceRef});
   if(previous)tx.set('companyScopeAuditSeries',seriesId,{companyUid,scopeCode,obligationId});
   tx.set('modelCAuditContext',auditId,{...context?.value,auditId,companyUid,lifecycleStatus:'PENDING_PLANNING',
    obligationIds,writerFenceVerified:true,writerFreezeEvidenceRef});
   tx.set('outbox',operationId,{operationId,auditId,obligationId,actorId,action:'COMPANY_SCOPE_AUDIT',revision,requestDigest,
    state:'PROJECTED',publication:'FIRESTORE_ONLY',createdAt});
   tx.set('companyScopeAuditTrail',operationId,{id:operationId,actorUid:actorId,entityUid:companyUid,
    action:'COMPANY_SCOPE_AUDIT',auditId,scopeCode,obligationId,destination,at:createdAt});
   return {auditId,obligationId,replayed:false};
  });
 }
 async function readPlanningSwap(id){
  return (await get('planningSwap',id))?.value??null;
 }
 async function listPlanningSwaps(actor){
  const result=[];
  let pageToken='';
  for(let page=0;page<20;page++){
   const url=new URL(base+'/'+coll.planningSwap);
   url.searchParams.set('pageSize','100');
   if(pageToken)url.searchParams.set('pageToken',pageToken);
   const response=await request(url.toString());
   if(!response.ok)throw Error('SWAP_PROPOSAL_LIST_FAILED');
   const data=await response.json();
   for(const doc of data.documents||[]){
    const proposal=decodeDoc(doc).value;
    if(actor.role==='manager'?['AWAITING_ACKNOWLEDGEMENT','CONFIRMED'].includes(proposal.status):
      proposal.status==='AWAITING_ACKNOWLEDGEMENT'&&proposal.requiredAuditorUids.includes(actor.auditorId)&&
      !proposal.acknowledgedAuditorUids.includes(actor.auditorId))
     result.push(actor.role==='manager'?{...proposal,requiredCount:proposal.requiredAuditorUids.length,acknowledgedCount:proposal.acknowledgedAuditorUids.length}:{
      operationId:proposal.operationId,auditA:proposal.auditA,auditB:proposal.auditB,status:proposal.status,
      createdAt:proposal.createdAt,afterA:proposal.blocksA,afterB:proposal.blocksB,
      internalReason:proposal.internalReason??'',acknowledged:false
     });
   }
   pageToken=data.nextPageToken;
   if(!pageToken){
    if(actor.role==='manager'||!result.length)return result;
    const ids=[...new Set(result.flatMap(item=>[item.auditA,item.auditB]))];
    const current=new Map();
    for(let i=0;i<ids.length;i+=100){
     for(const {auditId,value} of await batchGetAudits(ids.slice(i,i+100))){
      if(!value.removed&&Array.isArray(value.blocks))
       current.set(auditId,value.blocks.map(({date,start,end})=>({date,start,end})));
     }
    }
    return result.map(item=>({...item,beforeA:current.get(item.auditA),beforeB:current.get(item.auditB)}));
   }
  }
  throw Error('SWAP_PROPOSAL_LIST_LIMIT');
 }
 async function createPlanningSwap(input){
  const internalReason=typeof input.internalReason==='string'?input.internalReason.trim():'';
  const ecasComment=typeof input.ecasComment==='string'?input.ecasComment.trim():'';
  if(!internalReason||!ecasComment||internalReason.length>500||ecasComment.length>1000)
   throw Error('SWAP_REASONS_REQUIRED');
  const proposal={...input,internalReason,ecasComment};
  return transaction(async tx=>{
   const previous=(await tx.get('planningSwap',proposal.operationId))?.value;
   if(previous){
    if(previous.managerUid!==proposal.managerUid||previous.auditA!==proposal.auditA||previous.auditB!==proposal.auditB||
      previous.internalReason!==proposal.internalReason||previous.ecasComment!==proposal.ecasComment)
     throw Error('SWAP_PROPOSAL_CONFLICT');
    return {operationId:proposal.operationId,status:previous.status,replayed:true};
   }
   for(const id of [proposal.auditA,proposal.auditB]){
    const audit=(await tx.get('audit',id))?.value;
    if(!audit||audit.revision!==proposal.originalRevisions[id]||audit.pendingOperationId)
     throw Error('SWAP_CANONICAL_AUDIT_CHANGED');
   }
   tx.set('planningSwap',proposal.operationId,proposal);
   return {operationId:proposal.operationId,status:proposal.status};
  });
 }
 async function mutatePlanningSwap({operation,data,actor}){
  return transaction(async tx=>{
   const id=data.operationId,proposal=(await tx.get('planningSwap',id))?.value;
   if(!proposal)throw Error('SWAP_PROPOSAL_MISSING');
   const uid=actor.auditorId;
   let status,acknowledged=proposal.acknowledgedAuditorUids;
   if(operation==='withdraw'){
    if(actor.role!=='manager'||uid!==proposal.managerUid)throw Error('SWAP_MANAGER_REQUIRED');
    if(proposal.status==='WITHDRAWN')return {status:proposal.status,replayed:true};
    if(!['AWAITING_ACKNOWLEDGEMENT','CONFIRMED'].includes(proposal.status))throw Error('SWAP_PROPOSAL_TERMINAL');
    status='WITHDRAWN';
   }else{
    if(actor.role!=='auditor'||!proposal.requiredAuditorUids.includes(uid))throw Error('SWAP_AUDITOR_REQUIRED');
    if(data.decision==='ACKNOWLEDGE'&&acknowledged.includes(uid))return {status:proposal.status,replayed:true};
    if(proposal.status!=='AWAITING_ACKNOWLEDGEMENT')throw Error('SWAP_PROPOSAL_TERMINAL');
    if(data.decision==='DECLINE')status='DECLINED';
    else if(data.decision==='ACKNOWLEDGE'){
     acknowledged=[...acknowledged,uid];
     status=proposal.requiredAuditorUids.every(required=>acknowledged.includes(required))?'CONFIRMED':proposal.status;
    }else throw Error('SWAP_DECISION_INVALID');
   }
   tx.set('planningSwap',id,{...proposal,status,acknowledgedAuditorUids:acknowledged});
   return {operationId:id,status};
  });
 }
 async function commitPlanningSwap({operationId,actorId,validateAddOnVisit}){
  if(!(nativeDev&&databaseId==='(default)'||productionNativeReadjust)||!validId(operationId)||!validId(actorId))
   throw Error('SWAP_NATIVE_INPUT_REQUIRED');
  return transaction(tx=>writePlanningSwap20(tx,{operationId,actorId,claimsFor,
   hasFence:hasVerifiedModelCWriterFence,now:new Date().toISOString(),validateAddOnVisit,
   readEcasBriefing:productionNativeReadjust?readReadjustEcasBriefing:undefined}));
 }
 if(productionNativeWorkflow)return Object.freeze({readAudit,readOutbox,listAudits,listAuditVersions,batchGetAudits,
  ...(productionNativeReadjust?{readReadjustEcasBriefing,commitReadjustTime,saveReadyAdjustment,declineReadyAdjustment,
   createPlanningSwap,readPlanningSwap,listPlanningSwaps,mutatePlanningSwap,commitPlanningSwap,inspectAuditClaimIndex}:{}),
  ...(databaseId==='ams-release-check'?{commitSheetAuditImport}:{}),
  ...(databaseId==='ams-release-check'||productionEventDelivery?{listDueNativeModelCEvents,readNativeModelCEvent,
   claimNativeModelCEvent,beginNativeModelCProviderAttempt,settleNativeModelCEvent}:{}),
  readCalendarClaims,listNativeNotificationOverview,commit,commitMulti,hasNativePlanWriterFence,setAllowSelfPlanning,setPreassignedAuditor,commitCompanyScopeAudit,
  readCertificateFollowupCompany,startHistoricalCertificateFollowup,settleCertificateFollowup});
 if(production)return Object.freeze({readAudit,readOutbox,
  ...(productionRealizedHours?{commitRealizedHours,listAudits,listAuditVersions,batchGetAudits}:{}),
  ...(productionManagerLifecycle?{commit}:{})});
 return Object.freeze({createPlanningSwap,readPlanningSwap,listPlanningSwaps,mutatePlanningSwap,commitPlanningSwap,readRejectedAudit,readReadjustEcasBriefing,commitReadjustTime,saveReadyAdjustment,declineReadyAdjustment,hasNativePlanWriterFence,setPreassignedAuditor,confirmFirstAddOn,setAllowSelfPlanning,listNativeNotificationOverview,releaseEcasTransfer,enqueueWeeklyDevNotification,listDueNativeModelCEvents,listDueEcasApprovalSources,bundleEcasApprovalSources,readNativeModelCEvent,claimNativeModelCEvent,beginNativeModelCProviderAttempt,settleNativeModelCEvent,createStandaloneModelCVisit,commitCompanyScopeAudit,commitSheetAuditImport,readCertificateFollowupCompany,startHistoricalCertificateFollowup,settleCertificateFollowup,listDueExtensionNotifications,claimExtensionNotification,assertExtensionNotificationLease,settleExtensionNotification,readAudit,readOutbox,readOutboxWithCreateTime,listOutbox,listClaims,readCalendarClaims,listAudits,listStrategicObligations30,listAuditVersions,batchGetAudits,inspectAuditClaimIndex,commit,commitMulti,commitRealizedHours,seed,upgradeSnapshotShape,markProjected,markUncertain});
}
import {isDeepStrictEqual} from 'node:util';
