import assert from 'node:assert/strict';
import {createPlanningOverlayService} from './availability-planning-overlay-service-20.js';
import {firestoreCalendarSlots20,toolkitCalendarDays20} from './availability-firestore-calendar-20.js';
const date='2027-01-04',auditorId='UID-1';
const records=[{auditId:'AUDIT-1',auditorId,pendingOperationId:'PENDING-PROJECTION',
 snapshot:{status:'Accepted'},blocks:[{date,start:'09:00',end:'10:00'}]}];
const claims=[{auditId:'AUDIT-1',auditorId,date,minute:540},{auditId:'AUDIT-2',auditorId,date,minute:615}];
const directory=[{auditorId}];
const overlay=createPlanningOverlayService({
 service:{read:async()=>({version:1,blocks:[{date,start:'11:00',end:'12:00',state:'HARD'}]}),mutate:async()=>{}},
 readPlanningRows:async()=>{throw Error('Legacy calendar consulted');},
 listCanonicalAuditors:async()=>directory,
 readCanonicalSlots:async range=>firestoreCalendarSlots20(records,{...range,claims})
});
const period=await overlay.period({actor:{role:'manager',id:'MANAGER'},auditorId,fromDate:date,toDate:date});
assert.deepEqual(period.days[0].segments.filter(x=>x.state==='COMMITTED').map(x=>[x.start,x.end]),
 [['09:00','10:00'],['10:15','10:30']]);
const [day]=toolkitCalendarDays20(period,'DIFFERENT-AUDIT');
assert.equal(day.visualState,'HARD_BLOCKED');
assert(day.slots.some(x=>x.kind==='hard'&&x.start==='11:00'));
assert(day.slots.some(x=>x.auditRef==='AUDIT-2'&&x.start==='10:15'));
assert.throws(()=>toolkitCalendarDays20({...period,unknownReservationOwner:true},'DIFFERENT-AUDIT'),/INCOMPLETE/);

const combined=(auditId,scope,start,end)=>({auditId,auditorId,blocks:[{date,start,end}],
 snapshot:{status:'Approved',combinedVisitId:'visit-1',headers:['Company','Scopes_List'],row:['Example company',scope]}});
records.push(combined('GAP','MPS-GAP','12:00','13:00'),combined('GRASP','GRASP','13:00','14:00'));
const combinedPeriod=await overlay.period({actor:{role:'manager',id:'MANAGER'},auditorId,fromDate:date,toDate:date});
const combinedSlots=toolkitCalendarDays20(combinedPeriod,'DIFFERENT-AUDIT')[0].slots.filter(slot=>slot.combinedVisitId);
assert.deepEqual(combinedSlots.map(({start,end,scopes})=>({start,end,scopes})),[
 {start:'12:00',end:'14:00',scopes:['MPS-GAP','GRASP']}
]);
