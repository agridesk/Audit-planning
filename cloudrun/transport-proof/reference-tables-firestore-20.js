/** DEV Firestore authority for reference tables (Auditors, Companies, Config_Scopes).
 * One document per entity, keyed by Auditor_UID / Company_UID / SlotKey, plus one
 * meta document per table holding the header row and a revision. Readers validate
 * the cache on the meta revision, so a warm read is a single document GET.
 * Every future writer MUST change rows and bump the meta revision in one commit.
 * A meta document flagged stale is never served; readers fall back to Sheets.
 */
import {createHash} from 'node:crypto';

export const REFERENCE_TABLES_20=Object.freeze({
 scope_add_on_policy:Object.freeze({maxRows:1000,keyHeaders:['Rule_ID'],gateway:false}),
 scope_critical_period_policy:Object.freeze({maxRows:1000,keyHeaders:['Rule_ID'],gateway:false}),
 company_critical_periods:Object.freeze({maxRows:10000,keyHeaders:['Period_ID'],gateway:false}),
 company_critical_months:Object.freeze({maxRows:10000,keyHeaders:['Period_ID'],gateway:false}),
 company_certificate_evidence:Object.freeze({maxRows:10000,keyHeaders:['Evidence_ID'],gateway:false}),
 realized_audit_history_coverage:Object.freeze({maxRows:10000,keyHeaders:['Coverage_ID'],gateway:false}),
 realized_audit_source_dates:Object.freeze({maxRows:10000,keyHeaders:['Audit_ID'],gateway:false}),
 audit_rejection_reasons:Object.freeze({maxRows:100,keyHeaders:['Reason_Code'],gateway:false}),
 notification_config:Object.freeze({sheet:'Notification_Config',range:'Notification_Config!A1:AZ500',maxRows:500,keyHeaders:['EVENT_KEY'],gateway:false}),
 notification_rules:Object.freeze({sheet:'Notification_Rules',range:'Notification_Rules!A1:AZ500',maxRows:500,keyHeaders:['RULE_KEY'],gateway:false}),
 notification_templates:Object.freeze({sheet:'Notification_Templates',range:'Notification_Templates!A1:AZ200',maxRows:200,keyHeaders:['TEMPLATE_KEY'],gateway:false}),
 notification_delivery_settings:Object.freeze({sheet:'System_Config',range:'System_Config!A1:B500',maxRows:500,keyHeaders:['KEY'],gateway:false,
  allowedKeys:Object.freeze(['DEV_NOTIFICATION_MODE','DEV_TEST_EMAIL','SEND_NOTIFICATIONS','DEFAULT_FROM_EMAIL',
   'DEFAULT_FROM_NAME','DEFAULT_REPLY_TO','TEST_MODE','TEST_RECIPIENT'])}),
 certification_bodies:Object.freeze({sheet:'Certification_Bodies',range:'Certification_Bodies!A1:H200',maxRows:200,keyHeaders:['Certification_Body_ID']}),
 scope_versions:Object.freeze({sheet:'ScopeVersions',range:'ScopeVersions!A1:I1000',maxRows:1000,keyHeaders:['ScopeVersionKey']}),
 company_scope_hours:Object.freeze({sheet:'Company_Scope_Hours',range:'Company_Scope_Hours!A1:M2004',maxRows:2004,keyHeaders:['OverrideId']}),
 company_scopes:Object.freeze({sheet:'Company_Scopes',range:'Company_Scopes!A1:M1005',maxRows:1005,keyHeaders:['Company_Scope_ID']}),
 scope_dependencies:Object.freeze({sheet:'Config_Scope_Dependencies',range:'Config_Scope_Dependencies!A1:G1000',maxRows:1000,keyHeaders:['Dependency_ID']}),
 auditor_identity_versions:Object.freeze({sheet:'Auditor_Identity_Versions',range:'Auditor_Identity_Versions!A1:P2000',maxRows:2000,keyHeaders:['Version_ID']}),
 auditors:Object.freeze({sheet:'Auditors',range:'Auditors!A1:AZ500',maxRows:500,keyHeaders:['Auditor UID','AuditorUID','Auditor_UID','UID','Auditor ID','AuditorID']}),
 companies:Object.freeze({sheet:'Companies',range:'Companies!A1:AZ1024',maxRows:1024,keyHeaders:['Company_UID','Company UID','CompanyUid','UID']}),
 config_scopes:Object.freeze({sheet:'Config_Scopes',range:'Config_Scopes!A1:AZ128',maxRows:128,keyHeaders:['SlotKey','Slot key','Slot']})
});
const META='ams_reference_20_dev_meta';
const prodNotificationTables=new Set(['notification_config','notification_rules','notification_templates','certification_bodies']);
const rowsCollection=table=>'ams_reference_20_dev_'+table;
const norm=x=>String(x??'').trim().toLowerCase().replace(/[\s_-]+/g,'');
const cellString=x=>x===undefined||x===null?'':String(x);
// Sheets UNFORMATTED_VALUE cells keep their type (number/boolean/string); empty becomes ''.
const cellValue=x=>typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x))?x:cellString(x);
const validKey=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!/[\\/]/.test(x)&&x!=='.'&&x!=='..'&&!/^__.*__$/.test(x);
const hex=x=>createHash('sha256').update(x).digest('hex');
const tableDef=table=>{const def=REFERENCE_TABLES_20[table];if(!def)throw Error('REFERENCE_TABLE_UNKNOWN');return def;};
const blank=row=>!Array.isArray(row)||row.every(v=>cellString(v).trim()==='');
const trimRow=row=>{const out=row.map(cellValue);while(out.length&&out[out.length-1]==='')out.pop();return out;};

