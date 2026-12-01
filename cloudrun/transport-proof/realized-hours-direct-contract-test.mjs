import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createRealizedHoursAtomicService20,createRealizedHoursBatchProjector20} from './realized-hours-atomic-service-20.js';
const server=readFileSync(new URL('./server-r12.js',import.meta.url),'utf8');
const client=readFileSync(new URL('./manager-portal.js',import.meta.url),'utf8');
const dockerfile=readFileSync(new URL('./Dockerfile',import.meta.url),'utf8');
assert.match(dockerfile,/^COPY realized-hours-atomic-service-20\.js \.\/$/m,'The Cloud Run image must contain the atomic hours module');
const entry=readFileSync(new URL('../../EntryV5.js',import.meta.url),'utf8');
const route=server.split("u.pathname==='/api/v1/manager/realized-hours-direct'")[1]?.split("u.pathname==='/api/v1/manager/audit'")[0]||'';
assert.ok(route,'route missing');
for(const marker of ['innerSession(req)','ROLE_FORBIDDEN','REALIZED_HOURS_EXPECTED_VALUE_REQUIRED','DIRECT_SHEETS_ATOMIC','STALE_REALIZED_HOURS','REALIZED_HOURS_WRITE_IN_PROGRESS','PROD_REALIZED_HOURS_DIRECT_WRITER_DISABLED'])assert.ok(route.includes(marker),marker);
assert.ok(entry.includes("rawAction==='externalrealizedhours20'"),'GAS bridge missing');
assert.ok(route.includes('updateCells:')&&route.includes("fetch(root+':batchUpdate'"),'restored direct Sheets write missing');
assert.ok(route.includes('appendCells:')&&route.includes('auditTrail'),'atomic audit-trail batch missing');
assert.ok(client.includes('runRealizedHoursDirect(id,q,function(saved)'),'client should consume the durable receipt');
assert.ok(route.indexOf('REALIZED_HOURS_EXPECTED_VALUE_REQUIRED')<route.indexOf("fetch(root+':batchUpdate'"),'must reject missing expected value before write');
assert.ok(client.includes('readGridActionResult20(response,auditId,\'REALIZED_HOURS\',onCommitted)'));
assert.ok(client.includes('Refresh the completed audits before trying again.'));
assert.ok(route.includes('AUDIT_TRAIL_SIGNING_KEY_NOT_CONFIGURED'),'trail signing key must be mandatory');
assert.ok(server.includes("createHmac('sha256',WRITE_KEY)"),'trail must use configured signing key');
assert.ok(!route.includes("WRITE_KEY||'AMS_DEV'"),'hardcoded fallback signing key forbidden');
const events=[];
let finishCommit;
const atomic=createRealizedHoursAtomicService20({
 store:{readOutbox:async()=>null,readAudit:async()=>({revision:2,removed:true,snapshot:{status:'Completed'}}),
  commitRealizedHours:async input=>{
   assert.deepEqual(input.projectionPlan.projectionWrites,[{range:'Log realized audits!A2:D2',values:[['audit-1','Completed',5.25,'preserved']]}]);
   assert.equal(input.projectionPlan.appendIntents[0].values[0][2],'COMPLETED_HOURS_OVERRIDE');
   await new Promise(resolve=>{finishCommit=resolve;});
   events.push('committed');return {replayed:false};
  },markProjected:async()=>events.push('verified')},
 gate:{acquire:async()=>({token:'token'}),release:async()=>events.push('released')},
 prepareProjection:createRealizedHoursBatchProjector20({
  readArchive:async()=>{
   if(!events.includes('batch')){
    assert.deepEqual(events,[],'Sheets preparation can run while the commit is still pending');
    finishCommit();
   }
   return {state:events.includes('batch')?'MATCH':'READY'};
  },
  readTrail:async()=>({state:events.includes('batch')?'MATCH':'MISSING',count:1}),
  readTabs:async()=>{
   assert.equal(finishCommit,undefined,'Queue and tab reads start before the commit');
   return [{properties:{sheetId:10,title:'Log realized audits'}},{properties:{sheetId:20,title:'Notification Queue'}}];
  },
  writeBatch:async requests=>{
   assert.equal(requests.length,2);
   assert.deepEqual(requests[0].updateCells.start,{sheetId:10,rowIndex:1,columnIndex:2});
   assert.deepEqual(requests[0].updateCells.rows,[{values:[{userEnteredValue:{numberValue:5.25}}]}]);
   assert.equal(requests[1].appendCells.sheetId,20);
   events.push('batch');
  },verifyFence:async()=>{}
 }),
 readLog:async()=>[['Audit ID','Status','Hours dedicated','Other'],['audit-1','Completed',5,'preserved']],
 roster:async()=>[{role:'manager',active:true,email:'manager@example.test'}],signingKey:'test-key'
});
const actor={role:'manager',auditorId:'manager-1',email:'manager@example.test'};
const body={auditId:'audit-1',expectedHoursDedicated:5,hoursDedicated:5.25,requestId:'ad74b1de-173b-4dc7-ab85-4a322d4e0afd'};
const corrected=await atomic.commit({actor,body,onCommitted:receipt=>{assert.equal(receipt.newHoursDedicated,5.25);events.push('receipt');}});
assert.equal(corrected.projection,'PROJECTED');
assert.deepEqual(events,['committed','receipt','batch','verified','released']);
events.length=0;
finishCommit=undefined;
await assert.rejects(()=>atomic.commit({actor,body:{...body,expectedHoursDedicated:4}}),error=>error.message==='STALE_REALIZED_HOURS'&&error.writeOutcome==='NOT_COMMITTED');
assert.deepEqual(events,['released']);

