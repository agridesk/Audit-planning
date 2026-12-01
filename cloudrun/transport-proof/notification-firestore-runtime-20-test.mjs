import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
import {createPlanningAtomicCommandService} from './planning-atomic-command-service-20.js';
import {createPlanningLifecycleAtomicService} from './planning-lifecycle-atomic-service-20.js';
import {createPlanningMultiLifecycleService} from './planning-multi-lifecycle-service-20.js';
import {createNotificationCommitWriter20,createNotificationAppendRouter20,createNotificationWorker20,
 createResendNotificationTransport20,notificationOwnerEnabled20,notificationRowId20,
 NOTIFICATION_CONTRACT_20,notificationPayloadDigest20,withNotificationPostCommitDispatch20} from './notification-firestore-runtime-20.js';
import {buildDirectAuditorAcceptSheets20,directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {createPlanningScopeExtensionJoint20} from './planning-scope-extension-joint-20.mjs';
import {createAtomicExtensionService20} from './planning-atomic-extension-service-20.js';
import {createScopeExtensionFirestoreStore20} from './model-c-scope-extension-firestore-store-20.mjs';
import {createScopeExtensionSheetsProjector20} from './model-c-scope-extension-sheets-projector-20.mjs';
import {createPlanningAtomicRecovery} from './planning-atomic-recovery-20.js';
import {renderFrozenPlanningNotification20} from './notification-frozen-renderer-20.js';
import {notificationRendererSources20} from './notification-renderer-build-20.mjs';
import {setNotificationCanonicalSource20,createNotificationCanonicalReadSource20,
 readNotificationCanonicalRanges20} from './notification-canonical-read-20.js';
import {findVerifiedEcasReceipt20} from './ecas-delivery-receipt-20.mjs';
import {buildEcasLifecycleOutbox20} from './ecas-lifecycle-outbox-20.mjs';
import {managerApprovalBlocks20,resolveManagerApprovalRecipient20} from './manager-approve-recipient-20.mjs';
import {createNotificationFirestoreOverview20} from './notification-firestore-overview-20.mjs';
import {createRealizedHoursAtomicService20,createRealizedHoursBatchProjector20} from './realized-hours-atomic-service-20.js';
import {createNotificationWakeup20} from './notification-firestore-wakeup-20.mjs';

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
 const docs=new Map(),transactions=new Map(),readSnapshots=new Map();
 let revision=0,transactionId=0,readId=0;
 const prefix='projects/audit-management-system-dev/databases/(default)/documents/';
 const fieldAt=(object,path)=>path.split('.').reduce((value,key)=>value?.[key],object);
 function select(object,paths){
  const result={};
  for(const path of paths){
   const keys=path.split('.'),value=fieldAt(object,path);
   if(value===undefined)continue;
   let node=result;
   for(const key of keys.slice(0,-1))node=node[key]??={};
   node[keys.at(-1)]=clone(value);
  }
  return result;
 }
 function matches(doc,where){
  if(!where)return true;
  if(where.compositeFilter)return where.compositeFilter.filters.every(filter=>matches(doc,filter));
  const filter=where.fieldFilter,value=fieldAt({payload:decode(doc.fields.payload)},filter.field.fieldPath);
  const expected=decode(filter.value);
  assert.ok(['EQUAL','GREATER_THAN','LESS_THAN_OR_EQUAL'].includes(filter.op));
  return filter.op==='EQUAL'?value===expected:typeof value==='number'&&
   (filter.op==='GREATER_THAN'?value>expected:value<=expected);
 }
 const db={
  docs,calls:[],failBefore:null,failAfter:false,
  put(key,value){docs.set(prefix+key,{name:prefix+key,fields:{payload:encode(value)},updateTime:'v'+(++revision)});},
  async fetch(url,init={}){
   assert.match(url,/^https:\/\/firestore\.googleapis\.com\//,'No real or non-Firestore I/O');
   db.calls.push({url,method:init.method,...(init.body?{body:JSON.parse(init.body)}:{})});
   const path=decodeURIComponent(new URL(url).pathname).slice('/v1/'.length),input=init.body&&JSON.parse(init.body);
   if(/:(runAggregationQuery|batchGet|runQuery)$/.test(path)){
    const readTime=input.readTime||new Date(Date.UTC(2026,11,1,16,0,0,++readId)).toISOString();
    if(!input.readTime)readSnapshots.set(readTime,clone(docs));
    const snapshot=readSnapshots.get(readTime);
    assert.ok(snapshot,'Overview must preserve its snapshot');
    const all=[...snapshot.values()].filter(doc=>doc.name.startsWith(prefix+'ams_planning_20_dev_notifications/'));
    if(path.endsWith(':runAggregationQuery')){
     const query=input.structuredAggregationQuery.structuredQuery;
     assert.deepEqual(query.from,[{collectionId:'ams_planning_20_dev_notifications'}]);
     return response(200,[{readTime,result:{aggregateFields:{count:{integerValue:String(all.filter(doc=>matches(doc,query.where)).length)}}}}]);
    }
    if(path.endsWith(':batchGet')){
     assert.ok(Array.isArray(input.mask?.fieldPaths),'Policy fake must honor the requested fieldmask');
     return response(200,input.documents.map(name=>{
      const doc=snapshot.get(name);
      if(!doc)return {readTime,missing:name};
      const selected=select({payload:decode(doc.fields.payload)},input.mask.fieldPaths);
      return {readTime,found:{name,fields:{payload:encode(selected.payload)}}};
     }));
    }
    const query=input.structuredQuery;
    assert.deepEqual(query.from,[{collectionId:'ams_planning_20_dev_notifications'}]);
    const ordered=all.filter(doc=>matches(doc,query.where)).sort((a,b)=>{
     for(const {field,direction} of query.orderBy){
      const read=doc=>field.fieldPath==='__name__'?doc.name:fieldAt({payload:decode(doc.fields.payload)},field.fieldPath);
      const av=read(a),bv=read(b),result=av<bv?-1:av>bv?1:0;
      if(result)return direction==='DESCENDING'?-result:result;
     }
     return 0;
    });
    const cursor=query.startAt?.values;
    const page=ordered.filter(doc=>!cursor||decode(doc.fields.payload).createdAt<Number(cursor[0].integerValue)||
     decode(doc.fields.payload).createdAt===Number(cursor[0].integerValue)&&doc.name<cursor[1].referenceValue);
    const rows=page.slice(0,query.limit).map(doc=>{
     const selected=select({payload:decode(doc.fields.payload)},query.select.fields.map(field=>field.fieldPath));
     return {readTime,document:{name:doc.name,createTime:readTime,updateTime:readTime,fields:{payload:encode(selected.payload)}}};
    });
    return response(200,rows.length?rows:[{readTime}]);
   }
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
 fromName:'Audit Planning',replyTo:'reply@example.test',rendererRules:{},scopeColors:{},eventConfigs:{}};
for(const event of ['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR'])
 policy.eventConfigs[event]={active:true,sendEmail:true,logOnly:false,consolidate:false,bufferMinutes:0,
  fromEmail:policy.fromEmail,fromName:policy.fromName,replyTo:policy.replyTo,
  templateFamily:event==='AUDIT_PLANNED_BY_MANAGER'?'RICH_OPERATIONAL':'MANAGER_APPROVAL_OPERATIONAL',
  templateKeyDefault:event};
const blocks=[{date:'2027-03-01',start:'09:00',end:'10:00'}];
const headers=['Audit ID','Auditor_UID','Status','Planning JSON','Company_UID','MPS Number','Auditor name','Company'];
const before=['audit-1','uid-1','Pending Planning','','company-1','MPS-1','Auditor','Example'];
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
 const status=rows[1]?.[2]==='AUDIT_PLANNED_BY_AUDITOR'?'Pending Approval':'Approved';
 const snapshot={auditId:'audit-1',sourceRevision:'b'.repeat(24),headers,
  row:['audit-1','uid-1',status,JSON.stringify({blocks}),'company-1','MPS-1','Auditor','Example'],
  status,blocks,assignedTo:'auditor@example.test'};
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
 const accepted=[];
 for(const scenario of ['missing-audit','missing-hours']){
  const f=await fixture(),auditKey='ams_planning_20_dev_audits/audit-1';
  if(scenario==='missing-audit')f.db.docs.delete('projects/audit-management-system-dev/databases/(default)/documents/'+auditKey);
  else f.db.put(auditKey,{auditId:'audit-1',revision:2,removed:true,claimIds:[],pendingOperationId:null,
   snapshot:{auditId:'audit-1',status:'Completed'}});
  const before=clone([...f.db.docs]),callOffset=f.db.calls.length;
  let error;
  try{
   await f.store.commitRealizedHours({auditId:'audit-1',operationId:'invalid-'+scenario,actorId:'manager-1',
    expectedRevision:scenario==='missing-audit'?null:2,oldHours:1,newHours:1.25,
    projectionPlan:{auditId:'audit-1',appendIntents:[]}});
  }catch(caught){error=caught;}
  if(!error){accepted.push(scenario);continue;}
  assert.equal(error.message,'REALIZED_HOURS_COMPLETED_CANONICAL_REQUIRED');
  assert.deepEqual([...f.db.docs],before,'Store must not create canonical authority from an archive-only correction');
  assert.ok(!f.db.calls.slice(callOffset).some(call=>call.url.endsWith(':commit')),'Invalid canonical state must never reach commit');
 }
 assert.deepEqual(accepted,[],'The owner-enabled store must independently reject missing canonical audit/hours');
}
async function assertStoredOverview(f){
 const stored=(await f.store.listNotifications({pageSize:100})).entries;
 const before=clone([...f.db.docs]);
 const read=createNotificationFirestoreOverview20({projectId:'audit-management-system-dev',
  getToken:async()=>'fake-token',fetchImpl:f.db.fetch});
 const overview=await read({limit:2}),entries=[...overview.queue.recentEntries];
 assert.equal(overview.complete,true);
 assert.equal(overview.queue.total,stored.length);
 let token=overview.queue.nextPageToken;
 while(token){
  const page=await read({limit:2,pageToken:token});
  entries.push(...page.queue.recentEntries);token=page.queue.nextPageToken;
 }
 assert.equal(entries.length,stored.length);
 for(const record of stored){
  const entry=entries.find(item=>item.id===record.id);
  assert.ok(entry,'Every unmodified store record must be visible');
  assert.equal(entry.kind,record.kind);
  assert.equal(entry.state,record.state);
  assert.equal(entry.createdAt,record.createdAt);
  assert.equal(entry.receipt.confirmed,record.state==='SENT');
  if(record.kind==='DIGEST')assert.equal(entry.dueAt,new Date(record.dueAt).toISOString());
  if(record.state==='SENT'){
   assert.equal(entry.finishedAt,new Date(record.finishedAt).toISOString());
   assert.equal(entry.receipt.deliveryMode,record.deliveryMode);
   assert.equal(entry.receipt.statusCode,record.receipt.statusCode);
  }
 }
 for(const state of Object.keys(overview.queue.statusCounts))
  assert.equal(overview.queue.statusCounts[state],stored.filter(record=>record.state===state).length);
 for(const kind of ['EVENT','DIGEST'])
  assert.equal(overview.queue.kindCounts[kind],stored.filter(record=>record.kind===kind).length);
 const text=JSON.stringify(overview);
 for(const privateValue of ['test@example.test','planning@example.test','reply@example.test',
  'auditor@example.test','manager@example.test','ecas@example.test','cb@example.test',providerReceipt.id,'eventConfigs','envelope'])
  assert.equal(text.includes(privateValue),false,'Overview must redact canonical policy and envelope: '+privateValue);
 assert.deepEqual([...f.db.docs],before,'Overview reads must not enrich or modify persisted writer/worker records');
 return overview;
}
{
 const root=mkdtempSync(join(tmpdir(),'notification-renderer-eol-'));
 try{
  const dir=join(root,'cloudrun','transport-proof');
  mkdirSync(dir,{recursive:true});
  const builder=join(dir,'notification-renderer-build-20.mjs');
  copyFileSync(new URL('./notification-renderer-build-20.mjs',import.meta.url),builder);
  const names=['NotificationBuilder.js','NotificationRenderer_SharedHtmlHelpers.js',
   'NotificationRenderer_ManagerToAuditorPlanning.js','NotificationRenderer_AuditorToManagerApproval.js',
   'NotificationRenderer_LifecycleDigest.js','NotificationRenderer_PlanningToClientDigest.js',
   'NotificationRenderer_ApprovalOperational.js','CB_Extension_Notifications_20.js'];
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
const wakeupEnv={...gates,AMS_DEV_NOTIFICATION_WAKEUP_SA_EMAIL:'notifications@example.iam.gserviceaccount.com',
 AMS_DEV_NOTIFICATION_WAKEUP_AUDIENCE:'https://notifications.example.run.app'};
function wakeupHandler(worker,{clock=Date.now,env=wakeupEnv,claims={},authStatus=200,...context}={}){
 let authCalls=0;
 const handler=createNotificationWakeup20({env,isDev:true,atomicEnabled:true,
  projectId:'audit-management-system-dev',worker,now:clock,...context,
  fetchImpl:async url=>{
   authCalls++;assert.match(url,/^https:\/\/oauth2\.googleapis\.com\/tokeninfo\?id_token=trusted-token$/);
   return response(authStatus,{aud:wakeupEnv.AMS_DEV_NOTIFICATION_WAKEUP_AUDIENCE,
    email:wakeupEnv.AMS_DEV_NOTIFICATION_WAKEUP_SA_EMAIL,email_verified:'true',
    iss:'https://accounts.google.com',exp:String(Math.floor(clock()/1000)+3600),sub:'scheduler-uid',...claims});
  }});
 return {handler,authCalls:()=>authCalls};
}
async function invokeWakeup(handler,{method='POST',authorization='Bearer trusted-token',...extra}={}){
 let status,body;
 await handler({method,headers:{authorization},...extra},{
  writeHead(value,headers){status=value;assert.equal(headers['cache-control'],'no-store');},
  end(value){body=JSON.parse(value);}
 });
 assert.ok(body,'The awaited handler must have completed its bounded response');
 return {status,body};
}

for(const event of ['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR']){
 const f=await fixture({rows:planRows(event)}),receipt=await f.command.commit(f.request);
 const id=notificationRowId20(f.rows[1]);
 assert.equal((await f.store.readNotification(id)).state,'QUEUED');
 await assertStoredOverview(f);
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
 await assertStoredOverview(f);
 assert.equal((await worker.run(id)).replayed,true);assert.equal(calls,1);
 assert.equal((await f.command.commit(f.request)).operationId,receipt.operationId);
 assert.equal(f.projectionCalls(),1);assert.equal(f.sheetCalls(),0);
 const page=await worker.scan({limit:1});
 assert.equal(page.results.length,0,'Due selection must exclude terminal history and recorded trails');
}
{
 const f=await fixture({enabled:false});
 await f.command.commit(f.request);assert.ok(f.sheetCalls()>0);
 assert.equal((await f.store.listNotifications()).entries.length,0);
}
for(const mutate of [
 rows=>{rows[1][1]='FAILED';},
 rows=>{rows[1][8]=1;},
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
for(const [status,state] of [[400,'FAILED'],[408,'UNCERTAIN'],[409,'UNCERTAIN'],[429,'FAILED'],[500,'UNCERTAIN'],[200,'UNCERTAIN']]){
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
for(const name of ['concurrent_idempotent_requests','invalid_idempotent_request']){
 const f=await fixture();await f.command.commit(f.request);
 const send=createResendNotificationTransport20({apiKey:'fake',fetchImpl:async()=>response(409,{name})});
 const worker=createNotificationWorker20({store:f.store,send});
 assert.equal((await worker.run(notificationRowId20(f.rows[1]))).state,'UNCERTAIN');
}
{
 const f=await fixture();await f.command.commit(f.request);
 const id=notificationRowId20(f.rows[1]);
 let calls=0,time=(await f.store.readNotification(id)).dueAt;
 const send=async()=>{calls++;return providerReceipt;};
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
 const clock=(await f.store.readNotification(id)).dueAt+1;
 const worker=createNotificationWorker20({store:f.store,now:()=>clock,send:async()=>{calls++;return providerReceipt;}});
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
const cfgFor=(event,templateFamily,digestGroup,recipientMode='AUDITOR')=>({
 active:true,sendEmail:true,logOnly:false,consolidate:templateFamily!=='RICH_OPERATIONAL',
 bufferMinutes:templateFamily==='RICH_OPERATIONAL'?0:10,digestGroup,templateFamily,
 templateKeyDefault:event,fromEmail:policy.fromEmail,fromName:policy.fromName,replyTo:policy.replyTo,
 recipientMode,recipientTarget:recipientMode==='EMAIL'?'ecas@example.test':'',
 requireReason:/CANCELLED|REJECTED/.test(event),includeComment:/CANCELLED|REJECTED/.test(event)
});
const lifecyclePolicy={...policy,timeZone:'Europe/Amsterdam',managerUid:'manager-1',eventConfigs:{...policy.eventConfigs,
 AUDIT_APPROVED:cfgFor('AUDIT_APPROVED','COMPACT_LIFECYCLE','LIFECYCLE_AUDITOR'),
 AUDIT_ACCEPTED:cfgFor('AUDIT_ACCEPTED','COMPACT_LIFECYCLE','LIFECYCLE_MANAGER','MANAGER'),
 AUDIT_CANCELLED_BY_MANAGER:cfgFor('AUDIT_CANCELLED_BY_MANAGER','RICH_OPERATIONAL','AUDITOR_OPERATIONAL'),
 AUDIT_REJECTED_BY_MANAGER:cfgFor('AUDIT_REJECTED_BY_MANAGER','RICH_OPERATIONAL','AUDITOR_OPERATIONAL'),
 ECAS_AUDIT_APPROVAL_DIGEST:cfgFor('ECAS_AUDIT_APPROVAL_DIGEST','EXTERNAL_OPERATIONAL','ECAS_OPERATIONAL','EMAIL'),
 ECAS_AUDIT_CANCELLED_DIGEST:cfgFor('ECAS_AUDIT_CANCELLED_DIGEST','EXTERNAL_OPERATIONAL','ECAS_OPERATIONAL','EMAIL'),
 ECAS_AUDIT_REJECTED_DIGEST:cfgFor('ECAS_AUDIT_REJECTED_DIGEST','EXTERNAL_OPERATIONAL','ECAS_OPERATIONAL','EMAIL')
}};
async function actualApproveRows(current){
 const source=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
 const handler=source.slice(source.indexOf('async function directManagerApprove('),
  source.indexOf('let directAcceptSheetIdsCache20='));
 let captured;
 const h=[...current.snapshot.headers,'Assigned to','Date - Planned','Hours planned'];
 const row=[...current.snapshot.row,current.snapshot.assignedTo,blocks[0].date,1];
 const context={process:{env:{AMS_RUNTIME_ENV:'DEV'}},createHash,managerApprovalBlocks20,resolveManagerApprovalRecipient20,
  clean:value=>String(value??'').trim(),dateOnly:value=>value,
  col:(head,names)=>head.findIndex(name=>names.some(wanted=>wanted.toLowerCase()===name.toLowerCase())),
  val:(values,index)=>index<0?'':String(values[index]??'').trim(),
  directStatusKey:value=>value.toUpperCase().replace(/[\s-]+/g,'_'),
  directRowRevision:()=>current.snapshot.sourceRevision,
  findAudit:()=>({h,row,sourceRow:2}),isoLocalStamp:()=>new Date().toISOString(),
  a1col:()=> 'K',scopeCatalog:()=>[],scopesForAudit:()=>['GAP'],
  withDirectManagerActionLock:async(_id,fn)=>fn(),
  sheetsBatchGet:async()=>[{values:[h,row]},
   {values:[['Auditor_UID','E-mail','Name'],['uid-1','auditor@example.test','Auditor']]},
   {values:[['Company_UID','MPS number'],['company-1','MPS-1']]},{values:[]}],
  sheetsValuesBatchUpdate:async()=>{},
  sheetsValuesAppend:async(range,rows)=>{assert.equal(range,'Notification Queue!A:M');captured=clone(rows);}
 };
 await runInNewContext('('+handler.trim()+')',context)({email:'manager@example.test'},
  {auditId:'audit-1',options:{reason:'Changed plan'}});
 return captured;
}
async function lifecycleCommand(f,action,{managerAccept=false,tamperExternal,omitExternal=false,realizedUid='uid-1'}={}){
 const current=await f.store.readAudit('audit-1'),terminal=['CANCEL','REJECT','COMPLETE'].includes(action);
 let externalEvidence;
 const preflight=async()=>{
  setNotificationCanonicalSource20(createNotificationCanonicalReadSource20(f.store));
  const [queue]=await readNotificationCanonicalRanges20(['Notification Queue!A1:M5000','Notification_Config!A1:Z200'],
   async()=>assert.fail('Canonical notification preflight must not call Sheets'),
   {AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:'FIRESTORE',AMS_RUNTIME_ENV:'DEV'},{auditIds:['audit-1']});
  externalEvidence=findVerifiedEcasReceipt20({auditId:'audit-1',queueRows:queue.values,expectedRecipient:'ecas@example.test'});
  const afterStatus=action==='CANCEL'?'Pending Planning':action==='REJECT'?'Rejected':action==='COMPLETE'?'Completed':'Accepted';
  const row=clone(current.snapshot.row);row[2]=afterStatus;
  if(terminal){row[1]='';row[3]='';}
  const next={...current.snapshot,row,status:afterStatus,
   assignedTo:terminal?'':current.snapshot.assignedTo,
   sourceRevision:createHash('sha256').update(current.snapshot.sourceRevision+action).digest('hex').slice(0,24),
   ...(action==='COMPLETE'?{hoursDedicated:1}:{})};
  const make=(event,payload,recipient='',trail=false)=>[
   new Date().toISOString().slice(0,16),trail?'AUDIT_TRAIL':'PENDING',event,recipient,'audit-1','Example',event,'Body',0,'',
   createHash('md5').update(action+event+current.snapshot.sourceRevision).digest('hex'),'',
   JSON.stringify({payload:{...payload,auditId:'audit-1'}})
  ];
  let rows=[make('LIFECYCLE_STATUS_CHANGED',{type:'LIFECYCLE_STATUS_CHANGED',action,reason:'Changed plan',
   ecasEvidenceStatus:externalEvidence.verified?'VERIFIED':externalEvidence.reason},'',true)];
  const events=action==='APPROVE'?['AUDIT_APPROVED','ECAS_AUDIT_APPROVAL_DIGEST']:
   action==='ACCEPT'?(managerAccept?['AUDIT_ACCEPTED','ECAS_AUDIT_APPROVAL_DIGEST']:[]):
   action==='COMPLETE'?[]:[action==='CANCEL'?'AUDIT_CANCELLED_BY_MANAGER':'AUDIT_REJECTED_BY_MANAGER'];
  for(const event of events){
   const external=event.startsWith('ECAS_');
   rows.push(make(event,{eventType:event,company:'Example',companyUid:'company-1',
    auditorUid:'uid-1',auditorEmail:'auditor@example.test',auditorName:'Auditor',
    recipientRole:external?'PLANNING':event==='AUDIT_ACCEPTED'?'MANAGER':'AUDITOR',
    rendererProfile:lifecyclePolicy.eventConfigs[event].templateFamily,
    resultStatus:afterStatus,config:lifecyclePolicy.eventConfigs[event],
    scopes:['GAP'],mpsNumber:'MPS-1',blocks,plannedHours:1,
    ...(terminal?{comment:'Changed plan',reason:'Changed plan'}:{})
   },external?'ecas@example.test':event==='AUDIT_ACCEPTED'?'manager@example.test':'auditor@example.test'));
  }
  if(action==='APPROVE')rows=await actualApproveRows(current);
  if(['CANCEL','REJECT'].includes(action)&&externalEvidence.verified&&!omitExternal){
   const external=buildEcasLifecycleOutbox20({auditId:'audit-1',action,reason:'Changed plan',transitionId:'transition-'+action,
    committedTransition:{committed:true,auditId:'audit-1',action},previousCommunication:{
     verified:true,receipt:externalEvidence.receipt,recipientEmail:externalEvidence.recipientEmail,
     schedule:externalEvidence.schedule}}).queueWrites[0];
   if(tamperExternal)tamperExternal(external.payload);
   const row=make(external.payload.eventType,external.payload,'ecas@example.test');
   row[10]=external.idempotencyKey;rows.push(row);
  }
  return {success:true,authorityPreflight:true,auditId:'audit-1',
   sourceRowBefore:clone(current.snapshot.row),expectedSourceRevision:current.snapshot.sourceRevision,
   canonicalSnapshot:next,projectionWrites:[{range:'Audit planning!A2:H2',values:[row]}],
   projectionPreconditions:[{range:'Audit planning!A2:H2',before:clone(current.snapshot.row)}],
   appendIntents:[{range:'Notification Queue!A:M',values:rows}],
   removedSourceRows:[{sourceRow:2}],successorSnapshots:[],
   ...(action==='COMPLETE'?{realizedAudit:{auditId:'audit-1',auditorUid:realizedUid,company:'Example',
    companyUid:'company-1',status:'Completed',completedAt:new Date().toISOString().slice(0,10),
    year:new Date().getUTCFullYear(),scopeSlots:['SCOPE_01']}}:{})};
 };
 const common={atomicStore:f.store,gate:{acquire:async()=>({token:'gate'}),release:async()=>{},uncertain:async()=>{}},
  projector:{apply:async()=>{},inspect:async()=>({state:'MATCH',detail:[]})},
  appendProjector:f.appendProjector,preflight,requireAuditorUid:true,
  roster:async()=>[{role:'auditor',auditorId:'uid-1',email:'auditor@example.test'}]};
 const service=['REJECT','COMPLETE'].includes(action)?createPlanningMultiLifecycleService(common):createPlanningLifecycleAtomicService(common);
 const request={actor:{role:'manager',auditorId:'manager-1'},action,
  body:{auditId:'audit-1',options:{expectedRevision:current.snapshot.sourceRevision,reason:'Changed plan'}}};
 const result=await service.commit(request);
 return {result,externalEvidence,service,request};
}
for(const [approval,nextAction] of [['APPROVE','CANCEL'],['APPROVE','REJECT'],['ACCEPT','CANCEL']]){
 const f=await fixture({rows:planRows(approval==='APPROVE'?'AUDIT_PLANNED_BY_AUDITOR':'AUDIT_PLANNED_BY_MANAGER')});
 f.db.put('ams_planning_20_dev_notification_policy/active',lifecyclePolicy);
 await f.command.commit(f.request);
 await lifecycleCommand(f,approval,{managerAccept:true});
 const entries=(await f.store.listNotifications({pageSize:100})).entries;
 const digests=entries.filter(entry=>entry.kind==='DIGEST');
 assert.equal(digests.length,2,'Compact lifecycle and ECAS keep independent digest ownership');
 await assertStoredOverview(f);
 let sends=0;
 const worker=createNotificationWorker20({store:f.store,now:()=>Date.now(),send:async()=>{sends++;return providerReceipt;}});
 for(const digest of digests)assert.equal((await worker.run(digest.id)).state,'BUFFERED');
 assert.equal(sends,0,'No digest may send before its existing window is due');
 const due=Math.max(...digests.map(entry=>entry.dueAt))+1;
 const dueWorker=createNotificationWorker20({store:f.store,now:()=>due,send:async()=>{sends++;return providerReceipt;}});
 for(const digest of digests)assert.equal((await dueWorker.run(digest.id)).state,'SENT');
 await assertStoredOverview(f);
 assert.equal(sends,2);
 const communication=await f.store.readNotificationCommunication('audit-1');
 assert.equal(communication.state,'REDIRECTED','TEST_TO_SELF is never genuine ECAS communication');
 assert.equal(communication.deliveryMode,'TEST_TO_SELF');
 const next=await lifecycleCommand(f,nextAction);
 assert.equal(next.result.success,true);
 assert.equal(next.externalEvidence.verified,false);
 assert.equal(next.externalEvidence.reason,'NO_SENT_ECAS_RECEIPT');
 const after=(await f.store.listNotifications({pageSize:100})).entries;
 assert.equal(after.filter(entry=>/ECAS_AUDIT_(CANCELLED|REJECTED)_DIGEST/.test(entry.event||'')).length,0);
 const notice=after.find(entry=>entry.event===(nextAction==='CANCEL'?'AUDIT_CANCELLED_BY_MANAGER':'AUDIT_REJECTED_BY_MANAGER'));
 assert.equal((await dueWorker.run(notice.id)).state,'SENT');
 await assertStoredOverview(f);
 assert.equal(f.sheetCalls(),0);
}
{
 const f=await fixture();f.db.put('ams_planning_20_dev_notification_policy/active',lifecyclePolicy);
 await f.command.commit(f.request);
 assert.equal((await lifecycleCommand(f,'ACCEPT')).result.success,true,'Auditor-ACCEPT trail remains a real supported workflow');
}
{
 const f=await fixture();f.db.put('ams_planning_20_dev_notification_policy/active',lifecyclePolicy);
 await f.command.commit(f.request);await lifecycleCommand(f,'ACCEPT');
 const completed=await lifecycleCommand(f,'COMPLETE'),audit=await f.store.readAudit('audit-1');
 assert.equal(audit.removed,true);assert.equal(audit.auditorId,null);assert.equal(audit.snapshot.row[1],'');
 const source=await f.store.readOutbox(completed.result.operationId);
 assert.equal(source.notificationContract.entries.length,1);
 const trail=await f.store.readNotification(source.notificationContract.entries[0].id);
 assert.equal(trail.state,'RECORDED');assert.equal(trail.auditorUid,'uid-1');
 assert.equal(trail.payload.auditorUid,audit.snapshot.realizedAudit.auditorUid);
 assert.equal((await completed.service.commit(completed.request)).replayed,true);
 assert.equal(f.sheetCalls(),0,'Completion must not append its trail to the legacy queue');
 const count=(await f.store.listNotifications({pageSize:100})).entries.length;
 let written=false;
 const archive=[['Audit ID','Status','Hours dedicated'],['audit-1','Completed',1]];
 const correction=createRealizedHoursAtomicService20({
  store:f.store,notificationFree:true,signingKey:'fake-test-key',
  gate:{acquire:async()=>({token:'gate'}),release:async()=>{},uncertain:()=>assert.fail('Unexpected uncertainty')},
  readLog:async()=>clone(archive),roster:async()=>[{role:'manager',active:true,auditorId:'manager-1',email:'manager@example.test'}],
  prepareProjection:createRealizedHoursBatchProjector20({
   notificationFree:true,readArchive:async()=>({state:written?'MATCH':'READY',detail:[]}),
   readTrail:()=>assert.fail('Administrative correction must not read the canonical or legacy notification queue'),
   readTabs:async()=>[{properties:{title:'Log realized audits',sheetId:10}}],
   verifyFence:async()=>{},writeBatch:async requests=>{
    assert.equal(requests.length,1);assert.equal(requests[0].appendCells,undefined);
    assert.equal(requests[0].updateCells.start.sheetId,10);written=true;archive[1][2]=1.25;
   }
  })
 });
 const request={actor:{role:'manager',auditorId:'manager-1',email:'manager@example.test'},
  body:{auditId:'audit-1',expectedHoursDedicated:1,hoursDedicated:1.25,
   requestId:'ad74b1de-173b-4dc7-ab85-4a322d4e0afd'}};
 const corrected=await correction.commit(request),journal=await f.store.readOutbox(corrected.operationId);
 assert.equal(corrected.projection,'PROJECTED');assert.deepEqual(journal.snapshot.appendIntents,[]);
 assert.equal(journal.snapshot.administrativeTrail.actorUid,'manager-1');
 assert.equal(journal.snapshot.administrativeTrail.trail[2],'COMPLETED_HOURS_OVERRIDE');
 assert.equal((await f.store.readAudit('audit-1')).snapshot.hoursDedicated,1.25);
 assert.equal((await f.store.listNotifications({pageSize:100})).entries.length,count);
 assert.equal((await correction.commit(request)).replayed,true);
 assert.equal(f.sheetCalls(),0);
}
{
 const f=await fixture();f.db.put('ams_planning_20_dev_notification_policy/active',lifecyclePolicy);
 await f.command.commit(f.request);await lifecycleCommand(f,'ACCEPT');
 const prior=await f.store.readAudit('audit-1');
 await assert.rejects(()=>lifecycleCommand(f,'COMPLETE',{realizedUid:'different-uid'}),
  /PLANNING_MULTI_REALIZED_AUDIT_OWNER_MISMATCH/);
 assert.deepEqual(await f.store.readAudit('audit-1'),prior,'Mismatched completion provenance cannot commit');
}
async function digestFixture(){
 const f=await fixture({rows:planRows('AUDIT_PLANNED_BY_AUDITOR')});
 f.db.put('ams_planning_20_dev_notification_policy/active',lifecyclePolicy);
 await f.command.commit(f.request);
 const approval=await lifecycleCommand(f,'APPROVE');
 const entries=(await f.store.listNotifications({pageSize:100})).entries;
 const event=entries.find(entry=>entry.event==='ECAS_AUDIT_APPROVAL_DIGEST');
 return {...f,approval:approval.result,event,group:await f.store.readNotification(event.deliveryId)};
}
async function secondDigestMember(f){
 const source=await f.store.readOutbox(f.approval.operationId),snapshot=clone(source.snapshot);
 snapshot.auditId='audit-2';snapshot.row[0]='audit-2';snapshot.sourceRevision='d'.repeat(24);
 for(const intent of snapshot.appendIntents)for(const row of intent.values){
  row[4]='audit-2';const payload=JSON.parse(row[12]);payload.payload.auditId='audit-2';row[12]=JSON.stringify(payload);
 }
 await f.store.seed({auditId:'audit-2',auditorId:'uid-1',blocks:[],snapshot});
 await f.store.commit({operationId:'second-approval',auditId:'audit-2',actorId:'manager-1',action:'APPROVE',
  auditorId:'uid-1',expectedRevision:0,nextSnapshot:snapshot,blocks:[]});
 await f.store.markProjected({auditId:'audit-2',operationId:'second-approval',
  proof:{verified:true,auditId:'audit-2',rowHash:createHash('sha256').update(JSON.stringify(snapshot.row)).digest('hex')}});
}
async function bufferedPlanningFixture(){
 const f=await fixture(),bufferedPolicy=clone(policy);
 bufferedPolicy.timeZone='Europe/Amsterdam';
 Object.assign(bufferedPolicy.eventConfigs.AUDIT_PLANNED_BY_MANAGER,{
  consolidate:true,bufferMinutes:10,digestGroup:'AUDITOR_OPERATIONAL'
 });
 f.db.put('ams_planning_20_dev_notification_policy/active',bufferedPolicy);
 await f.command.commit(f.request);
 const member=await f.store.readNotification(notificationRowId20(f.rows[1]));
 assert.equal(member.state,'BUFFERED');
 return {...f,member,group:await f.store.readNotification(member.deliveryId)};
}
{
 const f=await bufferedPlanningFixture();
 let clock=f.group.createdAt,sends=0,accept,started,finished=0;
 const providerStarted=new Promise(resolve=>{started=resolve;});
 const receipt=new Promise(resolve=>{accept=resolve;});
 const send=createResendNotificationTransport20({apiKey:'fake',fetchImpl:async(url,init)=>{
  sends++;assert.equal(url,'https://api.resend.com/emails');
  assert.equal(init.headers['idempotency-key'],f.group.id);
  assert.deepEqual(JSON.parse(init.body).to,[policy.testRecipient]);
  started();return receipt;
 }});
 const worker=()=>createNotificationWorker20({store:f.store,now:()=>clock,send});
 const beforeDue=wakeupHandler(worker(),{clock:()=>clock});
 assert.equal((await worker().run(f.group.id)).state,'BUFFERED');
 assert.equal((await invokeWakeup(beforeDue.handler)).body.examined,0);
 const quiet=f.db.calls.length;
 clock=f.group.dueAt;
 assert.equal(f.db.calls.length,quiet,'Advancing time without CPU/timers/requests performs no I/O');
 for(let index=0;index<5001;index++){
  for(const [state,dueAt,contract] of [['SENT',clock-1,NOTIFICATION_CONTRACT_20],
   ['QUEUED',clock+86400000,NOTIFICATION_CONTRACT_20],['QUEUED',clock-1,'LEGACY']]){
   const id=state+'-'+contract+'-'+index;
   f.db.put('ams_planning_20_dev_notifications/'+id,{id,contract,kind:'EVENT',state,dueAt,createdAt:clock-1000});
  }
 }
 const start=f.db.calls.length,first=wakeupHandler(worker(),{clock:()=>clock});
 // Exercise the real R15 route, not a test-only background dispatcher.
 const server=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
 assert.doesNotMatch(server,/notificationTick20|notificationTimer/);
 const routeStart=server.indexOf("  if(u.pathname==='/api/v1/internal/notifications20/wakeup'){");
 assert.ok(routeStart>0);
 const route=server.slice(routeStart,server.indexOf("  if(req.method==='POST'&&u.pathname==='/api/v1/internal/swap20/reconcile')",routeStart));
 const routed=(req,res)=>runInNewContext('(async()=>{'+route+'})()',{
  u:new URL('https://notifications.example.run.app/api/v1/internal/notifications20/wakeup'),
  notificationWakeup20:first.handler,req,res
 });
 const pending=invokeWakeup(routed,{body:{limit:999999,proof:{verified:true}}}).then(result=>{finished++;return result;});
 await providerStarted;
 assert.equal(finished,0,'The authenticated POST must await dispatch and durable receipt persistence');
 const requests=f.db.calls.slice(start);
 assert.equal(requests.filter(call=>call.url.endsWith(':runQuery')).length,3);
 assert.ok(requests.length<=15,'Before receipt: at most 15 Firestore requests despite >15000 irrelevant entries');
 assert.ok(!requests.some(call=>call.url.includes('_notifications?')),'Never list all notification history');
 for(const call of requests.filter(call=>call.url.endsWith(':runQuery'))){
  assert.equal(call.body.structuredQuery.limit,5,'Client input cannot enlarge a due query');
  assert.equal(call.body.structuredQuery.where.compositeFilter.filters.length,3);
 }
 const concurrent=wakeupHandler(worker(),{clock:()=>clock});
 assert.equal((await invokeWakeup(concurrent.handler)).body.examined,0,
  'A concurrent/restarted process must not select a live dispatch lease');
 accept(response(200,{id:providerReceipt.id}));
 const result=await pending;
 assert.equal(result.status,200);
 assert.ok(f.db.calls.length-start<=22,'Whole awaited delivery plus concurrent empty wakeup stays within 22 Firestore requests');
 assert.deepEqual(result.body.states,{SENT:1});
 assert.equal(result.body.examined,1);
 assert.equal(sends,1);
 assert.equal((await f.store.readNotification(f.group.id)).state,'SENT');
 assert.deepEqual((await f.store.readNotification(f.member.id)).receipt,providerReceipt);
 assert.doesNotMatch(JSON.stringify(result.body),/@|trusted-token|receipt|envelope|11111111/);
 const restart=wakeupHandler(worker(),{clock:()=>clock}),offset=f.db.calls.length;
 assert.equal((await invokeWakeup(restart.handler)).body.examined,0);
 assert.equal(f.db.calls.length-offset,3,'A repeat wakeup performs only three indexed due queries');
 assert.equal(sends,1);
}
{
 const f=await fixture();await f.command.commit(f.request);
 const id=notificationRowId20(f.rows[1]);
 let clock=(await f.store.readNotification(id)).dueAt,sends=0;
 const crashAfterClaim=createNotificationWorker20({store:{...f.store,async changeNotification(...args){
  const record=await f.store.changeNotification(...args);
  if(record?.state==='CLAIMED')throw Error('CRASH_AFTER_DURABLE_CLAIM');
  return record;
 }},now:()=>clock,send:()=>assert.fail('The crashed claimant must never reach the provider')});
 await assert.rejects(crashAfterClaim.run(id),/CRASH_AFTER_DURABLE_CLAIM/);
 const worker=()=>createNotificationWorker20({store:f.store,now:()=>clock,
  send:async()=>{sends++;return providerReceipt;}});
 assert.equal((await invokeWakeup(wakeupHandler(worker(),{clock:()=>clock}).handler)).body.examined,0);
 clock+=60001;
 const [one,two]=await Promise.all([1,2].map(()=>invokeWakeup(wakeupHandler(worker(),{clock:()=>clock}).handler)));
 assert.equal(one.status,200);assert.equal(two.status,200);
 assert.equal((await f.store.readNotification(id)).state,'SENT');
 assert.equal(sends,1,'Concurrent authenticated recovery wakeups must share the existing claim CAS');
}
for(const failure of ['lost-receipt','definite-rejection']){
 const f=await bufferedPlanningFixture();let clock=f.group.dueAt,sends=0;
 const send=async()=>{
  sends++;
  if(failure==='definite-rejection')throw Object.assign(Error('DEFINITE_REJECTION'),{deliveryRejected:true});
  return providerReceipt;
 };
 if(failure==='lost-receipt')f.db.failBefore=writes=>writes.some(write=>
  write.update&&decode(write.update.fields.payload).state==='SENT');
 const worker=()=>createNotificationWorker20({store:f.store,now:()=>clock,send});
 const first=await invokeWakeup(wakeupHandler(worker(),{clock:()=>clock}).handler);
 assert.equal(first.status,failure==='lost-receipt'?503:200);
 clock+=60001;
 const after=await invokeWakeup(wakeupHandler(worker(),{clock:()=>clock}).handler);
 assert.equal(after.status,200);
 assert.equal((await f.store.readNotification(f.group.id)).state,failure==='lost-receipt'?'UNCERTAIN':'FAILED');
 const repeat=await invokeWakeup(wakeupHandler(worker(),{clock:()=>clock}).handler);
 assert.equal(repeat.body.examined,0);
 assert.equal(sends,1,'Expired DISPATCHING becomes UNCERTAIN; neither UNCERTAIN nor FAILED may resend');
}
{
 const f=await fixture();await f.command.commit(f.request);
 const worker=createNotificationWorker20({store:f.store,send:()=>assert.fail('Denied wakeups must never reach the provider')});
 const offset=f.db.calls.length;
 for(const options of [
  {env:{...wakeupEnv,AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:undefined},status:404},
  {env:{...wakeupEnv,AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:'SHEETS'},status:404},
  {env:{...wakeupEnv,AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:'INVALID'},status:503},
  {env:{...wakeupEnv,AMS_DEV_NOTIFICATION_WAKEUP_SA_EMAIL:undefined},status:503},
  {env:{...wakeupEnv,AMS_DEV_NOTIFICATION_WAKEUP_AUDIENCE:'https://wrong.test/path'},status:503},
  {env:{...wakeupEnv,AMS_DEV_NOTIFICATION_WAKEUP_AUDIENCE:'https://wrong.test?query'},status:503},
  {env:{...wakeupEnv,RESEND_API_KEY:''},status:503},
  {env:{...wakeupEnv,AMS_DEV_NOTIFICATION_GAS_FENCED_VERIFIED:'false'},status:503},
  {isDev:false,status:503},{atomicEnabled:false,status:503},{projectId:'production-project',status:503}
 ]){
  const {status,...context}=options,test=wakeupHandler(worker,context);
  assert.equal((await invokeWakeup(test.handler)).status,status);
  assert.equal(test.authCalls(),0,'Owner/configuration rejection must precede all I/O');
 }
 const invalid=wakeupHandler(worker);
 for(const authorization of [undefined,'','Basic attacker','Bearer bad token']){
  assert.equal((await invokeWakeup(invalid.handler,{headers:{authorization,
   'x-goog-authenticated-user-email':wakeupEnv.AMS_DEV_NOTIFICATION_WAKEUP_SA_EMAIL}})).status,403);
 }
 assert.equal((await invokeWakeup(invalid.handler,{method:'GET'})).status,405);
 assert.equal(invalid.authCalls(),0,'GET and malformed/missing credentials perform zero I/O');
 for(const claims of [{email:'attacker@example.test'},{aud:'https://wrong.test'},{iss:'https://attacker.test'},
  {email_verified:false},{exp:'1'},{sub:''}]){
  const denied=wakeupHandler(worker,{claims});
  assert.equal((await invokeWakeup(denied.handler)).status,403);
  assert.equal(denied.authCalls(),1,'Only Google token verification may run for an invalid identity');
 }
 assert.equal((await invokeWakeup(wakeupHandler(worker,{authStatus:403}).handler)).status,403);
 assert.equal(f.db.calls.length,offset,'No rejected request may read Firestore or invoke a provider');
 const legacy=await fixture({enabled:false}),legacyOffset=legacy.db.calls.length;
 await assert.rejects(legacy.store.listDueNotifications({now:Date.now()}),/OWNER_REQUIRED/);
 assert.equal(legacy.db.calls.length,legacyOffset);
 for(const input of [{now:NaN},{now:Date.now(),limit:0},{now:Date.now(),limit:51}])
  await assert.rejects(f.store.listDueNotifications(input),/DUE_QUERY_INPUT_INVALID/);
 assert.equal(f.db.calls.length,offset);
}
for(const queryFailure of ['missing-index','corrupt-result']){
 const f=await bufferedPlanningFixture(),clock=f.group.dueAt;
 let queryCalls=0,otherCalls=0;
 const store=createPlanningAtomicFirestoreStore({projectId:'audit-management-system-dev',getToken:async()=>'fake-token',
  notificationWriter:createNotificationCommitWriter20({render:renderFrozenPlanningNotification20}),
  fetchImpl:async(url,init)=>{
   if(url.endsWith(':runQuery')){
    queryCalls++;
    if(queryFailure==='missing-index')return response(400,{error:{status:'FAILED_PRECONDITION'}});
    const raw=clone(f.db.docs.get('projects/audit-management-system-dev/databases/(default)/documents/ams_planning_20_dev_notifications/'+f.group.id));
    raw.fields.payload.mapValue.fields.state={stringValue:'SENT'};
    return response(200,[{readTime:new Date(clock).toISOString(),document:raw}]);
   }
   otherCalls++;return f.db.fetch(url,init);
  }});
 const worker=createNotificationWorker20({store,now:()=>clock,send:()=>assert.fail('Unindexed/corrupt selection must never send')});
 const result=await invokeWakeup(wakeupHandler(worker,{clock:()=>clock}).handler);
 assert.equal(result.status,503);
 assert.deepEqual(result.body,{ok:false,error:'NOTIFICATION_WAKEUP_UNAVAILABLE'});
 assert.equal(queryCalls,3);
 assert.equal(otherCalls,0,'No historiescan fallback, provenance read, business write or send after a query failure');
}
{
 const f=await fixture(),disabled=clone(policy);
 disabled.eventConfigs.AUDIT_PLANNED_BY_MANAGER.sendEmail=false;
 f.db.put('ams_planning_20_dev_notification_policy/active',disabled);
 await f.command.commit(f.request);
 const notice=await f.store.readNotification(notificationRowId20(planRows()[1]));
 assert.equal(notice.state,'SUPPRESSED','Explicit canonical event policy may suppress delivery, not the planning commit');
 const worker=createNotificationWorker20({store:f.store,send:()=>assert.fail('Suppressed events must not send')});
 assert.equal((await worker.run(notice.id)).state,'SUPPRESSED');
 assert.equal(notice.kind,'EVENT');assert.ok(Number.isSafeInteger(notice.createdAt));
}
{
 const payload=JSON.parse(planRows()[1][12]).payload;
 const rendered=renderFrozenPlanningNotification20({items:[payload,{...payload,auditId:'audit-2'}],
  policy:lifecyclePolicy,createdAt:Date.now()});
 assert.match(rendered.subject,/2 audits planned for you/);
 assert.match(rendered.htmlBody,/Calendar/);
}
{
 const f=await digestFixture(),due=f.group.dueAt+1;let calls=0;
 await secondDigestMember(f);
 const group=await f.store.readNotification(f.group.id);
 assert.equal(group.members.length,2);
 assert.equal(group.dueAt,f.group.dueAt,'Existing rolling digest windows must not slide with new arrivals');
 assert.equal((group.envelope.text.match(/Ingepland \|/g)||[]).length,2,'Existing ECAS template includes both frozen audit rows');
 const worker=createNotificationWorker20({store:f.store,now:()=>due,send:async()=>{calls++;return providerReceipt;}});
 const outcomes=await Promise.all([worker.run(group.id),worker.run(group.id)]);
 assert.equal(calls,1);assert.ok(outcomes.some(result=>result.state==='SENT'));
 for(const member of group.members)assert.equal((await f.store.readNotification(member.id)).state,'SENT');
 assert.equal((await worker.run(group.id)).state,'SENT');assert.equal(calls,1);
}
{
 const f=await digestFixture();let changed=false,calls=0;
 const store={...f.store,async changeNotification(...args){
  if(!changed){changed=true;await secondDigestMember(f);}
  return f.store.changeNotification(...args);
 }};
 const worker=createNotificationWorker20({store,now:()=>f.group.dueAt+1,send:async()=>{calls++;return providerReceipt;}});
 assert.equal((await worker.run(f.group.id)).state,'BUSY','Stale membership cannot claim a newly enlarged digest');
 assert.equal(calls,0);
 assert.equal((await worker.run(f.group.id)).state,'SENT');assert.equal(calls,1);
}
{
 const f=await digestFixture();let clock=f.group.dueAt+1,calls=0;
 const worker=createNotificationWorker20({store:f.store,now:()=>clock,send:async()=>{calls++;return providerReceipt;}});
 f.db.failBefore=writes=>writes.some(write=>write.update&&decode(write.update.fields.payload).state==='SENT');
 await assert.rejects(worker.run(f.group.id),/PLANNING_FIRESTORE_COMMIT_OUTCOME_UNKNOWN/);
 assert.equal((await f.store.readNotification(f.event.id)).state,'BUFFERED');
 clock+=61000;
 assert.equal((await worker.run(f.group.id)).state,'UNCERTAIN');
 assert.equal((await f.store.readNotification(f.event.id)).state,'UNCERTAIN');
 assert.equal(await f.store.readNotificationCommunication('audit-1'),null);
 assert.equal((await worker.run(f.group.id)).state,'UNCERTAIN');assert.equal(calls,1);
 await assertStoredOverview(f);
}
{
 const f=await digestFixture();let clock=f.group.dueAt+1,accept,started;
 const atProvider=new Promise(resolve=>{started=resolve;}),receipt=new Promise(resolve=>{accept=resolve;});
 const worker=createNotificationWorker20({store:f.store,now:()=>clock,send:async()=>{started();return receipt;}});
 const pending=worker.run(f.group.id);await atProvider;clock+=61000;
 assert.equal((await worker.run(f.group.id)).state,'UNCERTAIN');
 accept(providerReceipt);assert.equal((await pending).state,'SENT','A same-lease late receipt settles without resending');
 const settled=await f.store.readNotification(f.event.id);
 assert.equal(settled.state,'SENT');assert.equal(settled.reason,null);
}
{
 const f=await digestFixture();let calls=0;
 const worker=createNotificationWorker20({store:f.store,now:()=>f.group.dueAt+1,
  send:async()=>{calls++;throw Object.assign(Error('DEFINITE_REJECTION'),{deliveryRejected:true});}});
 assert.equal((await worker.run(f.group.id)).state,'FAILED');
 assert.equal((await f.store.readNotification(f.event.id)).state,'FAILED');
 assert.equal((await worker.run(f.group.id)).state,'FAILED');assert.equal(calls,1);
 await assertStoredOverview(f);
}
async function genuineReceiptFixture(){
 const f=await digestFixture();
 const worker=createNotificationWorker20({store:f.store,now:()=>f.group.dueAt+1,send:async()=>providerReceipt});
 await worker.run(f.group.id);
 // Explicit fixture for a genuine receipt contract; current DEV runtime only produces TEST_TO_SELF.
 const member=await f.store.readNotification(f.event.id),group=await f.store.readNotification(f.group.id);
 member.deliveryMode='DIRECT';member.payloadDigest=notificationPayloadDigest20(member);
 group.deliveryMode='DIRECT';group.envelope.to=[member.originalRecipient];
 group.members.find(item=>item.id===member.id).payloadDigest=member.payloadDigest;
 group.payloadDigest=notificationPayloadDigest20(group);
 const source=await f.store.readOutbox(member.operationId);
 source.notificationContract.entries.find(item=>item.id===member.id).payloadDigest=member.payloadDigest;
 const communication=await f.store.readNotificationCommunication('audit-1');
 Object.assign(communication,{state:'SENT',deliveryMode:'DIRECT',payloadDigest:member.payloadDigest});
 f.db.put('ams_planning_20_dev_notifications/'+member.id,member);
 f.db.put('ams_planning_20_dev_notifications/'+group.id,group);
 f.db.put('ams_planning_20_dev_outbox/'+member.operationId,source);
 f.db.put('ams_planning_20_dev_notification_communications/audit-1',communication);
 return f;
}
{
 const f=await genuineReceiptFixture();
 const result=await lifecycleCommand(f,'CANCEL');
 assert.equal(result.externalEvidence.verified,true);
 const events=(await f.store.listNotifications({pageSize:100})).entries;
 const external=events.find(entry=>entry.event==='ECAS_AUDIT_CANCELLED_DIGEST');
 assert.equal(external.state,'BUFFERED');
 assert.equal(external.payload.priorDeliveryReceipt,f.event.id);
 assert.equal(external.payload.auditorUid,'uid-1');
 const communication=await f.store.readNotificationCommunication('audit-1');
 assert.equal(communication.followups.ECAS_AUDIT_CANCELLED_DIGEST.id,external.id,
  'Followup proof is indexed atomically with the fresh committed intent');
 const current=await f.store.readAudit('audit-1'),rows=planRows();
 for(const row of rows)row[10]+='-fresh-replan';
 const row=clone(current.snapshot.row);row[1]='uid-1';row[2]='Approved';row[3]=JSON.stringify({blocks});
 const snapshot={...current.snapshot,row,status:'Approved',assignedTo:'auditor@example.test',
  sourceRevision:'8'.repeat(24),appendIntents:[{range:'Notification Queue!A:M',values:rows}]};
 await f.store.commit({operationId:'fresh-replan',auditId:'audit-1',actorId:'manager-1',action:'PLAN',
  auditorId:'uid-1',expectedRevision:current.revision,nextSnapshot:snapshot,blocks});
 await f.store.markProjected({auditId:'audit-1',operationId:'fresh-replan',
  proof:{verified:true,auditId:'audit-1',rowHash:'9'.repeat(64)}});
 const projected=await createNotificationCanonicalReadSource20(f.store).rows('Notification Queue',{auditIds:['audit-1']});
 assert.equal(projected.length,3,'Scoped projection retains prior receipt and committed followup dedup evidence');
 assert.equal((await lifecycleCommand(f,'CANCEL',{omitExternal:true})).result.success,true,
  'An already enrolled external followup must not prevent a later legitimate internal lifecycle action');
 assert.equal((await f.store.listNotifications({pageSize:100})).entries
  .filter(entry=>entry.event==='ECAS_AUDIT_CANCELLED_DIGEST').length,1);
}
for(const alteration of ['wrong-uid','wrong-schedule','missing-followup','missing-proof','wrong-receipt']){
 const f=await genuineReceiptFixture();
 const communication=await f.store.readNotificationCommunication('audit-1');
 if(alteration==='wrong-uid'){
  communication.auditorUid='other-uid';f.db.put('ams_planning_20_dev_notification_communications/audit-1',communication);
 }
 if(alteration==='missing-proof'){
  const source=await f.store.readOutbox(f.event.operationId);source.notificationContract.entries=[];
  f.db.put('ams_planning_20_dev_outbox/'+f.event.operationId,source);
 }
 if(alteration==='wrong-receipt'){
  const group=await f.store.readNotification(f.group.id);group.receipt={...providerReceipt,id:'not-a-provider-receipt'};
  f.db.put('ams_planning_20_dev_notifications/'+group.id,group);
 }
 await assert.rejects(lifecycleCommand(f,'CANCEL',{
  omitExternal:alteration==='missing-followup',
  ...(alteration==='wrong-schedule'?{tamperExternal:payload=>{payload.blocks[0].start='11:00';}}:{})
 }),/NOTIFICATION_/);
 assert.equal((await f.store.readAudit('audit-1')).snapshot.status,'Accepted');
}
{
 const f=await genuineReceiptFixture(),trail=await f.store.readNotification(notificationRowId20(f.rows[0]));
 for(let index=0;index<5001;index++){
  const auditId='unrelated-'+index,operationId='unrelated-op-'+index,entry=clone(trail);
  Object.assign(entry,{id:createHash('sha256').update(auditId).digest('hex'),auditId,operationId});
  Object.assign(entry.payload,{auditId,action:'ACCEPT'});entry.row[4]=auditId;entry.row[12]=JSON.stringify({payload:entry.payload});
  entry.payloadDigest=notificationPayloadDigest20(entry);
  f.db.put('ams_planning_20_dev_notifications/'+entry.id,entry);
  f.db.put('ams_planning_20_dev_outbox/'+operationId,{auditId,operationId,action:'ACCEPT',state:'PROJECTED',
   notificationContract:{contract:NOTIFICATION_CONTRACT_20,operationId,entries:[{id:entry.id,payloadDigest:entry.payloadDigest}]}});
 }
 const source=createNotificationCanonicalReadSource20({...f.store,listNotifications:()=>assert.fail('No history scan is allowed')});
 setNotificationCanonicalSource20(source);
 const env={AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:'FIRESTORE',AMS_RUNTIME_ENV:'DEV'};
 const r4=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
 const once=r4.slice(r4.indexOf('async function sheetsBatchGetOnce('),r4.indexOf('async function sheetsValuesBatchUpdate('));
 const read=runInNewContext('('+once.trim()+')',{process:{env},readNotificationCanonicalRanges20,
  lifecyclePreviewContext20:{getStore:()=>null},accessToken:()=>assert.fail('No notification Sheets token/read'),
  URL,fetch:()=>assert.fail('No notification Sheets request')});
 const before=f.db.calls.length;
 const [queue]=await read(['Notification Queue!A1:M5000','Notification_Config!A1:AF200'],false,['audit-1']);
 const calls=f.db.calls.slice(before);
 assert.equal(calls.length,6,'One audit receipt, audit UID, event, source, digest and policy: constant six gets');
 assert.ok(calls.every(call=>call.method==='GET'));
 assert.equal(queue.values.length,2);
 assert.equal(findVerifiedEcasReceipt20({auditId:'audit-1',queueRows:queue.values,expectedRecipient:'ecas@example.test'}).verified,true);
 const missingBefore=f.db.calls.length;
 const missing=await source.rows('Notification Queue',{auditIds:['missing-prior']});
 assert.equal(f.db.calls.length-missingBefore,1,'Missing prior needs only one index get');
 assert.equal(findVerifiedEcasReceipt20({auditId:'missing-prior',queueRows:missing,expectedRecipient:'ecas@example.test'}).verified,false);
 for(const auditIds of [undefined,[],Array.from({length:16},(_,index)=>'audit-'+index),['audit-1','audit-1']])
  await assert.rejects(source.rows('Notification Queue',{auditIds}),/AUDIT_SCOPE_REQUIRED/);
 const current=await f.store.readAudit('audit-1');
 f.db.put('ams_planning_20_dev_audits/audit-1',{...current,auditorId:'wrong-owner-uid'});
 await assert.rejects(source.rows('Notification Queue',{auditIds:['audit-1']}),/COMMUNICATION_UID_MISMATCH/);
 f.db.put('ams_planning_20_dev_audits/audit-1',current);
 const communication=await f.store.readNotificationCommunication('audit-1');
 communication.payload.blocks[0].start='11:00';
 f.db.put('ams_planning_20_dev_notification_communications/audit-1',communication);
 await assert.rejects(source.rows('Notification Queue',{auditIds:['audit-1']}),/COMMUNICATION_RECEIPT_INVALID/);
}
{
 const source=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
 for(const [name,end] of [['directManagerCancel','async function directManagerReject('],
  ['directManagerReject','const DIRECT_PLAN_LOCKS']]){
  const start=source.indexOf('async function '+name+'('),fragment=source.slice(start,source.indexOf(end,start));
  let scoped;
  const handler=runInNewContext('('+fragment.trim()+')',{process:{env:{AMS_RUNTIME_ENV:'DEV'}},
   clean:value=>String(value??'').trim(),withDirectManagerActionLock:async(_id,fn)=>fn(),
   sheetsBatchGet:async(_ranges,_serial,auditIds)=>{scoped=Array.from(auditIds);throw Error('CAPTURED_SCOPED_READ');}});
  await assert.rejects(handler({email:'manager@example.test'},{auditId:'audit-1',options:{reason:'Changed plan'}}),
   /CAPTURED_SCOPED_READ/);
  assert.deepEqual(scoped,['audit-1'],'The actual R4 action explicitly threads its validated audit scope');
 }
}
{
 let legacyReads=0;
 await readNotificationCanonicalRanges20(['Notification Queue!A1:M5000'],async ranges=>{legacyReads++;return ranges;},
  {AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:'SHEETS'});
 assert.equal(legacyReads,1);
}
async function extensionFixture({afterProof,failProjection=false,cbId='ECAS',disabled=false}={}){
 const db=fakeFirestore(),p=clone(lifecyclePolicy);
 p.certificationBodies=[['Certification_Body_ID','Display_Name','Active','Notification_Email','Email_Verified','Notification_Enabled'],
  [cbId,'Certification body',true,'cb@example.test',true,true]];
 p.cbTemplates=[['TEMPLATE_KEY','ACTIVE','SUBJECT_TEMPLATE','TEXT_BODY'],
  ['CB_EXTENSION_NOTIFICATION',true,'Extension {{COMPANY_NAME}}','{{MPS_NUMBER}} {{ACTION_DESCRIPTION}} {{EFFECTIVE_EXPIRY}}']];
 for(const event of ['CB_EXTENSION_APPLIED','CB_EXTENSION_UNDONE'])p.eventConfigs[event]={
  active:!disabled,sendEmail:true,logOnly:false,bufferMinutes:10,
  templateFamily:cbId==='ECAS'?'EXTERNAL_OPERATIONAL':'CB_EXTENSION_TEMPLATE',
  fromEmail:p.fromEmail,fromName:p.fromName,replyTo:p.replyTo};
 db.put('ams_planning_20_dev_notification_policy/active',p);
 const context={auditId:'audit-1',companyUid:'company-1',lifecycleStatus:'PENDING_PLANNING',
  revision:0,writerFenceVerified:true,obligationIds:['ob-1'],
  policyByScope:{GAP:{extensionMonths:3,planningFromMonths:-1,planningToMonths:1,
   certificationBodyId:cbId,scopeName:'GAP'}}};
 const obligation={obligationId:'ob-1',auditId:'audit-1',companyUid:'company-1',scopeCode:'GAP',
  certificationBodyId:cbId,linkState:'ACTIVE',triggerSource:'ANNUAL',expiryManaged:true,revision:0,
  pendingProjectionId:'',baseExpiry:'2027-01-31',effectiveExpiry:'2027-01-31',
  windowFrom:'2027-01-01',windowTo:'2027-02-28',extensionApplied:false,extensionMetadata:''};
 db.put('ams_scope_extension_20_dev_auditcontext/audit-1',context);
 db.put('ams_scope_extension_20_dev_obligation/ob-1',obligation);
 db.put('ams_reference_20_dev_meta/companies',{revision:1,stale:false,headers:['Company_UID','Number','Name']});
 db.put('ams_reference_20_dev_companies/company-1',{key:'company-1',cells:['company-1','MPS-123','Genuine FS company']});
 const source={
  planning:{headers:['Audit ID','Auditor_UID','Status','Extension applied','Extended Expiration Date','Planning window from','Planning window to','Company_UID'],
   row:['audit-1','','Pending Planning','','2027-01-31','2027-01-01','2027-02-28','company-1'],sourceRow:2},
  obligation:{headers:['Obligation_ID','Company_UID','ScopeCode','Extension_Applied','Extension_Metadata_JSON','Effective_Expiry_Date','Planning_Window_From','Planning_Window_To'],
   row:['ob-1','company-1','GAP','','','2027-01-31','2027-01-01','2027-02-28'],sourceRow:2}};
 const env={AMS_RUNTIME_ENV:'DEV',K_SERVICE:'ams-fase12-dev',AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED:'true',
  AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:'FIRESTORE',AMS_SCOPE_EXTENSION_AUTHORITY:'FIRESTORE',
  AMS_SCOPE_EXTENSION_MIGRATION_VERIFIED:'true',AMS_SCOPE_EXTENSION_WRITER_FENCE_VERIFIED:'true'};
 const store=createPlanningAtomicFirestoreStore({projectId:'audit-management-system-dev',getToken:async()=>'fake',
  fetchImpl:db.fetch,notificationWriter:createNotificationCommitWriter20({render:renderFrozenPlanningNotification20}),
  extensionJoint:createPlanningScopeExtensionJoint20({env,readProjection:async()=>clone(source)})});
 await store.seed({auditId:'audit-1',auditorId:null,blocks:[],snapshot:{auditId:'audit-1',status:'Pending Planning',
  sourceRow:2,headers:source.planning.headers,row:source.planning.row,
  sourceRevision:directLifecycleRowRevision20(source.planning.headers,source.planning.row)}});
 let holder=null;
 const gate={acquire:async({operationId})=>(holder={operationId,token:'gate',state:'ACTIVE',acquiredAt:new Date().toISOString()}),
  read:async()=>({holder}),release:async()=>{holder=null;},
  uncertain:async()=>{holder={...holder,state:'UNCERTAIN',uncertainAt:new Date(Date.now()-31*60000).toISOString()};}};
 const projector={
  apply:async({plan})=>{
   for(const write of plan.projectionWrites){
    const match=/^(Audit planning|Audit_Obligations)!([A-Z]+)2:/.exec(write.range);
    const col=[...match[2]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
    source[match[1]==='Audit planning'?'planning':'obligation'].row[col]=write.values[0][0];
   }
   if(failProjection)throw Error('INJECTED_PROJECTION_ACK_LOST');
  },
  inspect:async plan=>({state:plan.projectionWrites.every(write=>{
   const match=/^(Audit planning|Audit_Obligations)!([A-Z]+)2:/.exec(write.range);
   const col=[...match[2]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
   return source[match[1]==='Audit planning'?'planning':'obligation'].row[col]===write.values[0][0];
  })?'MATCH':'OTHER',detail:[]})
 };
 const appendProjector=createNotificationAppendRouter20({store,legacy:{
  apply:()=>assert.fail('No legacy CB/notification canonical writes'),
  inspect:()=>assert.fail('No legacy CB/notification canonical reads')}});
 const service=createAtomicExtensionService20({store,gate,projector,appendProjector,
  preflight:async input=>{const proof=await store.preflightScopeExtension(input);await afterProof?.(db);return proof;}});
 const actor={role:'manager',auditorId:'manager-1'},body={auditId:'audit-1',companyUid:'company-1',
  obligationId:'ob-1',command:'apply',requestId:'ext-request-1'};
 const read=key=>decode(db.docs.get('projects/audit-management-system-dev/databases/(default)/documents/'+key).fields.payload);
 return {db,store,service,actor,body,read,gate,projector,appendProjector,env,source};
}
for(const cbId of ['ECAS','OTHER_CB']){
 const f=await extensionFixture({cbId}),before=f.db.calls.length;
 const saved=await f.service.commit({actor:f.actor,body:f.body});
 const commits=f.db.calls.slice(before).filter(call=>call.url.endsWith(':commit'));
 assert.equal(commits.length,2,'One business commit, then one joint projection settlement');
 const names=commits[0].body.writes.map(write=>write.update?.name);
 for(const collection of ['ams_planning_20_dev_audits','ams_planning_20_dev_outbox','ams_planning_20_dev_notifications',
  'ams_scope_extension_20_dev_obligation','ams_scope_extension_20_dev_event',
  'ams_scope_extension_20_dev_outbox','ams_scope_extension_20_dev_auditcontext'])
  assert.ok(names.some(name=>name?.includes('/'+collection+'/')),collection+' participates in the SAME commit');
 const source=await f.store.readOutbox(saved.operationId),joint=source.scopeExtensionCommit;
 assert.equal(joint.eventId,'ext-request-1');
 assert.equal(f.read('ams_scope_extension_20_dev_obligation/ob-1').pendingProjectionId,'');
 assert.equal(f.read('ams_scope_extension_20_dev_auditcontext/audit-1').pendingProjectionId,'');
 assert.equal(f.read('ams_scope_extension_20_dev_outbox/ext-request-1').state,'PROJECTED');
 assert.equal((await f.store.readAudit('audit-1')).snapshot.scopeExtensionJoint,undefined);
 const entry=await f.store.readNotification(source.notificationContract.entries[0].id);
 assert.equal(entry.event,'CB_EXTENSION_APPLIED');assert.equal(entry.auditorUid,undefined);
 assert.equal(entry.payload.auditorUid,undefined);assert.equal(entry.payload.actorUid,'manager-1');
 assert.equal(entry.payload.extensionDetails.MPS_NUMBER,'MPS-123');
 assert.equal(entry.payload.company,'Genuine FS company');
 await assertStoredOverview(f);
 const group=await f.store.readNotification(entry.deliveryId);let sends=0,clock=group.dueAt+1;
 assert.match(group.envelope.text,/MPS-123/);
 const worker=createNotificationWorker20({store:f.store,now:()=>clock,
  send:async()=>{sends++;return providerReceipt;}});
 assert.equal((await worker.run(group.id)).state,'SENT');
 assert.equal((await worker.run(group.id)).replayed,true);assert.equal(sends,1);
 await assertStoredOverview(f);
 assert.equal((await f.service.commit({actor:f.actor,body:f.body})).idempotent,true);
 const undone=await f.service.commit({actor:f.actor,body:{...f.body,command:'undo',requestId:'ext-request-2'}});
 const undoSource=await f.store.readOutbox(undone.operationId),undoEntry=await f.store.readNotification(undoSource.notificationContract.entries[0].id);
 assert.equal(undoEntry.event,'CB_EXTENSION_UNDONE');assert.equal(undoEntry.state,'BUFFERED');
 await assertStoredOverview(f);
 clock=(await f.store.readNotification(undoEntry.deliveryId)).dueAt+1;
 assert.equal((await worker.run(undoEntry.deliveryId)).state,'SENT');assert.equal(sends,2);
 await assertStoredOverview(f);
}
{
 const f=await extensionFixture(),saved=await f.service.commit({actor:f.actor,body:f.body});
 const original=(await f.store.listNotifications()).entries.find(entry=>entry.kind==='DIGEST');
 const undo=await f.service.commit({actor:f.actor,body:{...f.body,command:'undo',requestId:'ext-request-undo'}});
 const source=await f.store.readOutbox(undo.operationId),entry=await f.store.readNotification(source.notificationContract.entries[0].id);
 assert.equal(entry.state,'SUPPRESSED');assert.equal(entry.reason,'NO_NET_STATE_CHANGE');
 assert.equal((await f.store.readNotification(original.id)).state,'SUPERSEDED');
 const overview=await assertStoredOverview(f);
 assert.equal(overview.queue.statusCounts.SUPERSEDED,2,'The real superseded EVENT and DIGEST must both be counted');
 const worker=createNotificationWorker20({store:f.store,now:()=>original.dueAt+1,
  send:()=>assert.fail('Apply followed by undo before delivery must not send')});
 assert.equal((await worker.run(original.id)).state,'SUPERSEDED');
 assert.ok(saved.operationId);
}
{
 const f=await extensionFixture();
 await f.service.commit({actor:f.actor,body:f.body});
 const group=(await f.store.listNotifications()).entries.find(entry=>entry.kind==='DIGEST');
 const worker=createNotificationWorker20({store:{...f.store,async listDueNotifications(input){
  const entries=await f.store.listDueNotifications(input);
  await f.service.commit({actor:f.actor,body:{...f.body,command:'undo',requestId:'supersede-during-wakeup'}});
  return entries;
 }},now:()=>group.dueAt,send:()=>assert.fail('A joint undo superseded this candidate before dispatch')});
 const response=await invokeWakeup(wakeupHandler(worker,{clock:()=>group.dueAt}).handler);
 assert.equal(response.status,200);
 assert.deepEqual(response.body.states,{SUPERSEDED:1},'The bounded wakeup must redact a legitimate supersession race without failing or resending');
 assert.equal((await assertStoredOverview(f)).queue.statusCounts.SUPERSEDED,2);
}
for(const mutate of [
 db=>db.put('ams_reference_20_dev_companies/company-1',{key:'company-1',cells:['company-1','','No MPS']}),
 db=>{const key='ams_scope_extension_20_dev_obligation/ob-1';
  const raw=[...db.docs.values()].find(doc=>doc.name.endsWith('/'+key));db.put(key,{...decode(raw.fields.payload),effectiveExpiry:''});}
]){
 const f=await extensionFixture();mutate(f.db);const calls=f.db.calls.length;
 await assert.rejects(()=>f.service.commit({actor:f.actor,body:f.body}),/FIRESTORE_COMPANY_NUMBER_REQUIRED|EXT_SNAPSHOT_DATE_INVALID/);
 assert.equal((await f.store.readAudit('audit-1')).revision,0);
 assert.equal(f.db.calls.slice(calls).filter(call=>call.url.endsWith(':commit')).length,0);
}
for(const kind of ['obligation','auditcontext']){
 const f=await extensionFixture({afterProof:db=>{
  const key='ams_scope_extension_20_dev_'+kind+'/'+(kind==='obligation'?'ob-1':'audit-1');
  const raw=[...db.docs.values()].find(doc=>doc.name.endsWith('/'+key)),value=decode(raw.fields.payload);
  db.put(key,{...value,revision:value.revision+1});
 }});
 const before=f.db.calls.length;
 await assert.rejects(()=>f.service.commit({actor:f.actor,body:f.body}),/EXT_JOINT_STALE_CONTEXT_OR_OBLIGATION|EXT_REVISION_OR_PROJECTION_CONFLICT/);
 assert.equal((await f.store.readAudit('audit-1')).revision,0);
 assert.equal(f.db.calls.slice(before).filter(call=>call.url.endsWith(':commit')).length,0);
}
{
 const f=await extensionFixture({disabled:true});
 const saved=await f.service.commit({actor:f.actor,body:f.body}),source=await f.store.readOutbox(saved.operationId);
 const entry=await f.store.readNotification(source.notificationContract.entries[0].id);
 assert.equal(entry.state,'SUPPRESSED');assert.equal(entry.reason,'EVENT_POLICY_SUPPRESSED');
}
{
 const f=await extensionFixture(),key='ams_planning_20_dev_notification_policy/active',p=f.read(key);
 p.certificationBodies[1][5]=false;f.db.put(key,p);
 const saved=await f.service.commit({actor:f.actor,body:f.body}),source=await f.store.readOutbox(saved.operationId);
 const entry=await f.store.readNotification(source.notificationContract.entries[0].id);
 assert.equal(entry.state,'SUPPRESSED');assert.equal(entry.reason,'CB_POLICY_SUPPRESSED');
}
{
 const f=await extensionFixture(),saved=await f.service.commit({actor:f.actor,body:f.body});
 const source=await f.store.readOutbox(saved.operationId),entry=await f.store.readNotification(source.notificationContract.entries[0].id);
 const group=await f.store.readNotification(entry.deliveryId);
 const worker=createNotificationWorker20({store:f.store,now:()=>group.dueAt+1,
  send:async()=>{throw Object.assign(Error('AMBIGUOUS_PROVIDER'),{deliveryUnconfirmed:true});}});
 assert.equal((await worker.run(group.id)).state,'UNCERTAIN');
 const before=await f.store.readAudit('audit-1');
 await assert.rejects(()=>f.service.commit({actor:f.actor,body:{...f.body,command:'undo',requestId:'blocked-undo'}}),
  /NOTIFICATION_CB_PRIOR_DELIVERY_UNRESOLVED/);
 assert.deepEqual(await f.store.readAudit('audit-1'),before);
 assert.equal(f.read('ams_scope_extension_20_dev_obligation/ob-1').extensionApplied,true);
}
{
 const f=await extensionFixture({failProjection:true});
 await assert.rejects(()=>f.service.commit({actor:f.actor,body:f.body}),/INJECTED_PROJECTION_ACK_LOST/);
 const [out]=(await f.store.listOutbox()).entries;
 assert.equal(out.state,'UNCERTAIN');
 assert.equal((await f.store.readAudit('audit-1')).pendingOperationId,out.operationId);
 assert.equal(f.read('ams_scope_extension_20_dev_obligation/ob-1').pendingProjectionId,'ext-request-1');
 const independent=createScopeExtensionFirestoreStore20({projectId:'audit-management-system-dev',getToken:async()=>'fake',
  fetchImpl:f.db.fetch,migrationVerified:true,writerFenceVerified:true});
 const project=createScopeExtensionSheetsProjector20({cutoverVerified:true,store:independent,
  sheets:{readRows:()=>assert.fail('Independent projector must reject before any Sheets read'),writeCells:()=>assert.fail()}});
 await assert.rejects(()=>project('ext-request-1'),/EXT_PROJECTION_OWNED_BY_PLANNING/);
 await assert.rejects(()=>independent.markProjected({obligationId:'ob-1',operationId:'ext-request-1',
  proof:{verified:true,obligationId:'ob-1',operationId:'ext-request-1',rowHash:'a'.repeat(64)}}),/EXT_PROJECTION_OWNED_BY_PLANNING/);
 const incomplete=createPlanningAtomicRecovery({store:f.store,projector:{inspect:async()=>({state:'OTHER'})},
  appendProjector:f.appendProjector,gate:f.gate});
 assert.equal((await incomplete.recoverOne(out)).state,'UNRESOLVED');
 assert.equal(f.read('ams_scope_extension_20_dev_obligation/ob-1').pendingProjectionId,'ext-request-1');
 const recovery=createPlanningAtomicRecovery({store:f.store,projector:f.projector,appendProjector:f.appendProjector,gate:f.gate});
 assert.equal((await recovery.recoverOne(out)).state,'PROJECTED');
 assert.equal((await f.store.readAudit('audit-1')).pendingOperationId,null);
 assert.equal(f.read('ams_scope_extension_20_dev_obligation/ob-1').pendingProjectionId,'');
 assert.equal(f.read('ams_scope_extension_20_dev_auditcontext/audit-1').pendingProjectionId,'');
 assert.equal(f.read('ams_scope_extension_20_dev_outbox/ext-request-1').state,'PROJECTED');
 const entry=await f.store.readNotification(out.notificationContract.entries[0].id),group=await f.store.readNotification(entry.deliveryId);
 const worker=createNotificationWorker20({store:f.store,now:()=>group.dueAt+1,send:async()=>providerReceipt});
 assert.equal((await worker.run(group.id)).state,'SENT','The sole joint recovery releases the actual send barrier');
 assert.equal((await recovery.recoverOne(await f.store.readOutbox(out.operationId))).state,'SKIPPED');
}
{
 const f=await extensionFixture();
 f.env.AMS_SCOPE_EXTENSION_MIGRATION_VERIFIED='false';
 await assert.rejects(()=>f.service.commit({actor:f.actor,body:f.body}),/EXT_JOINT_OWNER_FENCES_REQUIRED/);
 assert.equal((await f.store.readAudit('audit-1')).revision,0);
}
{
 const f=await extensionFixture();
 const row=f.source.obligation.row;
 for(const col of [5,6,7])row[col]=(Date.parse(row[col])-Date.UTC(1899,11,30))/86400000;
 row[3]=false;
 assert.equal((await f.service.commit({actor:f.actor,body:f.body})).success,true,
  'Sheets numeric date/checkbox cells are projection evidence, never expiry authority');
}
{
 const f=await extensionFixture(),key='ams_scope_extension_20_dev_auditcontext/audit-1',context=f.read(key);
 delete context.revision;f.db.put(key,context);
 assert.equal((await f.service.commit({actor:f.actor,body:f.body})).success,true,
  'Existing context schemas use genuine Firestore updateTime, not an invented starting revision');
}
console.log('Firestore notification runtime: lifecycle/COMPLETE/realized hours, bounded indexed/OIDC wakeup, joint canonical CB extension apply/undo, receipts, atomic ownership/recovery, stale/missing provenance, legacy-off passed');
