import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAvailabilityDefaultsPreviewRoute20} from './availability-defaults-preview-route-20.js';
import {unverifiedAvailabilityCapture20,captureVersionedAvailabilitySheets20} from './availability-defaults-capture-20.js';
import {createAvailabilityFirestoreSnapshot20} from './availability-firestore-snapshot-20.js';

const env={K_SERVICE:'ams-fase12-dev',AMS_DEV_AVAILABILITY_MIGRATION_PREVIEW_ENABLED:'true'};
const privateEmail='secret-auditor@example.com';
const readTime='2026-12-02T08:00:00.123456Z';
let calls=[],actor={role:'manager',auditorId:'manager-uid'},capture={};
const fixture=()=>({
 roster:[['Auditor_UID','Auditor Name','Email','Active','Role','Blocked weekdays'],['uid-1','Private Name',privateEmail,'YES','auditor','Mo']],
 availability:[['Date','Auditor_UID','Auditor_Email','Available','First_Audit_Start_Time','First_Audit_End_Time','Audit_ID_1','Second_Audit_Start_Time','Second_Audit_End_Time','Audit_ID_2','Status_1','Status_2'],['2026-12-05','uid-1',privateEmail,'NO','08:00','18:00','','','','','DEFAULT_WEEKEND_SOFT','']],
 planning:[{auditId:'audit-1',revision:1,auditorId:'uid-1',snapshot:{status:'Accepted'},blocks:[{date:'2026-12-05',start:'08:00',end:'18:00'}]}],
 targets:[{auditorId:'uid-1',version:1,blocks:[],overrides:[],baselineExceptions:[],baselineReleases:[],recurring:[],metadata:{changes:[]}}]
});
const make=(overrides={})=>{
 const readSnapshot=overrides.readFirestoreSnapshot|| (async()=>{
  const sources={};
  for(const name of ['planning','targets']){
   calls.push(name);const value=capture[name]??[{email:privateEmail}];
   sources[name]=Array.isArray(value)?{...unverifiedAvailabilityCapture20(value),versionBefore:readTime,versionAfter:readTime}:value;
  }
  return {readTime,readTimeBounds:{before:readTime,after:readTime},...sources};
 });
 const readSheets=overrides.readSheets|| (async()=>{
  const out={};
  for(const name of ['availability','roster']){
   calls.push(name);
   const reader=overrides['read'+name[0].toUpperCase()+name.slice(1)];
   const value=reader?await reader():capture[name]??[{email:privateEmail,writerFenceVerified:true,versionBefore:'1',versionAfter:'1'}];
   out[name]=Array.isArray(value)?unverifiedAvailabilityCapture20(value):value;
  }
  out.firestore=await readSnapshot();
  return out;
 });
 return createAvailabilityDefaultsPreviewRoute20({
 isDev:true,projectId:'audit-management-system-dev',env,
 resolveIdentity:async()=>{calls.push('session');return actor;},
 now:()=>new Date('2026-12-02T08:00:00Z'),...overrides,readSheets:()=>readSheets(readSnapshot)
 });
};
async function request(handler,{method='GET',url='/api/v1/manager/availability-defaults-migration-preview'}={}){
 let code,headers,body;
 await handler({method,url},{writeHead(status,h){code=status;headers=h;},end(text){body=JSON.parse(text);}});
 return {code,headers,body};
}
let result=await request(make({env:{K_SERVICE:'ams-fase12-dev'}}));
assert.equal(result.code,404);assert.deepEqual(calls,[]);
result=await request(make({isDev:false}));assert.equal(result.code,404);assert.deepEqual(calls,[]);
result=await request(make({projectId:'other-project'}));assert.equal(result.code,404);assert.deepEqual(calls,[]);
result=await request(make({env:{...env,K_SERVICE:'other'}}));assert.equal(result.code,404);assert.deepEqual(calls,[]);
result=await request(make(),{method:'POST'});assert.equal(result.code,405);assert.deepEqual(calls,[]);
result=await request(make(),{url:'/api/v1/manager/availability-defaults-migration-preview?writerFenceVerified=true'});
assert.equal(result.code,400);assert.deepEqual(calls,[]);
actor=null;result=await request(make());assert.equal(result.code,401);assert.deepEqual(calls,['session']);
calls=[];actor={role:'auditor',auditorId:'uid-1'};result=await request(make());
assert.equal(result.code,403);assert.deepEqual(calls,['session']);
calls=[];actor={role:'manager'};result=await request(make());assert.equal(result.code,403);assert.deepEqual(calls,['session']);
calls=[];actor={role:'manager',auditorId:'manager-uid'};result=await request(make());
assert.equal(result.code,409);
assert.deepEqual(calls,['session','availability','roster','planning','targets']);
assert.equal(result.headers['cache-control'],'no-store');
assert.equal(result.body.blocked,true);assert.equal(result.body.readOnly,true);assert.equal(result.body.writeApplied,false);
assert.deepEqual(result.body.documents,[]);
assert(result.body.issues.some(x=>x.code==='WRITER_FENCE_AND_CAPTURE_VERSIONS_UNVERIFIED'));
assert.equal(result.body.issues.filter(x=>x.code==='SOURCE_SNAPSHOT_INVALID').length,4);
assert(!JSON.stringify(result.body).includes(privateEmail));
calls=[];capture=fixture();result=await request(make());
assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
assert.deepEqual(result.body.normalizedCounts,{availability:1,roster:1,planning:1,targets:1});
assert(result.body.issues.some(x=>x.code==='AUDIT_DEFAULTS_PROTECTION_UNPROVEN'));
assert.equal(result.body.unverifiedClassificationCounts.generated,1);
assert(result.body.issues.some(x=>x.code==='CANONICAL_SLOT_WITHOUT_LEGACY_ROW'&&x.stage==='planner'));
assert(!JSON.stringify(result.body).includes(privateEmail));
assert(!JSON.stringify(result.body).includes('Private Name'));
assert(!JSON.stringify(result.body).includes('uid-1'));
assert(!JSON.stringify(result.body).includes('audit-1'));
assert.equal(result.body.classificationAvailable,false);
capture=fixture();capture.availability[1][10]='MANUAL_AUDITOR_BLOCKED_SOFT';capture.availability[1][11]='USER_MANUAL';
result=await request(make());assert(result.body.issues.some(x=>x.code==='MANUAL_SOFT_MUTATION_UNMAPPED'));
assert.equal(result.body.unverifiedClassificationCounts.manualSoft,1);
assert(result.body.issues.some(x=>x.code==='MANUAL_SOFT_MUTATION_UNMAPPED'&&x.stage==='planner'));
assert.deepEqual(result.body.documents,[]);
capture=fixture();capture.availability[1][6]='audit-1';capture.availability[1][10]='Manager Planned';
result=await request(make());
assert.equal(result.body.unverifiedClassificationCounts.audit,1);
assert.equal(result.body.unverifiedClassificationCounts.committed,1);
assert(result.body.issues.some(x=>x.code==='AUDIT_DEFAULTS_PROTECTION_UNPROVEN'&&x.stage==='planner'));
assert.deepEqual(result.body.documents,[]);
capture.planning[0].blocks[0].end='17:00';
result=await request(make());
assert(result.body.issues.some(x=>x.code==='AUDIT_SLOT_NOT_EXACTLY_MATCHED'&&x.stage==='planner'));
assert.deepEqual(result.body.documents,[]);
assert(!JSON.stringify(result.body).includes('audit-1'));
capture=fixture();capture.planning={items:capture.planning,complete:true,stale:false,versionBefore:'v1',versionAfter:'v1'};
result=await request(make());assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
assert(result.body.issues.some(x=>x.code==='SOURCE_CAPTURE_INCOMPLETE'&&x.source==='planning'));
for(const patch of [{stale:true},{complete:false},{versionAfter:'v2'}]){
 capture=fixture();capture.planning={items:capture.planning,complete:true,stale:false,versionBefore:'v1',versionAfter:'v1',...patch};
 result=await request(make());assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
 assert(result.body.issues.some(x=>x.code==='SOURCE_CAPTURE_INCOMPLETE'&&x.source==='planning'));
}
capture=fixture();let writes=0;
const fakeAdapter={async snapshot(){return {readTime,readTimeBounds:{before:readTime,after:readTime},planning:{...unverifiedAvailabilityCapture20(capture.planning),versionBefore:readTime,versionAfter:readTime},targets:{...unverifiedAvailabilityCapture20(capture.targets),versionBefore:readTime,versionAfter:readTime}};},async compareAndSwap(){writes++;},async write(){writes++;}};
result=await request(make({readFirestoreSnapshot:()=>fakeAdapter.snapshot()}));
assert.equal(result.code,409);assert.equal(writes,0);assert.deepEqual(result.body.documents,[]);
// Matching or conflicting claimed versions and forged fence data are never evidence.
calls=[];capture={availability:[{versionBefore:'1',versionAfter:'2',writerFenceVerified:true}],roster:[{email:privateEmail}]};
result=await request(make());assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
assert(result.body.issues.some(x=>x.code==='WRITER_FENCE_AND_CAPTURE_VERSIONS_UNVERIFIED'));
assert(!JSON.stringify(result.body).includes(privateEmail));
calls=[];capture={availability:Array.from({length:2000},()=>({}))};
result=await request(make());assert.equal(result.code,409);
assert(result.body.issues.some(x=>x.code==='SOURCE_CAPTURE_INCOMPLETE'&&x.source==='availability'));
assert.deepEqual(result.body.documents,[]);
capture={availability:['x'.repeat(2*1024*1024)]};
result=await request(make());assert.equal(result.code,409);
assert(result.body.issues.some(x=>x.code==='SOURCE_CAPTURE_INCOMPLETE'&&x.source==='availability'));
capture={};result=await request(make({readRoster:async()=>{throw Error(privateEmail);}}));
assert.equal(result.code,503);assert.deepEqual(result.body.documents,[]);
assert.deepEqual(result.body.issues,[{code:'CAPTURE_READ_FAILED'}]);
assert(!JSON.stringify(result.body).includes(privateEmail));
result=await request(make({readFirestoreSnapshot:async()=>({readTime,readTimeBounds:{before:readTime,after:readTime},planning:{...unverifiedAvailabilityCapture20([]),versionBefore:readTime,versionAfter:readTime},targets:null})}));assert.equal(result.code,409);
assert(result.body.issues.some(x=>x.code==='SOURCE_CAPTURE_INCOMPLETE'&&x.source==='targets'));
capture=fixture();
const verified=Object.fromEntries(Object.entries(capture).map(([name,items])=>[name,
 {items,captureId:'shared',complete:true,stale:false,versionBefore:['planning','targets'].includes(name)?readTime:name+'-v1',versionAfter:['planning','targets'].includes(name)?readTime:name+'-v1',rowCount:items.length}]));
