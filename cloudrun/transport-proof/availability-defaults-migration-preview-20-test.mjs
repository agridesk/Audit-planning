import assert from 'node:assert/strict';
import {planAvailabilityDefaultsMigration20} from './availability-defaults-migration-preview-20.js';
import {resolveAvailabilityPeriod} from './availability-resolver-20.js';

const row=(uid,date,available,status='',extra={})=>({
 Auditor_UID:uid,Auditor_Email:'untrusted@example.com',Date:date,Available:available,
 First_Audit_Start_Time:status?'08:00':'',First_Audit_End_Time:status?'18:00':'',Audit_ID_1:'',
 Second_Audit_Start_Time:'',Second_Audit_End_Time:'',Audit_ID_2:'',Status_1:status,Status_2:'',...extra
});
const target=id=>({auditorId:id,version:4,blocks:[],overrides:[],baselineExceptions:[],baselineReleases:[],recurring:[],
 metadata:{changes:[],historyComplete:true,lastAvailabilityChangeAt:null,lastAvailabilityChangeBy:null,confirmation:null}});
const snapshot=items=>({captureId:'capture-1',complete:true,stale:false,versionBefore:'revision-1',versionAfter:'revision-1',rowCount:items.length,items});
const input=()=>{
 const roster=[{auditorId:'uid-1',name:'First',email:'first@example.com',active:'YES',role:'auditor',blockedWeekdays:'Mo,We'},
  {auditorId:'uid-2',name:'Second',email:'second@example.com',active:'NO',role:'auditor',blockedWeekdays:''}];
 return {capture:{id:'capture-1',writerFenceVerified:true},epoch:'epoch-1',now:'2026-12-02T08:00:00Z',
  roster:snapshot(roster),targets:snapshot(roster.map(x=>target(x.auditorId))),planning:snapshot([]),
  availability:snapshot([
   row('uid-1','2026-12-05','NO','DEFAULT_WEEKEND_SOFT'),
   row('uid-1','2026-12-07','NO','CALENDAR'),
   row('uid-1','2026-12-12','YES'),
   row('uid-2','2027-01-02','NO','DEFAULT_WEEKEND_SOFT')
  ])};
};
const sourceInput=input(),beforeInput=JSON.stringify(sourceInput);
const plan=planAvailabilityDefaultsMigration20(sourceInput);
assert.equal(JSON.stringify(sourceInput),beforeInput);
assert.equal(plan.blocked,false);
assert.equal(plan.readOnly,true);
assert.equal(plan.writeApplied,false);
assert.match(plan.digest,/^[0-9a-f]{64}$/);
assert.deepEqual(plan.counts,{generated:3,calendar:1,free:1,manualSoft:0,audit:0,provisional:0,committed:0,recurring:1,cleanedDefaults:1});
assert.equal(plan.documents.length,2);
const first=plan.documents[0],second=plan.documents[1];
assert.equal(first.auditorId,'uid-1');assert.equal(first.expectedVersion,4);assert.equal(first.document.version,5);
assert.deepEqual(first.document.defaultsV1,{complete:true,epoch:'epoch-1',entries:[
 {date:'2026-12-05',status:'DEFAULT_WEEKEND_SOFT',start:'08:00',end:'18:00'},
 {date:'2026-12-07',status:'CALENDAR',start:'08:00',end:'18:00'}
]});
assert.equal(first.document.overrides.length,1);
assert.deepEqual({...first.document.overrides[0],id:'id'},{id:'id',fromDate:'2026-12-12',toDate:'2026-12-12',wholeDay:true});
assert.deepEqual(second.document.defaultsV1.entries,[]);
assert.equal(first.document.metadata.changes.at(-1).sourceDigest,plan.digest);
const day=resolveAvailabilityPeriod({fromDate:'2026-12-05',toDate:'2026-12-05',explicitDefaultsV1:first.document.defaultsV1,overrides:first.document.overrides})[0];
assert.deepEqual(day.segments.map(x=>[x.start,x.end,x.state]),[['00:00','08:00','FREE'],['08:00','18:00','SOFT'],['18:00','24:00','FREE']]);
assert.equal(planAvailabilityDefaultsMigration20(input()).digest,plan.digest);
const changed=input();changed.availability.versionBefore=changed.availability.versionAfter='revision-2';
assert.notEqual(planAvailabilityDefaultsMigration20(changed).digest,plan.digest);
const noIdentity=input();noIdentity.availability.items[0].Auditor_UID='';
let p=planAvailabilityDefaultsMigration20(noIdentity);
assert(p.blocked&&p.issues.some(x=>x.code==='LEGACY_AUDITOR_UID_UNRESOLVED'));
assert.deepEqual(p.documents,[]);
const wrongIdentity=input();wrongIdentity.availability.items[0].Auditor_UID='unknown';
assert(planAvailabilityDefaultsMigration20(wrongIdentity).issues.some(x=>x.code==='LEGACY_AUDITOR_UID_UNRESOLVED'));
const emailConflict=input();emailConflict.availability.items[0].Auditor_Email='second@example.com';
emailConflict.roster.items[1].email=emailConflict.roster.items[0].email;
assert.equal(planAvailabilityDefaultsMigration20(emailConflict).documents[0].auditorId,'uid-1');
const ambiguous=input();ambiguous.roster.items.push({...ambiguous.roster.items[0]});ambiguous.roster.rowCount++;
assert(planAvailabilityDefaultsMigration20(ambiguous).issues.some(x=>x.code==='ROSTER_UID_OR_RECURRING_INVALID'));
const badWeekday=input();badWeekday.roster.items[0].blockedWeekdays='Mo,unknown';
assert(planAvailabilityDefaultsMigration20(badWeekday).issues.some(x=>x.code==='ROSTER_UID_OR_RECURRING_INVALID'));
for(const change of [
 x=>{x.availability.complete=false;},
 x=>{x.planning.stale=true;},
 x=>{x.targets.versionAfter='other';},
 x=>{x.roster.captureId='other';},
 x=>{x.roster.rowCount++;},
 x=>{x.capture.writerFenceVerified=false;},
 x=>{delete x.planning;}
]){
 const x=input();change(x);const result=planAvailabilityDefaultsMigration20(x);
 assert(result.blocked);assert.deepEqual(result.documents,[]);
}
const unfenced=input();unfenced.capture.writerFenceVerified=false;
unfenced.availability.items.push(row('uid-1','2026-12-15','NO','MANUAL_AUDITOR_BLOCKED_SOFT',{Status_2:'USER_MANUAL'}));
unfenced.availability.rowCount++;
const diagnostic=planAvailabilityDefaultsMigration20(unfenced);
assert(diagnostic.blocked);assert.deepEqual(diagnostic.documents,[]);
assert.equal(diagnostic.counts.generated,3);assert.equal(diagnostic.counts.manualSoft,1);
assert(diagnostic.issues.some(x=>x.code==='CAPTURE_OR_CONFIG_UNVERIFIED'));
assert(diagnostic.issues.some(x=>x.code==='MANUAL_SOFT_MUTATION_UNMAPPED'));
const incomplete=input();incomplete.planning.stale=true;
incomplete.planning.items.push({auditorId:'uid-1',auditId:'missing-row',date:'2026-12-16',start:'09:00',end:'12:00',state:'COMMITTED'});
incomplete.planning.rowCount++;
const staleDiagnostic=planAvailabilityDefaultsMigration20(incomplete);
assert.deepEqual(staleDiagnostic.documents,[]);
assert(staleDiagnostic.issues.some(x=>x.code==='SOURCE_SNAPSHOT_INVALID'));
assert(staleDiagnostic.issues.some(x=>x.code==='CANONICAL_SLOT_WITHOUT_LEGACY_ROW'));
const duplicate=input();duplicate.availability.items.push({...duplicate.availability.items[0]});duplicate.availability.rowCount++;
assert(planAvailabilityDefaultsMigration20(duplicate).issues.some(x=>x.code==='LEGACY_DUPLICATE_AUDITOR_DATE'));
const unknown=input();unknown.availability.items[0].Unexpected='not understood';
assert(planAvailabilityDefaultsMigration20(unknown).issues.some(x=>x.code==='LEGACY_ROW_SHAPE_INVALID'));
const ambiguousCalendar=input();ambiguousCalendar.availability.items[1].Status_2='mystery';
assert(planAvailabilityDefaultsMigration20(ambiguousCalendar).blocked);
const yesCalendar=input();yesCalendar.availability.items[1].Available='YES';
p=planAvailabilityDefaultsMigration20(yesCalendar);
assert(p.issues.some(x=>x.code==='LEGACY_FREE_SHAPE_UNRECOGNIZED'));
assert(p.classifications.some(x=>x.kind==='FREE'&&x.date==='2026-12-07'));
assert.deepEqual(p.documents,[]);
const empty=input();empty.availability.items=[];empty.availability.rowCount=0;
assert(planAvailabilityDefaultsMigration20(empty).issues.some(x=>x.code==='SOURCE_DATA_EMPTY'));
const unknownInput=input();unknownInput.extra=true;
assert(planAvailabilityDefaultsMigration20(unknownInput).issues.some(x=>x.code==='PREVIEW_INPUT_SHAPE_INVALID'));
const unknownTarget=input();unknownTarget.targets.items[0].newUnknownField='x';
assert(planAvailabilityDefaultsMigration20(unknownTarget).issues.some(x=>x.code==='TARGET_DOCUMENT_INVALID'));
const manual=input();manual.availability.items.push(row('uid-1','2026-12-15','NO','MANUAL_AUDITOR_BLOCKED_SOFT',{Status_2:'USER_MANUAL'}));manual.availability.rowCount++;
p=planAvailabilityDefaultsMigration20(manual);
assert.equal(p.counts.manualSoft,1);
assert(p.issues.some(x=>x.code==='MANUAL_SOFT_MUTATION_UNMAPPED'));
assert.deepEqual(p.documents,[]);
const audits=input();
audits.availability.items.push(row('uid-1','2026-12-16','NO','Manager Planned',{First_Audit_Start_Time:'09:00',First_Audit_End_Time:'12:00',Audit_ID_1:'audit-1',
 Second_Audit_Start_Time:'13:00',Second_Audit_End_Time:'16:00',Audit_ID_2:'audit-2',Status_2:'Manager Planned'}));
