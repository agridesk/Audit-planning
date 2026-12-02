/** Source-only DEV defaults contract. Roster metadata and migrated provenance
 * must be provisioned and verified separately before this service can run. */
import {resolveAvailabilityPeriod} from './availability-resolver-20.js';

const text=x=>String(x??'').trim();
const norm=x=>text(x).toLowerCase().replace(/[\s_-]+/g,'');
const iso=d=>new Date(d).toISOString().slice(0,10);
const millis=s=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s+'T00:00:00Z'))||iso(Date.parse(s+'T00:00:00Z'))!==s)throw Error('DEFAULTS_DATE_INVALID');
 return Date.parse(s+'T00:00:00Z');
};
const column=(headers,names)=>names.map(norm).map(n=>headers.findIndex(h=>norm(h)===n)).find(i=>i>=0)??-1;

/** Read the full, revision-validated Auditors table and its defaults config. */
export function createDefaultsRosterSource20(store){
 if(typeof store?.readMeta!=='function'||typeof store?.readTable!=='function')throw Error('DEFAULTS_ROSTER_STORE_INVALID');
 return async function readRoster(){
  const before=await store.readMeta('auditors'),table=await store.readTable('auditors'),after=await store.readMeta('auditors');
  if(!before||!after||before.stale||after.stale||!before.updateTime||before.updateTime!==after.updateTime||
     !Number.isSafeInteger(before.revision)||before.revision<1||before.revision!==after.revision||
     !table?.meta||table.meta.updateTime!==before.updateTime||table.meta.revision!==before.revision||
     !Array.isArray(table.headers)||!Array.isArray(table.rows)||table.rows.length!==before.rowCount||
     JSON.stringify(table.headers)!==JSON.stringify(before.headers))throw Error('DEFAULTS_ROSTER_INCOMPLETE');
  const config=before.defaultsConfig20;
  if(!config||config.complete!==true||!text(config.epoch)||!text(config.timezone)||config.scriptTimezone!==config.timezone)
   throw Error('DEFAULTS_CONFIG_INCOMPLETE');
  try{new Intl.DateTimeFormat('en-CA',{timeZone:config.timezone}).format(new Date());}catch{throw Error('DEFAULTS_TIMEZONE_INVALID');}
  const h=table.headers,uid=column(h,['Auditor UID','AuditorUID','Auditor_UID','UID','Auditor ID','AuditorID']);
  const name=column(h,['Auditor','Name','Auditor name','Auditor Name']);
  const email=column(h,['Email','E-mail','E-mail address','Auditor Email','Auditor_Email']);
  const active=column(h,['Active']),role=column(h,['Role','Function']);
  const blocked=column(h,['Blocked weekdays','Default blocked weekdays','Default blocked days','Blocked weekdays (default)']);
  if(uid<0||name<0||email<0)throw Error('DEFAULTS_ROSTER_SCHEMA_INVALID');
  const auditors=new Map();
  for(const row of table.rows){
   if(!row||!Array.isArray(row.cells))throw Error('DEFAULTS_ROSTER_ROW_INVALID');
   const id=text(row.cells[uid]);
   if(!id||id!==row.key||auditors.has(id))throw Error('DEFAULTS_ROSTER_UID_INVALID');
   const n=text(row.cells[name]),e=text(row.cells[email]);
   if(!n||!e)throw Error('DEFAULTS_ROSTER_IDENTITY_INCOMPLETE');
   const eligible=(active<0||text(row.cells[active]).toUpperCase()==='YES')&&(role<0||text(row.cells[role]).toLowerCase()==='auditor');
   const weekdays=new Set();
   for(const raw of text(blocked<0?'':row.cells[blocked]).split(',')){
    const token=text(raw);if(!token)continue;
    const day=['Mo','Tu','We','Th','Fr','Sa','Su'].find(x=>x.toLowerCase()===token.slice(0,2).toLowerCase());
    if(day)weekdays.add(day);
   }
   auditors.set(id,{eligible,weekdays});
  }
  return {auditors,config,revision:before.revision,updateTime:before.updateTime};
 };
}

function localDate(now,timezone){
 const date=new Date(now);
 if(!Number.isFinite(date.getTime()))throw Error('DEFAULTS_NOW_INVALID');
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const value=k=>parts.find(p=>p.type===k)?.value;
 const result=`${value('year')}-${value('month')}-${value('day')}`;
 millis(result);return result;
}
function horizon(start){
 const d=new Date(millis(start));
 d.setUTCFullYear(d.getUTCFullYear()+1);
 return iso(d.getTime());
}
function covers(item,date){
 const from=item.fromDate??item.date,to=item.toDate??from;
 return millis(from)<=millis(date)&&millis(date)<=millis(to);
}
function protectedDay(doc,date){
 return [...doc.blocks,...doc.overrides,...doc.baselineExceptions].some(item=>covers(item,date));
}

