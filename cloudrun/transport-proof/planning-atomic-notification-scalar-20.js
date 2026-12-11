/** Atomic cutover adapter for existing single-cell notification administration.
 * Does not change the GAS business validator or Sheets ownership.
 * The global planning fence stays UNCERTAIN after any ambiguous write.
 */
import {createHash,randomUUID} from 'node:crypto';
const str=x=>String(x??'').trim();
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const contract=Object.freeze({
 rule:{tab:'Notification_Rules',keyColumn:'RULE_KEY',valueColumn:'VALUE',operation:'updateRule'},
 devMode:{tab:'System_Config',keyColumn:'KEY',valueColumn:'DEV',operation:'updateDevMode'}
});
const normalize=x=>str(x).toUpperCase().replace(/[^A-Z0-9]/g,'');
const planningThresholds=['PENDING_PLANNING_UPCOMING_DAYS','PENDING_PLANNING_URGENT_DAYS','PENDING_PLANNING_CRITICAL_DAYS'];
const modes=['OFF','DRY_RUN','TEST_TO_SELF'];
const numeric=(value,min,max)=>/^\d{1,3}$/.test(value)&&Number(value)>=min&&Number(value)<=max;
const ruleValidators=new Map([
 ...['COMING_UP_DAYS',...planningThresholds].map(key=>[key,value=>numeric(value,1,365)]),
 ...['WEEKLY_MANAGER_SEND_HOUR','WEEKLY_AUDITOR_SEND_HOUR'].map(key=>[key,value=>value.length<=2&&numeric(value,0,23)]),
 ...['WEEKLY_MANAGER_SEND_DAY','WEEKLY_AUDITOR_SEND_DAY'].map(key=>[key,value=>
  ['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'].includes(value)]),
 ...['AUDIT_APPROVED','AUDIT_ACCEPTED','AUDIT_COMPLETED','AUDIT_CANCELLED_BY_AUDITOR'].map(event=>
  ['COMMENT_ALLOWED_'+event,value=>['YES','NO'].includes(value)])
]);
const truth=value=>['YES','TRUE','1','ON'].includes(str(value).toUpperCase());
const validBuffer=value=>Number.isInteger(value)&&value>=0&&value<=1440;

async function commitNotificationCell({store,actor,snapshot,table,row,column,value,field,current,action}){
 const {headers,rows,meta}=snapshot;
 const cells=[...row.cells];cells[column]=value;
 try{
  await store.commitChanges([{table,meta,headers,rowCount:rows.length,writer:'CLOUD_RUN_NOTIFICATION_ADMIN',
   puts:[{row:{...row,cells}}]}],{auditEvent:{id:'NOTIFICATION_EDIT_'+randomUUID(),actorUid:actor.auditorId,
    entityUid:row.key,action,at:new Date().toISOString(),changes:[{field,old:current,newValue:value}]}});
 }catch(error){
  if(error.message==='REFERENCE_FIRESTORE_CONFLICT')return {ok:false,error:'CONFIG_CHANGED_RELOAD_REQUIRED'};
  throw error;
 }
 return null;
}

export async function commitFirestoreNotificationEvent20({store,actor,key,field,value,expected}){
 const reject=error=>({ok:false,error});
 if(actor?.role!=='manager'||!str(actor.auditorId))return reject('MANAGER_REQUIRED');
 if(!/^[A-Z][A-Z0-9_]{1,100}$/.test(key))return reject('INVALID_EVENT_KEY');
 const buffer=field==='BUFFER_MINUTES';
 if(buffer){
  if(!validBuffer(value)||!validBuffer(expected)||(/^CB_EXTENSION_(APPLIED|UNDONE)$/.test(key)&&value<10))
   return reject('INVALID_BUFFER_MINUTES');
 }else if(!['ACTIVE','SEND_EMAIL'].includes(field)||typeof value!=='boolean'||typeof expected!=='boolean'){
  return reject('INVALID_MUTATION');
 }
 const table='notification_config',snapshot=await store.readTable(table);
 const row=snapshot.rows.find(item=>item.key===key),column=snapshot.headers.indexOf(field);
 if(!row||column<0)return reject('NOTIFICATION_CONFIG_RECORD_MISSING');
 const current=buffer?Number(row.cells[column]):truth(row.cells[column]);
 if(buffer&&!validBuffer(current))return reject('CURRENT_BUFFER_INVALID');
 if(current!==expected)return reject('CONFIG_CHANGED_RELOAD_REQUIRED');
 const result={ok:true,changed:Number(current!==value),eventKey:key,...(buffer?{bufferMinutes:value}:{})};
 if(!result.changed)return result;
 const error=await commitNotificationCell({store,actor,snapshot,table,row,column,field,current,
  value:buffer?value:value?'YES':'NO',action:'NOTIFICATION_EVENT_EDIT'});
 return error??result;
}

