/** Read-only normalization and validation of bounded adapter captures. */
const text=x=>typeof x==='string'?x.trim():'';
const key=x=>text(x).toLowerCase().replace(/[\s_-]+/g,'');
const id=x=>typeof x==='string'&&x===x.trim()&&x.length>0&&x.length<=200&&!/[\\/@]/.test(x)&&x!=='.'&&x!=='..';
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const time=(x,end=false)=>typeof x==='string'&&(/^([01]\d|2[0-3]):[0-5]\d$/.test(x)||(end&&x==='24:00'));
const empty=x=>x===undefined||x===null||x==='';
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const targetKeys=new Set(['auditorId','version','blocks','overrides','baselineExceptions','baselineReleases','recurring','metadata','planningLease','defaultsV1']);
const availabilityFields={
 Auditor_UID:['Auditor_UID'],Date:['Date'],Available:['Available'],
 First_Audit_Start_Time:['First_Audit_Start_Time','First Audit Start Time'],
 First_Audit_End_Time:['First_Audit_End_Time','First Audit End Time'],Audit_ID_1:['Audit_ID_1','Audit ID 1','AuditId1'],
 Second_Audit_Start_Time:['Second_Audit_Start_Time','Second Audit Start Time'],
 Second_Audit_End_Time:['Second_Audit_End_Time','Second Audit End Time'],Audit_ID_2:['Audit_ID_2','Audit ID 2','AuditId2'],
 Status_1:['Status_1','Status 1','Status','Source'],Status_2:['Status_2','Status 2'],
 Auditor_Email:['Auditor_Email','Auditor Email','Email','E-mail'],Last_Updated:['Last_Updated','Last Updated','Timestamp']
};
const rosterFields={
 auditorId:['Auditor UID','AuditorUID','Auditor_UID','UID','Auditor ID','AuditorID'],
 name:['Auditor','Name','Auditor name','Auditor Name'],
 email:['Email','E-mail','E-mail address','Auditor Email','Auditor_Email'],
 active:['Active'],role:['Role','Function'],
 blockedWeekdays:['Blocked weekdays','Default blocked weekdays','Default blocked days','Blocked weekdays (default)']
};
const requiredAvailability=Object.keys(availabilityFields).filter(x=>!['Auditor_Email','Last_Updated'].includes(x));
function columns(rows,aliases,required,source,issue){
 if(!Array.isArray(rows)||!Array.isArray(rows[0])){issue(source,'SOURCE_HEADERS_INVALID');return null;}
 const headers=rows[0],map={};
 if(headers.some(x=>typeof x!=='string')){issue(source,'SOURCE_HEADERS_INVALID');return null;}
 for(const [field,names] of Object.entries(aliases)){
  const keys=new Set(names.map(key)),matches=headers.map((h,i)=>keys.has(key(h))?i:-1).filter(i=>i>=0);
  if(matches.length>1){issue(source,'SOURCE_HEADERS_AMBIGUOUS');return null;}
  map[field]=matches.length?matches[0]:-1;
 }
 if(required.some(k=>map[k]<0)){issue(source,'SOURCE_HEADERS_MISSING');return null;}
 return map;
}
function sheetRows(rows,map,source,issue,unknownColumns=false){
 const result=[],used=new Set(Object.values(map).filter(i=>i>=0));
 for(const row of rows.slice(1)){
  if(!Array.isArray(row)){issue(source,'SOURCE_ROW_INVALID');continue;}
  if(row.every(empty))continue;
  if(unknownColumns&&row.some((v,i)=>!used.has(i)&&!empty(v)))issue(source,'LEGACY_EXTRA_COLUMN_UNRECOGNIZED');
  const item={};
  for(const [field,i] of Object.entries(map)){
   if(i<0){if(['active','role','blockedWeekdays'].includes(field))item[field]=null;continue;}
   const value=row[i]??'';
   if(typeof value!=='string'&&!(field==='Available'&&typeof value==='boolean')){issue(source,'SOURCE_CELL_INVALID');item[field]='';}
   else item[field]=value;
  }
  result.push(item);
 }
 return result;
}
export function normalizeAvailabilityDefaultsCapture20({availability,roster,planning,targets}={}){
 const problems=new Map(),issue=(source,code)=>{
  const k=source+'|'+code,old=problems.get(k);
  if(old)old.count++;else problems.set(k,{source,code,count:1});
 };
 const rcols=columns(roster,rosterFields,['auditorId','name','email'],'roster',issue);
 const acols=columns(availability,availabilityFields,requiredAvailability,'availability',issue);
 const auditors=rcols?sheetRows(roster,rcols,'roster',issue):[];
 const rows=acols?sheetRows(availability,acols,'availability',issue,true):[];
 if(!auditors.length)issue('roster','SOURCE_DATA_EMPTY');
 if(!rows.length)issue('availability','SOURCE_DATA_EMPTY');
 const uids=new Set();
 for(const a of auditors){
  if(!id(a.auditorId)||!text(a.name)||!text(a.email)||uids.has(a.auditorId))issue('roster','ROSTER_UID_OR_RECURRING_INVALID');
  else uids.add(a.auditorId);
  if(a.blockedWeekdays!==null&&a.blockedWeekdays.split(',').some(x=>text(x)&&!['mo','tu','we','th','fr','sa','su'].includes(text(x).slice(0,2).toLowerCase())))issue('roster','ROSTER_UID_OR_RECURRING_INVALID');
 }
 const dates=new Set();
 for(const row of rows){
  if(!id(row.Auditor_UID)||!uids.has(row.Auditor_UID))issue('availability','LEGACY_AUDITOR_UID_UNRESOLVED');
  if(!day(row.Date))issue('availability','LEGACY_DATE_INVALID');
  const dateKey=JSON.stringify([row.Auditor_UID,row.Date]);
  if(dates.has(dateKey))issue('availability','LEGACY_DUPLICATE_AUDITOR_DATE');else dates.add(dateKey);
  const avail=typeof row.Available==='boolean'?(row.Available?'YES':'NO'):text(row.Available).toUpperCase();
  if(!['YES','Y','TRUE','1','AVAILABLE','BESCHIKBAAR','NO','N','FALSE','0','UNAVAILABLE','NOT AVAILABLE','NIET BESCHIKBAAR',''].includes(avail))
   issue('availability','LEGACY_AVAILABLE_INVALID');
  if(row.Status_1==='MANUAL_AUDITOR_BLOCKED_SOFT'&&row.Status_2==='USER_MANUAL')issue('availability','MANUAL_SOFT_MUTATION_UNMAPPED');
  if(text(row.Audit_ID_1)||text(row.Audit_ID_2))issue('availability','AUDIT_DEFAULTS_PROTECTION_UNPROVEN');
  else if(text(row.Status_1)&&!['DEFAULT_WEEKEND_SOFT','DEFAULT_AUDITOR_BLOCKED_SOFT','CALENDAR','MANUAL_AUDITOR_BLOCKED_SOFT'].includes(text(row.Status_1)))
   issue('availability','LEGACY_ROW_SEMANTICS_UNRECOGNIZED');
 }
 const slots=[],auditIds=new Set(),slotIds=new Set();
 if(!Array.isArray(planning))issue('planning','SOURCE_CAPTURE_INCOMPLETE');
 else for(const audit of planning){
  if(!plain(audit)||!id(audit.auditId)||auditIds.has(audit.auditId)||!plain(audit.snapshot)||!Array.isArray(audit.blocks)||!Number.isSafeInteger(audit.revision)||audit.revision<0){
   issue('planning','CANONICAL_AUDIT_INVALID');continue;
  }
  auditIds.add(audit.auditId);
  if(audit.snapshot.auditId!==undefined&&audit.snapshot.auditId!==audit.auditId)issue('planning','CANONICAL_AUDIT_INVALID');
  if(audit.pendingOperationId||audit.snapshot.legacyUnverified)issue('planning','CANONICAL_AUDIT_UNVERIFIED');
  const status=key(audit.snapshot.status),active=['approved','accepted','pendingapproval'].includes(status);
  if(!active&&!['pendingplanning','rejected','completed'].includes(status)){issue('planning','CANONICAL_AUDIT_STATUS_UNKNOWN');continue;}
  if(audit.removed===true||!active){
   if(audit.blocks.length||audit.removed===true&&active)issue('planning','CANONICAL_AUDIT_INVALID');
   continue;
  }
  if(!audit.blocks.length){
   if(status!=='pendingapproval'||audit.auditorId||text(audit.snapshot.assignedTo))issue('planning','CANONICAL_AUDIT_BLOCKS_MISSING');
   continue;
  }
  if(!id(audit.auditorId)||!uids.has(audit.auditorId)){issue('planning','CANONICAL_AUDITOR_UID_UNRESOLVED');continue;}
  for(const block of audit.blocks){
   if(slots.length>=2000){issue('planning','CANONICAL_SLOT_LIMIT_EXCEEDED');break;}
   if(!plain(block)||!day(block.date)||!time(block.start)||!time(block.end,true)||block.start>=block.end){issue('planning','CANONICAL_AUDIT_SLOT_INVALID');continue;}
   const slot={auditorId:audit.auditorId,auditId:audit.auditId,date:block.date,start:block.start,end:block.end,state:status==='pendingapproval'?'PROVISIONAL':'COMMITTED'};
   const signature=JSON.stringify([slot.auditorId,slot.auditId,slot.date,slot.start,slot.end]);
   if(slotIds.has(signature)){issue('planning','CANONICAL_AUDIT_SLOT_DUPLICATE');continue;}
   slotIds.add(signature);slots.push(slot);
  }
 }
 if(slots.length)issue('planning','AUDIT_DEFAULTS_PROTECTION_UNPROVEN');
 const docs=[],targetIds=new Set();
 if(!Array.isArray(targets))issue('targets','SOURCE_CAPTURE_INCOMPLETE');
 else for(const doc of targets){
  if(!plain(doc)||Object.keys(doc).some(k=>!targetKeys.has(k))||!id(doc.auditorId)||!uids.has(doc.auditorId)||targetIds.has(doc.auditorId)||
     !Number.isSafeInteger(doc.version)||doc.version<0||doc.version>=Number.MAX_SAFE_INTEGER-1||
     ['blocks','overrides','baselineExceptions','baselineReleases','recurring'].some(k=>!Array.isArray(doc[k]))||!plain(doc.metadata)||!Array.isArray(doc.metadata.changes)){
   issue('targets','TARGET_DOCUMENT_INVALID');continue;
  }
  targetIds.add(doc.auditorId);docs.push(doc);
  if(Object.keys(doc.metadata).some(k=>!['changes','historyComplete','lastAvailabilityChangeAt','lastAvailabilityChangeBy','confirmation'].includes(k)))issue('targets','TARGET_DOCUMENT_INVALID');
  if(doc.planningLease)issue('targets','TARGET_PLANNING_LEASE_ACTIVE');
  if(doc.defaultsV1!==undefined)issue('targets','TARGET_DEFAULTS_ALREADY_PRESENT');
  if(doc.recurring.length)issue('targets','TARGET_RECURRING_UNCLASSIFIED');
  if(['blocks','overrides','baselineExceptions','baselineReleases'].some(k=>doc[k].length))issue('targets','TARGET_EXISTING_AVAILABILITY_UNCLASSIFIED');
 }
 for(const uid of uids)if(!targetIds.has(uid))issue('targets','TARGET_DOCUMENT_MISSING');
 return {availability:rows,roster:auditors,planning:slots,targets:docs,issues:[...problems.values()]};
}