function encode(v){
 if(v===null)return {nullValue:null};
 if(typeof v==='string')return {stringValue:v};
 if(typeof v==='boolean')return {booleanValue:v};
 if(typeof v==='number'&&Number.isSafeInteger(v))return {integerValue:String(v)};
 if(typeof v==='number'&&Number.isFinite(v))return {doubleValue:v};
 if(Array.isArray(v))return {arrayValue:{values:v.map(encode)}};
 if(v&&typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}};
 throw Error('REFERENCE_FIRESTORE_INVALID_VALUE');
}
function decode(v){
 if('nullValue'in v)return null;
 if('stringValue'in v)return v.stringValue;
 if('integerValue'in v)return Number(v.integerValue);
 if('doubleValue'in v)return Number(v.doubleValue);
 if('booleanValue'in v)return v.booleanValue;
 if('arrayValue'in v)return (v.arrayValue.values||[]).map(decode);
 if('mapValue'in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));
 throw Error('REFERENCE_FIRESTORE_DECODE_INVALID');
}
const payloadOf=raw=>{if(!raw?.fields?.payload)throw Error('REFERENCE_FIRESTORE_CORRUPT');return decode(raw.fields.payload);};
const deepFreeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);for(const v of Object.values(x))deepFreeze(v);}return x;};

/** Shared row rules for the planner and the write gateway. */
export const referenceKeyValid20=validKey;
export const referenceTrimRow20=trimRow;
export const referenceRowBlank20=blank;
export function referenceKeyIndex20(table,headers){const wanted=tableDef(table).keyHeaders.map(norm);return wanted.map(w=>(headers||[]).findIndex(h=>norm(h)===w)).find(i=>i>=0)??-1;}

