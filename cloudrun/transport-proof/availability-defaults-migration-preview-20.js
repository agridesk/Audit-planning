/** Pure preview. Snapshot/freeze assertions are inputs, not verified by this module.
 * No source reads, writer, route, or apply operation are provided. */
import {createHash} from 'node:crypto';
import {committedBlocksFromCanonicalSlots} from './availability-committed-overlay-20.js';

const str=x=>typeof x==='string'?x.trim():'';
const validId=x=>typeof x==='string'&&x===x.trim()&&x.length>0&&x.length<=200&&!/[\\/]/.test(x)&&x!=='.'&&x!=='..';
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const time=(x,end=false)=>typeof x==='string'&&(/^([01]\d|2[0-3]):[0-5]\d$/.test(x)||(end&&x==='24:00'));
const stable=x=>{
 if(x===undefined)return 'undefined';
 if(x===null||typeof x==='boolean'||typeof x==='string'||typeof x==='number'&&Number.isFinite(x))return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(stable).join(',')+']';
 if(x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
 throw Error('PREVIEW_INPUT_NOT_JSON');
};
const hash=x=>createHash('sha256').update(stable(x)).digest('hex');
const keysOnly=(x,allowed)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>allowed.includes(k));
const slotKey=x=>JSON.stringify([x.auditorId,x.auditId,x.date,x.start,x.end]);
const rowFields=['Auditor_UID','Auditor_Email','Date','Available','First_Audit_Start_Time','First_Audit_End_Time','Audit_ID_1','Second_Audit_Start_Time','Second_Audit_End_Time','Audit_ID_2','Status_1','Status_2','Last_Updated'];
const requiredRow=rowFields.filter(x=>x!=='Auditor_Email'&&x!=='Last_Updated');
const weekdays=['Mo','Tu','We','Th','Fr','Sa','Su'];
const rawText=x=>x===undefined||x===null?'':typeof x==='string'?x.trim():null;
function available(x){
 if(x===true)return 'YES';if(x===false)return 'NO';
 const s=rawText(x);if(s===null)return null;
 const t=s.toUpperCase();
 if(['YES','Y','TRUE','1','AVAILABLE','BESCHIKBAAR'].includes(t))return 'YES';
 if(['NO','N','FALSE','0','UNAVAILABLE','NOT AVAILABLE','NIET BESCHIKBAAR'].includes(t))return 'NO';
 return t===''?'':null;
}

/**
 * Each snapshot is {captureId,complete,stale,versionBefore,versionAfter,rowCount,items}.
 * captureId identifies a separately evidenced, writer-fenced source capture.
 * Roster items are {auditorId,name,email,active,role,blockedWeekdays}; null
 * active/role/blockedWeekdays means the source column was absent.
 * Email is never an identity key.
 * Availability items use
 * the exact canonical legacy header names; planning items are canonical UID slots;
 * target items are existing canonical availability documents.
 */
