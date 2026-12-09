import assert from 'node:assert/strict';
import {createPlanningOverlayService} from './availability-planning-overlay-service-20.js';
const actor={id:'manager:a',role:'manager'};
const base=id=>({auditorId:id,version:3,blocks:[],baselineExceptions:[],baselineReleases:[],recurring:[],overrides:[],metadata:{changes:[],historyComplete:true}});
const service={read:async(a,id)=>base(id),mutate:async()=>({success:true})};
const auditors=[{auditorId:'a',email:'a@example.com'},{auditorId:'b',email:'b@example.com'}];
const profileOverlay=createPlanningOverlayService({
 service:{...service,read:async(_,id)=>({...base(id),
  recurring:[{weekday:0,start:'00:00',end:'24:00'}],
  blocks:[{date:'2027-01-18',wholeDay:true,state:'HARD'}],
  overrides:[{date:'2027-01-19',wholeDay:true}]
 })},
 readCanonicalSlots:async()=>[],readPlanningRows:async()=>[],listCanonicalAuditors:async()=>auditors
});
const canonicalAuditors=[{...auditors[0],blockedWeekdays:'TU'},auditors[1]];
const profileQuery={actor,auditorId:'a',fromDate:'2027-01-11',toDate:'2027-01-19',canonicalAuditors};
const profileCalendar=await profileOverlay.period(profileQuery);
const firstState=(calendar,date)=>calendar.days.find(day=>day.date===date).segments[0].state;
for(const [date,state] of [['2027-01-11','FREE'],['2027-01-12','SOFT'],['2027-01-16','SOFT'],['2027-01-18','HARD'],['2027-01-19','FREE']])
 assert.equal(firstState(profileCalendar,date),state,date);
const clearedProfile=await profileOverlay.period({...profileQuery,canonicalAuditors:[{...auditors[0],blockedWeekdays:''},auditors[1]]});
assert.equal(firstState(clearedProfile,'2027-01-11'),'FREE');
assert.equal(firstState(clearedProfile,'2027-01-12'),'FREE');
for(const date of ['2027-01-11','2027-01-12','2027-01-18','2027-01-19']){
 const {auditors:overview}=await profileOverlay.managerOverview({actor,auditorIds:['a'],fromDate:date,toDate:date,canonicalAuditors});
 assert.equal(overview[0].stateMinutes[firstState(profileCalendar,date)],1440,date);
}
