import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {createPlanningAtomicCommandService} from './planning-atomic-command-service-20.js';
import {createPlanningFirestoreRoster20} from './planning-firestore-roster-20.js';
import {multiScopePlanningParity20} from './multi-scope-planning-parity-20.mjs';
import * as bridge from './planning-gas-bridge-20.mjs';

const [gas,r15,r4,handoff,r5]=await Promise.all([
 readFile(new URL('../../ManagerPlanningBackend_CORE_SPLIT.js',import.meta.url),'utf8'),
 readFile(new URL('./server-r15.js',import.meta.url),'utf8'),
 readFile(new URL('./server-r4.js',import.meta.url),'utf8'),
 readFile(new URL('../../zz_ExternalPlanningWorkspaceHandoff.js',import.meta.url),'utf8'),
 readFile(new URL('./server-r5.js',import.meta.url),'utf8')
]);
function section(source,start,end){
 const at=source.indexOf(start),to=source.indexOf(end,at);
 assert.ok(at>=0&&to>at,`Missing source section: ${start}`);
 return source.slice(at,to);
}
const clean=value=>String(value??'').trim();
const key='synthetic-key-for-local-test-only';
const env={AMS_RUNTIME_ENV:'DEV',K_SERVICE:'ams-fase12-dev',
 AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED:'true',AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED:'true',
 AMS_EXTERNAL_WRITE_BRIDGE_KEY:key};
const headers=['Audit ID','Status','Assigned to','Planning JSON','Last decision timestamp','Status since','Auditor_UID'];
const initial=['audit-1','Pending Planning','','','01-12-2026 08:00:00','01-12-2026 08:00:00',''];
const revision=directLifecycleRowRevision20(headers,initial);
const body={auditId:'audit-1',auditorUid:'uid-1',sourceRevision:revision,
 blocks:[{date:'2027-03-01',start:'09:00',end:'10:00',execLoc:'HQ'}]};

{
 const context=vm.createContext({clean,key:clean,col:(h,names)=>names.map(name=>h.indexOf(name)).find(i=>i>=0)??-1,
  val:(row,index)=>index<0?'':clean(row[index]),yes:value=>clean(value).toUpperCase()==='YES'});
 vm.runInContext(section(r4,'function candidates(audValues,catalog,required,pre){','function auditContext('),context);
 const candidate=context.candidates([['Auditor_UID','E-mail','Name','Role','Active'],
  ['uid-1','old@example.test','One','Auditor','YES']],[],[],'')[0];
 assert.equal(candidate.auditorUid,'uid-1');
 const withoutUid=context.candidates([['E-mail','Name','Role','Active'],
  ['old@example.test','One','Auditor','YES']],[],[],'')[0];
 assert.equal(withoutUid.auditorUid,'');
 for(const [enabled,uid] of [[true,'uid-1'],[true,''],[false,'uid-1']]){
  let submitted;
  const elements={'#auditor':{value:'old@example.test',selectedOptions:[{dataset:{auditorUid:uid}}]},
   '#save':{},'#executionExceptionApproved':{checked:false}};
  const sandbox=vm.createContext({clean,multiScopePlanningParity20,process:{env:{...env,
   AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED:String(enabled)}}});
  vm.runInContext(section(r5,'function planningHtml(auditId,identity){','async function handlePlanning(req,res,u)'),sandbox);
  const html=sandbox.planningHtml('audit-1',{role:'Manager',email:'manager@example.test'});
  const script=html.match(/<script>([\s\S]*)<\/script><\/body><\/html>$/)[1];
  const save=section(script,'async function save(){',"\n  fetch('/api/v1/planning/workspace?");
  Object.assign(sandbox,{auditId:'audit-1',actorRole:'Manager',batchDraft:false,composition20:null,
   model:{data:{audit:{sourceRevision:revision}}},draftBlocks:body.blocks,visitAuditIds:new Set(),
   q:id=>elements[id],syncVisibleSlotEditors:()=>{},validate:()=>true,warningMessages:()=>[],
   selectedCandidate:()=>candidate,setStatus:()=>{},devLog:()=>{},performance:{now:()=>1},
   fetch:async(_url,options)=>{submitted=JSON.parse(options.body);return {ok:false,json:async()=>({error:'TEST_STOP'})};}});
  vm.runInContext(save,sandbox);
  await sandbox.save();
  assert.equal(submitted.sourceRevision,revision);
  if(enabled)assert.equal(submitted.auditorUid,uid);
  else assert.equal(Object.hasOwn(submitted,'auditorUid'),false);
 }
}

