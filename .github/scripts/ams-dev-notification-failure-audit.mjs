/** Fixed DEV source; GET-only diagnostics. Never return raw errors or mail data. */
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createReferenceTablesFirestoreStore20,createVersionedReferenceTableReader20,
 referenceKeyIndex20,referenceKeyValid20} from '../../cloudrun/transport-proof/reference-tables-firestore-20.js';

const spreadsheet='1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs';
const tab="'Notification Queue'",limit=50000;
const statuses=new Set(['PENDING','RESERVED','FAILED','SENT','SENT_DEV_REDIRECT','SENT_SIMULATED',
 'SENT_SUPPRESSED','AUDIT_TRAIL','DELIVERY_UNCONFIRMED','RECEIPT_REPAIR_REQUIRED']);
const increment=(counts,key)=>{counts[key]=(counts[key]||0)+1;};

export function notificationSourceErrors20(name,source){
 if(!/^(?:Notification[A-Za-z0-9_]*|CB_Extension_Notifications_20)\.js$/.test(name))
  throw Error('NOTIFICATION_AUDIT_SOURCE_NAME_INVALID');
 const result=[];
 for(const match of source.matchAll(/\bError\s*\(\s*(['"])((?:\\.|(?!\1)[^\r\n\\])*)\1/g)){
  const prefix=match[2].replace(/\\(['"\\])/g,'$1');
  if(prefix.trim().length<12)continue;
  result.push({id:name+':'+(source.slice(0,match.index).split('\n').length),prefix});
 }
 return result;
}

function failureCause(error,knownReferences){
 const http=/NotificationMailGateway Resend send failed HTTP\s+([1-5]\d{2})\b/i.exec(error);
 if(http)return{code:'MAIL_PROVIDER_HTTP_'+http[1]};
 if(/NotificationMailGateway.*missing Script Property.*RESEND_API_KEY/i.test(error))
  return{code:'MAIL_PROVIDER_KEY_MISSING'};
 if(/NotificationMailGateway.*fetch failed/i.test(error))return{code:'MAIL_PROVIDER_FETCH_FAILED'};
 if(/NotificationMailGateway.*acceptance ID missing or invalid/i.test(error))return{code:'MAIL_PROVIDER_RECEIPT_INVALID'};
 const reference=/\b([A-Za-z_$][A-Za-z0-9_$]{0,100}) is not defined\b/.exec(error);
 if(reference)return{code:'RUNTIME_REFERENCE_MISSING',
  ...(knownReferences.has(reference[1])?{reference:reference[1]}:{})};
 const extensionField=/ECAS_EXTENSION_RENDERER_MISSING_([A-Z_]+)/.exec(error);
 if(extensionField){
  const allowed=new Set(['COMPANY_NAME','MPS_NUMBER','SCOPE_NAME','PREVIOUS_EXPIRY','EFFECTIVE_EXPIRY']);
  return{code:'EXTENSION_RENDERER_MISSING_'+(allowed.has(extensionField[1])?extensionField[1]:'OTHER_FIELD')};
 }
 if(/refused partial digest/i.test(error))return{code:'RENDERER_INCOMPLETE_DIGEST'};
 if(/CB_NOTIFICATION_SOURCE_LIMIT/.test(error))return{code:'CB_NOTIFICATION_SOURCE_LIMIT'};
 if(/CB_NOTIFICATION_/.test(error))return{code:'CB_NOTIFICATION_GUARD'};
 if(/NotificationDeliveryGuard/.test(error))return{code:'DELIVERY_GUARD'};
 if(/\b429\b|RESOURCE_EXHAUSTED|QUOTA|RATE[_ -]?LIMIT/i.test(error))return{code:'QUOTA_OR_RATE_LIMIT'};
 if(/\b401\b|\b403\b|UNAUTHENTICATED|UNAUTHORIZED|PERMISSION_DENIED|FORBIDDEN/i.test(error))return{code:'AUTHORIZATION'};
 if(/\b408\b|\b504\b|TIMEOUT|TIMED OUT|DEADLINE_EXCEEDED/i.test(error))return{code:'TIMEOUT'};
 if(/\b5\d{2}\b|UNAVAILABLE|INTERNAL|SERVER_ERROR/i.test(error))return{code:'SERVICE_ERROR'};
 if(/\b4\d{2}\b|INVALID_ARGUMENT|NOT_FOUND|CONFLICT|VALIDATION/i.test(error))return{code:'REQUEST_OR_VALIDATION'};
 return{code:error?'OTHER':'NO_ERROR_TEXT'};
}

export async function auditDevNotificationFailures20({
 getToken,fetchImpl=fetch,knownReferences=new Set(),knownEventTypes=new Set(),sourceErrors=[],recoveryInventory=false,
 canonicalInventory=false
}={}){
 if(typeof getToken!=='function'||typeof fetchImpl!=='function'||
  typeof recoveryInventory!=='boolean'||typeof canonicalInventory!=='boolean'||(canonicalInventory&&!recoveryInventory)||
  !(knownReferences instanceof Set)||!(knownEventTypes instanceof Set)||!Array.isArray(sourceErrors)||
  sourceErrors.some(item=>!item||typeof item.prefix!=='string'||item.prefix.trim().length<12||
   !/^(?:Notification[A-Za-z0-9_]*|CB_Extension_Notifications_20)\.js:[1-9]\d*$/.test(item.id)))
  throw Error('NOTIFICATION_AUDIT_INPUT_INVALID');
 const token=await getToken();
 if(typeof token!=='string'||!token.trim())throw Error('NOTIFICATION_AUDIT_TOKEN_MISSING');
 async function read(ranges){
  const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+spreadsheet+'/values:batchGet');
  for(const range of ranges)url.searchParams.append('ranges',range);
  url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
  url.searchParams.set('dateTimeRenderOption','FORMATTED_STRING');
  const response=await fetchImpl(url,{method:'GET',headers:{authorization:'Bearer '+token},
   redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('NOTIFICATION_AUDIT_HTTP_'+response.status);
  const values=(await response.json()).valueRanges;
  if(!Array.isArray(values)||values.length!==ranges.length||
   values.some(item=>!item||typeof item.range!=='string'||
    (item.values!==undefined&&(!Array.isArray(item.values)||
     item.values.some(row=>!Array.isArray(row))))))
   throw Error('NOTIFICATION_AUDIT_SOURCE_INCOMPLETE');
  return values.map(item=>item.values||[]);
 }
 const headers=(await read([tab+'!A1:M1']))[0][0]||[];
 for(const [index,name] of [[1,'Status'],[2,'Type'],[8,'Attempts'],[9,'LastError'],[11,'TimestampSent']])
  if(headers[index]!==name)throw Error('NOTIFICATION_AUDIT_SCHEMA_MISMATCH');
 if(recoveryInventory)for(const [index,name] of [[4,'Audit ID'],[10,'PayloadHash'],[12,'Reserved']])
  if(headers[index]!==name)throw Error('NOTIFICATION_AUDIT_SCHEMA_MISMATCH');
 const columns=['B','C','I','J','L'];
 if(recoveryInventory)columns.push('E','K','M');
 const values=await read(columns.map(column=>tab+'!'+column+'2:'+column+(limit+1)));
 const rows=Math.max(...values.map(column=>column.length));
 if(rows>=limit)throw Error('NOTIFICATION_AUDIT_SOURCE_TRUNCATED');
 const cell=(column,row)=>String(values[columns.indexOf(column)][row]?.[0]??'').trim();
 const recovery=recoveryInventory?inventory20(rows,cell,knownEventTypes):null;
 const linked=recovery?await linkCbSources20(recovery,cell,read):[];
 if(canonicalInventory&&linked.length)await inspectCanonical20(linked,token,fetchImpl);
 if(canonicalInventory)await inspectApprovalIntents20(recovery,cell,token,fetchImpl);
 const statusCounts=Object.create(null),failureCauses=Object.create(null),failedEventTypes=Object.create(null);
 const attemptBuckets=Object.create(null),missingReferences=Object.create(null),failureGroups=new Map();
 const sourceErrorMatches=Object.create(null),rendererMissingFields=Object.create(null);
 const allowedMissingFields=new Set(['company','mpsNumber','auditor','scopes','planning','previousPlanning','plannedHours','ecasComment']);
 let failedWithSentTimestamp=0,unmatchedSourceErrors=0,rendererDetailsUnparseable=0;
 for(let row=0;row<rows;row++){
  const status=cell('B',row).toUpperCase();
  increment(statusCounts,statuses.has(status)?status:'UNKNOWN_STATUS');
  if(status!=='FAILED')continue;
  const type=cell('C',row).toUpperCase();
  const eventType=knownEventTypes.has(type)?type:'OTHER_EVENT';
  increment(failedEventTypes,eventType);
  const error=cell('J',row),cause=failureCause(error,knownReferences);
  increment(failureCauses,cause.code);
  if(cause.reference)increment(missingReferences,cause.reference);
  const matches=sourceErrors.filter(item=>error.includes(item.prefix));
  const longest=Math.max(0,...matches.map(item=>item.prefix.length));
  const sourceMatches=[...new Set(matches.filter(item=>item.prefix.length===longest).map(item=>item.id))].sort();
  for(const id of sourceMatches)increment(sourceErrorMatches,id);
  if(!sourceMatches.length)unmatchedSourceErrors++;
  if(cause.code==='RENDERER_INCOMPLETE_DIGEST'){
   const marker='refused partial digest:';
   try{
    const details=JSON.parse(error.slice(error.indexOf(marker)+marker.length).trim());
    if(!Array.isArray(details)||!details.length||details.some(item=>!item||!Array.isArray(item.missing)))
     throw Error('INVALID_RENDERER_DETAILS');
    const fields=new Set(details.flatMap(item=>item.missing.map(field=>allowedMissingFields.has(field)?field:'OTHER_FIELD')));
    for(const field of fields)increment(rendererMissingFields,field);
   }catch{rendererDetailsUnparseable++;}
  }
  const key=JSON.stringify([eventType,cause.code,cause.reference||'',sourceMatches]);
  if(!failureGroups.has(key))failureGroups.set(key,{eventType,...cause,sourceMatches,rows:0,firstSheetRow:row+2,lastSheetRow:row+2});
  const group=failureGroups.get(key);group.rows++;group.lastSheetRow=row+2;
  const rawAttempts=cell('I',row),attempts=Number(rawAttempts);
  const bucket=!rawAttempts?'MISSING':!Number.isSafeInteger(attempts)||attempts<0?'INVALID':
   attempts<=2?String(attempts):attempts<=10?'3_TO_10':attempts<=100?'11_TO_100':'OVER_100';
  increment(attemptBuckets,bucket);
  if(cell('L',row))failedWithSentTimestamp++;
 }
 return{ok:true,environment:'DEV',readOnly:true,complete:true,generatedAt:new Date().toISOString(),
  scannedRows:rows,statusCounts,failureCauses,failedEventTypes,attemptBuckets,missingReferences,
  sourceErrorMatches,unmatchedSourceErrors,rendererMissingFields,rendererDetailsUnparseable,
  failureGroups:[...failureGroups.values()].sort((a,b)=>b.rows-a.rows),
  failedWithSentTimestamp,rawErrorsReturned:false,recipientsRead:recoveryInventory,messageBodiesRead:recoveryInventory,
  recipientColumnsRead:recovery?.recipientColumnsRead===true,renderedMessageColumnsRead:false,payloadSnapshotsRead:recoveryInventory,
  ...(recovery?{recoveryInventory:recovery}:{}),canonicalInventoryRequested:canonicalInventory,
  companyReferenceTableRead:canonicalInventory&&linked.length>0,
  classification:'ERROR_TEXT_CATEGORIES_NOT_DELIVERY_PROOF',
  sourceMatchInterpretation:'STATIC_ERROR_PREFIX_MATCH_NOT_RUNTIME_STACK',
  deliveryVerified:false,retryAuthorized:false,writesAuthorized:false};
}

async function linkCbSources20(inventory,cell,read){
 const cbGroups=inventory.groups.filter(group=>/^CB_EXTENSION_(APPLIED|UNDONE)$/.test(group.eventType));
 const linked=[];
 if(!cbGroups.length)return linked;
 if(cbGroups.length>100)throw Error('NOTIFICATION_AUDIT_RECOVERY_GROUP_LIMIT');
 const outboxRange="'CB_Extension_Outbox'!A1:P5001";
 const values=await read([outboxRange,...cbGroups.map(group=>tab+'!D'+group.firstSheetRow+':D'+group.firstSheetRow)]);
 const outbox=values[0],headers=outbox[0]||[];
 for(const name of ['Event_ID','Operation_ID','Audit_ID','Obligation_ID','Company_UID','ScopeCode',
  'Certification_Body_ID','State_After','Created_At','Not_Before','Status','Delivered_At','Details_JSON','Last_Error'])
  if(!headers.includes(name))throw Error('NOTIFICATION_AUDIT_OUTBOX_SCHEMA_MISMATCH');
 if(outbox.length>=5001)throw Error('NOTIFICATION_AUDIT_OUTBOX_TRUNCATED');
 const get=(row,name)=>String(row[headers.indexOf(name)]??'').trim();
 const events=outbox.slice(1);
 const states=new Set(['APPLIED','NOT_APPLIED']);
 const statuses=new Set(['BUFFERED','SUPERSEDED','SUPPRESSED','QUEUED','SENT','TESTED','FAILED','BLOCKED']);
 for(let index=0;index<cbGroups.length;index++){
  const group=cbGroups[index],row=group.firstSheetRow-2,recipient=String(values[index+1][0]?.[0]??'').trim().toLowerCase();
  const matches=recipient?events.filter(event=>get(event,'Audit_ID')===cell('E',row)&&
   createHash('md5').update(get(event,'Event_ID')+'|'+recipient).digest('hex')===cell('K',row).toLowerCase()):[];
  group.immutableSource={matchCount:matches.length,verified:false};
  if(matches.length!==1)continue;
  const event=matches[0],eventId=get(event,'Event_ID'),operation=get(event,'Operation_ID'),obligation=get(event,'Obligation_ID');
  const derivedIds=['CB_EXT_'+operation,'CB_EXT_'+JSON.stringify([operation,obligation])];
  if(!operation||!obligation||!get(event,'Company_UID')||!get(event,'ScopeCode')||
   !get(event,'Certification_Body_ID')||!derivedIds.includes(eventId)||
   !states.has(get(event,'State_After'))||!statuses.has(get(event,'Status'))||
   get(event,'State_After')!==(group.eventType==='CB_EXTENSION_APPLIED'?'APPLIED':'NOT_APPLIED')||
   !Number.isFinite(Date.parse(get(event,'Created_At')))||!Number.isFinite(Date.parse(get(event,'Not_Before'))))
   continue;
  const related=events.filter(other=>get(other,'Obligation_ID')===obligation);
  if(related.some(other=>!Number.isFinite(Date.parse(get(other,'Created_At')))))continue;
  const latest=related.map((other,i)=>({other,i})).sort((a,b)=>
   Date.parse(get(a.other,'Created_At'))-Date.parse(get(b.other,'Created_At'))||a.i-b.i).at(-1).other;
  let detailsObject=false;
  try{
   const details=JSON.parse(get(event,'Details_JSON'));
   detailsObject=!!details&&typeof details==='object'&&!Array.isArray(details);
  }catch{detailsObject=false;}
  const outboxError=get(event,'Last_Error');
  const knownHolds=new Set(['CB_NOTIFICATION_QUEUE_PROVENANCE_MISSING',
   'CB_NOTIFICATION_QUEUE_PROVENANCE_CONFLICT','CB_NOTIFICATION_QUEUE_FAILED']);
  group.immutableSource={matchCount:1,verified:true,eventState:get(event,'State_After'),
   eventStatus:get(event,'Status'),isLatestForObligation:get(latest,'Event_ID')===eventId,
   lastErrorCategory:knownHolds.has(outboxError)?outboxError:outboxError?'OTHER_ERROR':'NO_ERROR_TEXT',
   deliveredTimestampPresent:!!get(event,'Delivered_At'),detailsObjectPresent:detailsObject,
   currentCanonicalStateVerified:false,providerDeliveryVerified:false,retryAuthorized:false};
  linked.push({group,companyUid:get(event,'Company_UID'),auditId:get(event,'Audit_ID'),
   obligationId:obligation,scopeCode:get(event,'ScopeCode'),stateAfter:get(event,'State_After')});
 }
 inventory.recipientColumnsRead=true;
 inventory.immutableSourceMeaning='EVENT_ID_AND_HASH_LINK_NOT_CANONICAL_STATE_OR_DELIVERY_PROOF';
 return linked;
}

function canonicalReadonlyFetch20(fetchImpl){
 const root='https://firestore.googleapis.com/v1/projects/audit-management-system-dev/databases/(default)/documents/';
 return (url,options={})=>{
  const parsed=new URL(url);
  if((options.method||'GET')!=='GET'||!parsed.href.startsWith(root))
   throw Error('NOTIFICATION_AUDIT_CANONICAL_REQUEST_REJECTED');
  return fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
 };
}

async function inspectApprovalIntents20(inventory,cell,token,fetchImpl){
 const eventType='ECAS_AUDIT_APPROVAL_DIGEST';
 const groups=inventory.groups.filter(group=>cell('C',group.firstSheetRow-2).toUpperCase()===eventType);
 if(groups.length>20)throw Error('NOTIFICATION_AUDIT_APPROVAL_GROUP_LIMIT');
 const root='https://firestore.googleapis.com/v1/projects/audit-management-system-dev/databases/(default)/documents/';
 const readonlyFetch=canonicalReadonlyFetch20(fetchImpl),cache=new Map();
 const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 const text=(fields,key)=>typeof fields[key]?.stringValue==='string'?fields[key].stringValue:'';
 const get=async(kind,id)=>{
  if(!referenceKeyValid20(id))throw Error('NOTIFICATION_AUDIT_APPROVAL_ID_INVALID');
  const url=new URL(root+'ams_planning_20_dev_'+kind+'/'+encodeURIComponent(id));
  const mask=kind==='audits'?['payload.auditId','payload.lastOperationId','payload.revision','planningCodec']:
   ['payload.auditId','payload.operationId','payload.multi','payload.auditIds','payload.entities',
    'payload.snapshot.appendIntents','planningCodec'];
  for(const field of mask)url.searchParams.append('mask.fieldPaths',field);
  const response=await readonlyFetch(url,{method:'GET',headers:{authorization:'Bearer '+token}});
  if(response.status===404)return null;
  if(!response.ok)throw Error('NOTIFICATION_AUDIT_APPROVAL_HTTP_'+response.status);
  const raw=await response.json(),fields=raw?.fields?.payload?.mapValue?.fields;
  if(typeof raw?.updateTime!=='string'||!Number.isFinite(Date.parse(raw.updateTime))||!object(fields))
   throw Error('NOTIFICATION_AUDIT_APPROVAL_DOCUMENT_INVALID');
  return{fields,updateTime:raw.updateTime,codec:raw.fields.planningCodec!==undefined};
 };
 const readSource=async auditId=>{
  const audit=await get('audits',auditId);
  if(audit&&text(audit.fields,'auditId')!==auditId)
   throw Error('NOTIFICATION_AUDIT_APPROVAL_AUDIT_IDENTITY_INVALID');
  const operationId=audit?text(audit.fields,'lastOperationId'):'';
  const operationField=audit?.fields.lastOperationId;
  if(audit&&!audit.codec&&operationField!==undefined&&
   (!object(operationField)||!('nullValue'in operationField)&&!referenceKeyValid20(operationId)))
   throw Error('NOTIFICATION_AUDIT_APPROVAL_OPERATION_ID_INVALID');
  const outbox=audit&&!audit.codec&&operationId?await get('outbox',operationId):null;
  const auditAfter=await get('audits',auditId);
  const outboxAfter=audit&&!audit.codec&&operationId?await get('outbox',operationId):null;
  if(audit?.updateTime!==auditAfter?.updateTime||outbox?.updateTime!==outboxAfter?.updateTime)
   throw Error('NOTIFICATION_AUDIT_APPROVAL_CHANGED_DURING_READ');
  const multi=outbox&&(outbox.fields.multi!==undefined&&outbox.fields.multi.booleanValue!==false||
   outbox.fields.auditIds!==undefined||outbox.fields.entities!==undefined);
  if(outbox&&(!multi&&(!referenceKeyValid20(text(outbox.fields,'auditId'))||
   text(outbox.fields,'auditId')!==auditId)||text(outbox.fields,'operationId')!==operationId))
   throw Error('NOTIFICATION_AUDIT_APPROVAL_OUTBOX_IDENTITY_INVALID');
  const proof={canonicalAuditFound:!!audit,canonicalAuditIdentityVerified:!!audit,
   currentOperationFound:!!operationId,currentOperationIdentityVerified:false,
   outboxFound:!!outbox,outboxIdentityVerified:false,multiAuditMembershipVerified:false,
   exactQueueRowMatchCount:0,payloadObjectPresent:false,mpsNumberFieldPresent:false,
   limitation:'CURRENT_LAST_OPERATION_ONLY_NOT_FULL_IMMUTABLE_HISTORY_SEARCH',
   zeroMatchesProveLoss:false,renderabilityVerified:false,currentCanonicalStateVerified:false,
   providerDeliveryVerified:false,retryAuthorized:false,writesAuthorized:false};
  if(audit?.codec||outbox?.codec)return{proof:{...proof,canonicalAuditIdentityVerified:false,reason:'UNSUPPORTED_CODEC'},rows:[]};
  if(!audit)return{proof:{...proof,reason:'AUDIT_NOT_FOUND'},rows:[]};
  if(!operationId)return{proof:{...proof,reason:'CURRENT_OPERATION_MISSING'},rows:[]};
  if(!outbox)return{proof:{...proof,reason:'OUTBOX_NOT_FOUND'},rows:[]};
  const fields=outbox.fields;
  if(multi){
   const ids=fields.auditIds?.arrayValue?.values,entities=fields.entities?.arrayValue?.values;
   const revision=field=>object(field)&&Object.keys(field).length===1&&
    typeof field.integerValue==='string'&&/^(0|[1-9]\d*)$/.test(field.integerValue)&&
    Number.isSafeInteger(Number(field.integerValue))?Number(field.integerValue):null;
   const id=value=>object(value)&&Object.keys(value).length===1&&referenceKeyValid20(value.stringValue);
   const entityFields=Array.isArray(entities)&&entities.length<=15?entities.map(entity=>entity?.mapValue?.fields):[];
   const valid=object(fields.multi)&&Object.keys(fields.multi).length===1&&fields.multi.booleanValue===true&&
    Array.isArray(ids)&&ids.length>0&&ids.length<=15&&
    ids.every(id)&&new Set(ids.map(value=>value.stringValue)).size===ids.length&&
    entityFields.length===ids.length&&entityFields.every(entity=>object(entity)&&id(entity.auditId)&&
     revision(entity.revision)!==null&&ids.some(value=>value.stringValue===entity.auditId.stringValue))&&
    new Set(entityFields.map(entity=>entity.auditId.stringValue)).size===ids.length&&
    ids.some(value=>value.stringValue===text(fields,'auditId'))&&ids.some(value=>value.stringValue===auditId)&&
    revision(audit.fields.revision)!==null&&
    revision(entityFields.find(entity=>entity.auditId.stringValue===auditId)?.revision)===revision(audit.fields.revision);
   if(!valid)return{proof:{...proof,reason:'MULTI_AUDIT_AMBIGUOUS'},rows:[]};
   proof.multiAuditMembershipVerified=true;
  }
  proof.outboxIdentityVerified=true;
  proof.currentOperationIdentityVerified=true;
  const intents=fields.snapshot?.mapValue?.fields?.appendIntents?.arrayValue;
  if(!object(intents)||intents.values!==undefined&&!Array.isArray(intents.values)||
   (intents.values||[]).length>24)throw Error('NOTIFICATION_AUDIT_APPROVAL_INTENTS_INVALID');
  const rows=[];
  for(const intent of intents.values||[]){
   const fields=intent?.mapValue?.fields;
   if(!object(fields)||typeof fields.range?.stringValue!=='string')
    throw Error('NOTIFICATION_AUDIT_APPROVAL_INTENT_INVALID');
   if(fields.range.stringValue!=='Notification Queue!A:M')continue;
   const values=fields.values?.arrayValue?.values;
   if(!Array.isArray(values)||!values.length||values.length>100)
    throw Error('NOTIFICATION_AUDIT_APPROVAL_ROWS_INVALID');
   for(const value of values){
    const row=value?.arrayValue?.values;
    if(!Array.isArray(row)||row.length!==13||row.some(cell=>!object(cell)||Object.keys(cell).length!==1||
     !(typeof cell.stringValue==='string'||typeof cell.booleanValue==='boolean'||
      typeof cell.integerValue==='string'&&/^-?\d+$/.test(cell.integerValue)||
      typeof cell.doubleValue==='number'&&Number.isFinite(cell.doubleValue)||'nullValue'in cell)))
     throw Error('NOTIFICATION_AUDIT_APPROVAL_ROW_INVALID');
    rows.push(row);
    if(rows.length>200)throw Error('NOTIFICATION_AUDIT_APPROVAL_ROWS_LIMIT');
   }
  }
  return{proof,rows};
 };
 for(const group of groups){
  const index=group.firstSheetRow-2,auditId=cell('E',index),hash=cell('K',index).toLowerCase();
  if(!referenceKeyValid20(auditId)||!/^[a-f0-9]{32}$/i.test(hash))
   throw Error('NOTIFICATION_AUDIT_APPROVAL_ID_INVALID');
  if(!cache.has(auditId))cache.set(auditId,await readSource(auditId));
  const {proof,rows}=cache.get(auditId);
  const matches=rows.filter(row=>(row[2].stringValue||'').trim().toUpperCase()===eventType&&row[4].stringValue===auditId&&
   (row[10].stringValue||'').trim().toLowerCase()===hash);
  const result={...proof,exactQueueRowMatchCount:matches.length};
  if(!proof.reason){
   result.reason=matches.length===0?'NO_EXACT_QUEUE_ROW_MATCH':matches.length>1?'MULTIPLE_EXACT_QUEUE_ROWS':'EXACT_QUEUE_ROW_MATCH';
   if(matches.length===1){
    let parsed;
    try{parsed=JSON.parse(matches[0][12].stringValue);}catch{result.reason='CORRUPT_PAYLOAD';}
    result.payloadObjectPresent=object(parsed)&&object(parsed.payload);
    if(!result.payloadObjectPresent)result.reason='CORRUPT_PAYLOAD';
    else result.mpsNumberFieldPresent=Object.hasOwn(parsed.payload,'mpsNumber');
   }
  }
  group.approvalIntentInventory=result;
 }
}

async function inspectCanonical20(linked,token,fetchImpl){
 const root='https://firestore.googleapis.com/v1/projects/audit-management-system-dev/databases/(default)/documents/';
 const readonlyFetch=canonicalReadonlyFetch20(fetchImpl);
 const store=createReferenceTablesFirestoreStore20({projectId:'audit-management-system-dev',
  getToken:async()=>token,fetchImpl:readonlyFetch});
 let companies;
 try{
  const before=await store.readMeta('companies');
  companies=await createVersionedReferenceTableReader20(store)('companies');
  const after=await store.readMeta('companies');
  if(!before||!after||after.stale||before.updateTime!==after.updateTime||before.revision!==after.revision)
   throw Error('REFERENCE_TABLE_CHANGED_DURING_READ');
 }
 catch(error){
  const code=String(error?.message||'');
  throw Error('NOTIFICATION_AUDIT_'+(/^REFERENCE_[A-Z0-9_]+$/.test(code)?code:'REFERENCE_READ_FAILED'));
 }
 const uidColumn=referenceKeyIndex20('companies',companies.headers);
 const numberColumns=companies.headers.map((value,index)=>String(value).trim()==='Number'?index:-1).filter(index=>index>=0);
 if(uidColumn<0||numberColumns.length!==1)throw Error('NOTIFICATION_AUDIT_COMPANY_SCHEMA_MISMATCH');
 const getDocument=async(kind,id)=>{
  const collection=kind==='planningaudit'?'ams_planning_20_dev_audits':'ams_scope_extension_20_dev_'+kind;
  const response=await readonlyFetch(root+collection+'/'+encodeURIComponent(id),
   {method:'GET',headers:{authorization:'Bearer '+token}});
  if(response.status===404)return null;
  if(!response.ok)throw Error('NOTIFICATION_AUDIT_CANONICAL_HTTP_'+response.status);
  const raw=await response.json(),fields=raw?.fields?.payload?.mapValue?.fields;
  if(!raw?.updateTime||!fields)throw Error('NOTIFICATION_AUDIT_CANONICAL_DOCUMENT_INVALID');
  return{fields,updateTime:raw.updateTime};
 };
 const text=(doc,key)=>typeof doc?.fields[key]?.stringValue==='string'?doc.fields[key].stringValue.trim():'';
 for(const item of linked){
  if(![item.companyUid,item.auditId,item.obligationId].every(referenceKeyValid20))
   throw Error('NOTIFICATION_AUDIT_CANONICAL_ID_INVALID');
  const matches=companies.rows.filter(row=>row.key===item.companyUid);
  const company=matches.length===1?matches[0]:null;
  const companyIdentityVerified=!!company&&String(company.cells[uidColumn]??'').trim()===item.companyUid;
  const readDocuments=()=>Promise.all([getDocument('obligation',item.obligationId),
   getDocument('auditcontext',item.auditId),getDocument('planningaudit',item.auditId)]);
  const before=await readDocuments(),after=await readDocuments();
  if(before.some((doc,index)=>doc?.updateTime!==after[index]?.updateTime))
   throw Error('NOTIFICATION_AUDIT_CANONICAL_CHANGED_DURING_READ');
  const [obligation,context,planning]=after,ids=context?.fields.obligationIds?.arrayValue?.values;
  const obligationIdentityVerified=!!obligation&&text(obligation,'obligationId')===item.obligationId&&
   text(obligation,'auditId')===item.auditId&&text(obligation,'companyUid')===item.companyUid&&
   text(obligation,'scopeCode')===item.scopeCode&&text(obligation,'linkState')==='ACTIVE';
  const contextIdentityVerified=!!context&&text(context,'auditId')===item.auditId&&
   text(context,'companyUid')===item.companyUid&&Array.isArray(ids)&&ids.length>0&&ids.length<=100&&
   ids.every(value=>typeof value.stringValue==='string'&&referenceKeyValid20(value.stringValue))&&
   new Set(ids.map(value=>value.stringValue)).size===ids.length&&
   ids.some(value=>value.stringValue===item.obligationId);
  const snapshot=planning?.fields.snapshot?.mapValue?.fields;
  const planningHeaders=snapshot?.headers?.arrayValue?.values,planningRow=snapshot?.row?.arrayValue?.values;
  const planningIdentityVerified=!!planning&&text(planning,'auditId')===item.auditId&&
   snapshot?.auditId?.stringValue===item.auditId;
  const companyColumns=Array.isArray(planningHeaders)?planningHeaders.flatMap((header,index)=>
   typeof header.stringValue==='string'&&header.stringValue.trim().toLowerCase().replace(/[\s_-]+/g,'')==='companyuid'?[index]:[]):[];
  const planningCompanyField=planningIdentityVerified&&Array.isArray(planningRow)&&companyColumns.length===1?
   planningRow[companyColumns[0]]:null;
  const planningCompany=typeof planningCompanyField?.stringValue==='string'?planningCompanyField.stringValue.trim():'';
  const planningCompanyReadable=referenceKeyValid20(planningCompany);
  item.group.canonicalInventory={source:'FIRESTORE_DEV',companyReferenceRevisionStable:true,
   companyMatches:matches.length,companyIdentityVerified,
   mpsNumberPresent:companyIdentityVerified&&String(company.cells[numberColumns[0]]??'').trim()!=='',
   obligationFound:!!obligation,contextFound:!!context,obligationIdentityVerified,contextIdentityVerified,
   extensionStateMatches:obligationIdentityVerified&&typeof obligation.fields.extensionApplied?.booleanValue==='boolean'&&
    obligation.fields.extensionApplied.booleanValue===(item.stateAfter==='APPLIED'),
   contextWriterFenceMarked:context?.fields.writerFenceVerified?.booleanValue===true,
   planningAuditFound:!!planning,planningAuditIdentityVerified:planningIdentityVerified,
   planningAuditSnapshotShape:!snapshot?'MISSING':Array.isArray(planningHeaders)&&Array.isArray(planningRow)?
    'HEADERS_ROW':'COMPACT_OR_UNSUPPORTED',
   planningAuditCompanyHeaderMatches:companyColumns.length,
   planningAuditCompanyIdentityReadable:planningCompanyReadable,
   planningAuditCompanyMatchesEvent:planningCompanyReadable&&planningCompany===item.companyUid,
   planningAuditCompanyChanged:planningCompanyReadable&&planningCompany!==item.companyUid,
   planningAuditCompanyPresentInReference:planningCompanyReadable&&companies.rows.some(row=>
    row.key===planningCompany&&String(row.cells[uidColumn]??'').trim()===planningCompany),
   planningAuditUsesTestPrefix:planningIdentityVerified&&item.auditId.startsWith('TEST_'),
   planningAuditLegacyUnverified:snapshot?.legacyUnverified?.booleanValue===true,
   planningAuditRemoved:planning?.fields.removed?.booleanValue===true||snapshot?.identityRetired?.booleanValue===true,
   planningAuditPendingOperation:!!text(planning,'pendingOperationId'),
   pendingProjection:!!text(obligation,'pendingProjectionId'),cutoverConfigurationVerified:false,
   currentCanonicalStateVerified:false,providerDeliveryVerified:false,retryAuthorized:false,writesAuthorized:false};
 }
}

function inventory20(rows,cell,knownEventTypes){
 const groups=new Map(),unkeyed={missing:0,invalid:0};
 let payloadMissing=0,payloadInvalid=0,payloadPresent=0;
 for(let row=0;row<rows;row++){
  const status=cell('B',row).toUpperCase(),type=cell('C',row).toUpperCase();
  const rawHash=cell('K',row),audit=cell('E',row);
  if(status==='FAILED'){
   const snapshot=cell('M',row);
   if(!snapshot)payloadMissing++;
   else{
    try{
     const parsed=JSON.parse(snapshot);
     if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||
      !parsed.payload||typeof parsed.payload!=='object'||Array.isArray(parsed.payload))
      throw Error('INVALID_SNAPSHOT');
     payloadPresent++;
    }catch{payloadInvalid++;}
   }
  }
  if(!/^[a-f0-9]{32}$/i.test(rawHash)||!audit){
   if(status==='FAILED')unkeyed[!rawHash||!audit?'missing':'invalid']++;
   continue;
  }
  // Hash matches identify review candidates, never delivery or retry eligibility.
  const key=JSON.stringify([type,audit,rawHash.toLowerCase()]);
  if(!groups.has(key))groups.set(key,{eventType:knownEventTypes.has(type)?type:'OTHER_EVENT',
   failedRows:0,matchingSentRows:0,matchingActiveRows:0,matchingHeldRows:0,matchingSuppressedRows:0});
  const group=groups.get(key);
  if(status==='FAILED'){
   group.failedRows++;
   group.firstSheetRow??=row+2;group.lastSheetRow=row+2;
  }else if(['SENT','SENT_DEV_REDIRECT','SENT_SIMULATED'].includes(status))group.matchingSentRows++;
  else if(['PENDING','RESERVED'].includes(status))group.matchingActiveRows++;
  else if(['DELIVERY_UNCONFIRMED','RECEIPT_REPAIR_REQUIRED'].includes(status))group.matchingHeldRows++;
  else if(status==='SENT_SUPPRESSED')group.matchingSuppressedRows++;
 }
 const failedGroups=[...groups.values()].filter(group=>group.failedRows).sort((a,b)=>b.failedRows-a.failedRows);
 return{readOnly:true,grouping:'EVENT_AUDIT_MD5_REVIEW_CANDIDATES_ONLY',failedHashGroups:failedGroups.length,
  repeatedHashGroups:failedGroups.filter(group=>group.failedRows>1).length,
  failedRowsInRepeatedHashGroups:failedGroups.filter(group=>group.failedRows>1).reduce((n,g)=>n+g.failedRows,0),
  failedRowsWithoutIdentity:unkeyed.missing,failedRowsWithInvalidHash:unkeyed.invalid,
  failedRowsWithPayloadObject:payloadPresent,failedRowsWithMissingPayload:payloadMissing,
  failedRowsWithInvalidPayload:payloadInvalid,groups:failedGroups,
  rawHashesReturned:false,auditIdsReturned:false,payloadsReturned:false,
  snapshotMeaning:'OBJECT_SHAPE_ONLY_NOT_IDENTITY_OR_FIELD_COMPLETENESS',
  deliveryVerified:false,retryAuthorized:false,writesAuthorized:false};
}

async function main(){
 // Only source-code function/call names may be reported, never an arbitrary
 // identifier extracted from a potentially sensitive provider error.
 const root=new URL('../../',import.meta.url),knownReferences=new Set(),knownEventTypes=new Set(),sourceErrors=[];
 for(const name of readdirSync(root).filter(name=>/^(?:Notification[A-Za-z0-9_]*|CB_Extension_Notifications_20)\.js$/.test(name))){
  const source=readFileSync(new URL(name,root),'utf8');
  sourceErrors.push(...notificationSourceErrors20(name,source));
  for(const match of source.matchAll(/\b([A-Za-z_$][A-Za-z0-9_$]{0,100})\s*\(/g))
   knownReferences.add(match[1]);
  for(const match of source.matchAll(/['"]((?:AUDIT_|ECAS_|CB_EXTENSION_|WEEKLY_)[A-Z0-9_]{1,100})['"]/g))
   knownEventTypes.add(match[1]);
 }
 const result=await auditDevNotificationFailures20({
  getToken:async()=>process.env.AMS_DEV_SHEETS_READ_TOKEN,knownReferences,knownEventTypes,sourceErrors,
  recoveryInventory:process.argv.includes('--recovery-inventory'),
  canonicalInventory:process.argv.includes('--canonical-inventory')
 });
 console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{await main();}
 catch(error){
  const code=String(error?.message||'');
  console.error(/^NOTIFICATION_AUDIT_[A-Z0-9_]+$/.test(code)?code:'NOTIFICATION_AUDIT_FAILED');
  process.exitCode=1;
 }
}
