import {createHash,randomUUID} from 'node:crypto';

const projectId='audit-management-system-dev';
const productionProject='audit-management-system-2-prod';
const clean=value=>String(value??'').trim();
const normalEmail=value=>clean(value).toLowerCase();
const validEmail=email=>email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const observerId=email=>createHash('sha256').update(email).digest('hex');
const code=value=>clean(value).toUpperCase();
const validCode=value=>/^[A-Z0-9][A-Z0-9_-]{0,59}$/.test(value);

export function staffReady20(env){
 return env.AMS_RUNTIME_ENV==='DEV'&&env.K_SERVICE==='ams-fase12-dev'&&env.AMS_DEV_FIRESTORE_ONLY==='true'&&
  (env.AMS_GCP_PROJECT||env.GOOGLE_CLOUD_PROJECT)===projectId;
}

export function observerReady20(env){
 return staffReady20(env)||env.AMS_RUNTIME_ENV==='PROD'&&
  env.AMS_PROD_OBSERVER_ENABLED==='true'&&env.AMS_PROD_RELEASE_ENABLED==='true'&&
  env.AMS_PROD_FIRESTORE_ONLY==='true'&&(env.AMS_GCP_PROJECT||env.GOOGLE_CLOUD_PROJECT)===productionProject&&
  env.AMS_PROD_GCP_PROJECT===productionProject;
}

function readDocument(document,observerPath){
 const {fields={},updateTime}=document;
 const email=normalEmail(fields.email?.stringValue);
 const name=clean(fields.name?.stringValue);
 const clientCode=code(fields.clientCode?.stringValue);
 const scopeCodes=fields.scopeCodes?.arrayValue?.values?.map(value=>code(value.stringValue))||[];
 const uid=fields.observerUid?.stringValue??observerId(email);
 const retired=fields.retired?.booleanValue===true;
 if(!name||!validEmail(email)||!validCode(clientCode)||!scopeCodes.length||
    scopeCodes.some(value=>!validCode(value))||!(/^[a-f0-9]{64}$/).test(uid)||document.name!==observerPath(email))
  throw Error('STAFF_OBSERVER_RECORD_INVALID');
 return {role:'Observer',email,name,clientCode,scopeCodes,active:!retired&&fields.active?.booleanValue===true,version:updateTime,uid,retired};
}

function documentFields({name,email,clientCode,scopeCodes,active,uid,retired=false}){
 return {name:{stringValue:name},email:{stringValue:email},clientCode:{stringValue:clientCode},
  scopeCodes:{arrayValue:{values:scopeCodes.map(stringValue=>({stringValue}))}},active:{booleanValue:active},
  observerUid:{stringValue:uid},retired:{booleanValue:retired}};
}