const canonicalCompleted={auditId:'audit-1',revision:2,removed:true,claimIds:[],pendingOperationId:null,
 snapshot:{auditId:'audit-1',status:'Completed',hoursDedicated:5}};
async function canonicalCorrection({audit=canonicalCompleted,actors=[{role:'manager',active:true,
 auditorId:'manager-1',email:actor.email}],archiveHours=5}={}){
 const calls={commits:0,projections:0};
 const prepareProjection=Object.assign(async()=>async()=>{
  calls.projections++;return [{state:'MATCH',detail:[]},{state:'MATCH',count:0}];
 },{readInputs:async()=>({})});
 const service=createRealizedHoursAtomicService20({
  notificationFree:true,signingKey:'test-key',prepareProjection,
  store:{readOutbox:async()=>null,readAudit:async()=>audit,
   commitRealizedHours:async()=>{calls.commits++;return {replayed:false};},
   markProjected:async()=>{}},
  gate:{acquire:async()=>({token:'gate'}),release:async()=>{},
   uncertain:async()=>assert.fail('Validation failures cannot leave uncertain writes')},
  readLog:async()=>[['Audit ID','Status','Hours dedicated'],['audit-1','Completed',archiveHours]],
  roster:async()=>actors
 });
 try{return {result:await service.commit({actor,body}),calls};}
 catch(error){return {error,calls};}
}
const invalidCanonicalCases=[
 ['missing audit',{audit:null}],
 ['missing hours',{audit:{...canonicalCompleted,snapshot:{status:'Completed'}}}],
 ['nonfinite hours',{audit:{...canonicalCompleted,snapshot:{status:'Completed',hoursDedicated:NaN}}}],
 ['same email, wrong UID',{actors:[{role:'manager',active:true,auditorId:'different-manager',email:actor.email}]}]
];
const acceptedInvalid=[];
for(const [name,options] of invalidCanonicalCases){
 const outcome=await canonicalCorrection(options);
 if(!outcome.error){acceptedInvalid.push(name);continue;}
 assert.equal(outcome.error.message,name==='same email, wrong UID'?
  'REALIZED_HOURS_ACTIVE_MANAGER_REQUIRED':'REALIZED_HOURS_COMPLETED_CANONICAL_REQUIRED');
 assert.equal(outcome.error.writeOutcome,'NOT_COMMITTED');
 assert.deepEqual(outcome.calls,{commits:0,projections:0});
}
assert.deepEqual(acceptedInvalid,[],'Canonical mode must reject missing authority and email-based impersonation before writes');
const renamed=await canonicalCorrection({actors:[{role:'manager',active:true,
 auditorId:'manager-1',email:'old-manager@example.test'}]});
