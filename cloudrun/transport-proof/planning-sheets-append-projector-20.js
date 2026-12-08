/** Durable Sheets append-intent projector.
 * Append side effects from a Firestore outbox only under the global write
 * fence. A timeout is UNKNOWN, never an invitation to append again blindly.
 * Recovery scans the unchanged intent for exact stored rows.
 */
const str=x=>String(x??'');
const scalar=x=>x===null||typeof x==='string'||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x);
const norm=x=>{const a=(x||[]).map(str);while(a.length&&a.at(-1)==='')a.pop();return a;};
const same=(a,b)=>JSON.stringify(norm(a))===JSON.stringify(norm(b));
function sameReservedPayload(stored,expected){
 try{
  const actual=JSON.parse(stored),intent=JSON.parse(expected);
  return !!actual?.windowKey&&!!actual?.groupKey&&!intent?.windowKey&&
    !!intent?.payload&&JSON.stringify(actual.payload)===JSON.stringify(intent.payload);
 }catch{return false;}
}
const columnNumber=s=>[...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
const widthOf=range=>{const m=/!A:([A-Z]+)$/.exec(range);return m?columnNumber(m[1]):0;};
const allowed=new Set(['Notification Queue','Rejected audits','Log realized audits','Audit planning','Audit_Obligations','Audit_Visit_Obligations','Diagnostics_Log','CB_Extension_Outbox']);
function validate(intents){
 if(!Array.isArray(intents)||intents.length>24)throw Error('APPEND_INTENTS_INVALID');
 const result=[];
 for(const item of intents){
  const match=/^([^!]+)![A-Z]+:[A-Z]+$/.exec(item?.range||'');
  if(!match||!allowed.has(match[1])||!Array.isArray(item.values)||item.values.length<1||item.values.length>100||item.values.some(x=>!Array.isArray(x)||x.length<1||x.length>100))throw Error('APPEND_INTENT_UNSUPPORTED');
  const width=widthOf(item.range);
  if(!width||item.values.some(row=>row.length>width))throw Error('APPEND_INTENT_WIDTH_INVALID');
  if(item.values.some(row=>row.some(v=>!scalar(v))))throw Error('APPEND_INTENT_CELL_INVALID');
  for(const row of item.values)result.push({range:item.range,sheet:match[1],row});
 }
 if(result.length>200)throw Error('APPEND_INTENTS_TOO_MANY');
 // A single sheet scan cannot safely verify intents using different column widths.
 const sheetRanges=new Map();
 for(const item of result){
  const previous=sheetRanges.get(item.sheet);
  if(previous&&previous!==item.range)throw Error('APPEND_INTENT_MIXED_RANGES');
  sheetRanges.set(item.sheet,item.range);
 }
 const signatures=new Set(),notificationHashes=new Set();
 for(const item of result){
  const sig=item.sheet+'|'+JSON.stringify(norm(item.row));
  if(signatures.has(sig))throw Error('APPEND_DUPLICATE_INTENT');signatures.add(sig);
  if(item.sheet==='Notification Queue'){
   const hash=str(item.row[10]).trim();
   if(!hash)throw Error('APPEND_NOTIFICATION_HASH_REQUIRED');
   if(notificationHashes.has(hash))throw Error('APPEND_NOTIFICATION_DUPLICATE_HASH_INTENT');
   notificationHashes.add(hash);
  }
 }
 return result;
}
export function createPlanningSheetsAppendProjector({spreadsheetId,getToken,fetchImpl=fetch,verifyFence,onWrite}={}){
 if(!spreadsheetId||typeof getToken!=='function'||typeof verifyFence!=='function')throw Error('APPEND_PROJECTOR_CONFIG_INVALID');
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheetId);
 async function request(url,method='GET',body){
  const token=await getToken();if(!token)throw Error('APPEND_PROJECTOR_TOKEN_REQUIRED');
  const r=await fetchImpl(url,{method,headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){
    const error=Error('APPEND_PROJECTOR_HTTP_'+r.status);
    if(method==='POST'&&[400,401,403,404,429].includes(r.status))error.appendWriteRejected=true;
    throw error;
   }
  return r.json();
 }
 async function inspect(intents){
  const items=validate(intents);
  if(!items.length)return {state:'MATCH',missing:[],count:0};
  const sheets=[...new Set(items.map(x=>x.sheet))];
  async function readBounds(){
   const data=await request(base+'?fields='+encodeURIComponent('sheets(properties(sheetId,title,gridProperties(rowCount)))'));
   if(!Array.isArray(data?.sheets))throw Error('APPEND_PROJECTION_SOURCE_MALFORMED');
   return new Map(sheets.map(sheet=>{
    const matches=data.sheets.filter(x=>x.properties?.title===sheet),props=matches[0]?.properties;
    if(matches.length!==1||!Number.isSafeInteger(props?.sheetId)||
       !Number.isSafeInteger(props?.gridProperties?.rowCount)||props.gridProperties.rowCount<1)
     throw Error('APPEND_PROJECTION_SOURCE_MALFORMED');
    return [sheet,{sheetId:props.sheetId,rowCount:props.gridProperties.rowCount}];
   }));
  }
  const bounds=await readBounds(),sources=new Map(sheets.map(sheet=>[sheet,[]]));
  const normalizeRange=range=>typeof range==='string'?range.replace(/^'([^']+)'!/,'$1!'):'';
  // Empty/short pages are not an end marker: later allocated rows may contain a duplicate.
  for(let start=1;start<=Math.max(...[...bounds.values()].map(x=>x.rowCount));start+=5000){
   const pages=sheets.filter(sheet=>start<=bounds.get(sheet).rowCount).map(sheet=>{
    const end=Math.min(start+4999,bounds.get(sheet).rowCount);
    const width=items.find(x=>x.sheet===sheet).range.split(':')[1];
    return {sheet,end,range:sheet+'!A'+start+':'+width+end};
   });
   const url=new URL(base+'/values:batchGet');
   url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
   for(const page of pages)url.searchParams.append('ranges',page.range);
   const results=(await request(url.toString()))?.valueRanges;
   if(!Array.isArray(results)||results.length!==pages.length)throw Error('APPEND_PROJECTION_SOURCE_MALFORMED');
   for(const [index,page] of pages.entries()){
    const data=results[index],rows=data?.values===undefined?[]:data.values;
    if(normalizeRange(data?.range)!==page.range)throw Error('APPEND_PROJECTION_SOURCE_TRUNCATED');
    if(data.majorDimension!==undefined&&data.majorDimension!=='ROWS'||
       !Array.isArray(rows)||rows.length>page.end-start+1||
       rows.some(row=>!Array.isArray(row)))throw Error('APPEND_PROJECTION_SOURCE_MALFORMED');
    if(start===1&&!rows.length)throw Error('APPEND_PROJECTION_SOURCE_MALFORMED');
    // A legacy values.append can leave an orphaned row starting in AG/BY.
    if(page.sheet==='Audit planning'&&(start===1?rows.slice(1):rows)
       .some(row=>str(row[0])===''&&row.some(v=>str(v)!=='')))
     throw Error('APPEND_PROJECTION_SHIFTED_ROW_PRESENT');
    sources.get(page.sheet).push(...rows);
   }
  }
  const after=await readBounds();
  for(const sheet of sheets){
   if(after.get(sheet).sheetId!==bounds.get(sheet).sheetId||
      after.get(sheet).rowCount!==bounds.get(sheet).rowCount)
    throw Error('APPEND_PROJECTION_SOURCE_CHANGED');
  }
  const missing=[];
  for(const item of items){
   // Notification delivery timestamps may change while the logical event stays
   // identical. A matching PayloadHash in column K must never be appended twice.
   if(item.sheet==='Notification Queue'){
    const hash=str(item.row[10]);
    if(hash){
     const existing=sources.get(item.sheet).slice(1).filter(row=>str(row[10])===hash);
     if(existing.length>1)throw Error('APPEND_NOTIFICATION_LOGICAL_DUPLICATE_PRESENT');
     if(existing.length===1&&!same(existing[0],item.row)){
      // Delivery updates Status/Attempts/LastError/TimestampSent; immutable
      // event identity and payload must remain byte-for-byte consistent.
      const immutable=[0,2,3,4,5,6,7,10];
      if(immutable.some(i=>str(existing[0][i])!==str(item.row[i])))
       throw Error('APPEND_NOTIFICATION_HASH_CONFLICT');
      // NotificationSender clears column M (Reserved) after delivery.
      // A missing reservation is safe only for a terminal delivered row;
      // nonempty, different payloads remain a hard conflict.
      const storedReserved=str(existing[0][12]),expectedReserved=str(item.row[12]);
      const delivered=['SENT','SENT_DEV_REDIRECT','SENT_SIMULATED','SENT_SUPPRESSED'];
      const held=['RESERVED','DELIVERY_UNCONFIRMED','RECEIPT_REPAIR_REQUIRED'];
      if(storedReserved!==expectedReserved&&
         !(storedReserved===''&&expectedReserved!==''&&delivered.includes(str(existing[0][1])))&&
         !((held.includes(str(existing[0][1]))||delivered.includes(str(existing[0][1])))&&sameReservedPayload(storedReserved,expectedReserved)))
       throw Error('APPEND_NOTIFICATION_HASH_CONFLICT');
      continue;
     }
    }
   }
   const matches=sources.get(item.sheet).slice(1).filter(row=>same(row,item.row));
   if(matches.length>1)throw Error('APPEND_PROJECTION_DUPLICATE_ALREADY_PRESENT');
   if(!matches.length)missing.push(item);
  }
  return {state:missing.length?'MISSING':'MATCH',missing,count:items.length};
 }
 async function prepare({operationId,gateToken,intents,metadataOnly=false}){
  if(!operationId||!gateToken)throw Error('APPEND_PROJECTION_FENCE_REQUIRED');
  await verifyFence({operationId,gateToken});
  if(metadataOnly){
   validate(intents);
   return {metadata:await request(base+'?fields=sheets(properties(sheetId,title))')};
  }
  const before=await inspect(intents);
  const metadata=before.state==='MATCH'?null:await request(base+'?fields=sheets(properties(sheetId,title))');
  return {before,metadata};
 }
 async function apply({operationId,gateToken,intents,prepared}){
  const timing={};
  if(!operationId||!gateToken)throw Error('APPEND_PROJECTION_FENCE_REQUIRED');
  await verifyFence({operationId,gateToken});
  const before=prepared?.before??await inspect(intents);
  if(!prepared&&before.state==='MATCH'){await verifyFence({operationId,gateToken});return {operationId,confirmed:true,replayed:true,verification:before};}
  await verifyFence({operationId,gateToken});
  // Metadata is independent of the final identity scan.
  const [metadata,fresh]=await Promise.all([
   prepared?.metadata??(before.state==='MATCH'?null:request(base+'?fields=sheets(properties(sheetId,title))')),
   inspect(intents)
  ]);
  if(fresh.state!=='MATCH'){
   const tabs=metadata??await request(base+'?fields=sheets(properties(sheetId,title))');
   const groups=new Map();
   for(const missing of fresh.missing){
    const target=(tabs.sheets||[]).find(s=>s.properties?.title===missing.sheet);
    if(!Number.isInteger(target?.properties?.sheetId))throw Error('APPEND_TARGET_SHEET_NOT_FOUND');
    const values=missing.row.map(v=>({userEnteredValue:v===null?{}:typeof v==='string'?{stringValue:v}:typeof v==='boolean'?{boolValue:v}:{numberValue:v}}));
    if(!groups.has(target.properties.sheetId))groups.set(target.properties.sheetId,[]);
    groups.get(target.properties.sheetId).push({values});
   }
   const requests=[...groups].map(([sheetId,rows])=>({appendCells:{sheetId,rows,fields:'userEnteredValue'}}));
   await verifyFence({operationId,gateToken});
   const writeStarted=Date.now();
   onWrite?.();
   try{await request(base+':batchUpdate','POST',{requests});}
   finally{timing.appendWriteMs=Date.now()-writeStarted;}
   await verifyFence({operationId,gateToken});
  }
  const verifyStarted=Date.now();
  const after=await inspect(intents);
  timing.appendReadbackMs=Date.now()-verifyStarted;
  if(after.state!=='MATCH')throw Error('APPEND_PROJECTION_UNVERIFIED');
  await verifyFence({operationId,gateToken});
  return {operationId,confirmed:true,replayed:false,verification:after,timing};
 }
 return Object.freeze({inspect,prepare,apply});
}
