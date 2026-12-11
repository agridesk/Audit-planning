import assert from 'node:assert/strict';
import {createPlanningOverlayService} from './availability-planning-overlay-service-20.js';
import {createAvailabilityHttpRouter} from './availability-http-api-20.js';
const actor={id:'manager:a',role:'manager'};
const base=id=>({auditorId:id,version:3,blocks:[],baselineExceptions:[],baselineReleases:[],recurring:[],overrides:[],metadata:{changes:[],historyComplete:true}});
let reads=0,rosterReads=0;
const service={read:async(a,id)=>base(id),mutate:async()=>({success:true})};
const rows=[['Audit ID','Status','Assigned to','Auditor_UID','Planning JSON'],['A1','ACCEPTED','a@example.com','a',JSON.stringify([{date:'2027-01-12',start:'09:00',end:'12:00'}])],['A2','PENDING_APPROVAL','b@example.com','b',JSON.stringify([{date:'2027-01-13',start:'10:00',end:'11:00'}])]];
const auditors=[{auditorId:'a',email:'a@example.com'},{auditorId:'b',email:'b@example.com'}];
const overlay=createPlanningOverlayService({service,readPlanningRows:async()=>{reads++;return rows;},listCanonicalAuditors:async()=>{rosterReads++;return auditors;}});
const p=await overlay.period({actor,auditorId:'a',fromDate:'2027-01-11',toDate:'2027-01-14'});
assert.equal(p.version,3);
assert(p.days.find(d=>d.date==='2027-01-12').segments.some(s=>s.state==='COMMITTED'));
assert.equal(Object.values(p.auditDetails)[0].auditId,'A1');
assert.equal(Object.values(p.auditDetails)[0].date,'2027-01-12');
assert.equal(Object.values(p.auditDetails)[0].state,'COMMITTED');
assert(!p.days.find(d=>d.date==='2027-01-13').segments.some(s=>s.state==='PROVISIONAL'));
assert.equal(rosterReads,1,'Calendar reuses its roster for diagnostic ownership');
const m=await overlay.managerOverview({actor,auditorIds:['a','b'],fromDate:'2027-01-11',toDate:'2027-01-14'});
assert.equal(m.auditors.length,2);
assert(m.auditors[0].stateMinutes.COMMITTED===180);
assert(m.auditors[1].stateMinutes.PROVISIONAL===60);
assert.equal(reads,2);
assert.equal(rosterReads,2,'Each read request loads a fresh roster exactly once');
const rosterFreshFlags=[];
const freshnessOverlay=createPlanningOverlayService({service,readPlanningRows:async()=>rows,listCanonicalAuditors:async options=>{rosterFreshFlags.push(options?.fresh===true);return auditors;}});
await freshnessOverlay.period({actor,auditorId:'a',fromDate:'2027-01-11',toDate:'2027-01-14'});
await freshnessOverlay.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-20',wholeDay:true}});
assert.deepEqual(rosterFreshFlags,[false,true],'Reads may use the cached roster; mutation validation reads it fresh');
let httpRosterReads=0,httpOverlayRosterReads=0,httpPlanningFresh=[];
const httpOverlay=createPlanningOverlayService({service,readPlanningRows:async({fresh})=>{httpPlanningFresh.push(fresh);return rows;},listCanonicalAuditors:async()=>{httpOverlayRosterReads++;return auditors;}});
let httpRoster=auditors;
const httpRouter=createAvailabilityHttpRouter({service:httpOverlay,resolveIdentity:async()=>actor,listAuditors:async()=>{httpRosterReads++;return {directory:httpRoster.map(a=>({auditorId:a.auditorId,displayName:a.auditorId})),canonicalAuditors:httpRoster};}});
async function httpRequest(url,method='GET',body){
 let status=0,data;
 const req={url,method,headers:body?{'content-type':'application/json'}:{},async *[Symbol.asyncIterator](){if(body)yield JSON.stringify(body);}};
 await httpRouter(req,{writeHead:value=>{status=value;},end:value=>{data=JSON.parse(value);}});
 return {status,data};
}
const httpOverview=await httpRequest('/api/v1/availability/manager-overview?fromDate=2027-01-11&toDate=2027-01-14');
assert.equal(httpOverview.status,200);
assert.equal(httpOverview.data.auditors.length,2);
assert.deepEqual(httpOverview.data.auditors.map(a=>a.stateMinutes),m.auditors.map(a=>a.stateMinutes));
assert(!JSON.stringify(httpOverview.data).includes('a@example.com'),'Canonical roster is not returned to the client');
assert.equal(httpRosterReads,1,'Manager HTTP overview reads one roster for authorization and overlay');
assert.equal(httpOverlayRosterReads,0);
const httpCalendar=await httpRequest('/api/v1/availability/calendar?auditorId=a&fromDate=2027-01-11&toDate=2027-01-14');
assert.equal(httpCalendar.status,200);
assert.deepEqual(httpCalendar.data.days,p.days);
assert.equal(httpRosterReads,2,'Each read request obtains a new roster');
assert.equal(httpOverlayRosterReads,0);
httpRoster=[auditors[1]];
assert.equal((await httpRequest('/api/v1/availability/calendar?auditorId=a&fromDate=2027-01-11&toDate=2027-01-14')).status,403,'Removed auditor is not authorized by stale roster');
httpRoster=auditors;
assert.equal((await httpRequest('/api/v1/availability/mutate','POST',{auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}})).status,200);
assert.equal(httpOverlayRosterReads,1,'Mutations still load their own canonical roster');
assert.equal(httpPlanningFresh.at(-1),true,'Mutations still require fresh planning');
httpRoster=[{auditorId:'a',email:''}];
assert.equal((await httpRequest('/api/v1/availability/manager-overview?fromDate=2027-01-11&toDate=2027-01-14')).status,500,'Invalid canonical identities fail closed');
await assert.rejects(()=>overlay.managerOverview({actor:{id:'a',role:'auditor'},auditorIds:['a'],fromDate:'2027-01-11',toDate:'2027-01-14'}),/NOT_AUTHORIZED/);
const rangeGuard=createPlanningOverlayService({service,readPlanningRows:async()=>{throw Error('RANGE_MUST_FAIL_BEFORE_READ');},listCanonicalAuditors:async()=>auditors});
await assert.rejects(()=>rangeGuard.period({actor,auditorId:'a',fromDate:'2027-02-30',toDate:'2027-03-01'}),/INVALID_DATE/);
await assert.rejects(()=>rangeGuard.managerOverview({actor,auditorIds:['a'],fromDate:'2027-01-01',toDate:'2027-06-01'}),/QUERY_RANGE_OUT_OF_BOUNDS/);
const broken=createPlanningOverlayService({service,readPlanningRows:async()=>null,listCanonicalAuditors:async()=>auditors});
await assert.rejects(()=>broken.period({actor,auditorId:'a',fromDate:'2027-01-11',toDate:'2027-01-14'}),/CANONICAL_PLANNING_UNAVAILABLE/);
const deniedOverlay=createPlanningOverlayService({service,readPlanningRows:async()=>{throw Error('PLANNING_READ_SHOULD_NOT_RUN');},listCanonicalAuditors:async()=>auditors});
await assert.rejects(()=>deniedOverlay.mutate({actor:{id:'b',role:'auditor'},auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}}),/NOT_AUTHORIZED/);
await assert.rejects(()=>deniedOverlay.mutate({actor,auditorId:'a',expectedVersion:Number.MAX_SAFE_INTEGER,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}}),/VERSION_CONFLICT/);
await assert.rejects(()=>deniedOverlay.mutate({actor,auditorId:'a',expectedVersion:3,mutation:[]}),/INVALID_MUTATION/);
let lastMutation=null;
const guarded=createPlanningOverlayService({service:{read:async(a,id)=>base(id),mutate:async args=>(lastMutation=args,{success:true})},readPlanningRows:async()=>rows,listCanonicalAuditors:async()=>auditors});
const coveredHard=await guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',fromDate:'2027-01-12',toDate:'2027-01-12',wholeDay:true}});
assert.equal(lastMutation.mutation.action,'BLOCK_PERIOD','HARD baseline must be saved despite committed audit');
assert.equal(coveredHard.protectedAudits.length,1,'Committed audit must remain an independently protected overlay');
assert.equal(coveredHard.protectedAudits[0].auditId,'A1');
const coveredEdit=await guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'EDIT_HARD_BLOCK',targetExceptionId:'old-hard',fromDate:'2027-01-12',toDate:'2027-01-12',wholeDay:true}});
assert.equal(lastMutation.mutation.action,'EDIT_HARD_BLOCK','Editing HARD must not change committed audit records');
assert.equal(coveredEdit.protectedAudits.length,1);
lastMutation=null;
await assert.rejects(()=>guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'SET_FREE_OVERRIDE',fromDate:'2027-01-12',toDate:'2027-01-12',wholeDay:true}}),/AUDIT_CONFLICT/);
await assert.rejects(()=>guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',fromDate:'2027-02-30',toDate:'2027-03-01',wholeDay:true}}),/INVALID_DATE_RANGE/);
await assert.rejects(()=>guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',fromDate:'2027-02-03',toDate:'2027-02-02',wholeDay:true}}),/INVALID_DATE_RANGE/);
await assert.rejects(()=>guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',start:'09:60',end:'11:00'}}),/INVALID_TIME_RANGE/);
await assert.rejects(()=>guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'SET_FREE_OVERRIDE',date:'2027-01-12',start:'14:00',end:'13:00'}}),/INVALID_TIME_RANGE/);
await assert.rejects(()=>guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'EDIT_HARD_BLOCK',targetExceptionId:'old-hard',date:'2027-01-12',start:'24:00',end:'24:00'}}),/INVALID_TIME_RANGE/);
await assert.rejects(()=>guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',fromDate:'2027-01-01',toDate:'2038-01-01',wholeDay:true}}),/PERIOD_TOO_LONG/);
const safeHard=await guarded.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',fromDate:'2027-01-12',toDate:'2027-01-12',start:'12:00',end:'13:00'}});
assert.equal(lastMutation.mutation.action,'BLOCK_PERIOD','Nonoverlapping HARD block may be persisted');
assert.equal(safeHard.protectedAudits.length,0);
lastMutation=null;
const doubleRows=[
 ['Audit ID','Status','Assigned to','Auditor_UID','Planning JSON','Company','Scopes','Execution location'],
 ['A-MORNING','ACCEPTED','a@example.com','a',JSON.stringify([{date:'2027-01-12',start:'08:00',end:'12:00'}]),'Company Morning','Scope M','Site M'],
 ['A-AFTERNOON','PENDING_APPROVAL','a@example.com','a',JSON.stringify([{date:'2027-01-12',start:'13:00',end:'17:00'}]),'Company Afternoon','Scope A','Site A'],
 ['B-OTHER','APPROVED','b@example.com','b',JSON.stringify([{date:'2027-01-12',start:'10:00',end:'15:00'}]),'Other Company','Other Scope','Other Site']
];
const doubleOverlay=createPlanningOverlayService({service,readPlanningRows:async()=>doubleRows,listCanonicalAuditors:async()=>auditors});
let doubleMutation=null;
const doubleGuard=createPlanningOverlayService({service:{read:async(a,id)=>base(id),mutate:async args=>(doubleMutation=args,{success:true})},readPlanningRows:async()=>doubleRows,listCanonicalAuditors:async()=>auditors});
const keptAudit=await doubleGuard.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',start:'09:00',end:'10:00'}});
assert.equal(keptAudit.protectedAudits[0].auditId,'A-MORNING');
assert.equal(doubleMutation.mutation.action,'BLOCK_PERIOD');
const provisionalResult=await doubleGuard.mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',start:'13:00',end:'14:00'}});
assert.equal(doubleMutation.mutation.action,'BLOCK_PERIOD','Provisional conflict remains separately reported');
assert.equal(provisionalResult.provisionalConflicts.length,1);
assert.equal(provisionalResult.provisionalConflicts[0].auditId,'A-AFTERNOON');
const doubleA=await doubleOverlay.period({actor,auditorId:'a',fromDate:'2027-01-12',toDate:'2027-01-12'});
const aDetails=Object.values(doubleA.auditDetails);
assert.equal(aDetails.length,2,'Both audits must be present for the same auditor and date');
assert.deepEqual(aDetails.map(x=>[x.auditId,x.start,x.end,x.state]).sort((x,y)=>x[0].localeCompare(y[0])),[
 ['A-AFTERNOON','13:00','17:00','PROVISIONAL'],
 ['A-MORNING','08:00','12:00','COMMITTED']
]);
assert(aDetails.every(x=>x.company!=='Other Company'),'Other auditor data cannot leak');
assert.equal(doubleA.days[0].segments.filter(x=>x.state==='COMMITTED').reduce((m,x)=>m+(Number(x.end.slice(0,2))*60+Number(x.end.slice(3)))-(Number(x.start.slice(0,2))*60+Number(x.start.slice(3))),0),240);
const doubleB=await doubleOverlay.period({actor,auditorId:'b',fromDate:'2027-01-12',toDate:'2027-01-12'});
assert.equal(Object.values(doubleB.auditDetails).length,1,'Other auditor sees only their audit');
assert.equal(Object.values(doubleB.auditDetails)[0].auditId,'B-OTHER');
const doubleManager=await doubleOverlay.managerOverview({actor,auditorIds:['a','b'],fromDate:'2027-01-12',toDate:'2027-01-12'});
assert.deepEqual((doubleManager.auditDetailsByAuditor.a||[]).map(x=>[x.auditId,x.scopes,x.location]).sort((x,y)=>x[0].localeCompare(y[0])),[['A-AFTERNOON','Scope A','Site A'],['A-MORNING','Scope M','Site M']],'Manager must receive exact scopes and locations for both same-day audits');
assert.equal(doubleManager.auditDetailsByAuditor.b[0].auditId,'B-OTHER','Manager must keep identities separate');
assert.deepEqual(doubleManager.auditors.find(x=>x.auditorId==='a').days,doubleA.days,'Manager and auditor must resolve identical calendar state');
const overlappingRows=[
 ['Audit ID','Status','Assigned to','Auditor_UID','Planning JSON','Company','Scopes'],
 ['C1','ACCEPTED','a@example.com','a',JSON.stringify([{date:'2027-01-12',start:'09:00',end:'12:00'}]),'Company 1','Scope 1'],
 ['P1','PENDING_APPROVAL','a@example.com','a',JSON.stringify([{date:'2027-01-12',start:'10:00',end:'11:00'}]),'Company 2','Scope 2']
];
const overlapOverlay=createPlanningOverlayService({service,readPlanningRows:async()=>overlappingRows,listCanonicalAuditors:async()=>auditors});
const overlap=await overlapOverlay.period({actor,auditorId:'a',fromDate:'2027-01-12',toDate:'2027-01-12'});
assert.equal(Object.values(overlap.auditDetails).length,2,'Overlapping provisional and committed audits both retained as details');
assert(overlap.days[0].segments.some(x=>x.state==='COMMITTED'),'Committed remains precedence owner for occupied overlap');
const adversarialService={read:async(a,id)=>({...base(id),fromDate:'2027-01-01',toDate:'2027-12-31'}),mutate:async()=>({success:true})};
const boundedOverlay=createPlanningOverlayService({service:adversarialService,readPlanningRows:async()=>rows,listCanonicalAuditors:async()=>auditors});
const boundedPeriod=await boundedOverlay.period({actor,auditorId:'a',fromDate:'2027-01-12',toDate:'2027-01-12'});
assert.equal(boundedPeriod.days.length,1,'Stored availability cannot expand requested period');
assert.equal(boundedPeriod.days[0].date,'2027-01-12');

/* AV-003: incomplete legacy audits cannot globally disable unrelated auditors. */
let av003Writes=0;
const av003Storage={read:async(a,id)=>base(id),mutate:async()=>({success:true,version:++av003Writes+3})};
const av003Rows=[
 ['Audit ID','Status','Assigned to','Planning JSON','Auditor_UID','Date - Planned'],
 ['MISSING-A','ACCEPTED','b@example.com','','b','2026-03-08'],
 ['MISSING-P','PENDING_APPROVAL','','','',''],
 ['VALID-C','ACCEPTED','b@example.com',JSON.stringify([{date:'2027-01-12',start:'09:00',end:'11:00'}]),'b','2027-01-12']
];
let currentRoster=auditors,requestRosterReads=0;
const rosterSnapshot=createPlanningOverlayService({service,readPlanningRows:async()=>av003Rows,listCanonicalAuditors:async()=>{requestRosterReads++;return currentRoster;}});
const firstRoster=await rosterSnapshot.managerOverview({actor,auditorIds:['b'],fromDate:'2026-03-08',toDate:'2026-03-08'});
assert.equal(firstRoster.incompleteAuditDiagnostics[0].auditorId,'b');
const scopedRouter=createAvailabilityHttpRouter({service:rosterSnapshot,resolveIdentity:async()=>actor,listAuditors:async()=>({directory:[{auditorId:'a',displayName:'A'}],canonicalAuditors:auditors})});
let scopedStatus=0,scopedBody;
await scopedRouter({url:'/api/v1/availability/manager-overview?fromDate=2026-03-08&toDate=2026-03-08',method:'GET',headers:{}},{writeHead:value=>{scopedStatus=value;},end:value=>{scopedBody=JSON.parse(value);}});
assert.equal(scopedStatus,200,'Full canonical roster must remain available when directory is scoped');
assert.equal(scopedBody.unknownReservationOwner,false);
assert.deepEqual(scopedBody.incompleteAuditDiagnostics,[]);
currentRoster=[auditors[0]];
const removedAuditor=await rosterSnapshot.managerOverview({actor,auditorIds:['b'],fromDate:'2026-03-08',toDate:'2026-03-08'});
assert.equal(removedAuditor.unknownReservationOwner,true,'An unresolved reservation is flagged in the read-only overview');
assert.equal(removedAuditor.incompleteAuditDiagnostics.find(item=>item.auditId==='MISSING-A').auditorId,'');
assert.equal(removedAuditor.outsidePeriodAuditDiagnostics.find(item=>item.auditId==='VALID-C').code,'AUDIT_PLANNING_AUDITOR_UID_UNKNOWN');
assert.equal(requestRosterReads,2,'Later read requests must not reuse an old roster');
let mutationRosterReads=0,mutationPlanningFresh;
const freshMutation=createPlanningOverlayService({service:av003Storage,readPlanningRows:async options=>{mutationPlanningFresh=options.fresh;return av003Rows;},listCanonicalAuditors:async()=>{mutationRosterReads++;return auditors;}});
await freshMutation.mutate({actor:{id:'a',role:'auditor'},auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}});
assert.equal(mutationPlanningFresh,true,'Mutations must bypass the planning cache');
assert.equal(mutationRosterReads,2,'Mutations retain the separate diagnostic roster recheck');
av003Writes=0;
const av003=createPlanningOverlayService({service:av003Storage,readPlanningRows:async()=>av003Rows,listCanonicalAuditors:async()=>auditors});
const av003Result=await av003.mutate({actor:{id:'a',role:'auditor'},auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}});
assert.equal(av003Result.success,true,'Unrelated accepted audit and unassigned undated provisional must not block auditor A');
assert.equal(av003Writes,1);
await assert.rejects(()=>av003.mutate({actor:{id:'b',role:'auditor'},auditorId:'b',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-15',wholeDay:true}}),/AUDIT_PLANNING_INCOMPLETE_RESERVATION_UNCERTAIN/);
assert.equal(av003Writes,1,'An auditor with incomplete accepted plans must not reach storage');
const unknownOwner=createPlanningOverlayService({service:av003Storage,readPlanningRows:async()=>[av003Rows[0],['MISSING','ACCEPTED','','','','']],listCanonicalAuditors:async()=>auditors});
await assert.rejects(()=>unknownOwner.mutate({actor:{id:'a',role:'auditor'},auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}}),/AUDIT_PLANNING_INCOMPLETE_RESERVATION_UNCERTAIN/);
for(const email of ['a@example.com','unknown@example.com']){
 const assignedWithoutUid=createPlanningOverlayService({service:av003Storage,readPlanningRows:async()=>[av003Rows[0],['INCOMPLETE','PENDING_APPROVAL',email,'','','']],listCanonicalAuditors:async()=>auditors});
 for(const action of ['BLOCK_PERIOD','EDIT_HARD_BLOCK','SET_FREE_OVERRIDE']){
  await assert.rejects(()=>assignedWithoutUid.mutate({actor:{id:'a',role:'auditor'},auditorId:'a',expectedVersion:3,mutation:{action,date:'2027-01-12',wholeDay:true}}),/AUDIT_PLANNING_INCOMPLETE_RESERVATION_UNCERTAIN/);
 }
}
assert.equal(av003Writes,1,'Incomplete assigned provisional audits must not reach storage without a UID');
const conflictingOwner=createPlanningOverlayService({service:av003Storage,readPlanningRows:async()=>[av003Rows[0],['MISSING','ACCEPTED','a@example.com','','b','2027-01-12']],listCanonicalAuditors:async()=>auditors});
await assert.rejects(()=>conflictingOwner.mutate({actor:{id:'a',role:'auditor'},auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}}),/AUDIT_PLANNING_AUDITOR_IDENTITY_CONFLICT/);
assert.equal(av003Writes,1);
const report=await av003.period({actor,auditorId:'a',fromDate:'2027-01-12',toDate:'2027-01-12'});
assert.equal(report.incompleteAuditDiagnostics.length,0,'Unrelated and unassigned provisional diagnostics must not leak into a selected auditor calendar');
assert(!('assignedEmail' in (report.incompleteAuditDiagnostics[0]||{})),'Auditor-facing diagnostics must not leak other auditor email');
assert(!('auditorUid' in (report.incompleteAuditDiagnostics[0]||{})),'Auditor-facing diagnostics must not leak another auditor UID');
const privateManager=await av003.managerOverview({actor,auditorIds:['a','b'],fromDate:'2027-01-12',toDate:'2027-01-12'});
assert(!('assignedEmail' in (privateManager.incompleteAuditDiagnostics[0]||{})),'Manager warnings retain existing public schema');
const unknownUid=createPlanningOverlayService({service:av003Storage,readPlanningRows:async()=>[av003Rows[0],['MISSING','ACCEPTED','','','rogue-uid','2027-01-12']],listCanonicalAuditors:async()=>auditors});
await assert.rejects(()=>unknownUid.mutate({actor:{id:'a',role:'auditor'},auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}}),/AUDIT_PLANNING_AUDITOR_UID_UNKNOWN/);
console.log('PASS AV-003 auditor-scoped incomplete planning isolation and fail-closed cases');