export function planAvailabilityDefaultsMigration20(input={}){
 const {capture,availability,roster,planning,targets,epoch,now}=input??{};
 const digest=hash({contract:'availability-defaults-migration-preview-v1',...input}),issues=[],classifications=[];
 const counts={generated:0,calendar:0,free:0,manualSoft:0,audit:0,provisional:0,committed:0,recurring:0,cleanedDefaults:0};
 const issue=(code,details={})=>issues.push({code,...details});
 const result=documents=>({readOnly:true,writeApplied:false,blocked:issues.length>0,digest,counts,issues,classifications,documents});
 if(!keysOnly(input,['capture','availability','roster','planning','targets','epoch','now']))issue('PREVIEW_INPUT_SHAPE_INVALID');
 if(!keysOnly(capture,['id','writerFenceVerified'])||!str(capture.id)||capture.writerFenceVerified!==true||
    typeof epoch!=='string'||!epoch.trim()||epoch!==epoch.trim()||
    typeof now!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(now)||!Number.isFinite(Date.parse(now)))
  issue('CAPTURE_OR_CONFIG_UNVERIFIED');
 const sources={availability,roster,planning,targets};
 for(const [name,s] of Object.entries(sources)){
  if(!keysOnly(s,['captureId','complete','stale','versionBefore','versionAfter','rowCount','items'])||
     s.captureId!==capture?.id||s.complete!==true||s.stale!==false||!str(s.versionBefore)||s.versionBefore!==s.versionAfter||
     !Array.isArray(s.items)||!Number.isSafeInteger(s.rowCount)||s.rowCount<0||s.rowCount!==s.items.length)
   issue('SOURCE_SNAPSHOT_INVALID',{source:name});
 }
 // Evidence failures still block every proposal, but structurally readable
 // captures can provide explicitly unverified diagnostic classifications.
 if(Object.values(sources).some(s=>!Array.isArray(s?.items)))return result([]);
 if(!roster.items.length||!availability.items.length)issue('SOURCE_DATA_EMPTY');

 const auditors=new Map(),documents=new Map(),slots=new Map(),usedSlots=new Set(),days=new Set();
 for(let i=0;i<roster.items.length;i++){
  const a=roster.items[i],id=a?.auditorId;
  if(!keysOnly(a,['auditorId','name','email','active','role','blockedWeekdays'])||!validId(id)||!str(a.name)||!str(a.email)||
     !(a.active===null||typeof a.active==='string')||!(a.role===null||typeof a.role==='string')||
     !(a.blockedWeekdays===null||typeof a.blockedWeekdays==='string')||auditors.has(id)){
   issue('ROSTER_UID_OR_RECURRING_INVALID',{index:i});continue;
  }
  const parsed=new Set();let invalidWeekday=false;
  for(const raw of (a.blockedWeekdays??'').split(',')){
   const token=raw.trim();if(!token)continue;
   const day=weekdays.find(x=>x.toLowerCase()===token.slice(0,2).toLowerCase());
   if(day)parsed.add(day);else invalidWeekday=true;
  }
  if(invalidWeekday){issue('ROSTER_UID_OR_RECURRING_INVALID',{index:i});continue;}
  const eligible=(a.active===null||a.active.trim().toUpperCase()==='YES')&&(a.role===null||a.role.trim().toLowerCase()==='auditor');
  auditors.set(id,{...a,eligible});
  if(parsed.size){counts.recurring++;classifications.push({auditorId:id,kind:'RECURRING_SOURCE',weekdays:[...parsed].sort((a,b)=>weekdays.indexOf(a)-weekdays.indexOf(b))});}
 }
 for(let i=0;i<targets.items.length;i++){
  const doc=targets.items[i],id=doc?.auditorId;
  if(!keysOnly(doc,['auditorId','version','blocks','overrides','baselineExceptions','baselineReleases','recurring','metadata','planningLease','defaultsV1'])||
     !validId(id)||!auditors.has(id)||documents.has(id)||
     !Number.isSafeInteger(doc.version)||doc.version<0||doc.version>=Number.MAX_SAFE_INTEGER-1||
     ['blocks','overrides','baselineExceptions','baselineReleases','recurring'].some(k=>!Array.isArray(doc[k]))||
     !keysOnly(doc.metadata,['changes','historyComplete','lastAvailabilityChangeAt','lastAvailabilityChangeBy','confirmation'])||!Array.isArray(doc.metadata.changes)){
   issue('TARGET_DOCUMENT_INVALID',{index:i});continue;
  }
  if(doc.planningLease)issue('TARGET_PLANNING_LEASE_ACTIVE',{auditorId:id});
  if(doc.defaultsV1!==undefined)issue('TARGET_DEFAULTS_ALREADY_PRESENT',{auditorId:id});
  if(doc.recurring.length){
   classifications.push({auditorId:id,kind:'RECURRING_TARGET_UNCLASSIFIED',count:doc.recurring.length});
   issue('TARGET_RECURRING_UNCLASSIFIED',{auditorId:id});
  }
  if(['blocks','overrides','baselineExceptions','baselineReleases'].some(k=>doc[k].length))issue('TARGET_EXISTING_AVAILABILITY_UNCLASSIFIED',{auditorId:id});
  const next=structuredClone(doc);
  next.version++;
  next.defaultsV1={complete:true,epoch,entries:[]};
  documents.set(id,{auditorId:id,expectedVersion:doc.version,document:next});
 }
 for(const id of auditors.keys())if(!documents.has(id))issue('TARGET_DOCUMENT_MISSING',{auditorId:id});

 for(let i=0;i<planning.items.length;i++){
  const x=planning.items[i];
  if(!keysOnly(x,['auditorId','auditId','date','start','end','state','company','scopes','location'])||
     !validId(x.auditorId)||!auditors.has(x.auditorId)||!str(x.auditId)||!date(x.date)||!time(x.start)||!time(x.end,true)||x.start>=x.end||
     !['PROVISIONAL','COMMITTED'].includes(x.state)){
   issue('CANONICAL_AUDIT_SLOT_INVALID',{index:i});continue;
  }
  const key=slotKey(x);
  if(slots.has(key)){issue('CANONICAL_AUDIT_SLOT_DUPLICATE',{index:i});continue;}
  slots.set(key,x);
  // Reuse the canonical overlay's validation rather than infer state from Sheets.
  committedBlocksFromCanonicalSlots({auditorId:x.auditorId,slots:[x]});
 }
 for(let i=0;i<availability.items.length;i++){
  const row=availability.items[i],index=i+1;
  if(!keysOnly(row,rowFields)||requiredRow.some(k=>!Object.hasOwn(row,k))||
     Object.keys(row).filter(k=>k!=='Available').some(k=>rawText(row[k])===null)){
   issue('LEGACY_ROW_SHAPE_INVALID',{index});continue;
  }
  const id=str(row.Auditor_UID),day=row.Date,avail=available(row.Available);
  if(!validId(id)||id!==row.Auditor_UID||!auditors.has(id)){issue('LEGACY_AUDITOR_UID_UNRESOLVED',{index});continue;}
  if(!date(day)||avail===null){issue('LEGACY_DATE_OR_AVAILABLE_INVALID',{index,auditorId:id});continue;}
  const dayKey=JSON.stringify([id,day]);
  if(days.has(dayKey)){issue('LEGACY_DUPLICATE_AUDITOR_DATE',{index,auditorId:id,date:day});continue;}
  days.add(dayKey);
  const id1=str(row.Audit_ID_1),id2=str(row.Audit_ID_2),s1=str(row.Status_1),s2=str(row.Status_2);
  const start1=str(row.First_Audit_Start_Time),end1=str(row.First_Audit_End_Time),start2=str(row.Second_Audit_Start_Time),end2=str(row.Second_Audit_End_Time);
  const target=documents.get(id),auditor=auditors.get(id);
  if(id1||id2){
   counts.audit++;classifications.push({auditorId:id,date:day,kind:'AUDIT',sourceIndex:index});
   if(avail!=='NO'||!id1||(id1===id2)||!time(start1)||!time(end1,true)||start1>=end1||s1!=='Manager Planned'||
      (id2&&(!time(start2)||!time(end2,true)||start2>=end2||s2!=='Manager Planned'))||
      (!id2&&(start2||end2||s2))){issue('LEGACY_AUDIT_SHAPE_UNRECOGNIZED',{index,auditorId:id});continue;}
   for(const [auditId,start,end] of [[id1,start1,end1],...(id2?[[id2,start2,end2]]:[])]){
    const key=slotKey({auditorId:id,auditId,date:day,start,end}),slot=slots.get(key);
    if(!slot||usedSlots.has(key)){issue('AUDIT_SLOT_NOT_EXACTLY_MATCHED',{index,auditorId:id});continue;}
    usedSlots.add(key);counts[slot.state.toLowerCase()]++;
    classifications.push({auditorId:id,date:day,kind:slot.state,auditId,start,end});
   }
   // Current defaults reconciliation does not transactionally read canonical
   // planning occupancy; a preview must not invent a persistent audit mirror.
   issue('AUDIT_DEFAULTS_PROTECTION_UNPROVEN',{index,auditorId:id});
   continue;
  }
  if(id2||start2||end2||s2&&s2!=='USER_MANUAL'){issue('LEGACY_ROW_SHAPE_UNRECOGNIZED',{index,auditorId:id});continue;}
  if(avail==='YES'){
   counts.free++;classifications.push({auditorId:id,date:day,kind:'FREE',sourceIndex:index});
   if(start1||end1||s1||s2){issue('LEGACY_FREE_SHAPE_UNRECOGNIZED',{index,auditorId:id});continue;}
   if(target)target.document.overrides.push({id:'legacy-free-'+hash([id,day]).slice(0,24),fromDate:day,toDate:day,wholeDay:true});
  }else if(['DEFAULT_WEEKEND_SOFT','DEFAULT_AUDITOR_BLOCKED_SOFT','CALENDAR'].includes(s1)&&!s2&&(avail==='NO'||avail==='')){
   if(!time(start1)||!time(end1,true)||start1>=end1){issue('LEGACY_DEFAULT_INTERVAL_INVALID',{index,auditorId:id});continue;}
   counts.generated++;if(s1==='CALENDAR')counts.calendar++;
   classifications.push({auditorId:id,date:day,kind:'GENERATED',status:s1,sourceIndex:index,retained:auditor.eligible});
   if(!auditor.eligible)counts.cleanedDefaults++;
   else if(target)target.document.defaultsV1.entries.push({date:day,status:s1,start:start1,end:end1});
  }else if(avail==='NO'&&s1==='MANUAL_AUDITOR_BLOCKED_SOFT'&&s2==='USER_MANUAL'&&time(start1)&&time(end1,true)&&start1<end1){
   counts.manualSoft++;classifications.push({auditorId:id,date:day,kind:'MANUAL_SOFT',start:start1,end:end1,sourceIndex:index});
   // A concrete SOFT block cannot be toggled by SET_FREE_OVERRIDE; the older
   // HARD importer also changes the GAS planning semantics.
   issue('MANUAL_SOFT_MUTATION_UNMAPPED',{index,auditorId:id});
  }else issue('LEGACY_ROW_SEMANTICS_UNRECOGNIZED',{index,auditorId:id});
 }
 for(const [key,slot] of slots)if(!usedSlots.has(key))issue('CANONICAL_SLOT_WITHOUT_LEGACY_ROW',{auditorId:slot.auditorId,auditId:slot.auditId,date:slot.date});
 if(issues.length)return result([]);
 const proposed=[...documents.values()].sort((a,b)=>a.auditorId.localeCompare(b.auditorId));
 for(const {auditorId,document} of proposed){
  document.defaultsV1.entries.sort((a,b)=>a.date.localeCompare(b.date));
  document.overrides.sort((a,b)=>a.fromDate.localeCompare(b.fromDate));
  document.metadata.lastAvailabilityChangeAt=now;document.metadata.lastAvailabilityChangeBy='system:availability-defaults-migration';
  document.metadata.changes.push({at:now,actorId:'system:availability-defaults-migration',actorRole:'system',targetAuditorId:auditorId,action:'MIGRATE_DEFAULTS_V1',sourceDigest:digest,substantive:true});
 }
 return result(proposed);
}
