import {createHash} from 'node:crypto';

const archive='ams_auditor_history_archive_20_dev';
const clean=value=>String(value??'').trim();
const email=value=>clean(value).toLowerCase();
const sorted=(a,b)=>clean(b.timestamp).replace(' ','T').localeCompare(clean(a.timestamp).replace(' ','T'));
function encode(value){
 if(value===null)return {nullValue:null};
 if(typeof value==='string')return {stringValue:value};
 if(typeof value==='number'&&Number.isFinite(value))return {doubleValue:value};
 if(typeof value==='boolean')return {booleanValue:value};
 if(Array.isArray(value))return {arrayValue:{values:value.map(encode)}};
 if(value&&typeof value==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))}};
 throw Error('AUDITOR_HISTORY_VALUE_INVALID');
}
function decode(value){
 if(value?.mapValue)return Object.fromEntries(Object.entries(value.mapValue.fields??{}).map(([k,v])=>[k,decode(v)]));
 if(value?.arrayValue)return (value.arrayValue.values??[]).map(decode);
 if(value?.integerValue!==undefined)return Number(value.integerValue);
 return Object.values(value??{})[0];
}

export function prepareAuditorHistoryArchive20(rows,auditors,identityVersions){
 const owners=new Map(),known=new Set(auditors.map(row=>row.auditorUid));
 function register(address,uid){
  if(!known.has(uid)||!email(address))return;
  const key=email(address),uids=owners.get(key)??new Set();
  uids.add(uid);owners.set(key,uids);
 }
 for(const auditor of auditors)register(auditor.email,auditor.auditorUid);
 for(const identity of identityVersions)register(identity.email,identity.auditorUid);
 const events=[],unresolved=[];
 for(const {row,i} of rows){
  if(row[1]!=='AUDITOR_MANAGEMENT_2_0'||row[4]!=='CHANGE_APPLIED')continue;
  let detail=null;
  try{const parsed=JSON.parse(row[10]||'null');if(parsed&&!Array.isArray(parsed)&&typeof parsed==='object')detail=parsed;}catch{}
  const identities=[row[3],detail?.uid,detail?.auditorUid,
   ...(row[2]==='AUDIT_TRANSFER'?[detail?.fromEmail,detail?.toEmail]:[]),
   ...(row[2]==='AUDITOR_EMAIL_CHANGE'?[detail?.oldEmail,detail?.newEmail]:[])];
  const auditorUids=[...new Set(identities.flatMap(identity=>{
   if(known.has(identity))return [identity];
   const matched=owners.get(email(identity));
   return matched?.size===1?[...matched]:[];
  }))].sort();
  if(!auditorUids.length){unresolved.push({row:i+1,action:row[2]});continue;}
  const id='LEGACY_'+createHash('sha256').update(JSON.stringify([i,row])).digest('hex');
  events.push({id,auditorUids,timestamp:clean(row[0]),action:clean(row[2]),actor:clean(row[5]),summary:clean(row[9]),
   changes:Array.isArray(detail?.changes)?detail.changes:[],detail,trailId:clean(detail?.trailId||detail?.id)});
 }
 return {events,unresolved};
}

export function createAuditorHistoryFirestore20({projectId,getToken,fetchImpl=fetch,productionReadOnly=false}){
 if(projectId!==(productionReadOnly?'audit-management-system-2-prod':'audit-management-system-dev'))
  throw Error('AUDITOR_HISTORY_BINDING_INVALID');
 const root='projects/'+projectId+'/databases/(default)/documents';
 const url='https://firestore.googleapis.com/v1/'+root;
 async function request(path,body){
  const r=await fetchImpl(url+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+await getToken(),
   ...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(r.status===404&&!body)return null;
  if(!r.ok)throw Error('AUDITOR_HISTORY_FIRESTORE_HTTP_'+r.status);
  return r.json();
 }
 async function query(collection,field,op,uid){
  const rows=await request(':runQuery',{structuredQuery:{from:[{collectionId:collection}],
   where:{fieldFilter:{field:{fieldPath:'payload.'+field},op,value:{stringValue:uid}}},limit:1001}});
  const docs=rows.filter(row=>row.document).map(row=>decode(row.document.fields.payload));
  if(docs.length>1000)throw Error('AUDITOR_HISTORY_QUERY_LIMIT');
  return docs;
 }
 async function read(auditorUid,roster){
  const [legacy,updates,qualifications]=productionReadOnly
   ?[[],(await query('ams_reference_20_prod_change_log','entityUid','EQUAL',auditorUid)).filter(event=>event.table==='auditors'),[]]
   :await Promise.all([
    query(archive,'auditorUids','ARRAY_CONTAINS',auditorUid),
    query('ams_reference_20_dev_change_log','entityUid','EQUAL',auditorUid),
    query('ams_scope20_qualification_events_20_dev','auditorUid','EQUAL',auditorUid)
   ]);
  const actors=new Map(roster.map(auditor=>[auditor.auditorId,auditor.displayName||auditor.email]));
  return [...legacy,...updates.map(event=>({timestamp:event.at,action:event.action||'PROFILE_EDIT',
   actor:actors.get(event.actorUid)||event.actorUid,changes:event.changes??[],trailId:event.id})),
   ...qualifications.filter(event=>event.state==='PROJECTED').map(event=>({timestamp:event.createdAt,
    action:'QUALIFICATION_EDIT',actor:actors.get(event.actorUid)||event.actorUid,
    detail:{scopeCode:event.scopeCode,old:event.previousQualified?'qualified':'unqualified',
     newValue:event.qualified?'qualified':'removed'},trailId:event.operationId}))].sort(sorted).slice(0,150);
 }
 async function importArchive(events){
  if(!Array.isArray(events)||events.length>400)throw Error('AUDITOR_HISTORY_IMPORT_LIMIT');
  const writes=[];
  for(const event of events){
   if(!/^LEGACY_[a-f0-9]{64}$/.test(event.id)||!event.auditorUids?.length)throw Error('AUDITOR_HISTORY_IMPORT_INVALID');
   const previous=await request('/'+archive+'/'+event.id);
   if(previous)continue;
   writes.push({update:{name:root+'/'+archive+'/'+event.id,fields:{payload:encode(event)}},currentDocument:{exists:false}});
  }
  if(writes.length)await request(':commit',{writes});
  return {imported:writes.length,existing:events.length-writes.length};
 }
 return productionReadOnly?{read}:{read,importArchive};
}