export function createAvailabilityDefaultsService20({env={},projectId,adapter,readRoster,now=()=>new Date()}={}){
 const enabled=env.AMS_DEV_FIRESTORE_AVAILABILITY_DEFAULTS_ENABLED==='true'&&env.K_SERVICE==='ams-fase12-dev'&&projectId==='audit-management-system-dev';
 if(!enabled)return Object.freeze({async reconcile(){throw Error('DEFAULTS_SERVICE_DISABLED');}});
 if(typeof adapter?.read!=='function'||typeof adapter?.compareAndSwapWithRoster!=='function'||typeof readRoster!=='function'||typeof now!=='function')
  throw Error('DEFAULTS_SERVICE_CONFIGURATION_INVALID');
 return Object.freeze({async reconcile(auditorId){
  const id=text(auditorId);
  if(!id||id.includes('/'))throw Error('DEFAULTS_AUDITOR_UID_INVALID');
  const roster=await readRoster(),doc=await adapter.read(id);
  if(!roster?.config||!(roster.auditors instanceof Map)||!Number.isSafeInteger(roster.revision)||!roster.updateTime)throw Error('DEFAULTS_ROSTER_INCOMPLETE');
  if(!doc||doc.auditorId!==id||!Number.isSafeInteger(doc.version)||doc.version<0||doc.version>=Number.MAX_SAFE_INTEGER-1||
     ['blocks','overrides','baselineExceptions','baselineReleases','recurring'].some(k=>!Array.isArray(doc[k]))||
     !doc.metadata||!Array.isArray(doc.metadata.changes))throw Error('DEFAULTS_AVAILABILITY_INCOMPLETE');
  if(doc.planningLease)throw Error('PLANNING_LEASE_ACTIVE');
  if(doc.recurring.length)throw Error('DEFAULTS_RECURRING_MIGRATION_REQUIRED');
  if(!doc.defaultsV1||doc.defaultsV1.complete!==true||doc.defaultsV1.epoch!==roster.config.epoch)throw Error('DEFAULTS_MIGRATION_REQUIRED');
  // Validate provenance, including dates, duplicate entries and intervals.
  resolveAvailabilityPeriod({fromDate:'2000-01-01',toDate:'2000-01-01',explicitDefaultsV1:doc.defaultsV1});
  const timestamp=new Date(now()),start=localDate(timestamp,roster.config.timezone),end=horizon(start),auditor=roster.auditors.get(id);
  const desired=new Map();
  if(auditor?.eligible){
   for(let ms=millis(start);ms<=millis(end);ms+=86400000){
    const date=iso(ms),day=(new Date(ms).getUTCDay()+6)%7,weekend=day>=5;
    if(weekend||auditor.weekdays.has(['Mo','Tu','We','Th','Fr','Sa','Su'][day]))
     desired.set(date,weekend?'DEFAULT_WEEKEND_SOFT':'DEFAULT_AUDITOR_BLOCKED_SOFT');
   }
  }
  const next=structuredClone(doc),entries=[];
  for(const entry of doc.defaultsV1.entries){
   if(!auditor?.eligible)continue;
   if(protectedDay(doc,entry.date)){entries.push(entry);desired.delete(entry.date);continue;}
   const day=(new Date(millis(entry.date)).getUTCDay()+6)%7;
   const status=desired.get(entry.date);
   if(!status&&day<5&&['DEFAULT_AUDITOR_BLOCKED_SOFT','CALENDAR'].includes(entry.status))continue;
   entries.push(status?{...entry,status}:entry);
   desired.delete(entry.date);
  }
  for(const [date,status] of desired)if(!protectedDay(doc,date))entries.push({date,status,start:'08:00',end:'18:00'});
  entries.sort((a,b)=>a.date.localeCompare(b.date));
  if(JSON.stringify(entries)===JSON.stringify([...doc.defaultsV1.entries].sort((a,b)=>a.date.localeCompare(b.date))))return {auditorId:id,version:doc.version,changed:false};
  next.defaultsV1.entries=entries;next.version=doc.version+1;
  const before=new Map(doc.defaultsV1.entries.map(x=>[x.date,JSON.stringify(x)]));
  const after=new Map(entries.map(x=>[x.date,JSON.stringify(x)]));
  const changed=[...new Set([...before.keys(),...after.keys()])].filter(date=>before.get(date)!==after.get(date)).sort();
  const at=timestamp.toISOString(),actorId='availability-defaults-system';
  next.metadata.lastAvailabilityChangeAt=at;next.metadata.lastAvailabilityChangeBy=actorId;
  next.metadata.changes.push({at,actorId,actorRole:'system',targetAuditorId:id,action:'RECONCILE_DEFAULTS',fromDate:changed[0],toDate:changed.at(-1),substantive:true});
  if(await adapter.compareAndSwapWithRoster(id,doc.version,next,{revision:roster.revision,updateTime:roster.updateTime})!==true)
   throw Error('DEFAULTS_VERSION_CONFLICT');
  return {auditorId:id,version:next.version,changed:true};
 }});
}