audits.availability.rowCount++;
audits.planning.items.push({auditorId:'uid-1',auditId:'audit-1',date:'2026-12-16',start:'09:00',end:'12:00',state:'PROVISIONAL'},
 {auditorId:'uid-1',auditId:'audit-2',date:'2026-12-16',start:'13:00',end:'16:00',state:'COMMITTED'});
audits.planning.rowCount+=2;
p=planAvailabilityDefaultsMigration20(audits);
assert.equal(p.counts.audit,1);assert.equal(p.counts.provisional,1);assert.equal(p.counts.committed,1);
assert(p.classifications.some(x=>x.kind==='PROVISIONAL'));assert(p.classifications.some(x=>x.kind==='COMMITTED'));
assert(p.issues.some(x=>x.code==='AUDIT_DEFAULTS_PROTECTION_UNPROVEN'));assert.deepEqual(p.documents,[]);
audits.planning.items.push({...audits.planning.items[0]});audits.planning.rowCount++;
assert(planAvailabilityDefaultsMigration20(audits).issues.some(x=>x.code==='CANONICAL_AUDIT_SLOT_DUPLICATE'));
const mismatch=input();mismatch.planning.items.push({auditorId:'uid-1',auditId:'audit-1',date:'2026-12-16',start:'09:00',end:'12:00',state:'COMMITTED'});mismatch.planning.rowCount++;
assert(planAvailabilityDefaultsMigration20(mismatch).issues.some(x=>x.code==='CANONICAL_SLOT_WITHOUT_LEGACY_ROW'));
const recurring=input();recurring.targets.items[0].recurring.push({weekday:5,start:'00:00',end:'24:00'});
assert(planAvailabilityDefaultsMigration20(recurring).issues.some(x=>x.code==='TARGET_RECURRING_UNCLASSIFIED'));
const lease=input();lease.targets.items[0].planningLease={token:'lease'};
assert(planAvailabilityDefaultsMigration20(lease).issues.some(x=>x.code==='TARGET_PLANNING_LEASE_ACTIVE'));
console.log('availability UID migration preview classifications and fail-closed cases passed');