capture=verified;result=await request(make());assert.equal(result.code,409);
assert.deepEqual(result.body.documents,[]);
assert(result.body.issues.some(x=>x.code==='WRITER_FENCE_AND_CAPTURE_VERSIONS_UNVERIFIED'));
assert(!JSON.stringify(result.body).includes('shared'));assert(!JSON.stringify(result.body).includes('roster-v1'));
for(const patch of [{captureId:'other'}, {complete:false}, {stale:true}, {versionAfter:'later'}, {rowCount:99}, {versionBefore:{secret:privateEmail}}]){
 capture={...verified,roster:{...verified.roster,...patch}};result=await request(make());
 assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
 assert(result.body.issues.some(x=>['SOURCE_CAPTURE_ID_MISMATCH','SOURCE_EVIDENCE_INVALID'].includes(x.code)&&x.source==='roster'));
 assert(!JSON.stringify(result.body).includes(privateEmail));
}
capture={...verified,roster:{...verified.roster,writerFenceVerified:true}};
result=await request(make());assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
assert(result.body.issues.some(x=>x.code==='SOURCE_CAPTURE_INCOMPLETE'&&x.source==='roster'));
capture=fixture();let versionReads=0,sheetReads=0;
const readSheets=readFirestoreSnapshot=>captureVersionedAvailabilitySheets20({
 readVersion:async()=>{versionReads++;return '100';},
 readAvailability:async()=>{sheetReads++;return capture.availability;},
 readRoster:async()=>{sheetReads++;return capture.roster;},readFirestoreSnapshot
});
actor=null;result=await request(make({readSheets}));assert.equal(result.code,401);
assert.equal(versionReads,0);assert.equal(sheetReads,0);
actor={role:'manager',auditorId:'manager-uid'};result=await request(make({readSheets}));
assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
assert.equal(versionReads,2);assert.equal(sheetReads,2);
assert(result.body.issues.some(x=>x.code==='SOURCE_EVIDENCE_INVALID'&&x.source==='roster'));
let mismatchVersion=0;
result=await request(make({readSheets:readFirestoreSnapshot=>captureVersionedAvailabilitySheets20({
 readVersion:async()=>String(++mismatchVersion),readAvailability:async()=>capture.availability,readRoster:async()=>capture.roster,readFirestoreSnapshot
})}));
assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
assert.deepEqual(result.body.issues,[{code:'SHEET_CAPTURE_VERSION_CHANGED'}]);
result=await request(make({readSheets:readFirestoreSnapshot=>captureVersionedAvailabilitySheets20({
 readVersion:async()=>{throw Error(privateEmail);},readAvailability:async()=>[],readRoster:async()=>[],readFirestoreSnapshot
})}));
assert.equal(result.code,503);assert.deepEqual(result.body.documents,[]);assert(!JSON.stringify(result.body).includes(privateEmail));
capture=fixture();let fetchCalls=[],snapshotCalls=0,bracketCalls=0,order=[];
const root='projects/audit-management-system-dev/databases/(default)/documents';
const encode=value=>{
 if(value===null)return {nullValue:null};
 if(typeof value==='string')return {stringValue:value};
 if(typeof value==='number')return {integerValue:String(value)};
 if(typeof value==='boolean')return {booleanValue:value};
 if(Array.isArray(value))return {arrayValue:{values:value.map(encode)}};
 return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))}};
};
const fakeFetch=async(url,init)=>{
 order.push('firestore-query');
 fetchCalls.push({url,method:init.method,body:JSON.parse(init.body)});
 assert.equal(init.method,'POST');assert(url.endsWith('/documents:runQuery'));
 const query=JSON.parse(init.body).structuredQuery,collection=query.from[0].collectionId;
 const items=collection==='ams_planning_20_dev_audits'?capture.planning:capture.targets;
 const rows=items.slice(0,query.limit).map(item=>({
  document:{name:`${root}/${collection}/${item.auditId||item.auditorId}`,updateTime:'2026-12-02T07:59:59Z',fields:{payload:encode(item)}},readTime
 }));
 const json=JSON.stringify(rows.length?[...rows,{done:true}]:[{readTime},{done:true}]);
 const bytes=new TextEncoder().encode(json);
 return {ok:true,body:new ReadableStream({start(c){c.enqueue(bytes.slice(0,17));c.enqueue(bytes.slice(17));c.close();}})};
};
const snapshot=createAvailabilityFirestoreSnapshot20({projectId:'audit-management-system-dev',getToken:async()=>'fake',
 fetchImpl:fakeFetch,now:()=>Date.parse('2026-12-02T08:01:00Z')});
