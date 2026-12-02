import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {getDevRuntimeToken20} from './ams-dev-availability-access-probe.mjs';

function classifyAvailabilityRows20(rows,roster,planning){
 const valid=id=>typeof id==='string'&&id===id.trim()&&id.length>0&&id.length<=200&&!/[\\/@]/.test(id)&&id!=='.'&&id!=='..';
 const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
 const time=(x,end=false)=>typeof x==='string'&&(/^([01]\d|2[0-3]):[0-5]\d$/.test(x)||(end&&x==='24:00'));
 const uidCounts=new Map();
 for(const auditor of roster)if(valid(auditor?.auditorId))uidCounts.set(auditor.auditorId,(uidCounts.get(auditor.auditorId)||0)+1);
 const known=new Set(roster.map(a=>a.auditorId).filter(valid));
 const usableIdentity=new Set(roster.filter(a=>valid(a?.auditorId)&&uidCounts.get(a.auditorId)===1&&
  typeof a.name==='string'&&a.name.trim()&&typeof a.email==='string'&&a.email.trim()).map(a=>a.auditorId));
 const uidIssues={blank:0,invalid:0,unknown:0};
 const duplicateRows={known:0,unresolved:0};
 const blankUidAuditRefs={withAudit:0,withoutAudit:0};
 const knownDuplicates={same:0,conflicting:0};
 const auditIdentityCandidates={exact:0,unproven:0};
 const audits=new Map();
 for(const audit of planning){
  if(typeof audit?.auditId!=='string')continue;
  if(audits.has(audit.auditId))audits.set(audit.auditId,null);
  else audits.set(audit.auditId,audit);
 }
 const seen=new Map();
 for(const row of rows){
  const uid=row.Auditor_UID;
  const category=typeof uid!=='string'||!uid.trim()?'blank':!valid(uid)?'invalid':!known.has(uid)?'unknown':'known';
  if(category!=='known')uidIssues[category]++;
  if(category==='blank'){
   const refs=[
    [row.Audit_ID_1,row.First_Audit_Start_Time,row.First_Audit_End_Time],
    [row.Audit_ID_2,row.Second_Audit_Start_Time,row.Second_Audit_End_Time]
   ].filter(([ref])=>typeof ref==='string'&&ref.trim());
   if(refs.length){
    blankUidAuditRefs.withAudit++;
    const candidates=refs.map(([ref,start,end])=>{
     const audit=audits.get(ref);
     const status=typeof audit?.snapshot?.status==='string'?audit.snapshot.status.toLowerCase().replace(/[\s_-]+/g,''):'';
     if(!audit||!usableIdentity.has(audit.auditorId)||!Number.isSafeInteger(audit.revision)||audit.revision<0||
        (audit.snapshot?.auditId!==undefined&&audit.snapshot.auditId!==ref)||
        audit.removed===true||audit.pendingOperationId||
        audit.snapshot?.legacyUnverified||!['approved','accepted','pendingapproval'].includes(status)||
        !day(row.Date)||!time(start)||!time(end,true)||start>=end||!Array.isArray(audit.blocks)||
        audit.blocks.filter(block=>block&&block.date===row.Date&&block.start===start&&block.end===end).length!==1)return null;
     return audit.auditorId;
    });
    auditIdentityCandidates[candidates.every(x=>x&&x===candidates[0])?'exact':'unproven']++;
   }else blankUidAuditRefs.withoutAudit++;
  }
  const key=JSON.stringify([uid,row.Date]);
  const signature=JSON.stringify(['Available','First_Audit_Start_Time','First_Audit_End_Time','Audit_ID_1',
   'Second_Audit_Start_Time','Second_Audit_End_Time','Audit_ID_2','Status_1','Status_2'].map(field=>row[field]));
  if(seen.has(key)){
   duplicateRows[category==='known'?'known':'unresolved']++;
   if(category==='known')knownDuplicates[seen.get(key)===signature?'same':'conflicting']++;
  }else seen.set(key,signature);
 }
 return {uidIssues,duplicateRows,blankUidAuditRefs,knownDuplicates,auditIdentityCandidates};
}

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
 if(!Array.isArray(normalized.availability)||!Array.isArray(normalized.roster)||!Array.isArray(normalized.issues)||normalized.issues.some(issue=>
  !issue||!/^[A-Z0-9_]+$/.test(issue.code)||!/^[a-z]+$/.test(issue.source)||
  !Number.isSafeInteger(issue.count)||issue.count<1))throw Error('CAPTURE_DIAGNOSTICS_INVALID');
 return {readOnly:true,writerFenceVerified:false,documents:[],
  rowCounts:{availability:capture.availability.items.length,roster:capture.roster.items.length,
   planning:capture.firestore.planning.items.length,targets:capture.firestore.targets.items.length},
  availabilityDiagnostics:classifyAvailabilityRows20(normalized.availability,normalized.roster,capture.firestore.planning.items),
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
