import assert from 'node:assert/strict';
import {normalizeAvailabilityDefaultsCapture20,prepareAvailabilityDefaultsCapture20,unverifiedAvailabilityCapture20,captureVersionedAvailabilitySheets20,createAvailabilityWorkbookVersionReader20} from './availability-defaults-capture-20.js';

const rosterHeaders=['Auditor_UID','Auditor Name','Email','Active','Role','Blocked weekdays','Other'];
const availabilityHeaders=['Date','Auditor_UID','Auditor_Email','Available','First_Audit_Start_Time','First_Audit_End_Time','Audit_ID_1','Second_Audit_Start_Time','Second_Audit_End_Time','Audit_ID_2','Status_1','Status_2','Last_Updated'];
const row=(date,status='DEFAULT_WEEKEND_SOFT',second='',audit='')=>[date,'uid-1','private@example.com','NO','08:00','18:00',audit,'','','',status,second,''];
const doc={auditorId:'uid-1',version:4,blocks:[],overrides:[],baselineExceptions:[],baselineReleases:[],recurring:[],metadata:{changes:[]}};
const audit={auditId:'audit-1',revision:2,auditorId:'uid-1',snapshot:{status:'Accepted'},pendingOperationId:null,blocks:[{date:'2026-12-05',start:'08:00',end:'18:00'}]};
const fixture=()=>({
 roster:[rosterHeaders,['uid-1','Auditor Name','private@example.com','YES','auditor','Mo,We','unused'],[]],
 availability:[availabilityHeaders,row('2026-12-05'),['2026-12-06','uid-1','private@example.com','YES']],
 planning:[audit],targets:[doc]
});
let input=fixture(),before=JSON.stringify(input),result=normalizeAvailabilityDefaultsCapture20(input);
assert.equal(JSON.stringify(input),before);
assert.deepEqual(result.roster,[{auditorId:'uid-1',name:'Auditor Name',email:'private@example.com',active:'YES',role:'auditor',blockedWeekdays:'Mo,We'}]);
assert.equal(result.availability[0].Auditor_UID,'uid-1');
assert.equal(result.availability[1].Status_1,'');
assert.deepEqual(result.planning,[{auditorId:'uid-1',auditId:'audit-1',date:'2026-12-05',start:'08:00',end:'18:00',state:'COMMITTED'}]);
assert.deepEqual(result.targets,[doc]);
assert(result.issues.some(x=>x.code==='AUDIT_DEFAULTS_PROTECTION_UNPROVEN'));
input=fixture();input.planning=[{...audit,snapshot:{status:'Pending Approval'}}];
assert.equal(normalizeAvailabilityDefaultsCapture20(input).planning[0].state,'PROVISIONAL');
input=fixture();input.planning=[{...audit,snapshot:{status:'Rejected'},blocks:[]}];
assert.deepEqual(normalizeAvailabilityDefaultsCapture20(input).planning,[]);
const cases=[
 [x=>{x.roster[0]=[...rosterHeaders,'Auditor UID'];},'SOURCE_HEADERS_AMBIGUOUS'],
 [x=>{x.roster[1][0]='';},'ROSTER_UID_OR_RECURRING_INVALID'],
 [x=>{x.availability[1][1]='unknown';},'LEGACY_AUDITOR_UID_UNRESOLVED'],
 [x=>{x.availability.push([...x.availability[1]]);},'LEGACY_DUPLICATE_AUDITOR_DATE'],
 [x=>{x.availability[1][0]='12/05/2026';},'LEGACY_DATE_INVALID'],
 [x=>{x.availability[1][3]='maybe';},'LEGACY_AVAILABLE_INVALID'],
 [x=>{x.availability[1][10]='unknown';},'LEGACY_ROW_SEMANTICS_UNRECOGNIZED'],
 [x=>{x.availability[0]=[...availabilityHeaders,'Unrecognized'];x.availability[1]=[...x.availability[1],'value'];},'LEGACY_EXTRA_COLUMN_UNRECOGNIZED'],
 [x=>{x.availability[1]=row('2026-12-05','MANUAL_AUDITOR_BLOCKED_SOFT','USER_MANUAL');},'MANUAL_SOFT_MUTATION_UNMAPPED'],
 [x=>{x.availability[1]=row('2026-12-05','Manager Planned','','audit-1');},'AUDIT_DEFAULTS_PROTECTION_UNPROVEN'],
 [x=>{x.planning=[{...audit,auditorId:'missing'}];},'CANONICAL_AUDITOR_UID_UNRESOLVED'],
 [x=>{x.planning=[{...audit,snapshot:{status:'mystery'}}];},'CANONICAL_AUDIT_STATUS_UNKNOWN'],
 [x=>{x.planning=[{...audit,pendingOperationId:'pending'}];},'CANONICAL_AUDIT_UNVERIFIED'],
 [x=>{x.planning=[{...audit,removed:true,blocks:[]}];},'CANONICAL_AUDIT_INVALID'],
 [x=>{x.planning=[{...audit,snapshot:{status:'Accepted',auditId:'other'}}];},'CANONICAL_AUDIT_INVALID'],
 [x=>{x.planning=[{...audit,blocks:[audit.blocks[0],audit.blocks[0]]}];},'CANONICAL_AUDIT_SLOT_DUPLICATE'],
 [x=>{x.targets=[{...doc,auditorId:'other'}];},'TARGET_DOCUMENT_INVALID'],
 [x=>{x.targets=[];},'TARGET_DOCUMENT_MISSING'],
 [x=>{x.targets=[{...doc,recurring:[{}]}];},'TARGET_RECURRING_UNCLASSIFIED']
];
for(const [change,code] of cases){
 input=fixture();change(input);result=normalizeAvailabilityDefaultsCapture20(input);
 assert(result.issues.some(x=>x.code===code),code);
}
input=fixture();input.planning=[{...audit,blocks:Array.from({length:2001},(_,i)=>({date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),start:'08:00',end:'18:00'}))}];
result=normalizeAvailabilityDefaultsCapture20(input);
assert.equal(result.planning.length,2000);
assert(result.issues.some(x=>x.code==='CANONICAL_SLOT_LIMIT_EXCEEDED'));
const envelopes=()=>Object.fromEntries(Object.entries(fixture()).map(([name,items])=>[name,
 {items,captureId:'capture-1',complete:true,stale:false,versionBefore:name+'-v1',versionAfter:name+'-v1',rowCount:items.length}]));