/** Pure: turn the Sheets values of one tab into keyed row documents (no I/O). */
export function planReferenceTable20(table,values){
 const def=tableDef(table);
 if(!Array.isArray(values)||!values.length||blank(values[0]))throw Error('REFERENCE_SOURCE_HEADER_MISSING');
 if(values.length>=def.maxRows)throw Error('REFERENCE_SOURCE_TRUNCATED');
 const headers=trimRow(values[0]),keyIndex=referenceKeyIndex20(table,headers);
 if(def.allowedKeys&&(headers.length!==2||headers[0]!=='KEY'||headers[1]!=='DEV'))
  throw Error('REFERENCE_DEV_NOTIFICATION_SETTINGS_SCHEMA_INVALID');
 if(keyIndex<0)throw Error('REFERENCE_SOURCE_KEY_COLUMN_MISSING');
 const rows=[],seen=new Set();let blankRows=0,missingKey=0,invalidKey=0,duplicateKey=0;
 values.slice(1).forEach((row,i)=>{
  if(blank(row)){blankRows++;return;}
  const key=cellString(row[keyIndex]).trim();
  if(def.allowedKeys&&!def.allowedKeys.includes(key))return;
  if(def.allowedKeys&&trimRow(row).length>2)throw Error('REFERENCE_DEV_NOTIFICATION_SETTINGS_SCHEMA_INVALID');
  if(!key){missingKey++;return;}
  if(!validKey(key)){invalidKey++;return;}
  if(seen.has(key)){duplicateKey++;return;}
  seen.add(key);rows.push({key,rowIndex:i+1,cells:trimRow(row)});
 });
 const blocked=missingKey+invalidKey+duplicateKey;
 const manifest=hex(JSON.stringify({table,headers,rows}));
 return {table,headers,rows,manifest,counts:{rows:rows.length,blankRows,missingKey,invalidKey,duplicateKey,blocked}};
}

/** Pure: rebuild a Sheets-shaped matrix ([headers,...rows]) bounded like a range read. */
export function referenceMatrix20({headers,rows},{maxCols=Infinity,maxRows=Infinity}={}){
 const cut=row=>trimRow(row.slice(0,maxCols));
 return [cut(headers),...[...rows].sort((a,b)=>a.rowIndex-b.rowIndex).map(r=>cut(r.cells))].slice(0,maxRows);
}

/** Pure: exact parity between Sheets values and the Firestore-backed matrix (blank rows ignored). */
export function compareReferenceMatrix20(sheetValues,firestoreMatrix){
 const strip=values=>(values||[]).filter((row,i)=>i===0||!blank(row)).map(trimRow);
 const a=strip(sheetValues),b=strip(firestoreMatrix);
 let differing=0;const n=Math.max(a.length,b.length);
 for(let i=0;i<n;i++)if(JSON.stringify(a[i]??null)!==JSON.stringify(b[i]??null))differing++;
 return {sheetRows:a.length,firestoreRows:b.length,differing,equal:differing===0};
}

