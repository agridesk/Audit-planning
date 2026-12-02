import assert from 'node:assert/strict';
import {createAvailabilityDefaultsService20,createDefaultsRosterSource20} from './availability-defaults-reconcile-20.js';
import {createFirestoreAvailabilityAdapter} from './availability-firestore-adapter-20.js';
import {resolveAvailabilityPeriod} from './availability-resolver-20.js';

const config={complete:true,epoch:'migration-1',timezone:'Europe/Amsterdam',scriptTimezone:'Europe/Amsterdam'};
const headers=['Auditor_UID','Name','Email','Active','Role','Blocked weekdays'];
let meta={revision:1,updateTime:'roster-1',rowCount:1,headers,defaultsConfig20:config};
const rows=[{key:'uid-1',rowIndex:1,cells:['uid-1','Name','login@example.com','YES','auditor','Mo,We']}];
const source=createDefaultsRosterSource20({
 async readMeta(){return structuredClone(meta);},
 async readTable(){return {meta:structuredClone(meta),headers,rows:structuredClone(rows)};}
});
const base={auditorId:'uid-1',version:1,blocks:[
 {id:'manual',state:'SOFT',date:'2026-12-14',start:'08:00',end:'18:00'},
 {id:'provisional',state:'PROVISIONAL',date:'2026-12-16',start:'09:00',end:'12:00'},
 {id:'audit',state:'COMMITTED',date:'2026-12-18',start:'09:00',end:'12:00'}
],overrides:[{id:'yes',date:'2026-12-09',wholeDay:true}],baselineExceptions:[],baselineReleases:[],recurring:[],
 metadata:{changes:[],confirmation:{availabilityVersion:1}},defaultsV1:{complete:true,epoch:'migration-1',entries:[
 {date:'2026-11-25',status:'DEFAULT_AUDITOR_BLOCKED_SOFT',start:'08:00',end:'18:00'},
 {date:'2026-12-05',status:'CALENDAR',start:'09:00',end:'17:00'}
]}};
let stored=structuredClone(base),calls=0,race=false;
const adapter={
 async read(){return structuredClone(stored);},
 async compareAndSwapWithRoster(id,version,next,roster){
  calls++;
  if(race||roster.updateTime!==meta.updateTime||roster.revision!==meta.revision||stored.version!==version||stored.planningLease)return false;
  stored=structuredClone(next);return true;
 }
};
const env={K_SERVICE:'ams-fase12-dev',AMS_DEV_FIRESTORE_AVAILABILITY_DEFAULTS_ENABLED:'true'};
const service=createAvailabilityDefaultsService20({env,projectId:'audit-management-system-dev',adapter,readRoster:source,now:()=>new Date('2026-12-02T07:00:00Z')});
const disabled=createAvailabilityDefaultsService20({env:{},adapter,readRoster:source});
await assert.rejects(()=>disabled.reconcile('uid-1'),/DEFAULTS_SERVICE_DISABLED/);
assert.equal(calls,0);
const result=await service.reconcile('uid-1');
assert.equal(result.changed,true);
const entries=stored.defaultsV1.entries;
assert.equal(entries.find(x=>x.date==='2026-12-05').start,'09:00');
assert.equal(entries.find(x=>x.date==='2026-12-05').status,'DEFAULT_WEEKEND_SOFT');
assert.deepEqual(entries.find(x=>x.date==='2026-12-06'),{date:'2026-12-06',status:'DEFAULT_WEEKEND_SOFT',start:'08:00',end:'18:00'});
assert(entries.some(x=>x.date==='2027-12-01'));
assert(!entries.some(x=>x.date==='2027-12-04'));
for(const date of ['2026-11-25','2026-12-09','2026-12-14','2026-12-16'])assert(!entries.some(x=>x.date===date));
assert.deepEqual(stored.blocks,base.blocks);
assert.deepEqual(stored.overrides,base.overrides);
assert.equal(stored.metadata.confirmation.availabilityVersion,1);
assert.equal(stored.metadata.changes.at(-1).action,'RECONCILE_DEFAULTS');
assert.equal((await service.reconcile('uid-1')).changed,false);
assert.equal(calls,1);
let segments=resolveAvailabilityPeriod({fromDate:'2026-12-06',toDate:'2026-12-06',explicitDefaultsV1:stored.defaultsV1})[0].segments;
assert.deepEqual(segments.map(x=>[x.start,x.end,x.state]),[['00:00','08:00','FREE'],['08:00','18:00','SOFT'],['18:00','24:00','FREE']]);
segments=resolveAvailabilityPeriod({fromDate:'2026-12-06',toDate:'2026-12-06',explicitDefaultsV1:stored.defaultsV1,overrides:[{date:'2026-12-06',wholeDay:true}],blocks:[{date:'2026-12-06',state:'COMMITTED',start:'10:00',end:'12:00'}]})[0].segments;
assert(segments.some(x=>x.state==='COMMITTED'));
assert(!segments.some(x=>x.state==='SOFT'));
segments=resolveAvailabilityPeriod({fromDate:'2026-12-06',toDate:'2026-12-06',explicitDefaultsV1:stored.defaultsV1,overrides:[{date:'2026-12-06',wholeDay:true}],blocks:[{id:'manual',date:'2026-12-06',state:'SOFT',start:'10:00',end:'11:00'}]})[0].segments;
assert(segments.some(x=>x.state==='SOFT'&&x.start==='10:00'&&x.end==='11:00'&&x.sourceIds.includes('manual')));
assert.throws(()=>resolveAvailabilityPeriod({fromDate:'2026-12-06',toDate:'2026-12-06',explicitDefaultsV1:{complete:true,epoch:'x',entries:[{date:'2026-12-06',status:'UNKNOWN',start:'08:00',end:'18:00'}]}}),/DEFAULTS_PROVENANCE_INVALID/);
assert.throws(()=>resolveAvailabilityPeriod({fromDate:'2026-12-06',toDate:'2026-12-06',explicitDefaultsV1:{complete:true,epoch:'x',entries:[{date:'2026-12-06',status:'CALENDAR',wholeDay:true}]}}),/DEFAULTS_PROVENANCE_INVALID/);
const legacy=resolveAvailabilityPeriod({fromDate:'2026-12-06',toDate:'2026-12-06',defaultsV1:stored.defaultsV1})[0].segments;
assert(legacy.some(x=>x.state==='SOFT'&&x.start==='00:00'&&x.end==='24:00'));
rows[0].cells[3]='NO';meta={...meta,revision:2,updateTime:'roster-2'};
stored.defaultsV1.entries.push({date:'2026-12-09',status:'CALENDAR',start:'08:00',end:'18:00'});
stored.defaultsV1.entries.push({date:'2026-12-16',status:'DEFAULT_AUDITOR_BLOCKED_SOFT',start:'08:00',end:'18:00'});
stored.defaultsV1.entries.push({date:'2026-12-14',status:'DEFAULT_AUDITOR_BLOCKED_SOFT',start:'08:00',end:'18:00'});
stored.defaultsV1.entries.push({date:'2026-12-18',status:'CALENDAR',start:'08:00',end:'18:00'});
stored.defaultsV1.entries.push({date:'2028-01-02',status:'DEFAULT_WEEKEND_SOFT',start:'08:00',end:'18:00'});
await service.reconcile('uid-1');
assert.deepEqual(stored.defaultsV1.entries.map(x=>x.date),['2026-12-09','2026-12-14','2026-12-16','2026-12-18']);
assert.deepEqual(stored.blocks,base.blocks);
assert.deepEqual(stored.overrides,base.overrides);
stored=structuredClone(base);race=true;
await assert.rejects(()=>service.reconcile('uid-1'),/DEFAULTS_VERSION_CONFLICT/);
assert.deepEqual(stored,base);
race=false;stored.planningLease={token:'lease'};
await assert.rejects(()=>service.reconcile('uid-1'),/PLANNING_LEASE_ACTIVE/);
stored=structuredClone(base);delete stored.defaultsV1;
await assert.rejects(()=>service.reconcile('uid-1'),/DEFAULTS_MIGRATION_REQUIRED/);
stored=structuredClone(base);stored.recurring=[{weekday:5,start:'00:00',end:'24:00'}];
await assert.rejects(()=>service.reconcile('uid-1'),/DEFAULTS_RECURRING_MIGRATION_REQUIRED/);
rows[0].cells[3]='YES';rows[0].cells[5]='Th';stored=structuredClone(base);
stored.blocks=[];stored.overrides=[];stored.defaultsV1.entries=[];
const leap=createAvailabilityDefaultsService20({env,projectId:'audit-management-system-dev',adapter,readRoster:source,now:()=>new Date('2028-02-29T12:00:00Z')});
await leap.reconcile('uid-1');
assert(stored.defaultsV1.entries.some(x=>x.date==='2029-03-01'));
assert(!stored.defaultsV1.entries.some(x=>x.date>'2029-03-01'));
meta={...meta,stale:true};
await assert.rejects(()=>source(),/DEFAULTS_ROSTER_INCOMPLETE/);

