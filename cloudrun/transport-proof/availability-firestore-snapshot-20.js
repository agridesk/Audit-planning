/** DEV-only, read-only Firestore collection snapshots at one server readTime.
 * This does not attest cross-source consistency or a writer fence. */
import {decodePlanningFirestoreDocument20} from './planning-atomic-firestore-store-20.js';
import {decodeAvailabilityFirestoreValue20} from './availability-firestore-adapter-20.js';

const root='projects/audit-management-system-dev/databases/(default)/documents';
const collections={planning:'ams_planning_20_dev_audits',targets:'ams_availability_20_dev'};
const maxPageBytes=2*1024*1024,maxBytes=8*1024*1024,maxRows=2000,maxPages=21,pageSize=200;
const validRecord=entry=>entry&&typeof entry==='object'&&!Array.isArray(entry)&&
 Object.keys(entry).every(key=>['document','readTime','done','skippedResults'].includes(key))&&
 (!Object.hasOwn(entry,'document')||entry.document&&typeof entry.document==='object'&&!Array.isArray(entry.document))&&
 !entry.skippedResults&&(entry.done===undefined||entry.done===true);
const terminalWithoutReadTime=entry=>entry.done===true&&!Object.hasOwn(entry,'readTime')&&!Object.hasOwn(entry,'document');
const timestamp=value=>{
 if(typeof value!=='string')throw Error('SNAPSHOT_TIMESTAMP_INVALID');
 const m=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{3}|\d{6}|\d{9}))?Z$/.exec(value);
 if(!m)throw Error('SNAPSHOT_TIMESTAMP_INVALID');
 const base=Date.parse(m[1]+'Z');
 if(!Number.isFinite(base)||new Date(base).toISOString().slice(0,19)!==m[1])throw Error('SNAPSHOT_TIMESTAMP_INVALID');
 return BigInt(base)*1000000n+BigInt((m[2]||'').padEnd(9,'0'));
};
export function validateAvailabilitySnapshotTimeBounds20(snapshot){
 try{
  const before=timestamp(snapshot?.readTimeBounds?.before),at=timestamp(snapshot?.readTime),after=timestamp(snapshot?.readTimeBounds?.after);
  return before%1000n===0n&&at%1000n===0n&&after%1000n===0n&&before<=at&&at<=after;
 }catch{return false;}
}
async function boundedResponse(response){
 if(!response?.ok)throw Error('SNAPSHOT_QUERY_FAILED');
 const reader=response.body?.getReader?.();
 if(!reader)throw Error('SNAPSHOT_STREAM_UNAVAILABLE');
 const chunks=[];let bytes=0;
 try{
  for(;;){
   const part=await reader.read();if(part.done)break;
   if(!(part.value instanceof Uint8Array))throw Error('SNAPSHOT_STREAM_INVALID');
   bytes+=part.value.byteLength;if(bytes>maxPageBytes){await reader.cancel();throw Error('SNAPSHOT_PAGE_BYTES_EXCEEDED');}
   chunks.push(part.value);
  }
 }finally{reader.releaseLock();}
 const joined=new Uint8Array(bytes);let pos=0;
 for(const chunk of chunks){joined.set(chunk,pos);pos+=chunk.byteLength;}
 let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(joined));}catch{throw Error('SNAPSHOT_RESPONSE_INVALID');}
 if(!Array.isArray(data)||!data.length)throw Error('SNAPSHOT_RESPONSE_INVALID');
 return {data,bytes};
}
export function createAvailabilityFirestoreSnapshot20({projectId,getToken,fetchImpl=fetch,now=()=>Date.now()}={}){
 if(projectId!=='audit-management-system-dev'||typeof getToken!=='function'||typeof fetchImpl!=='function'||typeof now!=='function')
  throw Error('SNAPSHOT_CONFIGURATION_INVALID');
 const endpoint='https://firestore.googleapis.com/v1/projects/'+projectId+'/databases/(default)/documents:runQuery';
 async function query(collection,{readTime,cursor,limit}){
  const structuredQuery={from:[{collectionId:collection}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit};
  if(cursor)structuredQuery.startAt={values:[{referenceValue:cursor}],before:false};
  const token=await getToken();if(typeof token!=='string'||!token)throw Error('SNAPSHOT_AUTH_REQUIRED');
  const response=await fetchImpl(endpoint,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
   body:JSON.stringify({structuredQuery,...(readTime?{readTime}:{})})});
  return boundedResponse(response);
 }
 return async function capture(){
  let totalBytes=0;
  async function serverTime(){
   const seed=await query(collections.planning,{limit:1});
   totalBytes+=seed.bytes;
   if(totalBytes>maxBytes)throw Error('SNAPSHOT_TOTAL_BYTES_EXCEEDED');
   let time=null,ended=false,count=0;
   for(const entry of seed.data){
    if(!validRecord(entry)||ended||!entry.readTime&&!(time&&terminalWithoutReadTime(entry)))throw Error('SNAPSHOT_SEED_INVALID');
    if(entry.readTime){
     timestamp(entry.readTime);
     if(time&&timestamp(entry.readTime)<timestamp(time))throw Error('SNAPSHOT_SEED_INVALID');
     time=entry.readTime;
    }
    if(entry.document&&++count>1)throw Error('SNAPSHOT_SEED_INVALID');
    if(entry.done===true)ended=true;
   }
   if(!time||timestamp(time)%1000n!==0n)throw Error('SNAPSHOT_READ_TIME_INVALID');
   return time;
  }
  const before=await serverTime(),readTime=await serverTime();
  if(timestamp(readTime)<timestamp(before))throw Error('SNAPSHOT_TIME_BOUNDS_INVALID');
  function checkAge(){
   const current=now(),at=timestamp(readTime);
   if(!Number.isSafeInteger(current))throw Error('SNAPSHOT_CLOCK_INVALID');
   const currentNs=BigInt(current)*1000000n;
   if(at>currentNs||currentNs-at>=3600n*1000000000n)throw Error('SNAPSHOT_READ_TIME_EXPIRED');
  }
  checkAge();
  async function scan(name){
   const collection=collections[name],prefix=root+'/'+collection+'/',docs=[],versions=[];let cursor=null;
   for(let page=0;page<maxPages;page++){
    checkAge();
    const result=await query(collection,{readTime,cursor,limit:pageSize});
    totalBytes+=result.bytes;if(totalBytes>maxBytes)throw Error('SNAPSHOT_TOTAL_BYTES_EXCEEDED');
    let pageCount=0,ended=false,last=cursor,observedReadTime=false;
    for(const entry of result.data){
     if(!validRecord(entry)||ended||!entry.readTime&&!(observedReadTime&&terminalWithoutReadTime(entry))||
        entry.readTime&&timestamp(entry.readTime)!==timestamp(readTime))
      throw Error('SNAPSHOT_QUERY_RESPONSE_INVALID');
     if(entry.readTime)observedReadTime=true;
     if(entry.document){
      const raw=entry.document,full=raw.name;
      if(typeof full!=='string'||!full.startsWith(prefix)||!full.slice(prefix.length)||full.slice(prefix.length).includes('/')||
         last&&Buffer.compare(Buffer.from(full,'utf8'),Buffer.from(last,'utf8'))<=0)throw Error('SNAPSHOT_CURSOR_INVALID');
      if(!raw.updateTime||timestamp(raw.updateTime)>timestamp(readTime))throw Error('SNAPSHOT_DOCUMENT_VERSION_INVALID');
      const id=full.slice(prefix.length);let value;
      if(name==='planning'){
       value=decodePlanningFirestoreDocument20(raw)?.value;
       if(value?.auditId!==id||!Number.isSafeInteger(value.revision)||value.revision<0)throw Error('SNAPSHOT_DOCUMENT_INVALID');
      }else{
       value=decodeAvailabilityFirestoreValue20(raw.fields?.payload||{});
       if(value?.auditorId!==id||!Number.isSafeInteger(value.version)||value.version<0)throw Error('SNAPSHOT_DOCUMENT_INVALID');
      }
      docs.push(value);versions.push({id,updateTime:raw.updateTime});last=full;pageCount++;
      if(pageCount>pageSize||docs.length>maxRows)throw Error('SNAPSHOT_ROW_LIMIT_EXCEEDED');
     }
     if(entry.done===true)ended=true;
    }
    if(pageCount<pageSize){
     return {source:{items:docs,captureId:null,complete:true,stale:null,versionBefore:readTime,versionAfter:readTime,rowCount:docs.length},versions};
    }
    if(!last||last===cursor)throw Error('SNAPSHOT_CURSOR_INVALID');
    cursor=last;
   }
   throw Error('SNAPSHOT_PAGE_LIMIT_EXCEEDED');
  }
  const planning=await scan('planning'),targets=await scan('targets');
  const after=await serverTime();checkAge();
  const result={readTime,readTimeBounds:{before,after},planning:planning.source,targets:targets.source,
   documentVersions:{planning:planning.versions,targets:targets.versions}};
  if(!validateAvailabilitySnapshotTimeBounds20(result))throw Error('SNAPSHOT_TIME_BOUNDS_INVALID');
  return result;
 };
}
