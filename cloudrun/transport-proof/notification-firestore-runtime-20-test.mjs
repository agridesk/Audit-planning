import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
import {createPlanningAtomicCommandService} from './planning-atomic-command-service-20.js';
import {createNotificationCommitWriter20,createNotificationAppendRouter20,createNotificationWorker20,
 createResendNotificationTransport20,notificationOwnerEnabled20,notificationRowId20,
 NOTIFICATION_CONTRACT_20,withNotificationPostCommitDispatch20} from './notification-firestore-runtime-20.js';
import {buildDirectAuditorAcceptSheets20} from './auditor-accept-direct-sheets-20.mjs';
import {renderFrozenPlanningNotification20} from './notification-frozen-renderer-20.js';
import {notificationRendererSources20} from './notification-renderer-build-20.mjs';

const clone=structuredClone;
const encode=value=>value===null?{nullValue:null}:typeof value==='string'?{stringValue:value}:
 typeof value==='boolean'?{booleanValue:value}:typeof value==='number'?{integerValue:String(value)}:
 Array.isArray(value)?{arrayValue:{values:value.map(encode)}}:
 {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([key,item])=>[key,encode(item)]))}};
const decode=value=>'nullValue'in value?null:'stringValue'in value?value.stringValue:
 'booleanValue'in value?value.booleanValue:'integerValue'in value?Number(value.integerValue):
 'arrayValue'in value?(value.arrayValue.values||[]).map(decode):
 Object.fromEntries(Object.entries(value.mapValue.fields||{}).map(([key,item])=>[key,decode(item)]));