const staleSwap={auditId:'STALE',revision:'2026-11-18T20:13:12.613140Z',plannedBlocks:[{date:'2027-01-12',start:'09:00',end:'10:00'}]};
const staleRows=[['Audit ID','Status','Assigned to','Planning JSON','Date - Planned','Last manager decision'],['STALE','Pending Planning','','','','CANCEL']];
const cancellation={
 audit:{auditId:'STALE',revision:1,snapshot:{status:'Pending Planning'},lastOperationId:'cancel',lastProjectedOperationId:'cancel',pendingOperationId:null,blocks:[],claimIds:[]},
 record:{createTime:'2026-11-18T21:09:02.999Z',value:{auditId:'STALE',operationId:'cancel',revision:1,action:'CANCEL',state:'PROJECTED',proof:{verified:true,auditId:'STALE',rowHash:'a'.repeat(64)}}}
};
const withSwap=(evidence,sourceRows=staleRows)=>createPlanningOverlayService({service,readPlanningRows:async()=>sourceRows,listCanonicalAuditors:async()=>auditors,readCanonicalSwaps:async()=>({ok:true,rows:[staleSwap]}),readInactiveSwapEvidence:async()=>evidence});
const staleQuery={actor,auditorId:'a',fromDate:'2027-01-12',toDate:'2027-01-12'};
const cancelled=await withSwap(cancellation).period(staleQuery);
assert.equal(Object.keys(cancelled.auditDetails).length,0,'A verified later cancellation supersedes stale SWAP occupancy');
assert.equal((await withSwap(cancellation).mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}})).success,true);
for(const bad of [
 null,
 {...cancellation,record:{...cancellation.record,createTime:'2026-11-18T20:00:00Z'}},
 {...cancellation,record:{...cancellation.record,createTime:'2026-11-18T20:13:12.613999Z'}},
 {...cancellation,record:{...cancellation.record,createTime:null}},
 {...cancellation,record:{...cancellation.record,value:{...cancellation.record.value,state:'UNCERTAIN'}}},
 {...cancellation,record:{...cancellation.record,value:{...cancellation.record.value,proof:{verified:false}}}},
 {...cancellation,record:{...cancellation.record,value:{...cancellation.record.value,proof:{...cancellation.record.value.proof,auditId:'OTHER'}}}},
 {...cancellation,audit:{...cancellation.audit,pendingOperationId:'pending'}},
 {...cancellation,audit:{...cancellation.audit,claimIds:['occupied']}},
 {...cancellation,audit:{...cancellation.audit,revision:2}},
]){
 await assert.rejects(()=>withSwap(bad).period(staleQuery),/AVAILABILITY_SWAP_SHEET_AUDIT_NOT_FOUND/);
}
await assert.rejects(()=>withSwap(null).mutate({actor,auditorId:'a',expectedVersion:3,mutation:{action:'BLOCK_PERIOD',date:'2027-01-12',wholeDay:true}}),/AVAILABILITY_SWAP_SHEET_AUDIT_NOT_FOUND/);
await assert.rejects(()=>withSwap(cancellation,[staleRows[0],staleRows[1],staleRows[1]]).period(staleQuery),/AVAILABILITY_SWAP_SHEET_AUDIT_NOT_FOUND/);
await assert.rejects(()=>withSwap(cancellation,[staleRows[0],['STALE','Pending Planning','',JSON.stringify({blocks:[{date:'2027-01-12',start:'09:00',end:'10:00'}]}),'','CANCEL']]).period(staleQuery),/AVAILABILITY_SWAP_SHEET_AUDIT_NOT_FOUND/);
for(const [state,action] of [['Rejected','REJECT'],['Completed','COMPLETE']]){
 const evidence={
  audit:{...cancellation.audit,snapshot:{status:state},removed:true},
  record:{...cancellation.record,value:{...cancellation.record.value,action,multi:true,entities:[{auditId:'STALE',revision:1,removed:true}]}}
 };
 assert.equal(Object.keys((await withSwap(evidence,[staleRows[0],['STALE',state,'','']]).period(staleQuery)).auditDetails).length,0);
 assert.equal(Object.keys((await withSwap(evidence,[staleRows[0]]).period(staleQuery)).auditDetails).length,0,'Projected tombstone may have left the open planning sheet');
 evidence.record.value.entities[0].removed=false;
 await assert.rejects(()=>withSwap(evidence,[staleRows[0]]).period(staleQuery),/AVAILABILITY_SWAP_SHEET_AUDIT_NOT_FOUND/);
}
await assert.rejects(()=>withSwap(cancellation,[staleRows[0]]).period(staleQuery),/AVAILABILITY_SWAP_SHEET_AUDIT_NOT_FOUND/);
let evidenceReads=0;
const activeSwap=createPlanningOverlayService({service,readPlanningRows:async()=>[['Audit ID','Status','Assigned to','Auditor_UID','Planning JSON'],['STALE','Accepted','a@example.com','a',JSON.stringify([{date:'2027-01-11',start:'09:00',end:'10:00'}])]],listCanonicalAuditors:async()=>auditors,readCanonicalSwaps:async()=>({ok:true,rows:[staleSwap]}),readInactiveSwapEvidence:async()=>{evidenceReads++;throw Error('UNEXPECTED_EVIDENCE_READ')}});
assert.equal(Object.values((await activeSwap.period(staleQuery)).auditDetails)[0].date,'2027-01-12');
assert.equal(evidenceReads,0,'Active SWAP replacement must retain existing behavior');
console.log('PASS: planning overlay period, manager overview, authorization, fail closed');