assert.equal(renamed.error,undefined);
assert.equal(renamed.result.projection,'PROJECTED','The same manager UID remains authorized after an email change');
assert.deepEqual(renamed.calls,{commits:1,projections:1});
const drifted=await canonicalCorrection({archiveHours:4});
assert.equal(drifted.error.message,'STALE_REALIZED_HOURS');
assert.deepEqual(drifted.calls,{commits:0,projections:0},'The archive is only a projection drift fence');
{
 const r4=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
 const start=r4.indexOf('async function lifecycleAuthorityPreflight20(');
 const end=r4.indexOf("\nasync function ",start+1);
 const source=r4.slice(start,end);
 assert.ok(start>0&&end>start);
 async function preview(owner,hoursDedicated){
  const capture=new AsyncLocalStorage(),headers=['Audit ID','Status'],before=['audit-1','Accepted'];
  const read=runInNewContext('('+source.trim()+')',{
   process:{env:{AMS_RUNTIME_ENV:'DEV',AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED:'true',
    AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:owner}},
   lifecyclePreviewContext20:capture,
   clean:value=>String(value??'').trim(),
   findAudit:()=>({sourceRow:2,h:headers,row:before}),
   normalizeLifecycleWriteset:async({writes})=>({projectionWrites:writes,projectionPreconditions:[]}),
   sheetsBatchGet:()=>assert.fail('Completion hours must come from the writer outcome, not the archive'),
   col:(h,names)=>h.findIndex(name=>names.includes(name)),
   val:(row,index)=>row[index]??'',directRowRevision:()=> 'a'.repeat(24)
  });
  return read({}, {auditId:'audit-1',authorityPreflight:true},'COMPLETE',async()=>{
   capture.getStore().planningRows=[headers,before];
   capture.getStore().writes.push({range:'Audit planning!A2:B2',values:[['audit-1','Completed']]});
   return {success:true,hoursDedicated};
  });
 }
 assert.equal((await preview('FIRESTORE',5)).canonicalSnapshot.hoursDedicated,5,
  'The actual COMPLETE preflight must preserve committed completion hours, not read them back from the archive');
 await assert.rejects(preview('FIRESTORE',undefined),/REALIZED_HOURS_COMPLETED_CANONICAL_REQUIRED/);
 assert.equal((await preview('SHEETS',undefined)).canonicalSnapshot.hoursDedicated,undefined,
  'Legacy-off preflight shape remains unchanged');
}
{
 const r15=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
 const start=r15.indexOf('const planningAtomicRealizedHours=');
 const wiring=r15.slice(start,r15.indexOf('\nfunction gridActionFailure20',start));
 assert.ok(start>0&&wiring.includes('createRealizedHoursBatchProjector20'));
 for(const enabled of [true,false]){
  let firestoreReads=0,sheetReads=0;
  const service=runInNewContext(wiring+'\nplanningAtomicRealizedHours;',{
   runtime:{isDev:true},planningAtomicEnabled:true,notificationFirestoreEnabled:enabled,
   planningAtomicStore:{},planningGlobalGate:{},
   planningAtomicProjector:{inspect(){}},planningAtomicAppendProjector:{inspect(){}},
   createRealizedHoursAtomicService20:options=>options,
   createRealizedHoursBatchProjector20:options=>options,
   getPlanningRoster:async()=>{firestoreReads++;return [];},
   getRoster:async()=>{sheetReads++;return [];},
   process:{env:{AMS_EXTERNAL_WRITE_BRIDGE_KEY:'test-key'}}
  });
  await service.roster();
  assert.equal(service.notificationFree,enabled);
  assert.equal(service.prepareProjection.notificationFree,enabled);
  assert.equal(firestoreReads,enabled?1:0,'Verified notification owner must use the existing Firestore UID roster');
  assert.equal(sheetReads,enabled?0:1,'Legacy-off keeps its existing roster without a canonical-mode Sheets read');
 }
}
console.log('PASS: restored DEV direct realized-hours contracts');
