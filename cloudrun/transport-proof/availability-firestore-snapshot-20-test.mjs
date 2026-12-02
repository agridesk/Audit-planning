import assert from 'node:assert/strict';
import {createAvailabilityFirestoreSnapshot20,validateAvailabilitySnapshotTimeBounds20} from './availability-firestore-snapshot-20.js';
const project='audit-management-system-dev',root=`projects/${project}/databases/(default)/documents`;
const readTime='2026-12-02T08:00:00.123456Z',updateTime='2026-12-02T07:59:59.111222Z';
const enc=x=>{
 if(x===null)return {nullValue:null};
 if(typeof x==='string')return {stringValue:x};
 if(typeof x==='number')return {integerValue:String(x)};
 if(Array.isArray(x))return {arrayValue:{values:x.map(enc)}};
 return {mapValue:{fields:Object.fromEntries(Object.entries(x).map(([k,v])=>[k,enc(v)]))}};
};
const document=(collection,id)=>({name:`${root}/${collection}/${id}`,updateTime,fields:{payload:enc(collection.includes('audits')?
 {auditId:id,revision:1,snapshot:{status:'Accepted'},blocks:[]}:{auditorId:id,version:4,blocks:[],metadata:{changes:[]}})}});
const response=(rows,status=200)=>({ok:status===200,status,body:new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(JSON.stringify(rows)));c.close();}})});
function fixture(){
 const requests=[],state={mutate:null,status:200,failAt:0};
 const auditCollection='ams_planning_20_dev_audits',targetCollection='ams_availability_20_dev';
 const all={
  [auditCollection]:Array.from({length:201},(_,i)=>document(auditCollection,'audit-'+String(i).padStart(3,'0'))),
  [targetCollection]:[document(targetCollection,'uid-1'),document(targetCollection,'uid-2')]
 };
 const fetchImpl=async(url,init)=>{
  const body=JSON.parse(init.body);requests.push({url,method:init.method,headers:init.headers,body});
  assert.equal(init.method,'POST');assert(url.endsWith('/documents:runQuery'));assert.equal(init.headers.authorization,'Bearer fake');
  const q=body.structuredQuery,collection=q.from[0].collectionId;
  assert.deepEqual(q.orderBy,[{field:{fieldPath:'__name__'},direction:'ASCENDING'}]);
  const cursor=q.startAt?.values[0].referenceValue;
  if(cursor)assert.equal(q.startAt.before,false);
  const docs=(all[collection]||[]).filter(x=>!cursor||x.name>cursor).slice(0,q.limit);
  let rows=docs.map(d=>({document:structuredClone(d),readTime}));
  if(!rows.length)rows=[{readTime}];
  if(state.mutate)rows=state.mutate(rows,{body,request:requests.length});
  return response(rows,state.failAt===requests.length?state.status:200);
 };
 return {requests,state,all,run:createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',fetchImpl,now:()=>Date.parse('2026-12-02T08:01:00Z')})};
}
let f=fixture(),capture=await f.run();
assert.equal(capture.readTime,readTime);assert.equal(capture.planning.items.length,201);assert.equal(capture.targets.items.length,2);
assert.equal(capture.planning.complete,true);assert.equal(capture.planning.captureId,null);assert.equal(capture.planning.stale,null);
assert.equal(capture.targets.versionBefore,readTime);assert.equal(capture.targets.versionAfter,readTime);
assert.equal(capture.documentVersions.planning[0].updateTime,updateTime);
assert.deepEqual(capture.readTimeBounds,{before:readTime,after:readTime});
assert.equal(validateAvailabilitySnapshotTimeBounds20(capture),true);
for(const bad of [
 {before:'2026-12-02T08:00:00.123457Z',after:readTime},
 {before:readTime,after:'2026-12-02T08:00:00.123455Z'},
 {before:'invalid',after:readTime},
 {before:readTime,after:'2026-12-02T08:00:00.123456789Z'}
])assert.equal(validateAvailabilitySnapshotTimeBounds20({readTime,readTimeBounds:bad}),false);
assert.equal(f.requests.length,6);
for(const i of [0,1,5])assert(!('readTime'in f.requests[i].body));
for(const r of f.requests.slice(2,5))assert.equal(r.body.readTime,readTime);
assert.equal(f.requests[3].body.structuredQuery.startAt.values[0].referenceValue,`${root}/ams_planning_20_dev_audits/audit-199`);
assert.equal(f.requests[4].body.structuredQuery.from[0].collectionId,'ams_availability_20_dev');
f=fixture();
f.state.mutate=(rows,{request})=>{
 if(request===1)rows[0].readTime='2026-12-02T08:00:00.123455Z';
 if(request===6)rows[0].readTime='2026-12-02T08:00:00.123457Z';
 return rows;
};
capture=await f.run();
assert.deepEqual(capture.readTimeBounds,{before:'2026-12-02T08:00:00.123455Z',after:'2026-12-02T08:00:00.123457Z'});
f=fixture();
f.all.ams_planning_20_dev_audits=f.all.ams_planning_20_dev_audits.slice(0,1);
const nested=f.all.ams_planning_20_dev_audits[0];
nested.fields.payload=enc({auditId:'audit-000',revision:1,snapshot:{nested:[{values:['one','two']}]},blocks:[]});
nested.fields.planningCodec=enc({version:1,nestedArrayPaths:['["snapshot","nested",0]']});
f.state.mutate=rows=>[...rows,{readTime,done:true}];
capture=await f.run();assert.deepEqual(capture.planning.items[0].snapshot.nested,[['one','two']]);
const streamBody=text=>({ok:true,body:new ReadableStream({start(c){
 const bytes=new TextEncoder().encode(text);
 for(let offset=0;offset<bytes.length;offset+=11)c.enqueue(bytes.slice(offset,offset+11));
 c.close();
}})});
const wireRun=payloads=>createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',
 now:()=>Date.parse('2026-12-02T08:01:00Z'),fetchImpl:async()=>streamBody(payloads.shift())})();