function gasFixture({active='manager@example.test',endpoint,enabled=true,response,throws=false}={}){
 const calls={fetch:0,active:0,effective:0,legacy:0,caches:0};
 const properties={AMS_DEV_FIRESTORE_PLANNING_GAS_BRIDGE_ENABLED:String(enabled),
  AMS_DEV_FIRESTORE_PLANNING_BRIDGE_URL:endpoint||'https://ams-fase12-dev-zwtcar7xpa-ew.a.run.app',
  AMS_EXTERNAL_WRITE_BRIDGE_KEY:key};
 const context=vm.createContext({
  PropertiesService:{getScriptProperties:()=>({getProperty:name=>properties[name]||''})},
  V5_ENTRY_isDevEnv_:()=>true,
  Session:{getActiveUser:()=>{calls.active++;return {getEmail:()=>active};},
   getEffectiveUser:()=>{calls.effective++;return {getEmail:()=>'owner@example.test'};}},
  V5_normalizeEmail_:value=>clean(value).toLowerCase(),V5_normDateISO_Strict_:clean,
  V5_timeToMinutes_:value=>{const [h,m]=value.split(':').map(Number);return h*60+m;},
  V5_minutesToHHMM_:value=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0'),
  V5_invalidateToolkitCachesAfterAuditRowMutation_:()=>{calls.caches++;},
  SYS_ENFORCE_WRITE_ALLOWED:()=>{calls.legacy++;throw Error('LEGACY_WRITER_REACHED');},
  Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
   computeDigest:(_algorithm,text)=>Array.from(createHash('sha256').update(text).digest(),byte=>byte>127?byte-256:byte),
   base64EncodeWebSafe:bytes=>Buffer.from(bytes).toString('base64url'),
   newBlob:text=>({getBytes:()=>Buffer.from(text)}),
   computeHmacSha256Signature:(bytes,secret)=>Array.from(createHmac('sha256',Buffer.from(secret)).update(Buffer.from(bytes)).digest())},
  UrlFetchApp:{fetch:(url,options)=>{
   calls.fetch++;calls.url=url;calls.request=JSON.parse(options.payload);
   assert.equal(options.followRedirects,false);
   if(throws)throw Error('synthetic timeout');
   return {getResponseCode:()=>response?.status||200,
    getContentText:()=>response?.raw??JSON.stringify({success:true,newStatus:'Approved',auditId:'audit-1',
     authority:'FIRESTORE',projection:'PROJECTED',operationId:'a'.repeat(64),assignedTo:'auditor@example.test'})};
  }}
 });
 vm.runInContext(section(gas,'function V5_planningFirestoreBridgeEnabled_()',
  'function __mp_getAuditPlanningPack_()'),context);
 vm.runInContext(handoff,context);
 return {context,calls};
}
{
 const {context,calls}=gasFixture();
 const result=context.saveManagerPlanning('audit-1',{...body,actorEmail:'spoof@example.test',actorRole:'manager'});
 assert.equal(result.success,true);assert.equal(calls.request.actorEmail,'manager@example.test');
 assert.equal(calls.request.planning.sourceRevision,revision);assert.equal(calls.request.planning.auditorUid,'uid-1');
 assert.equal(calls.legacy,0);assert.equal(calls.effective,0);assert.equal(calls.caches,1);
 for(const row of [initial,[...initial.slice(0,6),'uid-1']]){
  assert.equal(context.V5_planningBridgeSourceRevision_(
   {getRange:()=>({getDisplayValues:()=>[row]})},2,headers,'audit-1'),
  directLifecycleRowRevision20(headers,row),'GAS formatted date fingerprint must match R4');
 }
 assert.throws(()=>context.V5_planningBridgeSourceRevision_(
  {getRange:()=>({getDisplayValues:()=>[['other-id']]})},2,headers,'audit-1'),/SOURCE_ROW_CHANGED/);
}
for(const options of [{active:''},{endpoint:'https://example.test'},
 {endpoint:'https://ams-fase12-dev-zwtcar7xpa-ew.a.run.app.example.test'}]){
 const {context,calls}=gasFixture(options);
 assert.equal(context.saveManagerPlanning('audit-1',body).success,false);
 assert.equal(calls.fetch,0);assert.equal(calls.legacy,0);assert.equal(calls.effective,0);
}
for(const options of [{throws:true},{response:{status:200,raw:'not-json'}},
 {response:{status:200,raw:JSON.stringify({success:true,newStatus:'Approved'})}},
 {response:{status:409,raw:JSON.stringify({success:false,outcomeUnconfirmed:true,error:'SYNTHETIC_PROJECTION_TIMEOUT'})}}]){
 const {context,calls}=gasFixture(options);
 assert.equal(context.saveManagerPlanning('audit-1',body).outcomeUnconfirmed,true);
 assert.equal(calls.legacy,0);assert.equal(calls.caches,0);
}
{
 const {context,calls}=gasFixture({enabled:false});
 assert.match(context.saveManagerPlanning('audit-1',body).message,/LEGACY_WRITER_REACHED/);
 assert.equal(calls.fetch,0);assert.equal(calls.legacy,1);
}
{
 let enabled=true,reads=0;
 const context=vm.createContext({V5_planningFirestoreBridgeEnabled_:()=>enabled,
  V5_getAuditRowForExtension_:()=>{reads++;return {success:false,message:'legacy extension path'};}});
 vm.runInContext(section(gas,'function v5_applyExtension(auditId, options) {','function v5_undoExtension('),context);
 assert.throws(()=>context.v5_applyExtension('audit-1',{planningPreSave:true}),/EXTENSION_REQUIRES_SEPARATE_ACTION/);
 assert.throws(()=>context.v5_applyExtension('audit-1'),/EXTENSION_REQUIRES_SEPARATE_ACTION/);
 assert.equal(reads,0);
 enabled=false;
 assert.equal(context.v5_applyExtension('audit-1',{planningPreSave:true}).message,'legacy extension path');
 assert.equal(context.v5_applyExtension('audit-1').message,'legacy extension path');
 assert.equal(reads,2);
}
{
 const {context,calls}=gasFixture({active:''});
 Object.assign(context,{clean,WRITE_KEY:key,GAS_WRITE_URL:'https://script.google.com/macros/s/synthetic/exec',
  createHash,createHmac,b64url:bytes=>Buffer.from(bytes).toString('base64url')});
 vm.runInContext(section(r5,'function sha256b64url(','function issueSession(')+
  section(r5,'function validPlanningBody(body){','async function handlePlanningCommitHandoff('),context);
 const form=context.planningCommitForm({email:'manager@example.test'},{
  ...body,auditorEmail:'display-only@example.test',actorEmail:'spoof@example.test',
  visitAuditIds:['audit-1'],visitMembers:[{auditId:'audit-1',sourceRevision:revision}],
  blocks:[{...body.blocks[0],workType:'OFFSITE'}]
 });
 assert.equal(form.ok,true);
 const verified=context.ExternalPlanningWorkspaceHandoff_verify_(form.fields);
 assert.equal(verified.ok,true);
 const receipt=context.ExternalPlanningWorkspaceHandoff_commit_(verified);
 assert.equal(receipt.success,true);assert.equal(receipt.authority,'FIRESTORE');
 assert.equal(receipt.projection,'PROJECTED');assert.equal(receipt.notificationQueued,true);
 assert.equal(calls.request.actorEmail,'manager@example.test');
 assert.equal(calls.request.planning.auditorUid,'uid-1');
 assert.equal(calls.request.planning.sourceRevision,revision);
 assert.equal(calls.request.planning.blocks[0].executionType,'OFFSITE');
 assert.equal(calls.active,0);assert.equal(calls.effective,0);assert.equal(calls.legacy,0);
 const before=calls.fetch;
 for(const patch of [{email:'other@example.test'},{expMs:Date.now()-120000},
  {planningPayloadJson:JSON.stringify({...body,auditorUid:'forged-uid'})},
  {commitSignature:'invalid-signature'}]){
  assert.equal(context.ExternalPlanningWorkspaceHandoff_commit_({...verified,...patch}).success,false);
 }
 assert.equal(calls.fetch,before);assert.equal(calls.legacy,0);
 const altered={...form.fields,planningPayload:JSON.stringify({...body,auditorUid:'forged-uid'})};
 assert.equal(context.ExternalPlanningWorkspaceHandoff_verify_(altered).ok,false);
 for(const patch of [{auditorUid:''},{sourceRevision:''},{composition:'TOGETHER'}]){
  const signed=context.planningCommitForm({email:'manager@example.test'},
   {...body,auditorEmail:'display-only@example.test',...patch});
  const identity=context.ExternalPlanningWorkspaceHandoff_verify_(signed.fields);
  assert.equal(identity.ok,true);
  assert.equal(context.ExternalPlanningWorkspaceHandoff_commit_(identity).success,false);
 }
 assert.equal(calls.fetch,before);assert.equal(calls.legacy,0);
 // Only the authenticated, signed body is eligible to reach the new writer.
 assert.equal(context.V5_saveManagerPlanningFirestoreBridge_('audit-1',
  {...body,auditorUid:'forged-uid',actorEmail:'spoof@example.test'},verified).success,true);
 assert.equal(calls.request.planning.auditorUid,'uid-1');
 assert.equal(context.saveManagerPlanning('audit-1',{...body,verifiedHandoff:verified},verified).success,false);
 assert.equal(calls.fetch,before+1);
 context.UrlFetchApp.fetch=()=>({getResponseCode(){throw Error('SYNTHETIC_LOST_RECEIPT');}});
 const uncertain=context.ExternalPlanningWorkspaceHandoff_commit_(verified);
 assert.equal(uncertain.success,false);assert.equal(uncertain.outcomeUnconfirmed,true);
 assert.equal(calls.legacy,0);
}