const sourceNames=['availability','roster','planning','targets'];
const fields=['items','captureId','complete','stale','versionBefore','versionAfter','rowCount'];
const token=x=>typeof x==='string'&&x.length>0&&x.length<=512&&x===x.trim();
/** Existing adapters return no consistent snapshot/version metadata. */
export function unverifiedAvailabilityCapture20(items){
 if(!Array.isArray(items))throw Error('CAPTURE_ITEMS_INVALID');
 return {items,captureId:null,complete:false,stale:null,versionBefore:null,versionAfter:null,rowCount:items.length};
}
export function createAvailabilityWorkbookVersionReader20({spreadsheetId,getToken,fetchImpl=fetch}={}){
 if(typeof spreadsheetId!=='string'||!/^[A-Za-z0-9_-]{1,256}$/.test(spreadsheetId)||
    typeof getToken!=='function'||typeof fetchImpl!=='function')throw Error('SHEET_VERSION_READER_CONFIGURATION_INVALID');
 return async function readWorkbookVersion(){
  const token=await getToken();
  if(typeof token!=='string'||!token)throw Error('SHEET_VERSION_AUTH_UNAVAILABLE');
  const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(spreadsheetId)+'?fields=version&supportsAllDrives=true';
  const response=await fetchImpl(url,{headers:{authorization:'Bearer '+token},cache:'no-store'});
  if(!response.ok)throw Error('SHEET_VERSION_READ_FAILED');
  const body=await response.json();
  if(typeof body?.version!=='string'||!/^\d{1,40}$/.test(body.version))throw Error('SHEET_CAPTURE_VERSION_INVALID');
  return body.version;
 };
}
/** The Drive bracket contains both Sheets reads and the complete Firestore capture. */
export async function captureVersionedAvailabilitySheets20({readVersion,readAvailability,readRoster,readFirestoreSnapshot}={}){
 if([readVersion,readAvailability,readRoster,readFirestoreSnapshot].some(x=>typeof x!=='function'))throw Error('SHEET_CAPTURE_CONFIGURATION_INVALID');
 const version=async()=>{
  const value=await readVersion();
  if(typeof value!=='string'||!/^\d{1,40}$/.test(value))throw Error('SHEET_CAPTURE_VERSION_INVALID');
  return value;
 };
 const before=await version();
 const [availability,roster,firestore]=await Promise.all([readAvailability(),readRoster(),readFirestoreSnapshot()]);
 if(!Array.isArray(availability)||!Array.isArray(roster))throw Error('SHEET_CAPTURE_ITEMS_INVALID');
 const after=await version();
 if(before!==after)throw Error('SHEET_CAPTURE_VERSION_CHANGED');
 const wrap=items=>({...unverifiedAvailabilityCapture20(items),versionBefore:before,versionAfter:after});
 return {availability:wrap(availability),roster:wrap(roster),firestore};
}
export function prepareAvailabilityDefaultsCapture20(input){
 const issues=[],raw={},evidence={};let sharedId=null;
 for(const name of sourceNames){
  const source=input?.[name];
  if(!plain(source)||Object.keys(source).length!==fields.length||fields.some(k=>!Object.hasOwn(source,k))||
     !Array.isArray(source.items))throw Error('SOURCE_CAPTURE_ENVELOPE_INVALID');
  raw[name]=source.items;
  const valid=token(source.captureId)&&source.complete===true&&source.stale===false&&
   token(source.versionBefore)&&source.versionBefore===source.versionAfter&&
   Number.isSafeInteger(source.rowCount)&&source.rowCount===source.items.length;
  if(!valid)issues.push({code:'SOURCE_EVIDENCE_INVALID',source:name});
  if(token(source.captureId)){
   if(sharedId===null)sharedId=source.captureId;
   else if(sharedId!==source.captureId)issues.push({code:'SOURCE_CAPTURE_ID_MISMATCH',source:name});
  }
  evidence[name]={captureId:source.captureId,complete:source.complete,stale:source.stale,
   versionBefore:source.versionBefore,versionAfter:source.versionAfter,rowCount:source.rowCount};
 }
 const normalized=normalizeAvailabilityDefaultsCapture20(raw);
 issues.push(...normalized.issues);
 const sources={};
 for(const name of sourceNames){
  const source=evidence[name],items=normalized[name];
  sources[name]={captureId:token(source.captureId)?source.captureId:null,complete:source.complete===true&&!issues.some(x=>x.source===name),
   stale:typeof source.stale==='boolean'?source.stale:null,versionBefore:token(source.versionBefore)?source.versionBefore:null,
   versionAfter:token(source.versionAfter)?source.versionAfter:null,rowCount:items.length,items};
 }
 return {sources,evidence,sharedId,issues};
}
