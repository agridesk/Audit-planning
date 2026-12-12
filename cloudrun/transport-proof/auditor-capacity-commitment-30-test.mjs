import assert from 'node:assert/strict';
import {resolveAvailabilityPeriod} from './availability-resolver-20.js';
import {buildAuditorCapacityReadModel30} from './auditor-capacity-commitment-30.mjs';

const fromDate = '2027-01-04', toDate = '2027-01-05';
const workingHours = [{weekday:0,start:'09:00',end:'13:00'}, {weekday:1,start:'09:00',end:'11:00'}];
const confirmed = {id:'contract-a',source:'Contract A',fromDate,toDate:fromDate,status:'CONFIRMED',amount:0.5,
 unit:'days',minutesPerDay:360,clientAllocations:[{clientId:'client-a',minutes:100}]};
const unconfirmed = {id:'contract-b',source:'Contract B',fromDate:toDate,toDate,status:'UNCONFIRMED',amount:2,
 unit:'hours',clientAllocations:[{clientId:'client-b',minutes:60}]};
const resolvedDays = resolveAvailabilityPeriod({fromDate,toDate,recurring:[{weekday:1,start:'09:00',end:'10:00'}],blocks:[
 {state:'HARD',date:fromDate,start:'09:00',end:'10:00'},
 {state:'COMMITTED',date:fromDate,start:'09:30',end:'10:30'},
 {state:'PROVISIONAL',date:fromDate,start:'10:30',end:'11:00'}
]});
const auditor = {auditorId:'auditor-a',commitments:[confirmed,unconfirmed],workingHours,resolvedDays,
 calendarConfirmation:'CONFIRMED',assignedMinutes:60,eligibleUnoccupiedMinutes:110};
const project = overrides => buildAuditorCapacityReadModel30({fromDate,toDate,auditors:[{...auditor,...overrides}]}).auditors[0];

const result = project();
assert.equal(result.commitment.coverage,'COMPLETE');
assert.equal(result.commitment.confirmedMinutes,180);
assert.equal(result.commitment.unconfirmedMinutes,120);
assert.equal(result.commitment.sharedConfirmedMinutes,80);
assert.equal(result.commitment.sharedUnconfirmedMinutes,60);
assert.deepEqual(result.commitment.clientAllocations,[
 {clientId:'client-a',confirmedMinutes:100,unconfirmedMinutes:0},
 {clientId:'client-b',confirmedMinutes:0,unconfirmedMinutes:60}
]);
assert.deepEqual(result.calendar,{FREE:180,SOFT:60,PROVISIONAL:30,HARD:30,COMMITTED:60,unoccupiedMinutes:240});
assert.equal(result.workloadPercent,100/3);
assert.equal(result.remainingConfirmedMinutes,90);
assert.equal(project({eligibleUnoccupiedMinutes:40}).remainingConfirmedMinutes,40);
assert.equal(project({assignedMinutes:270}).workloadPercent,150);
assert.equal(project({assignedMinutes:270}).remainingConfirmedMinutes,0);

// Calendar free time is not automatically contracted or qualified capacity.
assert.equal(project({commitments:[]}).workloadPercent,null);
assert.equal(project({commitments:[]}).remainingConfirmedMinutes,null);
assert.equal(project({eligibleUnoccupiedMinutes:null}).remainingConfirmedMinutes,null);
assert.equal(project({calendarConfirmation:'REVIEW_NEEDED'}).remainingConfirmedMinutes,null);
assert.equal(project({assignedMinutes:null}).workloadPercent,null);
assert.equal(project({resolvedDays:resolvedDays.slice(0,1)}).calendar,null);
assert.equal(project({workingHours:null}).calendar,null);
assert.equal(project({commitments:[confirmed]}).commitment.coverage,'PARTIAL');
assert.equal(project({commitments:[confirmed]}).commitment.confirmedMinutes,null);
assert.equal(project({commitments:[{...confirmed,amount:0,clientAllocations:[]},unconfirmed]}).workloadPercent,null);

assert.throws(()=>project({commitments:[confirmed,{...unconfirmed,fromDate}]}),/COMMITMENT_OVERLAP/);
assert.throws(()=>project({commitments:[confirmed,{...unconfirmed,id:confirmed.id}]}),/COMMITMENT_ID_DUPLICATE/);
assert.throws(()=>project({commitments:[{...confirmed,minutesPerDay:undefined},unconfirmed]}),/DAY_CONVERSION_REQUIRED/);
assert.throws(()=>project({commitments:[{...confirmed,clientAllocations:[{clientId:'a',minutes:181}]},unconfirmed]}),/EXCEEDS_COMMITMENT/);
assert.throws(()=>project({eligibleUnoccupiedMinutes:241}),/EXCEEDS_CALENDAR/);
assert.throws(()=>project({workingHours:[...workingHours,{weekday:0,start:'12:00',end:'14:00'}]}),/WORKING_INTERVAL_OVERLAP/);
assert.throws(()=>project({resolvedDays:[{date:fromDate,segments:[{start:'01:00',end:'24:00',state:'FREE'}]},resolvedDays[1]]}),/PARTITION_INVALID/);
console.log('PASS WP03 explicit seasonal/daily conversion, shared commitments, canonical calendar partition, load and confirmed headroom');
const annual={...confirmed,id:'annual',fromDate:'2027-01-01',toDate:'2027-12-31',amount:900,
 unit:'hours',clientAllocations:[{clientId:'client-a',minutes:10000}]};
assert.equal(project({commitments:[annual]}).commitment.coverage,'PARTIAL');
const calendarYear=buildAuditorCapacityReadModel30({fromDate:annual.fromDate,toDate:annual.toDate,auditors:[
 {auditorId:'auditor-a',commitments:[annual],assignedMinutes:27000}
]}).auditors[0];
assert.equal(calendarYear.commitment.confirmedMinutes,54000);
assert.equal(calendarYear.commitment.sharedConfirmedMinutes,44000);
assert.equal(calendarYear.workloadPercent,50);
assert.equal(calendarYear.calendar,null);
assert.equal(calendarYear.remainingConfirmedMinutes,null);
assert.throws(()=>buildAuditorCapacityReadModel30({fromDate,toDate,auditors:[auditor,auditor]}),/AUDITOR_INVALID/);