const response=(status,data)=>({status,ok:status>=200&&status<300,json:async()=>clone(data)});
function fakeFirestore(){
 const docs=new Map(),transactions=new Map();
 let revision=0,transactionId=0;
 const prefix='projects/audit-management-system-dev/databases/(default)/documents/';
 const db={
  docs,calls:[],failBefore:null,failAfter:false,
  put(key,value){docs.set(prefix+key,{name:prefix+key,fields:{payload:encode(value)},updateTime:'v'+(++revision)});},
  async fetch(url,init={}){
   assert.match(url,/^https:\/\/firestore\.googleapis\.com\//,'No real or non-Firestore I/O');
   db.calls.push({url,method:init.method});
   const path=decodeURIComponent(new URL(url).pathname).slice('/v1/'.length),input=init.body&&JSON.parse(init.body);
   if(path.endsWith(':beginTransaction')){
    const tx='tx'+(++transactionId);transactions.set(tx,clone(docs));return response(200,{transaction:tx});
   }
   if(path.endsWith(':commit')){
    if(db.failBefore?.(input.writes)){db.failBefore=null;throw Error('INJECTED_COMMIT_TIMEOUT');}
    for(const write of input.writes){
     const current=docs.get(write.update?.name||write.delete),precondition=write.currentDocument;
     if(precondition?.exists===false&&current||
        precondition?.updateTime&&precondition.updateTime!==current?.updateTime)
      return response(409,{error:{status:'ABORTED'}});
    }
    for(const write of input.writes){
     if(write.delete)docs.delete(write.delete);
     else docs.set(write.update.name,{...clone(write.update),updateTime:'v'+(++revision)});
    }
    if(db.failAfter){db.failAfter=false;throw Error('INJECTED_LOST_COMMIT_ACK');}
    return response(200,{commitTime:'2026-12-01T15:00:00Z',writeResults:input.writes.map(()=>({updateTime:'v'+revision}))});
   }
   const tx=new URL(url).searchParams.get('transaction'),source=tx?transactions.get(tx):docs;
   if(source.has(path))return response(200,source.get(path));
   if(path.split('/').length===6){
    const all=[...docs.values()].filter(doc=>doc.name.startsWith(path+'/')).sort((a,b)=>a.name.localeCompare(b.name));
    const params=new URL(url).searchParams,start=Number(params.get('pageToken')||0),size=Number(params.get('pageSize'));
    return response(200,{documents:all.slice(start,start+size),
     ...(start+size<all.length?{nextPageToken:String(start+size)}:{})});
   }
   return response(404,{});
  }
 };
 return db;
}
const policy={contract:NOTIFICATION_CONTRACT_20,version:1,environment:'DEV',mode:'TEST_TO_SELF',
 sendNotifications:true,testRecipient:'test@example.test',fromEmail:'planning@example.test',
 fromName:'Audit Planning',replyTo:'reply@example.test',rendererRules:{},scopeColors:{}};
const blocks=[{date:'2027-03-01',start:'09:00',end:'10:00'}];
const headers=['Audit ID','Auditor_UID','Status'],before=['audit-1','uid-1','Pending Planning'];
function planRows(event='AUDIT_PLANNED_BY_MANAGER'){
 const manager=event==='AUDIT_PLANNED_BY_MANAGER';
 const payload={eventType:event,auditId:'audit-1',company:'Example',companyUid:'company-1',
  auditorUid:'uid-1',auditorEmail:'auditor@example.test',auditorName:'Auditor',
  recipientRole:manager?'AUDITOR':'MANAGER',resultStatus:manager?'Approved':'Pending Approval',
  rendererProfile:manager?'RICH_OPERATIONAL':'MANAGER_APPROVAL_OPERATIONAL',
  scopes:['GAP'],blocks,plannedHours:1,
  config:{active:true,sendEmail:true,logOnly:false,consolidate:false,bufferMinutes:0,
   fromEmail:policy.fromEmail,fromName:policy.fromName,replyTo:policy.replyTo,
   templateFamily:manager?'RICH_OPERATIONAL':'MANAGER_APPROVAL_OPERATIONAL',templateKeyDefault:event}};
 return [
  ['2026-12-01 15:00','AUDIT_TRAIL','LIFECYCLE_STATUS_CHANGED','','audit-1','Example','Trail','Trail',0,'','trail-key','',
   JSON.stringify({payload:{type:'LIFECYCLE_STATUS_CHANGED',auditId:'audit-1',action:'PLAN'}})],
  ['2026-12-01 15:00','PENDING',event,manager?payload.auditorEmail:'manager@example.test','audit-1','Example','Planned','Body',0,'','mail-key','',JSON.stringify({payload})]
 ];
}
async function fixture({enabled=true,rows=planRows()}={}){
 const db=fakeFirestore();
 db.put('ams_planning_20_dev_notification_policy/active',policy);
 const store=createPlanningAtomicFirestoreStore({projectId:'audit-management-system-dev',getToken:async()=>'fake-token',
  fetchImpl:db.fetch,...(enabled?{notificationWriter:createNotificationCommitWriter20({render:renderFrozenPlanningNotification20})}:{})});
 await store.seed({auditId:'audit-1',auditorId:'uid-1',snapshot:{auditId:'audit-1',sourceRevision:'a'.repeat(24),headers,row:before},blocks:[]});
 let sheetCalls=0,projectionCalls=0,gateHeld=false;
 const legacy={async apply(){sheetCalls++;},async inspect(){sheetCalls++;return {state:'MATCH',count:rows.length};}};
 const appendProjector=enabled?createNotificationAppendRouter20({store,legacy}):legacy;
 const snapshot={auditId:'audit-1',sourceRevision:'b'.repeat(24),headers,row:['audit-1','uid-1','Approved'],assignedTo:'auditor@example.test'};
 const command=createPlanningAtomicCommandService({atomicStore:store,requireAuditorUid:enabled,gate:{
  acquire:async()=>{gateHeld=true;return {token:'gate'};},release:async()=>{gateHeld=false;},uncertain:async()=>{}
 },availabilityService:{acquirePlanningLease:async()=>({token:'lease',document:{}}),
  releasePlanningLease:async()=>{},markPlanningLeaseUncertain:async()=>{}},hardGate:()=>{},
  projector:{async apply(){projectionCalls++;},inspect:async()=>({state:'MATCH',detail:[]})},
  appendProjector,roster:async()=>[{role:'auditor',auditorId:'uid-1',email:'auditor@example.test'}],
  preflight:async()=>({success:true,authorityPreflight:true,auditId:'audit-1',
   expectedSourceRevision:'a'.repeat(24),sourceRowBefore:before,canonicalSnapshot:snapshot,
   projectionWrites:[],projectionPreconditions:[],notificationIntents:rows})});
 const request={actor:{role:'manager',auditorId:'manager-1'},
  body:{auditId:'audit-1',auditorUid:'uid-1',sourceRevision:'a'.repeat(24),blocks}};
 return {db,store,command,request,rows,snapshot,appendProjector,
  sheetCalls:()=>sheetCalls,projectionCalls:()=>projectionCalls,gateHeld:()=>gateHeld};
}
const providerReceipt={provider:'RESEND',id:'11111111-2222-3333-4444-555555555555',statusCode:200};
{
 const root=mkdtempSync(join(tmpdir(),'notification-renderer-eol-'));
 try{
  const dir=join(root,'cloudrun','transport-proof');
  mkdirSync(dir,{recursive:true});
  const builder=join(dir,'notification-renderer-build-20.mjs');
  copyFileSync(new URL('./notification-renderer-build-20.mjs',import.meta.url),builder);
  const names=['NotificationBuilder.js','NotificationRenderer_SharedHtmlHelpers.js',
   'NotificationRenderer_ManagerToAuditorPlanning.js','NotificationRenderer_AuditorToManagerApproval.js'];
  const expected=Object.fromEntries(names.map((name,index)=>{
   const source=`line ${index}\nother\rcharacter\nlast`;
   writeFileSync(join(root,name),index%2?source:source.replace(/\n/g,'\r\n'));
   return [name,source];
  }));
  const {notificationRendererSources20:readFixture}=await import(pathToFileURL(builder).href);
  assert.deepEqual(readFixture(),expected,'Renderer sources must normalize CRLF without altering other characters');
 }finally{rmSync(root,{recursive:true,force:true});}
}
assert.deepEqual(JSON.parse(readFileSync(new URL('./notification-renderer-sources-20.json',import.meta.url))),
 notificationRendererSources20(),'Packaged templates must exactly match their existing GAS source');
for(const owner of [undefined,'','SHEETS'])
 assert.equal(notificationOwnerEnabled20({AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:owner},{}),false);
for(const owner of ['FIRESTORE','UNKNOWN'])
 assert.throws(()=>notificationOwnerEnabled20({AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:owner},{}),/ACTIVATION/);
const gates={AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:'FIRESTORE',K_SERVICE:'ams-fase12-dev',RESEND_API_KEY:'fake',
 AMS_DEV_NOTIFICATION_GAS_FENCED_VERIFIED:'true',AMS_DEV_NOTIFICATION_CUTOVER_VERIFIED:'true'};
assert.equal(notificationOwnerEnabled20(gates,{isDev:true,atomicEnabled:true,projectId:'audit-management-system-dev'}),true);
assert.throws(()=>notificationOwnerEnabled20({...gates,RESEND_API_KEY:undefined,AMS_AUTH_RESEND_API_KEY:'auth-only'},
 {isDev:true,atomicEnabled:true,projectId:'audit-management-system-dev'}),/ACTIVATION/);

for(const event of ['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR']){
 const f=await fixture({rows:planRows(event)}),receipt=await f.command.commit(f.request);
 const id=notificationRowId20(f.rows[1]);
 assert.equal((await f.store.readNotification(id)).state,'QUEUED');
 assert.equal(f.sheetCalls(),0,'No canonical Sheets notification reads/writes');
 let calls=0;
 const send=createResendNotificationTransport20({apiKey:'fake',fetchImpl:async(url,init)=>{
  calls++;assert.equal(url,'https://api.resend.com/emails');
  const mail=JSON.parse(init.body);
  assert.deepEqual(mail.to,[policy.testRecipient]);assert.equal(mail.cc,undefined);assert.equal(mail.bcc,undefined);
  assert.match(mail.html,/Calendar/);assert.match(mail.text,/Original recipient/);
  assert.equal(init.headers['idempotency-key'],id);return response(200,{id:providerReceipt.id});
 }});
 const worker=createNotificationWorker20({store:f.store,send});
 const concurrent=await Promise.all([worker.run(id),worker.run(id)]);
 assert.equal(concurrent.filter(item=>item.state==='SENT').length,1);assert.equal(calls,1);
 assert.deepEqual((await f.store.readNotification(id)).receipt,providerReceipt);
 assert.equal((await worker.run(id)).replayed,true);assert.equal(calls,1);
 assert.equal((await f.command.commit(f.request)).operationId,receipt.operationId);
 assert.equal(f.projectionCalls(),1);assert.equal(f.sheetCalls(),0);
 const page=await worker.scan({limit:1});
 assert.equal(page.results.length,1);assert.ok(page.nextPageToken);
}
{
 const f=await fixture({enabled:false});
 await f.command.commit(f.request);assert.ok(f.sheetCalls()>0);
 assert.equal((await f.store.listNotifications()).entries.length,0);
}
for(const mutate of [
 rows=>{rows[1][1]='FAILED';},
 rows=>{rows[1][8]=1;},
 rows=>{const p=JSON.parse(rows[1][12]);p.payload.config.consolidate=true;rows[1][12]=JSON.stringify(p);},
 rows=>{rows[1][12]='{}';},
 rows=>{rows[0][4]='different';}
]){
 const rows=planRows();mutate(rows);const f=await fixture({rows});
 await assert.rejects(()=>f.command.commit(f.request),/NOTIFICATION_/);
 assert.equal((await f.store.listNotifications()).entries.length,0);
 assert.equal((await f.store.readAudit('audit-1')).revision,0);assert.equal(f.sheetCalls(),0);
}
{
 const f=await fixture();f.snapshot.row[1]='';
 await assert.rejects(()=>f.command.commit(f.request),/AUDITOR_UID_REQUIRED/);
 assert.equal((await f.store.listNotifications()).entries.length,0);
}
{
 const f=await fixture(),id=notificationRowId20(f.rows[1]);
 f.db.put('ams_planning_20_dev_notifications/'+id,{id,payloadDigest:'different'});
 await assert.rejects(()=>f.command.commit(f.request),/COLLISION_DIFFERENT_PAYLOAD/);
 assert.equal((await f.store.readAudit('audit-1')).revision,0);
}
{
 const f=await fixture();f.db.failAfter=true;
 await assert.rejects(()=>f.command.commit(f.request),/COMMIT_OUTCOME_UNKNOWN/);
 const id=notificationRowId20(f.rows[1]),entry=await f.store.readNotification(id);
 assert.equal(entry.state,'QUEUED','Lost planning ACK cannot lose the notification');
 let calls=0;
 const worker=createNotificationWorker20({store:f.store,send:async()=>{calls++;return providerReceipt;}});
 assert.equal((await worker.run(id)).state,'WAITING_FOR_PLANNING_PROJECTION');assert.equal(calls,0);
 const source=await f.store.readOutbox(entry.operationId);
 await f.appendProjector.apply({operationId:source.operationId,intents:source.snapshot.appendIntents});
 await f.store.markProjected({auditId:source.auditId,operationId:source.operationId,
  proof:{verified:true,auditId:source.auditId,rowHash:'c'.repeat(64)}});
 assert.equal((await worker.run(id)).state,'SENT');assert.equal(calls,1);
}
for(const [status,state] of [[400,'FAILED'],[408,'UNCERTAIN'],[429,'FAILED'],[500,'UNCERTAIN'],[200,'UNCERTAIN']]){
 const f=await fixture();await f.command.commit(f.request);
 let calls=0;
 const send=createResendNotificationTransport20({apiKey:'fake',fetchImpl:async()=>{
  calls++;return response(status,{id:'not-a-receipt'});
 }});
 const worker=createNotificationWorker20({store:f.store,send}),id=notificationRowId20(f.rows[1]);
 assert.equal((await worker.run(id)).state,state);
 assert.equal((await createNotificationWorker20({store:f.store,send}).run(id)).state,state);
 assert.equal(calls,1,'Definite and ambiguous failures are never retried automatically');
}
{
 const f=await fixture();await f.command.commit(f.request);
 let calls=0,time=1;
 const id=notificationRowId20(f.rows[1]),send=async()=>{calls++;return providerReceipt;};
 f.db.failBefore=writes=>writes.some(write=>write.update?.name.includes('_notifications/')&&
  decode(write.update.fields.payload).state==='SENT');
 await assert.rejects(()=>createNotificationWorker20({store:f.store,send,now:()=>time}).run(id),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal((await f.store.readNotification(id)).state,'DISPATCHING');
 time+=60001;
 assert.equal((await createNotificationWorker20({store:f.store,send,now:()=>time}).run(id)).state,'UNCERTAIN');
 assert.equal(calls,1,'Crash after provider receipt must never resend');
}
{
 const f=await fixture();await f.command.commit(f.request);const id=notificationRowId20(f.rows[1]);
 await f.store.changeNotification(id,current=>({...current,state:'CLAIMED',leaseToken:'dead',leaseUntil:1}));
 let calls=0;
 const worker=createNotificationWorker20({store:f.store,now:()=>100,send:async()=>{calls++;return providerReceipt;}});
 assert.equal((await worker.run(id)).state,'SENT');assert.equal(calls,1,'A pre-dispatch expired lease is recoverable');
}
{
 const f=await fixture();await f.command.commit(f.request);const id=notificationRowId20(f.rows[1]);
 f.db.put('ams_planning_20_dev_notification_policy/active',{...policy,version:2});
 await assert.rejects(()=>createNotificationWorker20({store:f.store,send:async()=>assert.fail('Policy bypass')}).run(id),/POLICY_CHANGED/);
 await assert.rejects(()=>f.appendProjector.apply({intents:[{range:'Notification Queue!A:M',values:[['historical']]}]}),/COMMITTED_INTENT_NOT_FOUND/);
}
{
 const f=await fixture();let sends=0;
 const command=withNotificationPostCommitDispatch20(f.command,{store:f.store,
  worker:createNotificationWorker20({store:f.store,send:async()=>{
   assert.equal(f.gateHeld(),false,'Dispatch must run outside the planning gate');
   sends++;return providerReceipt;
  }})});
 const result=await command.commit(f.request);
 assert.deepEqual(result.notificationDispatchStates,['RECORDED','SENT']);
 assert.equal(sends,1);await command.commit(f.request);assert.equal(sends,1);
}
{
 const f=await fixture();let reported='';
 const command=withNotificationPostCommitDispatch20(f.command,{store:f.store,
  worker:{async run(){throw Error('INJECTED_WORKER_READ_FAILURE');}},onError:code=>{reported=code;}});
 const result=await command.commit(f.request);
 assert.equal(result.success,true,'The already-projected planning receipt stays truthful');
 assert.equal(result.notificationRepairRequired,true);assert.match(reported,/RECONCILIATION_REQUIRED/);
}
{
 const h=['Audit ID','Status','Assigned to','Planning JSON','Last decision timestamp','Status since','Auditor_UID',
  'Last auditor decision','Last auditor decision timestamp','Auditor comment (last)','Company'];
 const row=['audit-1','Approved','auditor@example.test','{}','','','uid-1','','','','Example'];
 const revision=createHash('sha256').update(row.slice(0,7).join('|')).digest('hex').slice(0,24);
 const built=buildDirectAuditorAcceptSheets20({actor:{role:'AUDITOR',uid:'uid-1',email:'auditor@example.test'},
  auditId:'audit-1',expectedRevision:revision,values:{audit:[h,row],
   auditors:[['Auditor_UID','E-mail','Role','Active'],['uid-1','auditor@example.test','AUDITOR','YES']]},
  sheetIds:{audit:1,queue:2},stamp:'2026-12-01T15:00:00Z'});
 const queue=built.requests.find(request=>request.appendCells).appendCells.rows[0].values
  .map(cell=>cell.userEnteredValue.stringValue);
 const f=await fixture(),snapshot={auditId:'audit-1',headers:h,row,sourceRevision:'c'.repeat(24),
  appendIntents:[{range:'Notification Queue!A:M',values:[queue]}]};
 await f.store.commit({operationId:'actual-accept',auditId:'audit-1',action:'ACCEPT',actorId:'uid-1',
  auditorId:'uid-1',expectedRevision:0,nextSnapshot:snapshot,blocks:[]});
 assert.equal((await f.store.readNotification(notificationRowId20(queue))).state,'RECORDED');
}
console.log('Firestore notification runtime: committed PLAN -> atomic queue -> CAS claim -> Resend receipt -> SENT; replay, concurrency, failures, crashes, policy, UID, historical intake, legacy-off and zero notification Sheets I/O passed');
