import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {readScopeExtensionContext20,stageScopeExtensionAtomic20} from './model-c-scope-extension-firestore-store-20.mjs';
import {createScopeExtensionCommand20} from './model-c-scope-extension-command-20.mjs';
import {planScopeExtension20} from './model-c-scope-extension-plan-20.mjs';
import {prepareCbExtensionEvent20} from './certification-body-extension-outbox-20.mjs';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';

const text=x=>String(x??'').trim();
const ordered=x=>Array.isArray(x)?x.map(ordered):x&&typeof x==='object'
 ?Object.fromEntries(Object.keys(x).sort().map(key=>[key,ordered(x[key])])):x;
const digest=x=>createHash('sha256').update(JSON.stringify(ordered(x))).digest('hex');
const aliases={obligation:'extensionObligation',auditcontext:'extensionContext',
 event:'extensionEvent',outbox:'extensionOutbox'};
const scopedRead=read=>(kind,key)=>read(aliases[kind],key);
const contract='PLANNING_SCOPE_EXTENSION_V1';
const cbHeaders=['Certification_Body_ID','Display_Name','Active','Notification_Email','Email_Verified','Notification_Enabled'];

export function createPlanningScopeExtensionJoint20({env,readProjection}){
 function fence(){
  if(env.AMS_RUNTIME_ENV!=='DEV'||env.K_SERVICE!=='ams-fase12-dev'||
     env.AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED!=='true'||
     env.AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20!=='FIRESTORE'||
     env.AMS_SCOPE_EXTENSION_AUTHORITY!=='FIRESTORE'||
     env.AMS_SCOPE_EXTENSION_MIGRATION_VERIFIED!=='true'||
     env.AMS_SCOPE_EXTENSION_WRITER_FENCE_VERIFIED!=='true')
   throw Error('EXT_JOINT_OWNER_FENCES_REQUIRED');
 }
 async function prepare(read,{actor,body,createdAt}){
  fence();
  const {auditId,companyUid,obligationId,command,requestId}=body;
  if(['effectiveExpiry','baseExpiry','windowFrom','windowTo','extensionMonths','policyByScope','before','after']
   .some(key=>Object.hasOwn(body,key)))throw Error('EXT_CLIENT_CALCULATED_FIELDS_FORBIDDEN');
  const actorUid=text(actor.auditorId);
  if(actor.role!=='manager'||!actorUid)throw Error('EXT_MANAGER_REQUIRED');
  const loaded=await readScopeExtensionContext20(scopedRead(read),{auditId,companyUid});
  const context=loaded.context,obligation=context.obligations.find(item=>item.obligationId===obligationId);
  if((context.revision!==undefined&&(!Number.isSafeInteger(context.revision)||context.revision<0))||
     !loaded.canonical.updateTime||context.pendingProjectionId||
     context.writerFreezeEvidenceRef?.endsWith('__PILOT_ONLY')||
     !obligation||!Number.isSafeInteger(obligation.revision)||obligation.revision<0)
   throw Error('EXT_JOINT_CONTEXT_REVISION_REQUIRED');
  if(body.expectedRevision!==undefined&&body.expectedRevision!==obligation.revision)
   throw Error('EXT_REVISION_OR_PROJECTION_CONFLICT');
  if(context.projectionOwner&&context.projectionOwner.kind!=='PLANNING_ATOMIC')
   throw Error('EXT_PROJECTION_OWNER_CONFLICT');
  const [metaDoc,companyDoc,policyDoc]=await Promise.all([
   read('referenceMeta','companies'),read('referenceCompany',companyUid),read('notificationPolicy','active')]);
  const meta=metaDoc?.value,company=companyDoc?.value,headers=meta?.headers||[],cells=company?.cells||[];
  const index=names=>headers.findIndex(h=>names.includes(text(h).toLowerCase().replace(/[\s_]/g,'')));
  const uid=index(['companyuid']),number=headers.indexOf('Number'),name=index(['company','companyname','name']);
  if(!Number.isSafeInteger(meta?.revision)||meta.stale===true||company?.key!==companyUid||
     uid<0||cells[uid]!==companyUid||number<0||!text(cells[number])||name<0||!text(cells[name]))
   throw Error('EXT_GENUINE_FIRESTORE_COMPANY_NUMBER_REQUIRED');
  const policy=policyDoc?.value;
  if(!Array.isArray(policy?.certificationBodies))throw Error('EXT_CANONICAL_CB_POLICY_REQUIRED');
  const cbId=text(obligation.certificationBodyId),scopePolicy=context.policyByScope?.[obligation.scopeCode];
  if(!cbId||scopePolicy?.certificationBodyId!==cbId)
   throw Error('EXT_CANONICAL_CB_SCOPE_PROVENANCE_REQUIRED');
  let priorTransaction=null,extensionTransactionId;
  if(command==='undo'){
   try{extensionTransactionId=JSON.parse(obligation.extensionMetadata).transactionId;}
   catch{throw Error('EXT_UNDO_PROVENANCE_INVALID');}
   const event=(await read('extensionEvent',extensionTransactionId))?.value;
   if(event?.action!=='apply'||event.auditId!==auditId||event.obligationId!==obligationId)
    throw Error('EXT_UNDO_PROVENANCE_INVALID');
   priorTransaction=event.planTransaction;
  }
  const plan=planScopeExtension20({auditId,command,targets:[obligationId],obligations:context.obligations,
   policyByScope:context.policyByScope,priorTransaction,actorUid,transactionId:requestId,
   lifecycleStatus:context.lifecycleStatus});
  const change=plan.changes[0],scopeRows=[['ScopeCode','Certification_Body_ID','Active'],
   [obligation.scopeCode,scopePolicy.certificationBodyId,true]];
  const cbEvent=prepareCbExtensionEvent20({auditId,companyUid,obligationId,operationId:requestId,
   command,expected:change.after,previous:change.before,company:text(cells[name]),createdAt,
   scopeRows,certificationBodies:policy.certificationBodies,
   obligationRows:[['Obligation_ID','Company_UID','ScopeCode','Certification_Body_ID','Base_Expiry_Date'],
    [obligationId,companyUid,obligation.scopeCode,cbId,obligation.baseExpiry]]});
  const bodyRow=policy.certificationBodies.slice(1).find(row=>row[policy.certificationBodies[0].indexOf(cbHeaders[0])]===cbId);
  const cb=Object.fromEntries(cbHeaders.map(key=>[key,bodyRow?.[policy.certificationBodies[0].indexOf(key)]]));
  const notification={cbEvent,cb,companyUid,obligationId,scopeCode:obligation.scopeCode,
   company:text(cells[name]),mpsNumber:text(cells[number]),actorUid,
   before:change.before,after:change.after,scopeName:text(scopePolicy.scopeName||obligation.scopeCode),
   reason:command==='apply'?'An audit extension has been applied.':'A previously communicated audit extension has been withdrawn.'};
  return {context,contextUpdateTime:loaded.canonical.updateTime,obligation,plan,notification,
   commandBody:{auditId,companyUid,obligationId,command,requestId,expectedRevision:obligation.revision,
    ...(extensionTransactionId?{extensionTransactionId}:{})},
   semanticDigest:digest({context,contextUpdateTime:loaded.canonical.updateTime,company,meta,plan,notification})};
 }
 function projection(prepared,source,previous){
  const {plan,obligation}=prepared,change=plan.changes[0],writes=[],preconditions=[];
  if(!source?.planning||!source.obligation||
     !isDeepStrictEqual(source.planning.headers,previous.snapshot.headers)||
     !isDeepStrictEqual(source.planning.row,previous.snapshot.row)||
     source.planning.row[source.planning.headers.indexOf('Audit ID')]!==prepared.context.auditId||
     source.planning.row[source.planning.headers.indexOf('Company_UID')]!==prepared.context.companyUid)
   throw Error('EXT_JOINT_PLANNING_PROJECTION_PARITY_REQUIRED');
  const row=source.planning.row.slice();
  function put(which,header,value,expected){
   const item=source[which],col=item.headers.indexOf(header);
   if(col<0||!Number.isSafeInteger(item.sourceRow)||item.sourceRow<2)
    throw Error('EXT_JOINT_PROJECTION_SCHEMA_INVALID');
   let prior=item.row[col];
   if(which==='obligation'&&['Effective_Expiry_Date','Planning_Window_From','Planning_Window_To'].includes(header)&&typeof prior==='number'){
    if(!Number.isInteger(prior)||prior<1||prior>109574)throw Error('EXT_JOINT_PROJECTION_DATE_INVALID');
    prior=new Date(Date.UTC(1899,11,30)+prior*86400000).toISOString().slice(0,10);
   }
   if(header==='Extension_Applied')prior=/^(yes|true|1)$/i.test(String(prior))?'Yes':'';
   if(expected!==undefined&&prior!==expected)throw Error('EXT_JOINT_OBLIGATION_PROJECTION_PARITY_REQUIRED');
   let letters='';for(let n=col+1;n;n=Math.floor((n-1)/26))letters=String.fromCharCode(65+(n-1)%26)+letters;
   const range=(which==='planning'?'Audit planning':'Audit_Obligations')+'!'+letters+item.sourceRow+':'+letters+item.sourceRow;
   writes.push({range,values:[[value]]});preconditions.push({range,before:[item.row[col]??'']});
   if(which==='planning')row[col]=value;
  }
  const oh=source.obligation.headers,or=source.obligation.row;
  if(or[oh.indexOf('Obligation_ID')]!==obligation.obligationId||
     or[oh.indexOf('Company_UID')]!==obligation.companyUid||
     or[oh.indexOf('ScopeCode')]!==obligation.scopeCode)
   throw Error('EXT_JOINT_PROJECTION_LINEAGE_INVALID');
  for(const [header,key] of [['Extension_Applied','extensionApplied'],['Extension_Metadata_JSON','extensionMetadata'],
   ['Effective_Expiry_Date','effectiveExpiry'],['Planning_Window_From','windowFrom'],['Planning_Window_To','windowTo']])
   put('obligation',header,key==='extensionApplied'?(change.after[key]?'Yes':''):change.after[key],
    key==='extensionApplied'?(change.before[key]?'Yes':''):change.before[key]);
  const active=prepared.context.obligations.map(item=>item.obligationId===obligation.obligationId?{...item,...change.after}:item);
  const anyApplied=active.some(item=>item.extensionApplied===true),window=plan.aggregate.jointWindow;
  put('planning','Extension applied',anyApplied?'Yes':'');
  put('planning','Extended Expiration Date',plan.aggregate.earliestExpiry);
  put('planning','Planning window from',window?.from||'');
  put('planning','Planning window to',window?.to||'');
  return {row,writes,preconditions,patch:{auditId:plan.auditId,extensionApplied:anyApplied,
   expiryZ:plan.aggregate.earliestExpiry,planningWindowFrom:window?.from||'',
   planningWindowTo:window?.to||'',requiresSeparatePlanning:!window}};
 }
 async function preflight({read,previous,actor,body}){
  const createdAt=new Date().toISOString(),prepared=await prepare(read,{actor,body,createdAt});
  const source=await readProjection({actor,body,previous}),built=projection(prepared,source,previous);
  const joint={contract,body:prepared.commandBody,createdAt,semanticDigest:prepared.semanticDigest,projectionSource:source};
  return {success:true,authorityPreflight:true,auditId:body.auditId,obligationId:body.obligationId,
   command:body.command,requestId:body.requestId,expectedSourceRevision:previous.snapshot.sourceRevision,
   sourceRowBefore:previous.snapshot.row,canonicalSnapshot:{...previous.snapshot,row:built.row,
    sourceRevision:directLifecycleRowRevision20(previous.snapshot.headers,built.row),scopeExtensionJoint:joint,
    scopeExtension:{obligationId:body.obligationId,command:body.command,
     obligationChanges:[{obligationId:body.obligationId,expectedRevision:prepared.obligation.revision}]}},
   projectionWrites:built.writes,projectionPreconditions:built.preconditions,
   appendIntents:[{range:'CB_Extension_Outbox!A:P',values:[prepared.notification.cbEvent.values]}],
   patch:built.patch,cbNotification:{certificationBodyId:prepared.notification.cbEvent.certificationBodyId,
    status:'PENDING_ATOMIC_OUTBOX',notBefore:prepared.notification.cbEvent.notBefore,deliveryEnabled:false}};
 }
 async function stage(tx,{operationId,auditId,actorId,action,snapshot,previousAudit}){
  const proof=snapshot.scopeExtensionJoint;
  if(proof?.contract!==contract||proof.body.auditId!==auditId||
     action!==(proof.body.command==='apply'?'EXT_APPLY':'EXT_UNDO'))
   throw Error('EXT_JOINT_COMMIT_PROOF_REQUIRED');
  const prepared=await prepare(tx.get,{actor:{role:'manager',auditorId:actorId},
   body:proof.body,createdAt:proof.createdAt});
  if(prepared.semanticDigest!==proof.semanticDigest)throw Error('EXT_JOINT_STALE_CONTEXT_OR_OBLIGATION');
  const built=projection(prepared,proof.projectionSource,previousAudit);
  if(!isDeepStrictEqual(built.writes,snapshot.projectionWrites)||
     !isDeepStrictEqual(built.preconditions,snapshot.projectionPreconditions)||
     !isDeepStrictEqual(built.row,snapshot.row)||
     !isDeepStrictEqual(snapshot.appendIntents,[{range:'CB_Extension_Outbox!A:P',values:[prepared.notification.cbEvent.values]}]))
   throw Error('EXT_JOINT_FROZEN_PROJECTION_MISMATCH');
  const projectionOwner={kind:'PLANNING_ATOMIC',operationId,auditId};
  const command=createScopeExtensionCommand20({
   contextResolver:async()=>prepared.context,
   policyResolver:async()=>prepared.context.policyByScope[prepared.obligation.scopeCode],
   store:{runAtomic:args=>stageScopeExtensionAtomic20({
    read:scopedRead(tx.get),set:(kind,key,value)=>tx.set(aliases[kind],key,value)
   },{...args,projectionOwner,expectedContextRevision:prepared.context.revision,
    expectedContextUpdateTime:prepared.contextUpdateTime})}
  });
  const receipt=await command({actor:{role:'manager',uid:actorId},body:prepared.commandBody});
  if(receipt.replayed)throw Error('EXT_JOINT_ORPHAN_EVENT_CONFLICT');
  tx.set('extensionContext',auditId,{...prepared.context,obligations:undefined,
   ...(prepared.context.revision!==undefined?{revision:prepared.context.revision+1}:{}),
   jointRevision:operationId,pendingProjectionId:operationId,projectionOwner});
  return {contract,obligationId:receipt.obligationId,eventId:receipt.operationId,
   revision:receipt.revision,contextRevision:operationId,
   notification:prepared.notification};
 }
 async function settle(tx,outbox,proof){
  const joint=outbox.scopeExtensionCommit;if(!joint)return;
  if(joint.contract!==contract)throw Error('EXT_JOINT_COMMIT_CONTRACT_INVALID');
  const [ob,event,ext,context]=await Promise.all([
   tx.get('extensionObligation',joint.obligationId),tx.get('extensionEvent',joint.eventId),
   tx.get('extensionOutbox',joint.eventId),tx.get('extensionContext',outbox.auditId)]);
  const owner=value=>value?.projectionOwner?.kind==='PLANNING_ATOMIC'&&
   value.projectionOwner.operationId===outbox.operationId&&value.projectionOwner.auditId===outbox.auditId;
  if(!ob||!event||!ext||!context||!owner(event.value)||!owner(ext.value)||!owner(context.value)||
     ob.value.auditId!==outbox.auditId||context.value.auditId!==outbox.auditId||
     ext.value.auditId!==outbox.auditId||ext.value.obligationId!==joint.obligationId||
     ext.value.operationId!==joint.eventId||event.value.obligationId!==joint.obligationId||
     event.value.auditId!==outbox.auditId||event.value.receipt?.revision!==joint.revision||
     ext.value.state!=='PENDING'||ext.value.revision!==joint.revision||
     ob.value.pendingProjectionId!==joint.eventId||ob.value.revision!==joint.revision||
     context.value.pendingProjectionId!==outbox.operationId||context.value.jointRevision!==joint.contextRevision)
   throw Error('EXT_JOINT_PROJECTION_OWNER_OR_REVISION_CONFLICT');
  const projectedAt=new Date().toISOString();
  tx.set('extensionObligation',joint.obligationId,{...ob.value,pendingProjectionId:'',
   lastProjectedOperationId:joint.eventId});
  tx.set('extensionContext',outbox.auditId,{...context.value,pendingProjectionId:'',
   lastProjectedOperationId:outbox.operationId});
  tx.set('extensionOutbox',joint.eventId,{...ext.value,state:'PROJECTED',projectedAt,
   proof:{...proof,obligationId:joint.obligationId,operationId:joint.eventId}});
 }
 return Object.freeze({preflight,stage,settle});
}
