import {createHash} from 'node:crypto';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {ecasProvisionedScopes20,hasVerifiedProductionEcasOrder20} from './ecas-lifecycle-notification-intent-20.mjs';

const clean=value=>String(value??'').trim();
const actionable=new Set(['Pending Planning','Pending Approval','Approved','Accepted']);
const failure=code=>Object.assign(Error('MODEL_C_NATIVE_REJECT_'+code),{writeOutcome:'NOT_COMMITTED'});
const column=(headers,key)=>{
 const i=headers?.indexOf(key)??-1;
 if(i<0||headers.lastIndexOf(key)!==i)throw failure('SCHEMA');
 return i;
};

export function createNativeModelCReject20({store,gate,readContext,readCompanyObligations,readReference,resolveReason,production=false}){
 async function commit({actor,body,onCommitted}){
  const auditId=clean(body?.auditId),actorId=clean(actor?.auditorId);
  const reason=clean(body?.options?.reason??body?.options?.comment);
  const reasonCode=clean(body?.options?.reasonCode);
  const externalReason=clean(body?.options?.externalReason);
  if(actor?.role!=='manager'||!auditId||!actorId||!reason||reason.length>4000||externalReason.length>2000||
     reasonCode&&(!/^[A-Z][A-Z0-9_]{1,39}$/.test(reasonCode)||!resolveReason))throw failure('INPUT_INVALID');
  const operationId=createHash('sha256').update(JSON.stringify(['MODEL_C_REJECT',auditId,actorId,reason,
   clean(body.options?.expectedRevision??body.expectedRevision),...(reasonCode?[reasonCode]:[]),...(externalReason?[['externalReason',externalReason]]:[])])).digest('hex');
  const prior=await store.readOutbox(operationId);
  if(prior){
   if(prior.action!=='REJECT'||prior.auditId!==auditId||prior.actorId!==actorId||prior.publication!=='FIRESTORE_ONLY'||prior.state!=='PROJECTED')
    throw failure('REPLAY_CONFLICT');
   return {success:true,action:'REJECT',auditId,operationId,replayed:true,authority:'FIRESTORE',projection:'PROJECTED'};
  }
  let lock,attempted=false,committed=false,definitelyRejected=false;
  try{
   lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_MODEL_C_NATIVE_REJECT'});
   const category=reasonCode?await resolveReason(reasonCode):null;
   const previous=await store.readAudit(auditId),snap=previous?.snapshot;
   const headers=snap?.headers;
   if(!previous||previous.removed||previous.pendingOperationId||!actionable.has(snap?.status)||
      !Number.isSafeInteger(previous.revision)||!Array.isArray(headers)||!Array.isArray(snap.row))
    throw failure('AUDIT_NOT_ACTIONABLE');
   const expectedRevision=clean(body.options?.expectedRevision??body.expectedRevision);
   if((production||expectedRevision)&&(!expectedRevision||snap.sourceRevision!==expectedRevision))throw failure('AUDIT_REVISION_CONFLICT');
   const companyUid=clean(snap.row[column(headers,'Company_UID')]);
   if(!companyUid)throw failure('COMPANY_UID_REQUIRED');
   const [context,companyObligations,companies,scopes]=await Promise.all([
    readContext({auditId,companyUid}),readCompanyObligations(companyUid),readReference('companies'),readReference('company_scopes')
   ]);
   if(!context||context.pilotOnly||context.auditId!==auditId||context.companyUid!==companyUid||
      !context.obligations.length)throw failure('CONTEXT_UNVERIFIED');
   const now=new Date().toISOString();
   const closed=context.obligations.map(ob=>({obligationId:ob.obligationId,scopeCode:ob.scopeCode,companyUid,closedAt:now}));
   const {headers:scopeHeaders,rows:scopeRows,meta:scopeMeta}=scopes;
   const companyColumn=column(scopeHeaders,'Company_UID'),scopeColumn=column(scopeHeaders,'ScopeCode');
   const relations=[...new Set(closed.map(ob=>ob.scopeCode))].flatMap(scopeCode=>{
    const candidates=scopeRows.filter(item=>clean(item.cells[companyColumn])===companyUid&&clean(item.cells[scopeColumn])===scopeCode);
    if(production&&!candidates.length)return [];
    if(candidates.length!==1)throw failure('COMPANY_SCOPE_UNVERIFIED');
    return [{scopeCode,id:candidates[0].key}];
   });
   const row=snap.row.slice();
   row[column(headers,'Status')]='Rejected';
   row[column(headers,'Assigned to')]='';
   row[column(headers,'Auditor_UID')]='';
   const {projectionWrites,projectionPreconditions,appendIntents,projectionEnsureRows,...base}=snap;
   const nextSnapshot={...base,row,status:'Rejected',assignedTo:'',sourceRevision:directLifecycleRowRevision20(headers,row),
    rejection:{reason,...(category?{reasonCode:category.code,reasonLabel:category.label}:{}),
     actorId,at:now,previousAuditorUid:previous.auditorId??null,previousStatus:snap.status}};
   const entities=[{auditId,expectedRevision:previous.revision,remove:true,blocks:[],auditorId:null,nextSnapshot}];
   const nativeRejectState={companyUid,relations,companiesRevision:companies.meta.revision,scopesRevision:scopeMeta.revision,
    companyObligations:companyObligations.map(ob=>({obligationId:ob.obligationId,revision:ob.revision}))};
   const company=clean(snap.row[headers.indexOf('Company')])||companyUid;
   const payload={auditId,companyUid,company,operationId,action:'REJECT',reason,actorId,actorRole:actor.role,timestamp:now,
    auditorUid:previous.auditorId??null,scopeCodes:closed.map(ob=>ob.scopeCode)};
   const nativeEvents=[{kind:'MODEL_C_AUDIT_TRAIL',payload}];
   if(payload.auditorUid)nativeEvents.push({kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload});
   if(externalReason&&snap.status==='Pending Planning'&&!previous.blocks?.length){
    const auditScopes=[...new Set(payload.scopeCodes)];
    let ecasScopes;
    if(production)ecasScopes=hasVerifiedProductionEcasOrder20(snap)?auditScopes:[];
    else{
     const config=await readReference('config_scopes');
     ecasScopes=ecasProvisionedScopes20(config.headers,config.rows.map(item=>item.cells),auditScopes);
    }
    const mpsNumber=clean(companies.rows.find(item=>item.key===companyUid)?.cells[companies.headers.indexOf('Number')]);
    if(!ecasScopes.length||!mpsNumber)throw failure('ECAS_ORDER_UNVERIFIED');
    nativeEvents.push({kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{eventType:'ECAS_AUDIT_REJECTED_DIGEST',
     deliveryProfile:'BUFFERED_EXTERNAL',ecasBriefing:{eventType:'ECAS_AUDIT_REJECTED_DIGEST',
      auditId,companyUid,company,mpsNumber,scopes:ecasScopes,unplannedEcasReject:true,ecasComment:externalReason,renderedAt:now}}});
   }else if(externalReason)throw failure('ECAS_ORDER_UNVERIFIED');
   attempted=true;
   const receipt=await store.commitMulti({operationId,actorId,action:'REJECT',entities,projectionPlan:nextSnapshot,
    modelCLifecycle:{companyUid,closed,created:[],links:[]},nativeRejectState,
    nativeEvents}).catch(error=>{
     definitelyRejected=error?.writeOutcome==='NOT_COMMITTED';throw error;
    });
   if(receipt.state!=='PROJECTED')throw Error('MODEL_C_NATIVE_REJECT_NATIVE_RECEIPT_REQUIRED');
   committed=true;
   try{onCommitted?.({auditId,operationId,action:'REJECT',status:'REJECTED'});}catch{}
   await gate.release({token:lock.token,verified:true,proof:'MODEL_C_NATIVE_REJECT_COMMITTED'});lock=null;
   return {success:true,action:'REJECT',auditId,operationId,replayed:receipt.replayed===true,
    authority:'FIRESTORE',projection:'PROJECTED'};
  }finally{
   if(lock){
    if(committed||!attempted||definitelyRejected)await gate.release({token:lock.token,verified:true,proof:committed?'MODEL_C_NATIVE_REJECT_COMMITTED':'MODEL_C_NATIVE_REJECT_NOT_COMMITTED'});
    else await gate.uncertain({token:lock.token,reason:'MODEL_C_NATIVE_REJECT_OUTCOME_UNKNOWN'});
   }
  }
 }
 return Object.freeze({commit});
}