export function createStaffObserverStore20({getToken,fetchImpl=fetch,production=false}){
 const collection=production?'ams_observers_20_prod':'ams_observers_20';
 const referenceMeta=production?'ams_reference_20_prod_meta':'ams_reference_20_dev_meta';
 const changeLog=production?'ams_staff_change_log_20_prod':'ams_staff_change_log_20';
 const root='projects/'+(production?productionProject:projectId)+'/databases/(default)/documents';
 const base='https://firestore.googleapis.com/v1/'+root;
 const observerPath=email=>root+'/'+collection+'/'+observerId(email);
 async function request(url,options={}){
  const token=await getToken();
  if(!token)throw Error('STAFF_FIRESTORE_UNAVAILABLE');
  return fetchImpl(url,{...options,headers:{authorization:'Bearer '+token,'content-type':'application/json'},signal:AbortSignal.timeout(10000)});
 }
 async function read(email){
  email=normalEmail(email);
  if(!validEmail(email))return null;
  const response=await request(base+'/'+collection+'/'+observerId(email));
  if(response.status===404)return null;
  if(!response.ok)throw Error('STAFF_OBSERVER_READ_FAILED');
  const account=readDocument(await response.json(),observerPath);
  return account.email===email?account:null;
 }
 function emailUnclaimed(email){
  return {verify:observerPath(normalEmail(email)),currentDocument:{exists:false}};
 }
 async function list(){
  const accounts=[];
  let scanned=0;
  let token='';
  do{
   const url=new URL(base+'/'+collection);
   url.searchParams.set('pageSize','100');
   if(token)url.searchParams.set('pageToken',token);
   const response=await request(url);
   if(!response.ok)throw Error('STAFF_OBSERVER_READ_FAILED');
   const data=await response.json();
   const page=(data.documents||[]).map(document=>readDocument(document,observerPath));
   accounts.push(...page.filter(account=>!account.retired));
   scanned+=page.length;
   if(scanned>2000)throw Error('STAFF_OBSERVER_LIST_TOO_LARGE');
   token=data.nextPageToken||'';
  }while(token);
  return accounts;
 }
 async function save({actor,body,scopes,roster,versions}){
  if(actor?.role!=='manager'||!actor.auditorId)throw Error('STAFF_MANAGER_REQUIRED');
  const email=normalEmail(body?.email),name=clean(body?.name),clientCode=code(body?.clientCode);
  const scopeCodes=Array.isArray(body?.scopeCodes)?[...new Set(body.scopeCodes.map(code))].sort():[];
  const version=clean(body?.version);
  const previousEmail=normalEmail(body?.previousEmail)||email;
  if(!validEmail(email)||!name||name.length>160||!validCode(clientCode)||!scopeCodes.length||
     scopeCodes.some(value=>!validCode(value)||!scopes.has(value))||typeof body.active!=='boolean'||
     version.length>80||!validEmail(previousEmail)||(!version&&previousEmail!==email))
   throw Error('STAFF_OBSERVER_INPUT_INVALID');
  const previous=version?await read(previousEmail):null;
  if(version&&(!previous||previous.retired||previous.version!==version))
   throw Error('STAFF_RECORD_CHANGED_OR_EMAIL_EXISTS');
  for(const [table,aliases] of [[roster,['email']],[versions,['emailnormalized','email']]]){
   const column=table.headers.findIndex(value=>aliases.includes(String(value).toLowerCase().replace(/[^a-z]/g,'')));
   if(column<0||!table?.meta?.updateTime)throw Error('STAFF_IDENTITY_SOURCE_UNAVAILABLE');
   if(table.rows.some(row=>normalEmail(row.cells[column])===email))throw Error('STAFF_EMAIL_ALREADY_IN_USE');
  }
  const changedEmail=!!previous&&previous.email!==email;
  const uid=previous?.uid??observerId(email),now=new Date().toISOString();
  const account={role:'Observer',name,email,clientCode,scopeCodes,active:body.active,uid};
  const values=documentFields(account);
  const retirePrevious=changedEmail?[{update:{name:observerPath(previous.email),
   fields:documentFields({...previous,active:false,retired:true})},currentDocument:{updateTime:version}}]:[];
  const writes=[
   {update:{name:observerPath(email),fields:values},currentDocument:version&&!changedEmail?{updateTime:version}:{exists:false}},
   ...retirePrevious,
   ...[[roster,'auditors'],[versions,'auditor_identity_versions']].map(([table,name])=>({
    verify:root+'/'+referenceMeta+'/'+name,currentDocument:{updateTime:table.meta.updateTime}
   })),
   {update:{name:root+'/'+changeLog+'/'+randomUUID(),fields:{
    ...values,actorUid:{stringValue:actor.auditorId},at:{timestampValue:now},
    action:{stringValue:changedEmail?'CHANGE_OBSERVER_EMAIL':version?'UPDATE_OBSERVER':'CREATE_OBSERVER'},
    ...(changedEmail?{previousEmail:{stringValue:previous.email}}:{})
   }},currentDocument:{exists:false}}
  ];
  const response=await request(base+':commit',{method:'POST',body:JSON.stringify({writes})});
  if(!response.ok){
   const reason=(await response.json().catch(()=>({}))).error?.status;
   if([409,412].includes(response.status)||['ALREADY_EXISTS','FAILED_PRECONDITION','ABORTED'].includes(reason))
    throw Error('STAFF_RECORD_CHANGED_OR_EMAIL_EXISTS');
   throw Error('STAFF_OBSERVER_WRITE_UNCONFIRMED');
  }
  const result=await response.json();
  if(!result.writeResults?.[0]?.updateTime)throw Error('STAFF_OBSERVER_WRITE_UNCONFIRMED');
  return {...account,version:result.writeResults[0].updateTime};
 }
 return {read,list,save,emailUnclaimed};
}

export function observerAuthorizedAudits20(records,account,{production=false}={}){
 if(!account?.active||!validCode(account.clientCode)||!account.scopeCodes?.length)return [];
 return records.filter(record=>{
  if(record.removed)return false;
  const {importOrder:order,clientAttribution:attribution}=record.snapshot??{};
  if(order?.clientCode&&order.clientCode!==account.clientCode)return false;
  if(attribution?.clientCode&&attribution.clientCode!==account.clientCode)return false;
  if(order?.clientCode===account.clientCode&&typeof order.externalOrderId==='string'&&order.externalOrderId.trim())
   return true;
  return production&&account.clientCode==='ECAS'&&attribution?.clientCode==='ECAS'&&
   attribution.source==='OWNER_CONFIRMED_PROD_1_0_CUTOVER';
 });
}