let captured=envelopes();captured.planning.items=[];captured.planning.rowCount=0;
const prepared=prepareAvailabilityDefaultsCapture20(captured);
assert.equal(prepared.sharedId,'capture-1');assert.equal(prepared.sources.roster.complete,true);
assert.equal(prepared.sources.roster.rowCount,1);assert.equal(prepared.evidence.roster.rowCount,3);
assert.equal(prepared.sources.roster.versionBefore,'roster-v1');assert.equal(prepared.sources.roster.captureId,'capture-1');
for(const change of [
 x=>{x.roster.captureId=null;},x=>{x.roster.complete=false;},x=>{x.roster.stale=true;},
 x=>{x.roster.versionBefore='';},x=>{x.roster.versionAfter='new';},x=>{x.roster.rowCount++;},
 x=>{x.roster.captureId='different';},x=>{x.roster.versionBefore={secret:'not-a-version'};}
]){
 captured=envelopes();change(captured);const p=prepareAvailabilityDefaultsCapture20(captured);
 assert(p.issues.some(x=>['SOURCE_EVIDENCE_INVALID','SOURCE_CAPTURE_ID_MISMATCH'].includes(x.code)));
}
captured=envelopes();captured.roster.items[1][0]='';
assert.equal(prepareAvailabilityDefaultsCapture20(captured).sources.roster.complete,false);
captured=envelopes();delete captured.roster.stale;
assert.throws(()=>prepareAvailabilityDefaultsCapture20(captured),/SOURCE_CAPTURE_ENVELOPE_INVALID/);
captured=envelopes();captured.roster.versionBefore={secret:'private@example.com'};
assert.equal(prepareAvailabilityDefaultsCapture20(captured).sources.roster.versionBefore,null);
const unavailable=unverifiedAvailabilityCapture20([doc]);
assert.deepEqual({...unavailable,items:[]},{items:[],captureId:null,complete:false,stale:null,versionBefore:null,versionAfter:null,rowCount:1});
let order=[],writes=0,versions=['194','194'];
const readVersion=async()=>{order.push('version');return versions.shift();};
const readAvailability=async()=>{order.push('availability');return fixture().availability;};
const readRoster=async()=>{order.push('roster');return fixture().roster;};
const readFirestoreSnapshot=async()=>{order.push('firestore');return {readTime:'server'};};
let sheets=await captureVersionedAvailabilitySheets20({readVersion,readAvailability,readRoster,readFirestoreSnapshot});
assert.deepEqual(order,['version','availability','roster','firestore','version']);
assert.deepEqual(sheets.firestore,{readTime:'server'});
let finishSnapshot;
const pendingSnapshot=new Promise(resolve=>{finishSnapshot=resolve;});
let during=[];
const pending=captureVersionedAvailabilitySheets20({
 readVersion:async()=>{during.push('version');return '194';},
 readAvailability:async()=>{during.push('availability');return [];},
 readRoster:async()=>{during.push('roster');return [];},
 readFirestoreSnapshot:async()=>{during.push('firestore-start');await pendingSnapshot;during.push('firestore-end');return {};}
});
await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(during,['version','availability','roster','firestore-start']);
finishSnapshot();await pending;
assert.deepEqual(during,['version','availability','roster','firestore-start','firestore-end','version']);
let finishRoster;
const pendingRoster=new Promise(resolve=>{finishRoster=resolve;});
during=[];
const pendingSheets=captureVersionedAvailabilitySheets20({
 readVersion:async()=>{during.push('version');return '194';},
 readAvailability:async()=>[],readRoster:async()=>{await pendingRoster;during.push('roster-end');return [];},
 readFirestoreSnapshot:async()=>{during.push('firestore-end');return {};}
});
await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(during,['version','firestore-end']);
finishRoster();await pendingSheets;
assert.deepEqual(during,['version','firestore-end','roster-end','version']);
for(const name of ['availability','roster']){
 assert.equal(sheets[name].versionBefore,'194');assert.equal(sheets[name].versionAfter,'194');
 assert.equal(sheets[name].captureId,null);assert.equal(sheets[name].complete,false);assert.equal(sheets[name].stale,null);
}
versions=['194','195'];
await assert.rejects(captureVersionedAvailabilitySheets20({readVersion,readAvailability,readRoster,readFirestoreSnapshot}),/SHEET_CAPTURE_VERSION_CHANGED/);
for(const version of [null,'','1.1','-1',4,'x','1'.repeat(41)]){
 await assert.rejects(captureVersionedAvailabilitySheets20({readVersion:async()=>version,readAvailability,readRoster,readFirestoreSnapshot}),/SHEET_CAPTURE_VERSION_INVALID/);
}
await assert.rejects(captureVersionedAvailabilitySheets20({readVersion:async()=>{throw Error('access denied');},readAvailability,readRoster,readFirestoreSnapshot}),/access denied/);
versions=['194'];await assert.rejects(captureVersionedAvailabilitySheets20({readVersion,readAvailability,readRoster,readFirestoreSnapshot}),/SHEET_CAPTURE_VERSION_INVALID/);
versions=['194','194'];await assert.rejects(captureVersionedAvailabilitySheets20({readVersion,readAvailability,readRoster,readFirestoreSnapshot:async()=>{throw Error('snapshot failure');}}),/snapshot failure/);
assert.equal(writes,0);
let calls=0;
const meta=createAvailabilityWorkbookVersionReader20({spreadsheetId:'sheet-test',getToken:async()=>'fake-token',fetchImpl:async(url,init)=>{
 calls++;assert.equal(url,'https://www.googleapis.com/drive/v3/files/sheet-test?fields=version&supportsAllDrives=true');
 assert.equal(init.headers.authorization,'Bearer fake-token');assert.equal(init.method,undefined);
 return {ok:true,json:async()=>({version:'12345678901234567890'})};
}});
assert.equal(await meta(),'12345678901234567890');assert.equal(calls,1);
for(const spreadsheetId of [undefined,'','bad/id','bad?fields=version']){
 assert.throws(()=>createAvailabilityWorkbookVersionReader20({spreadsheetId,getToken:async()=>'',fetchImpl:async()=>{calls++;}}),/SHEET_VERSION_READER_CONFIGURATION_INVALID/);
}
assert.equal(calls,1);
for(const status of [401,403,404,429,500]){
 const reader=createAvailabilityWorkbookVersionReader20({spreadsheetId:'sheet-test',getToken:async()=>'fake',fetchImpl:async()=>({ok:false,status,json:async()=>({error:'secret'})})});
 await assert.rejects(reader(),/SHEET_VERSION_READ_FAILED/);
}
for(const body of [{},{version:1},{version:'NaN'},{version:'-1'}]){
 const reader=createAvailabilityWorkbookVersionReader20({spreadsheetId:'sheet-test',getToken:async()=>'fake',fetchImpl:async()=>({ok:true,json:async()=>body})});
 await assert.rejects(reader(),/SHEET_CAPTURE_VERSION_INVALID/);
}
await assert.rejects(createAvailabilityWorkbookVersionReader20({spreadsheetId:'sheet-test',getToken:async()=>'',
 fetchImpl:async()=>{throw Error('must not fetch');}})(),/SHEET_VERSION_AUTH_UNAVAILABLE/);
console.log('availability source normalization and blockers passed');
