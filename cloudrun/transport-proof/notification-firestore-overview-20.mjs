import {NOTIFICATION_CONTRACT_20,validateNotificationPolicy20} from './notification-firestore-runtime-20.js';

const states=['QUEUED','CLAIMED','DISPATCHING','RECORDED','SUPPRESSED','BUFFERED','SENT','FAILED','UNCERTAIN','SUPERSEDED'];
const scope='new committed intents only; legacy historical recovery not included';
const field=fieldPath=>({fieldPath});
const filter=(fieldPath,op,value)=>({fieldFilter:{field:field(fieldPath),op,value}});
const and=filters=>({compositeFilter:{op:'AND',filters}});
const invalid=()=>{throw Error('NOTIFICATION_FIRESTORE_OVERVIEW_INCOMPLETE');};
function decode(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1)return invalid();
 if(typeof value.stringValue==='string')return value.stringValue;
 if(typeof value.booleanValue==='boolean')return value.booleanValue;
 if(typeof value.integerValue==='string'&&/^-?\d+$/.test(value.integerValue)&&Number.isSafeInteger(Number(value.integerValue)))return Number(value.integerValue);
 if(value.nullValue===null)return null;
 if(typeof value.doubleValue==='number'&&Number.isFinite(value.doubleValue))return value.doubleValue;
 if(value.arrayValue&&typeof value.arrayValue==='object'&&!Array.isArray(value.arrayValue)){
  const values=value.arrayValue.values??[];
  if(!Array.isArray(values))return invalid();
  return values.map(decode);
 }
 if(value.mapValue&&typeof value.mapValue==='object'&&!Array.isArray(value.mapValue)){
  const fields=value.mapValue.fields??{};
  if(!fields||typeof fields!=='object'||Array.isArray(fields))return invalid();
  return Object.fromEntries(Object.entries(fields).map(([key,v])=>[key,decode(v)]));
 }
 return invalid();
}
const timestamp=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value)&&Number.isFinite(Date.parse(value));
const id=value=>typeof value==='string'&&/^(?:digest-)?[a-f0-9]{64}$/.test(value);
function input({limit=20,pageToken=''}={}){
 if(!Number.isSafeInteger(limit)||limit<1||limit>50||typeof pageToken!=='string'||pageToken.length>2048)
  throw Error('NOTIFICATION_OVERVIEW_PAGE_INVALID');
 let cursor=null;
 if(pageToken){
  try{
   if(!/^[A-Za-z0-9_-]+$/.test(pageToken))throw Error();
   cursor=JSON.parse(Buffer.from(pageToken,'base64url').toString('utf8'));
   if(!cursor||Object.keys(cursor).sort().join(',')!=='createdAt,id,readTime,remaining'||
      !id(cursor.id)||!Number.isSafeInteger(cursor.createdAt)||cursor.createdAt<=0||
      !Number.isFinite(new Date(cursor.createdAt).getTime())||!timestamp(cursor.readTime)||
      !Number.isSafeInteger(cursor.remaining)||cursor.remaining<1)
    throw Error();
  }catch{throw Error('NOTIFICATION_OVERVIEW_PAGE_INVALID');}
 }
 return {limit,cursor};
}

