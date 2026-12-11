import {committedBlocksFromCanonicalSlots} from './availability-committed-overlay-20.js';

const clean=value=>String(value??'').trim();
const statusKey=value=>clean(value).toUpperCase().replace(/[^A-Z]/g,'');
function calendarDate(value){
 const text=clean(value),dmy=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
 return dmy?dmy[3]+'-'+dmy[2].padStart(2,'0')+'-'+dmy[1].padStart(2,'0'):text;
}

const liveStatuses=new Set(['APPROVED','ACCEPTED','PENDINGAPPROVAL']);

export function firestoreCalendarSlots20(audits,{fromDate,toDate,incompleteAuditDiagnostics,claims=[]}){
 const slots=[];
 for(const audit of audits){
  if(audit.removed===true)continue;
  const snapshot=audit.snapshot||{},state=statusKey(snapshot.status);
  const headers=snapshot.headers||[],row=snapshot.row||[];
  const cell=name=>clean(row[headers.indexOf(name)]);
  const auditorId=clean(audit.auditorId)||cell('Auditor_UID');
  const details={auditId:audit.auditId,auditorId,company:cell('Company'),scopes:cell('Scopes_List'),location:cell('Location'),
   ...(snapshot.combinedVisitId?{combinedVisitId:snapshot.combinedVisitId}:{})};
  let blocks=audit.blocks;
  if((!Array.isArray(blocks)||!blocks.length)&&liveStatuses.has(state)&&cell('Planning JSON')){
   let parsed;
   try{parsed=JSON.parse(cell('Planning JSON'));}catch{}
   blocks=Array.isArray(parsed)?parsed:parsed?.blocks;
  }
  if(!Array.isArray(blocks)||!blocks.length||!auditorId){
   if(liveStatuses.has(state))incompleteAuditDiagnostics?.push({...details,auditorUid:auditorId,
    plannedDate:calendarDate(cell('Date - Planned')),assignedEmail:cell('Assigned to'),status:snapshot.status,
    code:'FIRESTORE_PLANNING_BLOCKS_INCOMPLETE'});
   continue;
  }
  for(const block of blocks){
   const slot={...details,date:block.date,start:block.start,end:block.end,
    state:state==='PENDINGAPPROVAL'?'PROVISIONAL':'COMMITTED'};
   committedBlocksFromCanonicalSlots({auditorId:details.auditorId,slots:[slot]});
   if(slot.date>=fromDate&&slot.date<=toDate)slots.push(slot);
  }
 }
 const covered=new Set();
 const hhmm=minute=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
 const minutes=time=>Number(time.slice(0,2))*60+Number(time.slice(3,5));
 const key=(auditId,auditorId,date,minute)=>[auditId,auditorId,date,minute].join('|');
 for(const slot of slots)
  for(let minute=minutes(slot.start);minute<minutes(slot.end);minute+=15)
   covered.add(key(slot.auditId,slot.auditorId,slot.date,minute));
 for(const claim of claims){
  if(covered.has(key(claim.auditId,claim.auditorId,claim.date,claim.minute)))continue;
  slots.push({auditorId:claim.auditorId,auditId:claim.auditId,date:claim.date,start:hhmm(claim.minute),
   end:hhmm(claim.minute+15),state:'COMMITTED',company:'',scopes:'',location:''});
 }
 return slots;
}

export function toolkitCalendarDays20(period,auditId){
 if(period.unknownReservationOwner||period.uncertainAuditorIds?.includes(period.auditorId))
  throw Error('TOOLKIT_AVAILABILITY_INCOMPLETE');
 return period.days.map(({date,segments})=>{
  const slots=[],nonFree=segments.filter(s=>s.state!=='FREE');
  for(const segment of nonFree){
   if(segment.state==='HARD'){
    slots.push(segment.start==='00:00'&&segment.end==='24:00'?{kind:'hard'}:
     {kind:'hard',start:segment.start,end:segment.end});
   }
   if(['COMMITTED','PROVISIONAL'].includes(segment.state)){
    for(const id of segment.sourceIds){
     const record=period.auditDetails[id];
     if(!record)throw Error('TOOLKIT_AVAILABILITY_OCCUPANCY_UNVERIFIED');
     if(record.auditId!==auditId){
      const current={kind:'audit',auditRef:record.auditId,start:segment.start,end:segment.end,
       company:record.company,scopes:clean(record.scopes).split(/[,;|]/).map(clean).filter(Boolean),status:record.state};
      const previous=slots.at(-1);
      if(record.combinedVisitId&&previous?.combinedVisitId===record.combinedVisitId&&previous.status===current.status&&previous.end===current.start){
       previous.end=current.end;
       previous.scopes=[...new Set([...previous.scopes,...current.scopes])];
      }else slots.push(record.combinedVisitId?{...current,combinedVisitId:record.combinedVisitId}:current);
     }
    }
   }
  }
  return {date,slots,visualState:nonFree.some(s=>s.state==='HARD')?'HARD_BLOCKED':
   nonFree.some(s=>s.state==='SOFT')?'SOFT_UNAVAILABLE':'AVAILABLE'};
 });
}
