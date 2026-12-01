import {NOTIFICATION_CONTRACT_20,notificationPayloadDigest20,validateNotificationPolicy20} from './notification-firestore-runtime-20.js';

let canonicalSource;
export function setNotificationCanonicalSource20(source){
 if(typeof source?.rows!=='function')throw Error('NOTIFICATION_CANONICAL_READ_SOURCE_REQUIRED');
 canonicalSource=source;
}
export async function readNotificationCanonicalRanges20(ranges,readLegacy,env=process.env){
 const owner=env.AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20;
 if(owner===undefined||owner===''||owner==='SHEETS')return readLegacy(ranges);
 if(owner!=='FIRESTORE'||env.AMS_RUNTIME_ENV!=='DEV'||!canonicalSource)
  throw Error('NOTIFICATION_CANONICAL_READ_NOT_CONFIGURED');
 const selected=ranges.map(range=>{
  const clean=String(range).replace(/'/g,''),tab=clean.split('!')[0];
  if(!['Notification Queue','Notification_Config'].includes(tab))return null;
  const match=/!A1:[A-Z]+([1-9]\d*)$/.exec(clean);
  if(!match)throw Error('NOTIFICATION_CANONICAL_RANGE_UNSUPPORTED');
  return {tab,limit:Number(match[1])};
 });
 const remaining=ranges.filter((_,index)=>!selected[index]);
 const legacy=remaining.length?await readLegacy(remaining):[];
 let index=0;
 const cache=new Map(),result=[];
 for(const [offset,item] of selected.entries()){
  if(!item){result.push(legacy[index++]);continue;}
  if(!cache.has(item.tab))cache.set(item.tab,await canonicalSource.rows(item.tab));
  const rows=cache.get(item.tab);
  if(!Array.isArray(rows)||rows.length>=item.limit)throw Error('NOTIFICATION_CANONICAL_SOURCE_TRUNCATED');
  result.push({range:ranges[offset],values:structuredClone(rows)});
 }
 return result;
}
export function createNotificationCanonicalReadSource20(store){
 return Object.freeze({async rows(tab){
  if(tab==='Notification_Config'){
   const policy=validateNotificationPolicy20(await store.readNotificationPolicy());
   if(!policy.eventConfigs||typeof policy.eventConfigs!=='object')throw Error('NOTIFICATION_EVENT_CONFIG_REQUIRED');
   const fields={EVENT_KEY:null,ACTIVE:'active',SEND_EMAIL:'sendEmail',LOG_ONLY:'logOnly',
    REQUIRE_REASON:'requireReason',INCLUDE_COMMENT:'includeComment',TEMPLATE_FAMILY:'templateFamily',
    TEMPLATE_KEY_DEFAULT:'templateKeyDefault',RECIPIENT_MODE:'recipientMode',RECIPIENT_TARGET:'recipientTarget',
    CONSOLIDATE:'consolidate',BUFFER_MINUTES:'bufferMinutes',DIGEST_GROUP:'digestGroup'};
   const headers=Object.keys(fields);
   return [headers,...Object.entries(policy.eventConfigs).map(([event,config])=>headers.map(key=>
    key==='EVENT_KEY'?event:config[fields[key]]??''))];
  }
  if(tab!=='Notification Queue')throw Error('NOTIFICATION_CANONICAL_TAB_UNSUPPORTED');
  const rows=[['TimestampCreated','Status','Type','Recipient','Audit ID','Company','Subject',
   'Body','Attempts','LastError','PayloadHash','TimestampSent','Reserved']];
  let pageToken='';
  do{
   const page=await store.listNotifications({pageSize:100,pageToken});
   for(const entry of page.entries){
    if(entry.kind==='DIGEST')continue;
    if(entry.contract!==NOTIFICATION_CONTRACT_20||notificationPayloadDigest20(entry)!==entry.payloadDigest)
     throw Error('NOTIFICATION_CANONICAL_RECORD_CORRUPT');
    const source=await store.readOutbox(entry.operationId);
    if(source?.notificationContract?.contract!==NOTIFICATION_CONTRACT_20||
       !source.notificationContract.entries.some(item=>item.id===entry.id&&item.payloadDigest===entry.payloadDigest))
     throw Error('NOTIFICATION_CANONICAL_PROVENANCE_MISSING');
    const row=structuredClone(entry.row);
    row[1]=entry.state==='SENT'&&entry.deliveryMode==='TEST_TO_SELF'?'SENT_DEV_REDIRECT':entry.state;
    row[3]=entry.originalRecipient;
    row[10]=entry.id;
    row[11]=entry.finishedAt?new Date(entry.finishedAt).toISOString():'';
    row[12]=JSON.stringify({payload:entry.payload});
    rows.push(row);
    if(rows.length>=5000)throw Error('NOTIFICATION_CANONICAL_SOURCE_TRUNCATED');
   }
   pageToken=page.nextPageToken||'';
  }while(pageToken);
  return rows;
 }});
}