const integrated=make({readFirestoreSnapshot:async()=>{snapshotCalls++;return snapshot();},readSheets:readFirestoreSnapshot=>captureVersionedAvailabilitySheets20({
 readVersion:async()=>{bracketCalls++;order.push('drive');return '100';},
 readAvailability:async()=>{order.push('availability');return capture.availability;},
 readRoster:async()=>{order.push('roster');return capture.roster;},readFirestoreSnapshot
})});
actor=null;result=await request(integrated);assert.equal(result.code,401);
assert.equal(snapshotCalls,0);assert.equal(bracketCalls,0);assert.equal(fetchCalls.length,0);
actor={role:'manager',auditorId:'manager-uid'};result=await request(integrated);
assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);assert.equal(result.body.writeApplied,false);
assert.equal(snapshotCalls,1);assert.equal(bracketCalls,2);assert.equal(fetchCalls.length,5);
assert.deepEqual(order,['drive','availability','roster','firestore-query','firestore-query','firestore-query','firestore-query','firestore-query','drive']);
for(const i of [0,1,4])assert(!('readTime'in fetchCalls[i].body));
assert.equal(fetchCalls[2].body.readTime,readTime);assert.equal(fetchCalls[3].body.readTime,readTime);
assert.deepEqual(fetchCalls.slice(2,4).map(x=>x.body.structuredQuery.from[0].collectionId),['ams_planning_20_dev_audits','ams_availability_20_dev']);
assert(!JSON.stringify(result.body).includes(privateEmail));assert(!JSON.stringify(result.body).includes('uid-1'));
assert(!JSON.stringify(result.body).includes('audit-1'));assert(!JSON.stringify(result.body).includes(readTime));
const validSnapshot=await snapshot();
for(const patch of [
 {readTime:'different'},
 {readTimeBounds:{before:'2026-12-02T08:00:01Z',after:'2026-12-02T08:00:02Z'}},
 {readTimeBounds:{before:'2026-12-02T07:59:58Z',after:'2026-12-02T07:59:59Z'}},
 {targets:{...validSnapshot.targets,stale:true}},
 {planning:{...validSnapshot.planning,versionAfter:'different'}},
 {targets:{...validSnapshot.targets,complete:false}}
]){
 result=await request(make({readSheets,readFirestoreSnapshot:async()=>({...validSnapshot,...patch})}));
 assert.equal(result.code,409);assert.deepEqual(result.body.documents,[]);
 assert(result.body.issues.some(x=>['SOURCE_CAPTURE_INCOMPLETE','SOURCE_EVIDENCE_INVALID'].includes(x.code)));
}
result=await request(make({readSheets,readFirestoreSnapshot:async()=>{throw Error(privateEmail);}}));
assert.equal(result.code,503);assert.deepEqual(result.body.documents,[]);
assert.deepEqual(result.body.issues,[{code:'CAPTURE_READ_FAILED'}]);
assert(!JSON.stringify(result.body).includes(privateEmail));assert.equal(writes,0);
const source=await readFile(new URL('./server-r15.js',import.meta.url),'utf8');
assert(source.includes("u.pathname==='/api/v1/manager/availability-defaults-migration-preview'"));
assert(source.includes('await availabilityDefaultsPreview20(req,res);return;'));
assert(source.includes('readFirestoreSnapshot:()=>createAvailabilityFirestoreSnapshot20({projectId:project,getToken})()'));
assert(!source.includes('verifiedEmailAliases:'));
console.log('availability preview route auth, gating, capture and redaction passed');
