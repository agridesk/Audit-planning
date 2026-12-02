import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {getDevRuntimeToken20} from './ams-dev-availability-access-probe.mjs';

export async function runCandidateCapture20({spreadsheetId,getToken,fetchImpl=fetch,modules}={}){
 if(typeof spreadsheetId!=='string'||!/^[A-Za-z0-9_-]{1,256}$/.test(spreadsheetId)||
    typeof getToken!=='function'||!modules)throw Error('CAPTURE_PROBE_CONFIGURATION_INVALID');
 async function readSheet(range,limit){
  const token=await getToken();
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheetId)+
   '/values/'+encodeURIComponent(range);
  const response=await fetchImpl(url,{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('CAPTURE_SHEETS_HTTP_'+response.status);
  const reader=response.body?.getReader?.();
  if(!reader)throw Error('CAPTURE_SHEETS_STREAM_INVALID');
  const chunks=[];let size=0;
  try{
   for(;;){
    const chunk=await reader.read();if(chunk.done)break;
    size+=chunk.value.byteLength;
    if(size>2*1024*1024){await reader.cancel();throw Error('CAPTURE_SHEETS_LIMIT');}
    chunks.push(chunk.value);
   }
  }finally{reader.releaseLock();}
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!Array.isArray(data.values)||!data.values.length||data.values.length>=limit)throw Error('CAPTURE_SHEETS_INVALID_OR_LIMIT');
  return data.values;
 }
 const capture=await modules.captureVersionedAvailabilitySheets20({
  readVersion:modules.createAvailabilityWorkbookVersionReader20({spreadsheetId,getToken,fetchImpl}),
  readAvailability:()=>readSheet("'Auditor Availability'!A1:AZ2000",2000),
  readRoster:()=>readSheet("'Auditors'!A1:AZ500",500),
  readFirestoreSnapshot:modules.createAvailabilityFirestoreSnapshot20({projectId:'audit-management-system-dev',getToken,fetchImpl})
 });
 const normalized=modules.normalizeAvailabilityDefaultsCapture20({
  availability:capture.availability.items,roster:capture.roster.items,
  planning:capture.firestore.planning.items,targets:capture.firestore.targets.items
 });
 if(!Array.isArray(normalized.issues)||normalized.issues.some(issue=>
  !issue||!/^[A-Z0-9_]+$/.test(issue.code)||!/^[a-z]+$/.test(issue.source)||
  !Number.isSafeInteger(issue.count)||issue.count<1))throw Error('CAPTURE_DIAGNOSTICS_INVALID');
 return {readOnly:true,writerFenceVerified:false,documents:[],
  rowCounts:{availability:capture.availability.items.length,roster:capture.roster.items.length,
   planning:capture.firestore.planning.items.length,targets:capture.firestore.targets.items.length},
  issues:normalized.issues};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const root=process.env.CANDIDATE_DIR;
  if(!root)throw Error('CAPTURE_PROBE_CONFIGURATION_INVALID');
  const path=name=>pathToFileURL(resolve(root,'cloudrun','transport-proof',name)).href;
  const modules={...await import(path('availability-defaults-capture-20.js')),
   ...await import(path('availability-firestore-snapshot-20.js'))};
  const token=await getDevRuntimeToken20({accessToken:process.env.GOOGLE_ACCESS_TOKEN});
  const result=await runCandidateCapture20({spreadsheetId:process.env.AMS_DEV_SHEET_ID,getToken:async()=>token,modules});
  console.log('AVAILABILITY_CAPTURE_PROBE',JSON.stringify(result));
 }catch(error){
  console.error('AVAILABILITY_CAPTURE_PROBE_FAILED',error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'CAPTURE_READ_FAILED');
  process.exitCode=1;
 }
}