function request(payload,headers={},address='127.0.0.1'){
 return {method:'POST',headers,socket:{remoteAddress:address},
  async *[Symbol.asyncIterator](){yield typeof payload==='string'?payload:JSON.stringify(payload);}};
}
function response(){
 return {writeHead(status){this.status=status;},end(raw){this.body=JSON.parse(raw);}};
}
const r4Route=section(r4,"if(u.pathname==='/api/v1/internal/planning/direct-preflight'",
 "if(u.pathname==='/api/v1/planning/direct-commit'");
{
 let reads=0,releases=0,writes=0,referenceSource=null,readRanges=[];
 let planningRow=['audit-1','Approved','auditor@example.test',JSON.stringify({blocks:body.blocks}),'','','uid-1'];
 const availabilityHeaders=['Date','Auditor_Email','Available','First_Audit_Start_Time','First_Audit_End_Time',
  'Audit_ID_1','Second_Audit_Start_Time','Second_Audit_End_Time','Audit_ID_2','Status_1','Status_2'];
 const context=vm.createContext({process:{env:{...env}},createHash,clean,
  WRITE_KEY:key,safeEq:(a,b)=>a===b,send:(res,status,value)=>{res.status=status;res.body=value;},
  firestorePlanningPreflightReferenceSource20:()=>referenceSource,
  col:(h,names)=>names.map(name=>h.indexOf(name)).find(index=>index>=0)??-1,
  val:(row,index)=>clean(row[index]),yes:value=>value==='YES',
  dateOnly:clean,blocks:raw=>JSON.parse(raw||'{"blocks":[]}').blocks,
  withDirectPlanLock:async(_id,fn)=>fn(),scope20FirestoreQualificationReadEnabled:()=>false,
  scope20CanonicalQualificationReadEnabled:()=>false,
  v211AssignmentHardCheck:()=>({ok:true}),directRotationRead:async()=>({ok:true}),
  v211RotationHardCheck:()=>({ok:true}),executionConstraint:()=>({}),
  offsitePolicyForScopes:()=>({maxOffsiteHours:0}),directSoftAvailabilityStatus:()=>false,
  isoLocalStamp:()=>'2026-12-01 09:00:00',directRowRevision:directLifecycleRowRevision20,
  a1col:index=>String.fromCharCode(64+index),
  conceptReservationsFirestoreEnabled:true,conceptReservationStore:{release:async()=>{
   releases++;return {released:true};
  }},
  sheetsBatchGet:async ranges=>{
   reads++;readRanges.push([...ranges]);const result=structuredClone([{values:[headers,planningRow]},
    {values:[['Email','Auditor_UID'],['auditor@example.test','uid-1']]},
    {values:[availabilityHeaders]},{values:[]},{values:[]},{values:[]},{values:[]},{values:[]},{values:[]}]);
   if(ranges.length===5)return [result[0],result[2],result[6],result[7],result[8]];
   if(ranges.length===6)return [result[0],result[2],result[3],result[6],result[7],result[8]];
   return result;
  },
  findAudit:values=>({h:values[0],row:values[1],sourceRow:2}),scopeCatalog:()=>[],
  project:()=>({status:planningRow[1],companyUid:'company-1',company:'Test',formalHours:1,
   sourceRevision:directLifecycleRowRevision20(headers,planningRow)}),
  companyPlanningContext:()=>({locations:[{code:'HQ'}]}),
  sheetsValuesBatchUpdate:()=>{writes++;throw Error('UNEXPECTED_SHEETS_WRITE');},
  sheetsValuesAppend:()=>{writes++;throw Error('UNEXPECTED_NOTIFICATION_WRITE');},
  sheetsEnsureRows:()=>{writes++;throw Error('UNEXPECTED_ENSURE_ROWS_WRITE');}
 });
 vm.runInContext(section(r4,'function directPlanNormBlocks(raw){','async function visitCompositionPlan(')+
  section(r4,'function directPlanningCommit(identity,body,gasBridgePreflight=false){','async function focused(')+
  '\nasync function route(req,res){const u={pathname:"/api/v1/internal/planning/direct-preflight"};'+r4Route+'}',context);
 const payload={identity:{role:'manager',email:'manager@example.test',auditorId:'manager-1'},
  body:{...body,auditorEmail:'auditor@example.test',authorityPreflight:true}};
 for(const patch of [{AMS_RUNTIME_ENV:'PROD'},{AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED:'false'},
  {AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED:'false'}]){
  context.process.env={...env,AMS_DEV_FIRESTORE_PLANNING_PREFLIGHT_REFERENCE_ENABLED:'true',...patch};const res=response();
  await context.route(request(payload,{'x-ams-bridge-key':key}),res);
  assert.equal(res.status,404);assert.equal(reads,0);
 }
 context.process.env={...env};
 for(const [sentKey,address] of [['wrong','127.0.0.1'],[key,'192.0.2.1']]){
  const res=response();await context.route(request(payload,{'x-ams-bridge-key':sentKey},address),res);
  assert.equal(res.status,403);assert.equal(reads,0);
 }
 const res=response();await context.route(request(payload,{'x-ams-bridge-key':key}),res);
 assert.equal(res.status,409);assert.match(res.body.error,/PLANNING_SOURCE_REVISION_CONFLICT|STATUS_TRANSITION_BLOCKED/);
 assert.equal(releases,0);assert.equal(writes,0,'preflight replay must not write or release reservations');
 await context.directPlanningCommit(payload.identity,{...payload.body,authorityPreflight:false});
 assert.equal(releases,1,'legacy replay finalization is preserved outside preflight');
 planningRow=initial.slice();
 const accepted=response();await context.route(request(payload,{'x-ams-bridge-key':key}),accepted);
 assert.equal(accepted.status,200);assert.equal(accepted.body.authorityPreflight,true);
 assert.equal(accepted.body.canonicalSnapshot.row[6],'uid-1');
 assert.equal(accepted.body.projectionWrites.length,2);
 assert.equal(accepted.body.notificationIntents.length,2);
 assert.equal(accepted.body.projectionPreconditions[1].before.length,0);
 assert.equal(writes,0);assert.equal(releases,1,'successful preflight must not perform reservation cleanup');
 context.process.env.AMS_DEV_FIRESTORE_PLANNING_PREFLIGHT_REFERENCE_ENABLED='true';
 referenceSource=async()=>[{values:[['Email','Auditor_UID'],['auditor@example.test','uid-1']]},{values:[]},{values:[]}];
 const firestore=response();await context.route(request(payload,{'x-ams-bridge-key':key}),firestore);
 assert.equal(firestore.status,200);
 assert.deepEqual(readRanges.at(-1),['Audit planning!A1:BW2000','Auditor Availability!A:P','Audit_Obligations!A1:AA1000','Audit_Visit_Obligations!A1:H1000','Log realized audits!A1:AZ2048']);
 context.conceptReservationsFirestoreEnabled=false;
 const sheetsReservations=response();await context.route(request(payload,{'x-ams-bridge-key':key}),sheetsReservations);
 assert.equal(sheetsReservations.status,200);
 assert.deepEqual(readRanges.at(-1),['Audit planning!A1:BW2000','Auditor Availability!A:P','Concept Reservations!A1:P256','Audit_Obligations!A1:AA1000','Audit_Visit_Obligations!A1:H1000','Log realized audits!A1:AZ2048']);
 context.conceptReservationsFirestoreEnabled=true;
 referenceSource=async()=>{throw Error('UNEXPECTED_FIRESTORE_REFERENCE_READ');};
 const legacyPreflight=await context.directPlanningCommit(payload.identity,payload.body);
 assert.equal(legacyPreflight.success,true,'public preflight must retain the legacy source');
 assert.equal(readRanges.at(-1).length,9);
 referenceSource=null;const noSource=response();await context.route(request(payload,{'x-ams-bridge-key':key}),noSource);
 assert.equal(noSource.status,409);assert.match(noSource.body.error,/PLANNING_PREFLIGHT_FIRESTORE_REFERENCE_REQUIRED/);
 referenceSource=async()=>{throw Error('REFERENCE_TABLE_STALE');};
 const staleReference=response();await context.route(request(payload,{'x-ams-bridge-key':key}),staleReference);
 assert.equal(staleReference.status,409);assert.match(staleReference.body.error,/REFERENCE_TABLE_STALE/);
 referenceSource=async()=>[{values:[]},null,{values:[]}];
 const incomplete=response();await context.route(request(payload,{'x-ams-bridge-key':key}),incomplete);
 assert.equal(incomplete.status,409);assert.match(incomplete.body.error,/PLANNING_PREFLIGHT_FIRESTORE_REFERENCE_INCOMPLETE/);
 context.process.env.AMS_DEV_FIRESTORE_PLANNING_PREFLIGHT_REFERENCE_ENABLED='false';
 const stale=response();await context.route(request({...payload,
  body:{...payload.body,sourceRevision:'f'.repeat(24)}},{'x-ams-bridge-key':key}),stale);
 assert.equal(stale.status,409);assert.match(stale.body.error,/SOURCE_REVISION_CONFLICT/);
 assert.equal(writes,0);assert.equal(releases,1);
}

