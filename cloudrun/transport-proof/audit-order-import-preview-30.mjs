import {createHash} from 'node:crypto';
import {planSheetAuditImport20} from './sheet-import-audits-20.mjs';

export const AUDIT_ORDER_CSV_HEADERS = [
 'External_Order_ID','Company_UID','Scope_Codes','Planning_From','Planning_Through','Location_Code'
];
export const AUDIT_ORDER_PREVIEW_ROW_LIMIT = 20;
export const AUDIT_ORDER_PREVIEW_BYTE_LIMIT = 65536;

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clean = value => String(value ?? '').trim();

function readCsv(text, delimiter){
 const records = [];
 let fields = [], value = '', quoted = false, closedQuote = false;
 const appendField = () => {fields.push(value); value = ''; closedQuote = false;};
 const appendRecord = () => {
  appendField();
  records.push(fields);
  if(records.length>AUDIT_ORDER_PREVIEW_ROW_LIMIT+1)throw Error('IMPORT_AUDIT_BATCH_REQUIRES_1_TO_20_ROWS');
  fields = [];
 };
 for(let i=0;i<text.length;i++){
  const char=text[i];
  if(quoted){
   if(char==='"'&&text[i+1]==='"'){value+='"';i++;}
   else if(char==='"'){quoted=false;closedQuote=true;}
   else value+=char;
  }else if(char===delimiter)appendField();
  else if(char==='\r'||char==='\n'){
   appendRecord();
   if(char==='\r'&&text[i+1]==='\n')i++;
  }else if(closedQuote)throw Error('IMPORT_CSV_MALFORMED');
  else if(char==='"'){
   if(value)throw Error('IMPORT_CSV_MALFORMED');
   quoted=true;
  }else value+=char;
 }
 if(quoted)throw Error('IMPORT_CSV_MALFORMED');
 if(fields.length||value||closedQuote)appendRecord();
 return records;
}

function isDay(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date = new Date(value+'T00:00:00Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

export function prepareAuditOrderCsv30({csv,clientCode,delimiter=','}={}){
 const client=clean(clientCode);
 if(typeof clientCode!=='string'||!client||client.length>120||![';',','].includes(delimiter))
  throw Error('IMPORT_CONTEXT_INVALID');
 if(typeof csv!=='string'||!csv.trim()||Buffer.byteLength(csv)>AUDIT_ORDER_PREVIEW_BYTE_LIMIT||csv.includes('\0'))
  throw Error('IMPORT_CSV_INVALID');
 const [header,...records]=readCsv(csv.replace(/^\uFEFF/,''),delimiter);
 const headers=header.map(clean);
 const required=AUDIT_ORDER_CSV_HEADERS.slice(0,-1);
 if(new Set(headers).size!==headers.length||required.some(name=>!headers.includes(name))||
    headers.some(name=>!AUDIT_ORDER_CSV_HEADERS.includes(name)))throw Error('IMPORT_CSV_HEADER_INVALID');
 if(!records.length)throw Error('IMPORT_AUDIT_BATCH_REQUIRES_1_TO_20_ROWS');
 const issues=[], rows=[];
 for(const [index,cells] of records.entries()){
  const row=index+2;
  if(cells.length!==headers.length){issues.push({row,code:'IMPORT_CSV_COLUMN_COUNT_INVALID'});continue;}
  const values=Object.fromEntries(headers.map((name,i)=>[name,clean(cells[i])]));
  const {External_Order_ID,Company_UID,Planning_From,Planning_Through,Location_Code}=values;
  const scopeCodes=values.Scope_Codes.split('|').map(code=>clean(code).toUpperCase());
  if(!External_Order_ID||External_Order_ID.length>120||!Company_UID||scopeCodes.some(code=>!code)||
     new Set(scopeCodes).size!==scopeCodes.length){
   issues.push({row,code:'IMPORT_ORDER_IDENTITY_REQUIRED'});continue;
  }
  if(!isDay(Planning_From)||!isDay(Planning_Through)||Planning_From>Planning_Through){
   issues.push({row,code:'IMPORT_ORDER_PLANNING_WINDOW_INVALID'});continue;
  }
  rows.push({tab:'Audit orders',row,key:[client,External_Order_ID],data:{
   External_Order_ID,Company_UID,Planning_From,Planning_Through,Scope_Codes:scopeCodes,
   ...(Location_Code?{Location_Code}:{})
  }});
 }
 return {rows,issues,digest:digest(rows)};
}

/** Read-only projection. A model-C match must still be reviewed before Apply. */
export async function previewAuditOrderCsv30({store,planning,actorUid,input}){
 const parsed=prepareAuditOrderCsv30(input);
 const plan=parsed.rows.length?await planSheetAuditImport20({
  store,planning,actorUid,preview:{ready:true,rows:parsed.rows,digest:parsed.digest}
 }):{orders:[],issues:[]};
 const issueByRow=new Map(plan.issues.map(({row,code})=>[row,
  /^[A-Z][A-Z0-9_]+$/.test(code)?code:'IMPORT_ORDER_VALIDATION_FAILED'
 ]));
 const rows=parsed.rows.map(item=>({
  row:item.row,externalOrderId:item.key[1],companyUid:item.data.Company_UID,
  scopeCodes:item.data.Scope_Codes,from:item.data.Planning_From,through:item.data.Planning_Through
 }));
 const orderByRow=new Map(plan.orders.map(order=>[order.row,order]));
 const reviewed=await Promise.all(rows.map(async row=>{
  const code=issueByRow.get(row.row);
  if(code)return {...row,disposition:'BLOCK',code};
  const order=orderByRow.get(row.row);
  if(!order)return {...row,disposition:'BLOCK',code:'IMPORT_ORDER_PLAN_MISSING'};
  const audit=await planning.readAudit(order.auditId);
  if(!audit)return {...row,disposition:'REVIEW',code:'IMPORT_OBLIGATION_MATCH_PENDING'};
  const previous=audit.snapshot?.importOrder;
  const exact=previous?.clientCode===order.snapshot.importOrder.clientCode
   &&previous?.externalOrderId===order.snapshot.importOrder.externalOrderId
   &&previous?.requestDigest===order.snapshot.importOrder.requestDigest;
  return {...row,auditId:order.auditId,disposition:exact?'SKIP':'REVIEW',
   code:exact?'IMPORT_ORDER_ALREADY_PRESENT':'IMPORT_ORDER_EXISTING_CONFLICT'};
 }));
 reviewed.push(...parsed.issues.map(issue=>({...issue,disposition:'BLOCK'})));
 return {ok:true,readOnly:true,rows:reviewed.sort((a,b)=>a.row-b.row)};
}
