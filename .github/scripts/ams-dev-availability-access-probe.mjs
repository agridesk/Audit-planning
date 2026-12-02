import {pathToFileURL} from 'node:url';

const project='audit-management-system-dev';
const runtime='510075419067-compute@developer.gserviceaccount.com';
const scopes=[
 'https://www.googleapis.com/auth/drive.metadata.readonly',
 'https://www.googleapis.com/auth/spreadsheets.readonly',
 'https://www.googleapis.com/auth/datastore'
];
function timestamp(value){
 if(typeof value!=='string')throw Error('FIRESTORE_READ_TIME_INVALID');
 const match=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{3}|\d{6}|\d{9}))?Z$/.exec(value);
 if(!match)throw Error('FIRESTORE_READ_TIME_INVALID');
 const base=Date.parse(match[1]+'Z');
 if(!Number.isFinite(base)||new Date(base).toISOString().slice(0,19)!==match[1])throw Error('FIRESTORE_READ_TIME_INVALID');
 return BigInt(base)*1000000n+BigInt((match[2]||'').padEnd(9,'0'));
}
export async function getDevRuntimeToken20({accessToken,fetchImpl=fetch}={}){
 if(typeof accessToken!=='string'||!accessToken)throw Error('PROBE_CONFIGURATION_INVALID');
 const response=await fetchImpl('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+
  runtime+':generateAccessToken',{method:'POST',
  headers:{authorization:'Bearer '+accessToken,'content-type':'application/json'},
  body:JSON.stringify({scope:scopes,lifetime:'600s'}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('RUNTIME_IMPERSONATION_HTTP_'+response.status);
 const token=(await response.json())?.accessToken;
 if(typeof token!=='string'||!token)throw Error('RUNTIME_TOKEN_INVALID');
 return token;
}

export async function probeAvailabilityAccess20({accessToken,spreadsheetId,fetchImpl=fetch}={}){
 if(typeof accessToken!=='string'||!accessToken||typeof spreadsheetId!=='string'||
    !/^[A-Za-z0-9_-]{1,256}$/.test(spreadsheetId))throw Error('PROBE_CONFIGURATION_INVALID');
 async function request(url,token,code,body){
  const response=await fetchImpl(url,{method:body?'POST':'GET',
   headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error(code+'_HTTP_'+response.status);
  return response.json();
 }
 const token=await getDevRuntimeToken20({accessToken,fetchImpl});
 const sheet=encodeURIComponent(spreadsheetId);
 async function version(){
  const result=await request('https://www.googleapis.com/drive/v3/files/'+sheet+'?fields=version&supportsAllDrives=true',token,'DRIVE_METADATA');
  if(typeof result.version!=='string'||!/^\d{1,40}$/.test(result.version))throw Error('DRIVE_VERSION_INVALID');
  return result.version;
 }
 async function sheetHeader(range,code){
  const result=await request('https://sheets.googleapis.com/v4/spreadsheets/'+sheet+'/values/'+
   encodeURIComponent(range),token,code);
  if(!Array.isArray(result.values)||!Array.isArray(result.values[0]))throw Error(code+'_RESPONSE_INVALID');
 }
 async function query(collection,readTime){
  const result=await request('https://firestore.googleapis.com/v1/projects/'+project+
   '/databases/(default)/documents:runQuery',token,'FIRESTORE_QUERY',
   {structuredQuery:{from:[{collectionId:collection}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:1},
    ...(readTime?{readTime}:{})});
  if(!Array.isArray(result)||!result.length||
     result.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('FIRESTORE_FRAMING_INVALID');
  const times=result.filter(x=>typeof x.readTime==='string').map(x=>x.readTime);
  if(!times.length)throw Error('FIRESTORE_READ_TIME_INVALID');
  const parsed=times.map(timestamp);
  if(readTime&&parsed.some(x=>x!==timestamp(readTime)))throw Error('FIRESTORE_READ_TIME_MISMATCH');
  return times[times.length-1];
 }
 const failures=[];
 async function check(source,fn){
  try{return await fn();}
  catch(error){
   failures.push({source,code:error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'REQUEST_FAILED'});
   return null;
  }
 }
 const before=await check('drive_before',version);
 await Promise.all([
  check('availability_sheet',()=>sheetHeader("'Auditor Availability'!A1:AZ1",'AVAILABILITY_SHEET')),
  check('roster_sheet',()=>sheetHeader("'Auditors'!A1:AZ1",'ROSTER_SHEET')),
  check('firestore',async()=>{
   const readTime=await query('ams_planning_20_dev_audits');
   await query('ams_availability_20_dev',readTime);
  })
 ]);
 const after=await check('drive_after',version);
 if(before!==null&&after!==null&&before!==after)failures.push({source:'drive',code:'DRIVE_VERSION_CHANGED'});
 if(failures.length){
  const error=Error('PROBE_CHECKS_FAILED');
  error.failures=failures;
  throw error;
 }
 return {runtimeIdentity:true,driveMetadata:true,sheetsHeaders:true,firestorePinnedQuery:true,driveVersionUnchanged:true};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const result=await probeAvailabilityAccess20({accessToken:process.env.GOOGLE_ACCESS_TOKEN,spreadsheetId:process.env.AMS_DEV_SHEET_ID});
  console.log('AVAILABILITY_ACCESS_PROBE',JSON.stringify(result));
 }catch(error){
  console.error('AVAILABILITY_ACCESS_PROBE_FAILED',error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'REQUEST_FAILED',
   Array.isArray(error?.failures)?JSON.stringify(error.failures):'');
  process.exitCode=1;
 }
}