export function createReferenceTablesFirestoreStore20({projectId,getToken,fetchImpl=fetch,databaseId='(default)',productionReadOnly=false,productionNotificationAdmin=false,productionCompanyImport=false,productionCompanyManagement=false,productionScopeAppearance=false,productionScopeManagement=false,productionStaffProfile=false}={}){
 const modes=[productionReadOnly,productionNotificationAdmin,productionCompanyImport,productionCompanyManagement,productionScopeAppearance,productionScopeManagement,productionStaffProfile];
 const production=modes.some(Boolean);
 if(modes.filter(Boolean).length>1)throw Error('REFERENCE_PROD_FIRESTORE_MODE_CONFLICT');
 if(!/^[a-z][a-z0-9-]{4,62}$/.test(projectId||'')||typeof getToken!=='function')throw Error('REFERENCE_FIRESTORE_CONFIG_INVALID');
 if(production&&(projectId!=='audit-management-system-2-prod'||!['(default)','ams-release-check'].includes(databaseId)||productionNotificationAdmin&&databaseId!=='(default)'))throw Error('REFERENCE_PROD_FIRESTORE_BINDING_INVALID');
 const metaCollection=production?'ams_reference_20_prod_meta':META;
 const tableCollection=production?table=>'ams_reference_20_prod_'+table:rowsCollection;
 const root='projects/'+projectId+'/databases/'+databaseId+'/documents';
 const base='https://firestore.googleapis.com/v1/'+root.split('/').map(encodeURIComponent).join('/');
 const metaUrl=table=>{tableDef(table);return base+'/'+metaCollection+'/'+encodeURIComponent(table);};
 const writeName=(collection,id)=>root+'/'+collection+'/'+id;
 async function request(url,method='GET',body){
  const token=await getToken();if(!token)throw Error('REFERENCE_FIRESTORE_TOKEN_REQUIRED');
  return fetchImpl(url,{method,headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 }
 async function readMeta(table){
  const r=await request(metaUrl(table));
  if(r.status===404)return null;
  if(!r.ok)throw Error('REFERENCE_FIRESTORE_READ_'+r.status);
  const raw=await r.json();return {...payloadOf(raw),updateTime:raw.updateTime};
 }
 async function listRows(table,limit){
  tableDef(table);const out=[];let pageToken='';
  do{
   const r=await request(base+'/'+tableCollection(table)+'?pageSize=300'+(pageToken?'&pageToken='+encodeURIComponent(pageToken):''));
   if(!r.ok)throw Error('REFERENCE_FIRESTORE_LIST_'+r.status);
   const json=await r.json();
   for(const raw of json.documents||[]){const p=payloadOf(raw),id=raw.name.slice(raw.name.lastIndexOf('/')+1);if(p.key!==id)throw Error('REFERENCE_FIRESTORE_KEY_MISMATCH');out.push(p);}
   if(out.length>limit)throw Error('REFERENCE_FIRESTORE_SCAN_TRUNCATED');
   pageToken=json.nextPageToken||'';
  }while(pageToken);
  return out;
 }
 async function readTable(table){
  const meta=await readMeta(table);if(!meta)return null;
  const rows=await listRows(table,tableDef(table).maxRows);
  if(rows.length!==meta.rowCount)throw Error('REFERENCE_FIRESTORE_ROWCOUNT_MISMATCH');
  return {meta,headers:meta.headers,rows};
 }
 async function commit(writes){
  const r=await request(base+':commit','POST',{writes});
  if(!r.ok)throw Error('REFERENCE_FIRESTORE_COMMIT_'+r.status);
 }
 /** Create-only backfill of a validated plan. Existing identical rows are skipped (resume);
  * any differing existing row or an existing meta document aborts without writes. */
 async function backfillTable(plan,{expectedManifest,source='SHEETS_BACKFILL'}={}){
  if(!plan||plan.counts.blocked)throw Error('REFERENCE_BACKFILL_BLOCKED');
  if(plan.manifest!==expectedManifest)throw Error('REFERENCE_BACKFILL_MANIFEST_MISMATCH');
  if(await readMeta(plan.table))throw Error('REFERENCE_BACKFILL_ALREADY_MIGRATED');
  const existing=new Map((await listRows(plan.table,tableDef(plan.table).maxRows)).map(r=>[r.key,r]));
  const pending=[];
  for(const row of plan.rows){
   const have=existing.get(row.key);
   if(have){if(JSON.stringify(have)!==JSON.stringify(row))throw Error('REFERENCE_BACKFILL_EXISTING_ROW_DIFFERS');existing.delete(row.key);continue;}
   pending.push(row);
  }
  if(existing.size)throw Error('REFERENCE_BACKFILL_UNEXPECTED_EXISTING_ROWS');
  const collection=rowsCollection(plan.table);
  for(let i=0;i<pending.length;i+=400)
   await commit(pending.slice(i,i+400).map(row=>({update:{name:writeName(collection,row.key),fields:{payload:encode(row)}},currentDocument:{exists:false}})));
  // Meta last: readers ignore the table until every row exists.
  await commit([{update:{name:writeName(META,plan.table),fields:{payload:encode({table:plan.table,headers:plan.headers,rowCount:plan.rows.length,revision:1,manifest:plan.manifest,source})}},currentDocument:{exists:false}}]);
  return {table:plan.table,written:pending.length,skipped:plan.rows.length-pending.length};
 }
 /** Atomic multi-table change: row puts/deletes plus a meta revision bump per table, each guarded
  * by that table's meta updateTime. Precondition failures surface as REFERENCE_FIRESTORE_CONFLICT. */
 async function commitChanges(changes,{auditEvent,readPreconditions=[],qualificationProvision=[],staffEmailGuard=null}={}){
  if(!Array.isArray(changes)||!changes.length)throw Error('REFERENCE_FIRESTORE_CHANGES_REQUIRED');
  if(productionNotificationAdmin&&(changes.length!==1||!auditEvent||readPreconditions.length||qualificationProvision.length||
   changes.some(c=>!prodNotificationTables.has(c.table)||c.writer!=='CLOUD_RUN_NOTIFICATION_ADMIN'||c.meta?.stale||
    c.deletes?.length||c.puts?.length!==1||c.puts[0].create)))throw Error('REFERENCE_PROD_NOTIFICATION_WRITE_FORBIDDEN');
  if(productionCompanyImport&&(changes.length!==1||auditEvent?.action!=='IMPORT_COMPANIES_AND_LOCATIONS'||
   readPreconditions.length||qualificationProvision.length||changes.some(c=>c.table!=='companies'||
    c.writer!=='CLOUD_RUN_COMPANY_IMPORT'||c.meta?.stale||c.deletes?.length||!c.puts?.length||
    c.puts.some(p=>p.create!==false))))throw Error('REFERENCE_PROD_COMPANY_IMPORT_WRITE_FORBIDDEN');
  if(productionCompanyManagement){
   const [change]=changes;
   const [put]=change.puts??[];
   const create=change.writer==='COMPANY_CREATE';
   if(changes.length!==1||change.table!=='companies'||change.meta?.stale||change.deletes?.length||
      change.puts?.length!==1||put.create!==create||readPreconditions.length||qualificationProvision.length||
      auditEvent?.entityUid!==put.row.key||change.rowCount!==change.meta.rowCount+Number(create)||
      (create?auditEvent?.action!=='COMPANY_CREATE':change.writer!=='MANAGER_PROFILE'||auditEvent?.table!=='companies'))
    throw Error('REFERENCE_PROD_COMPANY_MANAGEMENT_WRITE_FORBIDDEN');
  }
  if(productionScopeAppearance){
   const [change]=changes;
   const [put]=change.puts??[];
   if(changes.length!==1||auditEvent?.action!=='SCOPE_COSMETIC_CHANGE'||
      change.table!=='config_scopes'||change.writer!=='CLOUD_RUN_SCOPES'||change.meta?.stale||
      change.deletes?.length||change.puts?.length!==1||put.create||
      change.rowCount!==change.meta.rowCount||qualificationProvision.length||
      readPreconditions.length!==1||readPreconditions[0].table!=='auditors')
    throw Error('REFERENCE_PROD_SCOPE_APPEARANCE_WRITE_FORBIDDEN');
  }
  if(productionScopeManagement){
   const [config,versions]=changes;
   const action=auditEvent?.action;
   const actions=['SCOPE_CREATED_INACTIVE','SCOPE_COSMETIC_CHANGE','SCOPE_POLICY_CHANGE',
    'SCOPE_CB_REASSIGNED_UNUSED','OFFICIAL_SCHEME_VERSION_CHANGED','SCOPE_HOURS_VERSION'];
   const create=action==='SCOPE_CREATED_INACTIVE';
   if(!actions.includes(action)||config?.table!=='config_scopes'||config.puts?.length!==1||
      Boolean(config.puts[0].create)!==create||config.rowCount!==config.meta?.rowCount+Number(create)||
      changes.length!==(action==='SCOPE_HOURS_VERSION'?2:1)||qualificationProvision.length||staffEmailGuard||
      !readPreconditions.some(item=>item.table==='auditors')||
      changes.some(change=>change.writer!=='CLOUD_RUN_SCOPES'||change.meta?.stale||change.deletes?.length))
    throw Error('REFERENCE_PROD_SCOPE_WRITE_FORBIDDEN');
   if(versions&&(versions.table!=='scope_versions'||versions.rowCount!==versions.meta?.rowCount+1||
      ![1,2].includes(versions.puts?.length)||versions.puts.filter(put=>put.create).length!==1))
    throw Error('REFERENCE_PROD_SCOPE_VERSION_WRITE_FORBIDDEN');
  }
  if(productionStaffProfile){
   const [change]=changes;
   const [put]=change.puts??[];
   const permitted=new Set(['Area','Default time zone','Blocked weekdays','Default departure from','Mobile telephone']);
   if(changes.length!==1||change.table!=='auditors'||change.writer!=='MANAGER_PROFILE'||
      change.meta?.stale||change.deletes?.length||change.puts?.length!==1||put.create!==false||
      change.rowCount!==change.meta.rowCount||auditEvent?.table!=='auditors'||
      auditEvent?.entityUid!==put.row.key||!auditEvent?.changes?.length||
      auditEvent.changes.some(diff=>!permitted.has(diff.field))||
      readPreconditions.length||qualificationProvision.length||staffEmailGuard)
    throw Error('REFERENCE_PROD_STAFF_PROFILE_WRITE_FORBIDDEN');
  }
  if(staffEmailGuard){
   const prefix='projects/'+projectId+'/databases/(default)/documents/ams_observers_20/';
   if(production||projectId!=='audit-management-system-dev'||!changes.some(change=>change.table==='auditors')||
      !staffEmailGuard.verify?.startsWith(prefix)||!/^[a-f0-9]{64}$/.test(staffEmailGuard.verify.slice(prefix.length))||
      staffEmailGuard.currentDocument?.exists!==false)throw Error('STAFF_EMAIL_GUARD_INVALID');
  }
  const writes=[],metaAt=[];
  for(const c of changes){
   tableDef(c.table);
   if(!c.meta?.updateTime||!Number.isSafeInteger(c.meta.revision))throw Error('REFERENCE_FIRESTORE_META_PRECONDITION_REQUIRED');
   const collection=tableCollection(c.table);
   for(const p of c.puts||[]){
    if(!validKey(p.row?.key))throw Error('REFERENCE_FIRESTORE_KEY_INVALID');
    writes.push({update:{name:writeName(collection,p.row.key),fields:{payload:encode({key:p.row.key,rowIndex:p.row.rowIndex,cells:p.row.cells})}},currentDocument:{exists:!p.create}});
   }
   for(const key of c.deletes||[])writes.push({delete:writeName(collection,key),currentDocument:{exists:true}});
   const {updateTime,stale,staleReason,...meta}=c.meta;
   metaAt.push(writes.length);
   writes.push({update:{name:writeName(metaCollection,c.table),fields:{payload:encode({...meta,headers:c.headers,rowCount:c.rowCount,revision:meta.revision+1,lastWriter:String(c.writer||'UNKNOWN')})}},currentDocument:{updateTime}});
  }
  for(const {table,meta} of readPreconditions){
   tableDef(table);
   if(!meta?.updateTime||changes.some(change=>change.table===table))
    throw Error('REFERENCE_FIRESTORE_META_PRECONDITION_REQUIRED');
   writes.push({verify:writeName(metaCollection,table),currentDocument:{updateTime:meta.updateTime}});
  }
  if(staffEmailGuard)writes.push(staffEmailGuard);
  if(qualificationProvision.length){
   const prefix='projects/'+projectId+'/databases/(default)/documents/ams_scope20_auditor_qualifications_20_dev/';
   if(qualificationProvision.length!==2||!changes.some(change=>change.table==='auditors')||
      qualificationProvision.some(write=>!write.update?.name?.startsWith(prefix)||!write.currentDocument))
    throw Error('REFERENCE_FIRESTORE_QUALIFICATION_PROVISION_INVALID');
   writes.push(...qualificationProvision);
  }
  if(auditEvent){
   if(!validKey(auditEvent.id)||!validKey(auditEvent.actorUid)||!validKey(auditEvent.entityUid))
    throw Error('REFERENCE_FIRESTORE_AUDIT_EVENT_INVALID');
   writes.push({update:{name:writeName(production?'ams_reference_20_prod_change_log':'ams_reference_20_dev_change_log',auditEvent.id),
    fields:{payload:encode(auditEvent)}},currentDocument:{exists:false}});
  }
  const r=await request(base+':commit','POST',{writes});
  if(!r.ok){
   let status='';try{status=(await r.json())?.error?.status||'';}catch{}
   if(r.status===409||r.status===404||(r.status===400&&/FAILED_PRECONDITION|ABORTED/.test(status)))throw Error('REFERENCE_FIRESTORE_CONFLICT');
   throw Error('REFERENCE_FIRESTORE_COMMIT_'+r.status);
  }
  const results=(await r.json()).writeResults||[];
  return changes.map((c,i)=>{const updateTime=results[metaAt[i]]?.updateTime;if(!updateTime)throw Error('REFERENCE_FIRESTORE_COMMIT_RESULT_INVALID');return {table:c.table,revision:c.meta.revision+1,updateTime};});
 }
 /** Flags a table whose Firestore copy can no longer be proven consistent; readers then refuse it. */
 async function markStale(table,reason){
  const u=metaUrl(table)+'?updateMask.fieldPaths=payload.stale&updateMask.fieldPaths=payload.staleReason&currentDocument.exists=true';
  const r=await request(u,'PATCH',{fields:{payload:{mapValue:{fields:{stale:{booleanValue:true},staleReason:{stringValue:String(reason||'UNKNOWN').slice(0,80)}}}}}});
  if(!r.ok)throw Error('REFERENCE_FIRESTORE_STALE_MARK_'+r.status);
 }
 if(productionNotificationAdmin||productionCompanyImport||productionCompanyManagement||productionScopeAppearance||productionScopeManagement||productionStaffProfile)return Object.freeze({readMeta,readTable,commitChanges});
 return Object.freeze(productionReadOnly?{readMeta,readTable}:{readMeta,readTable,backfillTable,commitChanges,markStale});
}

/** Revision-validated reader: one meta GET per call; rows reload only when the revision changes. */
export function createVersionedReferenceTableReader20(store){
 if(!store||typeof store.readMeta!=='function'||typeof store.readTable!=='function')throw Error('REFERENCE_READER_STORE_INVALID');
 const cache=new Map();
 return async function read(table){
  const meta=await store.readMeta(table);
  if(!meta)throw Error('REFERENCE_TABLE_NOT_MIGRATED');
  if(meta.stale)throw Error('REFERENCE_TABLE_STALE');
  const hit=cache.get(table);
  if(hit&&hit.revision===meta.revision&&hit.updateTime===meta.updateTime)return hit.value;
  const loaded=await store.readTable(table);
  if(!loaded||loaded.meta.revision!==meta.revision||loaded.meta.updateTime!==meta.updateTime)throw Error('REFERENCE_TABLE_CHANGED_DURING_READ');
  const value=deepFreeze({headers:loaded.headers,rows:loaded.rows});
  cache.set(table,{revision:meta.revision,updateTime:meta.updateTime,value});
  return value;
 };
}

/** Grid-shaped reference source: same ranges/widths as managerGridSources20's Sheets read. */
export function createGridReferenceSource20(read){
 if(typeof read!=='function')throw Error('REFERENCE_GRID_SOURCE_INVALID');
 return async()=>{
  const [scopes,companies,auditors]=await Promise.all(['config_scopes','companies','auditors'].map(read));
  return [
   {values:referenceMatrix20(scopes,{maxCols:26,maxRows:128})},
   {values:referenceMatrix20(companies,{maxCols:52,maxRows:1024})},
   {values:referenceMatrix20(auditors,{maxCols:26,maxRows:256})}
  ];
 };
}