const record=doc=>({document:doc,readTime});
const first=document('ams_planning_20_dev_audits','a'),second=document('ams_planning_20_dev_audits','b');
const seed=JSON.stringify([{readTime},{done:true}]);
const records=JSON.stringify([record(first),record(second),{done:true}],null,2);
capture=await wireRun([seed,seed,records,seed,seed]);
assert.deepEqual(capture.planning.items.map(x=>x.auditId),['a','b']);
for(const broken of [
 records.slice(0,-1),
 records.replace('},\n  {','}\n  {'),
 JSON.stringify(record(first))+'\n'+JSON.stringify(record(second))+'\n',
 JSON.stringify([{done:true}]),
 JSON.stringify([{readTime,document:null},{done:true}]),
 JSON.stringify([record(first),{done:true,error:{message:'failure'}}])
])await assert.rejects(wireRun([seed,seed,broken]),/SNAPSHOT_/);
assert.throws(()=>createAvailabilityFirestoreSnapshot20({projectId:'prod-project',getToken:async()=>''}),/SNAPSHOT_CONFIGURATION_INVALID/);
for(const mutate of [
 (rows,{request})=>{if(request===3)delete rows[0].readTime;return rows;},
 (rows,{request})=>{if(request===3)rows[0].readTime='2026-12-02T08:00:00.123457Z';return rows;},
 (rows,{request})=>{if(request===4)rows[0].document.name=`${root}/ams_planning_20_dev_audits/audit-199`;return rows;},
 (rows,{request})=>{if(request===3)rows[0].skippedResults=1;return rows;},
 (rows,{request})=>{if(request===3)delete rows[0].document.updateTime;return rows;},
 (rows,{request})=>{if(request===3)rows[0].document.updateTime='2026-12-02T08:00:01Z';return rows;},
 (rows,{request})=>{if(request===3)rows[0].document.name=`${root}/other/audit-000`;return rows;},
 (rows,{request})=>{if(request===3)rows[0].document.fields.planningCodec=enc({version:2,nestedArrayPaths:['["snapshot","nested",0]']});return rows;},
 (rows,{request})=>{if(request===3)rows.unshift({...rows[0],done:true});return rows;},
 (rows,{request})=>{if(request===1)rows[0].readTime='2026-12-02T08:00:00.123456789Z';return rows;},
 (rows,{request})=>{if(request===1)rows[0].readTime='2026-12-02T08:00:00.123457Z';return rows;},
 (rows,{request})=>{if(request===6)rows[0].readTime='2026-12-02T08:00:00.123455Z';return rows;}
]){
 f=fixture();f.state.mutate=mutate;await assert.rejects(f.run(),/SNAPSHOT_|PLANNING_FIRESTORE_/);
}
f=fixture();f.state.failAt=3;f.state.status=403;await assert.rejects(f.run(),/SNAPSHOT_QUERY_FAILED/);
f=fixture();f.all.ams_planning_20_dev_audits=[];f.all.ams_availability_20_dev=[];
capture=await f.run();assert.equal(capture.planning.rowCount,0);assert.equal(capture.targets.rowCount,0);
const expired=createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',
 now:()=>Date.parse('2026-12-02T09:00:01Z'),fetchImpl:async()=>response([{readTime}])});
await assert.rejects(expired(),/SNAPSHOT_READ_TIME_EXPIRED/);
const future=createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',
 now:()=>Date.parse('2026-12-02T07:59:59Z'),fetchImpl:async()=>response([{readTime}])});