async function atomicFixture({projectionUid='uid-1',failProjection=false}={}){
 const calls={commits:0,preflights:0,notifications:0,projected:0,projections:0,postCommits:0,leases:0,gates:0,lease:false,gate:false};
 let roster=[{role:'manager',auditorId:'manager-1',email:'manager@example.test',active:true},
  {role:'auditor',auditorId:'uid-1',email:'auditor@example.test',displayName:'One',active:true}];
 const firestoreRoster=createPlanningFirestoreRoster20(async()=>({
  headers:['Auditor_UID','Email','Role','Active','Name'],
  rows:roster.map(person=>({key:person.auditorId,cells:[person.auditorId,person.email,person.role,person.active?'YES':'NO',person.displayName||'']}))
 }));
 const outbox=new Map();
 const preview={success:true,authorityPreflight:true,auditId:'audit-1',expectedSourceRevision:revision,
  sourceRowBefore:initial.slice(),canonicalSnapshot:{auditId:'audit-1',sourceRow:2,headers,
   row:['audit-1','Approved','auditor@example.test','{}','','',projectionUid],
   blocks:body.blocks.map(block=>({...block,hours:1})),
   assignedTo:'auditor@example.test',planningJson:'{}',status:'Approved',sourceRevision:'b'.repeat(24)},
  projectionWrites:[{range:'Audit planning!A2:G2',values:[['audit-1','Approved','auditor@example.test','{}','','',projectionUid]]}],
  projectionPreconditions:[],notificationIntents:[['synthetic-notification']]};
 const store={
  readOutbox:async id=>structuredClone(outbox.get(id)||null),
  readAudit:async()=>({revision:0,pendingOperationId:null,snapshot:{headers,row:initial,sourceRevision:revision}}),
  commit:async input=>{calls.commits++;outbox.set(input.operationId,{
   ...input,snapshot:input.nextSnapshot,state:'PENDING'});return {revision:1};},
  markProjected:async({operationId})=>{calls.projected++;outbox.get(operationId).state='PROJECTED';},
  markUncertain:async()=>{}
 };
 const context=vm.createContext({...bridge,process:{env:{...env}},Buffer,timingSafeEqual,
  runtime:{isDev:true},planningAtomicEnabled:true,planningAtomicStore:store,port:8080,innerPort:8081,
  getPlanningRoster:async()=>firestoreRoster.list(),
  getPlanningManagerRoster:async targetUid=>firestoreRoster.listForManagerAuth(targetUid),
  planningCache:{invalidate:()=>{}},
  fetch:async(_url,options)=>{
   assert.equal(calls.lease,true);assert.equal(calls.gate,true);
   const payload=JSON.parse(options.body),submitted=payload.body||payload;
   assert.equal(submitted.sourceRevision,calls.submittedRevision);
   if(payload.identity)assert.equal(payload.identity.auditorId,'manager-1');calls.preflights++;
   return {ok:true,json:async()=>structuredClone(preview)};
  }});
 vm.runInContext(section(r15,'async function planningAtomicPreflight20(', 'const planningAtomicAppendProjector='),
  context);
 context.planningAtomicCommands=createPlanningAtomicCommandService({
  atomicStore:store,roster:async()=>firestoreRoster.list(),hardGate:()=>{},
  availabilityService:{acquirePlanningLease:async()=>{calls.leases++;calls.lease=true;return {token:'lease',document:{}};},
   releasePlanningLease:async()=>{calls.lease=false;},markPlanningLeaseUncertain:async()=>{}},
  gate:{acquire:async()=>{calls.gates++;calls.gate=true;return {token:'gate'};},
   release:async()=>{calls.gate=false;},uncertain:async()=>{}},
  preflight:context.planningAtomicPreflight20,
  projector:{apply:async()=>{calls.projections++;if(failProjection)throw Error('SYNTHETIC_PROJECTION_TIMEOUT');},
   inspect:async()=>({state:'MATCH',detail:[]})},
  appendProjector:{apply:async()=>{calls.notifications++;},inspect:async()=>({state:'MATCH',count:1})},
  postCommit:async()=>{calls.postCommits++;return {success:false,repairRequired:true,reason:'TEST_REPAIR'};}
 });
 vm.runInContext('async function route(req,res){const u={pathname:"/api/v1/planning/gas-commit"};'+
  section(r15,"if(req.method==='POST'&&u.pathname==='/api/v1/planning/gas-commit')",
   "if(req.method==='POST'&&u.pathname==='/api/v1/planning/reconcile-outbox')")+'}',context);
 async function commit(planning=body,actorEmail='manager@example.test',sentKey=key){
  calls.submittedRevision=planning.sourceRevision;
  const res=response();await context.route(request({planning,actorEmail},{'x-ams-bridge-key':sentKey}),res);
  return res;
 }
 return {context,calls,commit,roster};
}
{
 const {context,calls,commit,roster}=await atomicFixture();
 assert.equal((await commit(body,'manager@example.test','wrong')).status,403);
 assert.equal((await commit(body,'auditor@example.test')).status,409);
 assert.equal((await commit({...body,sourceRevision:''})).status,409);
 assert.equal(calls.commits,0);assert.equal(calls.preflights,0);
 context.process.env.AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED='false';
 assert.equal((await commit()).status,404);context.process.env.AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED='true';
 const first=await commit();assert.equal(first.status,200);assert.equal(first.body.newStatus,'Approved');
 assert.equal(first.body.plannedHours,1);assert.deepEqual(first.body.plannedDates,['2027-03-01']);
 roster[1].displayName='Changed name';roster[1].email='changed@example.test';
 const replay=await commit();assert.equal(replay.status,200);assert.equal(replay.body.idempotent,true);
 assert.equal(replay.body.operationId,first.body.operationId);
 assert.equal(replay.body.assignedTo,'auditor@example.test','receipt must come from the committed snapshot');
 const actor={role:'manager',auditorId:'manager-1',email:'manager@example.test',gasPlanningBridge:true};
 const normalized=bridge.normalizeGasPlanningRequest20(body);
 const spoofed=await context.planningAtomicCommands.commit({actor,body:{...normalized,auditorEmail:'forged@example.test'}});
 assert.equal(spoofed.operationId,first.body.operationId,'supplied email cannot change UID replay identity');
 await assert.rejects(()=>context.planningAtomicCommands.commit({actor,body:{...normalized,auditorUid:'',auditorEmail:'changed@example.test'}}),/AUDITOR_UID_REQUIRED/);
 await assert.rejects(()=>context.planningAtomicCommands.commit({actor,body:{...normalized,auditorUid:'unknown',auditorEmail:'changed@example.test'}}),/AUDITOR_UID_UNRESOLVED/);
 assert.equal(calls.commits,1);assert.equal(calls.preflights,1);assert.equal(calls.notifications,1);
 assert.equal(calls.lease,false);assert.equal(calls.gate,false);
}
{
 const {calls,commit}=await atomicFixture();
 const res=await commit({...body,sourceRevision:'f'.repeat(24)});
 assert.equal(res.status,409);assert.match(res.body.error,/PREFLIGHT_INVALID/);
 assert.equal(calls.commits,0);assert.equal(calls.notifications,0);
 assert.equal(calls.lease,false);assert.equal(calls.gate,false);
}
{
 const {calls,commit}=await atomicFixture({projectionUid:'wrong-uid'});
 const res=await commit();assert.equal(res.status,409);
 assert.match(res.body.error,/PROJECTION_UID_CONFLICT/);assert.equal(calls.commits,0);
 assert.equal(calls.notifications,0);assert.equal(calls.lease,false);assert.equal(calls.gate,false);
}
{
 const {context,calls}=await atomicFixture({projectionUid:'wrong-uid'});
 calls.submittedRevision=revision;
 await assert.rejects(()=>context.planningAtomicCommands.commit({
  actor:{role:'manager',auditorId:'manager-1',cookie:'session'},
  body:bridge.normalizeGasPlanningRequest20(body)
 }),/PROJECTION_UID_CONFLICT/);
 assert.equal(calls.commits,0);assert.equal(calls.projections,0);
 assert.equal(calls.lease,false);assert.equal(calls.gate,false);
}
for(const change of ['inactive','removed','missing-email']){
 const {calls,commit,roster}=await atomicFixture();
 const first=await commit();assert.equal(first.status,200);
 if(change==='inactive')roster[1].active=false;
 if(change==='removed')roster.splice(1,1);
 if(change==='missing-email')roster[1].email='';
 const replay=await commit();
 assert.equal(replay.status,200,change);
 assert.equal(replay.body.operationId,first.body.operationId);
 assert.equal(replay.body.idempotent,true);
 assert.equal(replay.body.postCommitRepairRequired,true);
 assert.equal(replay.body.postCommitRepairReason,'TEST_REPAIR');
 assert.equal(calls.commits,1);assert.equal(calls.preflights,1);
 assert.equal(calls.leases,1);assert.equal(calls.gates,1);
 assert.equal(calls.projections,1);assert.equal(calls.notifications,1);assert.equal(calls.postCommits,2);
 if(change==='missing-email'){
  const fresh=await commit({...body,sourceRevision:'f'.repeat(24)});
  assert.equal(fresh.status,409);
  assert.equal(calls.commits,1);assert.equal(calls.preflights,1);assert.equal(calls.lease,false);
  assert.equal(calls.leases,1);assert.equal(calls.gates,1);
  roster.push({role:'auditor',auditorId:'other',email:'',active:true});
  assert.equal((await commit()).status,409,'unrelated invalid identity blocks manager authorization');
  roster.pop();roster[0].active=false;
  assert.equal((await commit()).status,409,'inactive manager cannot replay');
 }
}
{
 const {calls,commit}=await atomicFixture({failProjection:true});
 const res=await commit();assert.equal(res.status,409);assert.equal(res.body.outcomeUnconfirmed,true);
 assert.equal(calls.commits,1);assert.equal(calls.notifications,0);
 assert.equal((await commit()).status,409);assert.equal(calls.commits,1);
}
console.log('Planning GAS bridge behavior: caller, endpoint, flags, read-only replay, locked UID preflight, durable receipt, exact-once retry and uncertainty passed');