// Exercise the real Firestore transaction adapter, including a concurrent roster edit.
const enc=v=>v===null?{nullValue:null}:typeof v==='string'?{stringValue:v}:typeof v==='number'?{integerValue:String(v)}:
 typeof v==='boolean'?{booleanValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}};
const root='projects/audit-management-system-dev/databases/(default)/documents';
let rosterRevision=1,rosterStamp='r1',doc=structuredClone(base),docStamp='d1',duringCommit=false,rollbackCount=0;
const response=(status,body={})=>({status,ok:status>=200&&status<300,json:async()=>body});
async function fetchImpl(url,init={}){
 const path=new URL(url).pathname,body=init.body?JSON.parse(init.body):{};
 if(path.endsWith(':beginTransaction'))return response(200,{transaction:'transaction-1'});
 if(path.endsWith(':batchGet'))return response(200,[
  {found:{name:root+'/ams_reference_20_dev_meta/auditors',updateTime:rosterStamp,fields:{payload:enc({revision:rosterRevision,stale:false})}}},
  {found:{name:root+'/ams_availability_20_dev/uid-1',updateTime:docStamp,fields:{payload:enc(doc)}}}
 ]);
 if(path.endsWith(':rollback')){rollbackCount++;return response(200);}
 if(path.endsWith(':commit')){
  assert.equal(body.transaction,'transaction-1');
  assert.equal(body.writes[0].currentDocument.updateTime,docStamp);
  if(duringCommit){rosterRevision++;rosterStamp='r2';return response(409);}
  doc.version++;docStamp='d2';return response(200,{writeResults:[{updateTime:docStamp}]});
 }
 throw Error('unexpected request');
}
const disabledAdapter=createFirestoreAvailabilityAdapter({projectId:'audit-management-system-dev',getToken:async()=>'token',fetchImpl});
await assert.rejects(()=>disabledAdapter.compareAndSwapWithRoster('uid-1',1,{...base,version:2},{revision:1,updateTime:'r1'}),/DEFAULTS_SERVICE_DISABLED/);
const firestore=createFirestoreAvailabilityAdapter({projectId:'audit-management-system-dev',getToken:async()=>'token',fetchImpl,defaultsEnabled:true});
const next={...base,version:2};
duringCommit=true;
assert.equal(await firestore.compareAndSwapWithRoster('uid-1',1,next,{revision:1,updateTime:'r1'}),false);
assert.equal(doc.version,1);
assert.equal(rollbackCount,1);
assert.equal(await firestore.compareAndSwapWithRoster('uid-1',1,next,{revision:1,updateTime:'r1'}),false);
duringCommit=false;
assert.equal(await firestore.compareAndSwapWithRoster('uid-1',1,next,{revision:2,updateTime:'r2'}),true);
doc.planningLease={token:'lease'};
assert.equal(await firestore.compareAndSwapWithRoster('uid-1',2,{...next,version:3},{revision:2,updateTime:'r2'}),false);
console.log('availability defaults reconcile and transactional preconditions passed');