await assert.rejects(future(),/SNAPSHOT_READ_TIME_EXPIRED/);
f=fixture();f.state.mutate=(rows,{request})=>request===3?[]:rows;
await assert.rejects(f.run(),/SNAPSHOT_RESPONSE_INVALID/);
f=fixture();f.all.ams_planning_20_dev_audits=Array.from({length:2001},(_,i)=>document('ams_planning_20_dev_audits','audit-'+String(i).padStart(4,'0')));
await assert.rejects(f.run(),/SNAPSHOT_ROW_LIMIT_EXCEEDED/);
f=fixture();
f.all.ams_planning_20_dev_audits=Array.from({length:220},(_,i)=>{
 const doc=document('ams_planning_20_dev_audits','audit-'+String(i).padStart(4,'0'));
 doc.fields.payload.mapValue.fields.padding=enc('x'.repeat(16000));return doc;
});
capture=await f.run();
assert.equal(capture.planning.rowCount,220);
assert.deepEqual(capture.planning.items.map(x=>x.auditId),f.all.ams_planning_20_dev_audits.map(x=>x.name.split('/').pop()));
const largeQueries=f.requests.filter(x=>x.body.readTime&&x.body.structuredQuery.from[0].collectionId==='ams_planning_20_dev_audits');
assert.equal(largeQueries[0].body.structuredQuery.limit,200);
assert.equal(largeQueries[1].body.structuredQuery.limit,100);
assert(!largeQueries[1].body.structuredQuery.startAt);
assert(largeQueries.every(x=>x.body.readTime===readTime));
f=fixture();
f.all.ams_planning_20_dev_audits=Array.from({length:2000},(_,i)=>document('ams_planning_20_dev_audits','audit-'+String(i).padStart(4,'0')));
f.state.mutate=(rows,{body})=>{
 if(body.readTime&&body.structuredQuery.limit>1&&body.structuredQuery.from[0].collectionId==='ams_planning_20_dev_audits')
  rows[0].document.fields.payload.mapValue.fields.padding=enc('x'.repeat(2*1024*1024));
 return rows;
};
capture=await f.run();
assert.equal(capture.planning.rowCount,2000);
assert(f.requests.filter(x=>x.body.readTime&&x.body.structuredQuery.from[0].collectionId==='ams_planning_20_dev_audits').length>2000);
f=fixture();
f.all.ams_planning_20_dev_audits=Array.from({length:2001},(_,i)=>document('ams_planning_20_dev_audits','audit-'+String(i).padStart(4,'0')));
f.state.mutate=(rows,{body})=>{
 if(body.readTime&&body.structuredQuery.limit>100)rows[0].document.fields.payload.mapValue.fields.padding=enc('x'.repeat(2*1024*1024));
 return rows;
};
await assert.rejects(f.run(),/SNAPSHOT_ROW_LIMIT_EXCEEDED/);
f=fixture();
f.state.mutate=(rows,{body})=>{
 if(body.readTime)rows[0].document.fields.payload.mapValue.fields.padding=enc('x'.repeat(2*1024*1024));
 return rows;
};
await assert.rejects(f.run(),/SNAPSHOT_PAGE_BYTES_EXCEEDED/);
assert(f.requests.some(x=>x.body.readTime&&x.body.structuredQuery.limit===1));
f=fixture();f.all.ams_planning_20_dev_audits=Array.from({length:1000},(_,i)=>document('ams_planning_20_dev_audits','audit-'+String(i).padStart(4,'0')));
f.state.mutate=(rows,{request})=>{if(request>1)rows[0].document.fields.payload.mapValue.fields.padding=enc('x'.repeat(1700000));return rows;};
await assert.rejects(f.run(),/SNAPSHOT_TOTAL_BYTES_EXCEEDED/);
const giant=new TextEncoder().encode(' '.repeat(2*1024*1024+1));
const big=createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',
 fetchImpl:async()=>({ok:true,body:new ReadableStream({start(c){c.enqueue(giant);c.close();}})})});
await assert.rejects(big(),/SNAPSHOT_PAGE_BYTES_EXCEEDED/);
const excessiveWire=new Uint8Array(24*1024*1024+1);
const wireBound=createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',
 fetchImpl:async()=>({ok:true,body:new ReadableStream({start(c){c.enqueue(excessiveWire);c.close();}})})});
await assert.rejects(wireBound(),/SNAPSHOT_WIRE_BYTES_EXCEEDED/);
const badJson=createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',
 fetchImpl:async()=>({ok:true,body:new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('['));c.close();}})})});
await assert.rejects(badJson(),/SNAPSHOT_RESPONSE_INVALID/);
const interrupted=createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'fake',
 fetchImpl:async()=>({ok:true,body:new ReadableStream({start(c){c.error(Error('interrupted'));}})})});
await assert.rejects(interrupted(),/interrupted/);
const noToken=createAvailabilityFirestoreSnapshot20({projectId:project,getToken:async()=>'',fetchImpl:async()=>{throw Error('unexpected fetch');}});
await assert.rejects(noToken(),/SNAPSHOT_AUTH_REQUIRED/);
console.log('Firestore readTime snapshot, pagination and bounds passed');