export async function commitFirestoreNotificationScalar20({store,actor,kind,key,value,expected}){
 const reject=error=>({ok:false,error});
 if(actor?.role!=='manager'||!str(actor.auditorId))return reject('MANAGER_REQUIRED');
 if(kind!=='rule'&&kind!=='devMode')return reject('INVALID_MUTATION');
 const isRule=kind==='rule',table=isRule?'notification_rules':'notification_delivery_settings';
 const validator=isRule?ruleValidators.get(key):key==='DEV_NOTIFICATION_MODE'?input=>modes.includes(input):null;
 if(!validator)return reject(isRule?'RULE_NOT_EDITABLE':'INVALID_DEV_MODE');
 const next=str(value).toUpperCase(),prior=str(expected).toUpperCase();
 if(!validator(next)||!validator(prior))return reject(isRule?'RULE_VALUE_INVALID':'INVALID_DEV_MODE');
 const snapshot=await store.readTable(table),{headers,rows}=snapshot;
 const valueColumn=headers.indexOf(isRule?'VALUE':'DEV'),activeColumn=headers.indexOf('ACTIVE');
 const row=rows.find(item=>item.key===key);
 if(!row||valueColumn<0||(isRule&&activeColumn<0))return reject('NOTIFICATION_CONFIG_RECORD_MISSING');
 if(isRule&&str(row.cells[activeColumn]).toUpperCase()!=='YES')return reject('RULE_INACTIVE');
 const current=str(row.cells[valueColumn]).toUpperCase();
 if(current!==prior)return reject(isRule?'RULE_CHANGED_RELOAD_REQUIRED':'CONFIG_CHANGED_RELOAD_REQUIRED');
 const result={ok:true,changed:Number(current!==next),...(isRule?{ruleKey:key}:{mode:next})};
 const values=new Map(rows.map(item=>[item.key,str(item.cells[valueColumn])]));
 if(!isRule&&next==='TEST_TO_SELF'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.get('DEV_TEST_EMAIL')||''))
  return reject('DEV_TEST_EMAIL_REQUIRED');
 if(!result.changed)return result;
 if(isRule&&['COMING_UP_DAYS',...planningThresholds].includes(key)){
  values.set(key,next);
  const [upcoming,urgent,critical]=planningThresholds.map(k=>Number(values.get(k)));
  if(!(upcoming<urgent&&urgent<critical))return reject('THRESHOLD_ORDER_INVALID');
 }
 const error=await commitNotificationCell({store,actor,snapshot,table,row,column:valueColumn,
  field:isRule?'VALUE':'DEV',current,value:next,action:'NOTIFICATION_SCALAR_EDIT'});
 return error??result;
}
function sourceSnapshot(rows,definition,key){
 if(!Array.isArray(rows)||!rows.length||rows.length>=500||!Array.isArray(rows[0]))
  throw Error('ATOMIC_NOTIFICATION_SOURCE_UNBOUNDED');
 const headers=rows[0].map(normalize),keyIndex=headers.indexOf(normalize(definition.keyColumn)),
  valueIndex=headers.indexOf(normalize(definition.valueColumn));
 if(keyIndex<0||valueIndex<0)throw Error('ATOMIC_NOTIFICATION_SCHEMA_MISSING');
 const matches=rows.slice(1).filter(row=>normalize(row[keyIndex])===normalize(key));
 if(matches.length!==1)throw Error('ATOMIC_NOTIFICATION_KEY_NOT_UNIQUE');
 return {value:str(matches[0][valueIndex]),fingerprint:hash(matches[0])};
}
export function createAtomicNotificationScalarService20({gate,readRows,forward}={}){
 if(!gate||!['acquire','release','uncertain'].every(k=>typeof gate[k]==='function')||
  typeof readRows!=='function'||typeof forward!=='function')
  throw Error('ATOMIC_NOTIFICATION_SCALAR_DEPENDENCIES_INVALID');
 async function commit({actor,kind,key,value,expected}={}){
  const definition=contract[kind];
  if(actor?.role!=='manager'||!str(actor.auditorId)||!definition||!str(key)||
   typeof value!=='string'||typeof expected!=='string')throw Error('ATOMIC_NOTIFICATION_SCALAR_INPUT_INVALID');
  let lock=null,attempted=false,verified=false;
  const operationId=hash({actorId:actor.auditorId,kind,key,value,expected});
  try{
   lock=await gate.acquire({operationId,actorId:str(actor.auditorId),kind:'ATOMIC_NOTIFICATION_SCALAR'});
   const before=sourceSnapshot(await readRows(definition.tab),definition,key);
   if(before.value!==expected)throw Error('ATOMIC_NOTIFICATION_SCALAR_STALE_EXPECTED');
   attempted=true;
   const data=await forward({actor,kind,key,value,expected,operation:definition.operation});
   const after=sourceSnapshot(await readRows(definition.tab),definition,key);
   if(data?.ok===true){
    if(after.value!==value)throw Error('ATOMIC_NOTIFICATION_SCALAR_READBACK_MISMATCH');
   }else if(after.fingerprint!==before.fingerprint)
    throw Error('ATOMIC_NOTIFICATION_SCALAR_REJECTED_WRITE_UNCERTAIN');
   verified=true;
   await gate.release({token:lock.token,verified:true,proof:'NOTIFICATION_SCALAR_CANONICAL_READBACK'});
   lock=null;
   return data;
  }finally{
   if(lock){
    if(!attempted||verified)await gate.release({token:lock.token,verified:true,proof:attempted?'NOTIFICATION_SCALAR_CANONICAL_READBACK':'NOTIFICATION_SCALAR_NO_WRITE'});
    else await gate.uncertain({token:lock.token,reason:'NOTIFICATION_SCALAR_WRITE_UNCONFIRMED'});
   }
  }
 }
 return Object.freeze({commit});
}