// Reads only canonical summary fields. Never fetch the frozen row, payload body,
// envelope, recipients, actor contacts or raw reason text. A receipt ID is
// validated internally but never returned to the browser.
export function createNotificationFirestoreOverview20({projectId,getToken,fetchImpl=fetch}={}){
 if(projectId!=='audit-management-system-dev'||typeof getToken!=='function')
  throw Error('NOTIFICATION_OVERVIEW_DEV_CONFIG_REQUIRED');
 const resource='projects/'+projectId+'/databases/(default)/documents';
 const base='https://firestore.googleapis.com/v1/'+resource;
 const collection='ams_planning_20_dev_notifications';
 async function request(suffix,body){
  const token=await getToken();
  if(typeof token!=='string'||!token)throw Error('NOTIFICATION_OVERVIEW_TOKEN_REQUIRED');
  const response=await fetchImpl(base+suffix,{method:'POST',redirect:'error',cache:'no-store',
   signal:AbortSignal.timeout(15000),headers:{authorization:'Bearer '+token,'content-type':'application/json'},
   body:JSON.stringify(body)});
  if(!response.ok)throw Error('NOTIFICATION_OVERVIEW_FIRESTORE_HTTP_'+response.status);
  return response.json();
 }
 async function count(where,readTime){
  const rows=await request(':runAggregationQuery',{
   structuredAggregationQuery:{structuredQuery:{from:[{collectionId:collection}],...(where?{where}:{})},
    aggregations:[{alias:'count',count:{}}]},...(readTime?{readTime}:{})});
  if(!Array.isArray(rows)||rows.length!==1||!timestamp(rows[0]?.readTime))return invalid();
  const total=decode(rows[0]?.result?.aggregateFields?.count);
  if(!Number.isSafeInteger(total)||total<0)return invalid();
  if(readTime&&rows[0].readTime!==readTime)return invalid();
  return {total,readTime:rows[0].readTime};
 }
 async function policy(readTime){
  const name=resource+'/ams_planning_20_dev_notification_policy/active';
  const rows=await request(':batchGet',{documents:[name],readTime,
   mask:{fieldPaths:['payload.contract','payload.version','payload.environment','payload.mode',
    'payload.sendNotifications','payload.testRecipient','payload.fromEmail','payload.replyTo',
    'payload.fromName','payload.rendererRules','payload.scopeColors','payload.eventConfigs',
    'payload.timeZone','payload.managerUid']}});
  if(!Array.isArray(rows)||rows.length!==1||rows[0]?.found?.name!==name||rows[0].readTime!==readTime)return invalid();
  const value=decode(rows[0].found.fields?.payload);
  validateNotificationPolicy20(value);
  return {environment:value.environment,mode:value.mode,sendNotifications:String(value.sendNotifications).toUpperCase(),
   version:value.version,testRecipientConfigured:true,replyToConfigured:true,configurationVerified:true};
 }
 function entry(raw){
  const value=decode(raw?.fields?.payload);
  const key=typeof raw?.name==='string'?raw.name.slice((resource+'/'+collection+'/').length):null;
  if(!value||typeof value!=='object'||Array.isArray(value)||raw?.name!==resource+'/'+collection+'/'+key||!id(key)||value.id!==key||
     value.contract!==NOTIFICATION_CONTRACT_20||!states.includes(value.state)||
     value.deliveryMode!=='TEST_TO_SELF'||
     !['EVENT','DIGEST'].includes(value.kind)||
     value.kind==='DIGEST'&&(!key.startsWith('digest-')||['RECORDED','SUPPRESSED','BUFFERED'].includes(value.state)||
      !Number.isSafeInteger(value.dueAt)||value.dueAt<value.createdAt||!Number.isFinite(new Date(value.dueAt).getTime()))||
     value.kind==='EVENT'&&(key.startsWith('digest-')||typeof value.event!=='string'||!/^[A-Z][A-Z0-9_]{0,99}$/.test(value.event)||
      value.state==='SUPERSEDED'&&!/^CB_EXTENSION_(APPLIED|UNDONE)$/.test(value.event))||
     !Number.isSafeInteger(value.policyVersion)||value.policyVersion<1||
     !Number.isSafeInteger(value.createdAt)||value.createdAt<=0||!Number.isFinite(new Date(value.createdAt).getTime())||!timestamp(raw.createTime)||
     !timestamp(raw.updateTime))return invalid();
  if(value.finishedAt!==undefined&&(!Number.isSafeInteger(value.finishedAt)||value.finishedAt<value.createdAt||!Number.isFinite(new Date(value.finishedAt).getTime())))return invalid();
  const receipt=value.receipt;
  if(value.state==='SENT'&&(!receipt||receipt.provider!=='RESEND'||!Number.isSafeInteger(receipt.statusCode)||
     receipt.statusCode<200||receipt.statusCode>=300||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(receipt.id||'')||
     !Number.isSafeInteger(value.finishedAt)))return invalid();
  if(value.state!=='SENT'&&receipt!==undefined)return invalid();
  return {id:key,type:value.kind==='DIGEST'?'DIGEST':value.event,kind:value.kind,state:value.state,policyVersion:value.policyVersion,
   timestamp:new Date(value.createdAt).toISOString(),createdAt:value.createdAt,
   ...(value.kind==='DIGEST'?{dueAt:new Date(value.dueAt).toISOString()}:{}),
   ...(value.finishedAt!==undefined?{finishedAt:new Date(value.finishedAt).toISOString()}:{}),
   receipt:{confirmed:value.state==='SENT',...(value.state==='SENT'?{provider:'RESEND',statusCode:receipt.statusCode,deliveryMode:'TEST_TO_SELF'}:{})}};
 }
 return async function overview(options){
  const {limit,cursor}=input(options);
  const aggregate=await count(null,cursor?.readTime);
  const {readTime,total}=aggregate;
  if(cursor&&cursor.remaining>total)throw Error('NOTIFICATION_OVERVIEW_PAGE_INVALID');
  const remaining=cursor?cursor.remaining:total;
  const canonical=filter('payload.contract','EQUAL',{stringValue:NOTIFICATION_CONTRACT_20});
  const [deliveryPolicy,coverage,eventCount,digestCount,...counts]=await Promise.all([
   policy(readTime),
   count(filter('payload.createdAt','GREATER_THAN',{integerValue:'0'}),readTime),
   ...['EVENT','DIGEST'].map(kind=>count(and([canonical,filter('payload.kind','EQUAL',{stringValue:kind})]),readTime)),
   ...states.map(state=>count(and([canonical,filter('payload.state','EQUAL',{stringValue:state})]),readTime))
  ]);
  if(counts.reduce((sum,c)=>sum+c.total,0)!==total||eventCount.total+digestCount.total!==total)return invalid();
  const statusCounts=Object.fromEntries(states.map((state,i)=>[state,counts[i].total]));
  const result={authority:'FIRESTORE',scope,readOnly:true,complete:true,readTime,
   historicalRecovery:{included:false,status:'UNKNOWN_NOT_RECOVERED_BY_THIS_VIEW',failedCount:null},
   mutations:{enabled:false,reason:'NOTIFICATION_FIRESTORE_MANAGER_CONFIGURATION_NOT_MIGRATED'},
   events:[],configuration:{eventCount:null,ruleCount:null,settingCount:null},deliveryPolicy,
   queue:{total,statusCounts,kindCounts:{EVENT:eventCount.total,DIGEST:digestCount.total},
    recentFailures:null,recentEntries:null,nextPageToken:null,
    recentScope:'new committed intents ordered by createdAt descending; at most 50 per page'},
   projectionValidation:'aggregate contract/state/kind coverage; detail validation limited to returned page'};
  if(coverage.total!==total)return {...result,complete:false,error:'NOTIFICATION_RECENT_TIMESTAMP_INCOMPLETE'};
  const selected=['id','contract','kind','state','event','policyVersion','createdAt','dueAt','finishedAt','deliveryMode','receipt.provider','receipt.statusCode','receipt.id'];
  const rows=await request(':runQuery',{readTime,structuredQuery:{
   from:[{collectionId:collection}],select:{fields:selected.map(name=>field('payload.'+name))},
   orderBy:[{field:field('payload.createdAt'),direction:'DESCENDING'},{field:field('__name__'),direction:'DESCENDING'}],
   limit:limit+1,...(cursor?{startAt:{before:false,values:[{integerValue:String(cursor.createdAt)},
    {referenceValue:resource+'/'+collection+'/'+cursor.id}]}}:{})}});
  if(!Array.isArray(rows)||!rows.length||rows.some(row=>!row||row.readTime!==readTime||row.skippedResults))
   return invalid();
  const entries=rows.filter(row=>row.document).map(row=>entry(row.document));
  if(rows.some(row=>!row.document&&Object.keys(row).some(key=>key!=='readTime'&&!(key==='done'&&row.done===true)))||
     rows.length>limit+2||entries.length!==Math.min(remaining,limit+1))return invalid();
  for(let i=1;i<entries.length;i++)
   if(entries[i].createdAt>entries[i-1].createdAt||
      entries[i].createdAt===entries[i-1].createdAt&&entries[i].id>=entries[i-1].id)return invalid();
  if(cursor&&entries.some(e=>e.createdAt>cursor.createdAt||e.createdAt===cursor.createdAt&&e.id>=cursor.id))return invalid();
  const page=entries.slice(0,limit),last=page.at(-1);
  result.queue.recentEntries=page;
  // This is a page-local failure subset, not an all-history failure query.
  result.queue.recentFailures=page.filter(e=>['FAILED','UNCERTAIN'].includes(e.state))
   .map(e=>({type:e.type,timestamp:e.timestamp,errorCategory:e.state}));
  result.queue.nextPageToken=entries.length>limit?Buffer.from(JSON.stringify({
   createdAt:last.createdAt,id:last.id,readTime,remaining:remaining-page.length})).toString('base64url'):null;
  return result;
 };
}
