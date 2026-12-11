import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {promisify} from 'node:util';
import {createFirestoreAvailabilityAdapter} from './availability-firestore-adapter-20.js';
import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
import {createPlanningDistributedGate} from './planning-distributed-gate-20.js';
import {createNativeModelCApprove20} from './planning-model-c-native-approve-20.js';
import {createNativeModelCCancel20} from './planning-model-c-native-cancel-20.js';
import {createRealizedHoursAtomicService20} from './realized-hours-atomic-service-20.js';
import {verifyProdRuntimeIdentity} from './prod-runtime-identity-20.mjs';

const projectId='audit-management-system-2-prod';
const databaseId='ams-release-check';
const expectedAccount='ams20-prod-runtime@'+projectId+'.iam.gserviceaccount.com';
const metadata='http://metadata.google.internal/computeMetadata/v1/';
const database='projects/'+projectId+'/databases/'+databaseId+'/documents';
const base='https://firestore.googleapis.com/v1/'+database;
const metadataOptions=()=>({headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(6000)});
const hash=value=>createHash('sha256').update(value).digest('hex');
const encode=value=>{
 if(value===null)return {nullValue:null};
 if(typeof value==='string')return {stringValue:value};
 if(typeof value==='boolean')return {booleanValue:value};
 if(typeof value==='number')return Number.isInteger(value)?{integerValue:String(value)}:{doubleValue:value};
 if(Array.isArray(value))return {arrayValue:{values:value.map(encode)}};
 return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([key,item])=>[key,encode(item)]))}};
};
async function getToken(){
 const response=await fetch(metadata+'instance/service-accounts/default/token',metadataOptions());
 if(!response.ok)throw Error('RELEASE_CHECK_METADATA_TOKEN_FAILED');
 return (await response.json()).access_token;
}
function testFetch(url,options){
 const parsed=new URL(url);
 if(parsed.origin!=='https://firestore.googleapis.com'||!parsed.pathname.startsWith('/v1/'+database))
  throw Error('RELEASE_CHECK_DESTINATION_BLOCKED');
 return fetch(url,{...options,signal:AbortSignal.timeout(15000)});
}
async function seed(documents){
 const writes=documents.map(([collection,id,payload])=>({
  update:{name:database+'/'+collection+'/'+id,fields:{payload:encode(payload)}},
  currentDocument:{exists:false}
 }));
 const response=await testFetch(base+':commit',{method:'POST',
  headers:{authorization:'Bearer '+await getToken(),'content-type':'application/json'},
  body:JSON.stringify({writes})});
 if(!response.ok){
  const error=await response.json();
  throw Error('RELEASE_CHECK_FIXTURE_SEED_'+response.status+': '+String(error.error?.message||'').slice(0,200));
 }
}
async function run(){
 await verifyProdRuntimeIdentity(expectedAccount);
 const projectResponse=await fetch(metadata+'project/project-id',metadataOptions());
 assert.ok(projectResponse.ok);
 assert.equal(await projectResponse.text(),projectId);
 const prefix='ams_planning_20_prod';
 const store=createPlanningAtomicFirestoreStore({projectId,databaseId,prefix,getToken,fetchImpl:testFetch,
  productionRealizedHours:true,productionManagerLifecycle:true});
 const id=randomUUID(),auditId='SYNTHETIC_LIFECYCLE_'+id,archivedId='SYNTHETIC_ARCHIVE_'+id;
 const auditorId='SYNTHETIC_AUDITOR_'+id,companyUid='SYNTHETIC_COMPANY_'+id,obligationId='SYNTHETIC_OBLIGATION_'+id;
 const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 const completedAt=new Date().toISOString().slice(0,10);
 const blocks=[{date,start:'09:00',end:'13:00'}],sourceRevision='1234567890abcdef12345678';
 const headers=['Audit ID','Company_UID','Company','Status','Auditor_UID','Planning JSON','Date - Planned','Date - Approved','Date accepted'];
 const snapshot={auditId,status:'Pending Approval',headers,sourceRevision,
  row:[auditId,companyUid,'Synthetic company','Pending Approval',auditorId,JSON.stringify({blocks}),date,'','']};
 const claims=Array.from({length:16},(_,i)=>{
  const minute=540+i*15;
  return {claimId:hash(auditorId+'|'+date+'|'+minute),auditId,auditorId,date,minute,revision:0,operationId:'BACKFILL'};
 });
 await seed([
  [prefix+'_audits',auditId,{auditId,revision:0,snapshot,auditorId,blocks,
   claimIds:claims.map(claim=>claim.claimId),pendingOperationId:null,lastOperationId:null}],
  ...claims.map(claim=>[prefix+'_claims',claim.claimId,claim]),
  ['ams_scope_extension_20_prod_auditcontext',auditId,{auditId,companyUid,lifecycleStatus:'PENDING_APPROVAL',
   obligationIds:[obligationId],writerFenceVerified:true,writerFreezeEvidenceRef:'ISOLATED_SYNTHETIC_TEST'}],
  ['ams_scope_extension_20_prod_obligation',obligationId,{auditId,companyUid,obligationId,linkState:'ACTIVE'}],
  ['ams_rotation_realized_audits_20_prod',hash(archivedId),{auditId:archivedId,auditorUid:auditorId,companyUid,
   company:'Synthetic company',status:'Completed',completedAt,year:Number(completedAt.slice(0,4)),scopeSlots:['SCOPE_01']}]
 ]);
 const actor={role:'manager',auditorId:'SYNTHETIC_MANAGER_'+id,email:'manager@example.test'};
 const gate=createPlanningDistributedGate(createFirestoreAvailabilityAdapter({projectId,databaseId,
  collection:'ams_planning_write_gate_20_prod',getToken,fetchImpl:testFetch}));
 const dependencies={store,gate,readRoster:async()=>[actor,{role:'auditor',auditorId,email:'auditor@example.test'}]};
 const approve=createNativeModelCApprove20(dependencies),cancel=createNativeModelCCancel20(dependencies);
 const approval={actor,body:{auditId,expectedRevision:sourceRevision}};
 const approved=await approve.commit(approval);
 assert.equal((await approve.commit(approval)).replayed,true);
 const afterApproval=await store.readAudit(auditId);
 assert.equal(afterApproval.snapshot.status,'Accepted');
 assert.equal(afterApproval.claimIds.length,16);
 assert.equal((await store.readOutbox(approved.operationId)).publication,'FIRESTORE_ONLY');
 const cancellation={actor,body:{auditId,options:{expectedRevision:afterApproval.snapshot.sourceRevision,reason:'Synthetic release check'}}};
 const cancelled=await cancel.commit(cancellation);
 assert.equal((await cancel.commit(cancellation)).replayed,true);
 const afterCancellation=await store.readAudit(auditId);
 assert.equal(afterCancellation.snapshot.status,'Pending Planning');
 assert.deepEqual(afterCancellation.claimIds,[]);
 assert.equal((await store.readOutbox(cancelled.operationId)).publication,'FIRESTORE_ONLY');
 const hours=createRealizedHoursAtomicService20({store,native:true});
 const requests=[5.25,6.5].map(hoursDedicated=>({actor,body:{auditId:archivedId,
  hoursDedicated,expectedHoursDedicated:0,requestId:randomUUID()}}));
 const outcomes=await Promise.allSettled(requests.map(request=>hours.commit(request)));
 assert.equal(outcomes.filter(item=>item.status==='fulfilled').length,1);
 const winnerIndex=outcomes.findIndex(item=>item.status==='fulfilled');
 const receipt=outcomes[winnerIndex].value;
 assert.match(outcomes[1-winnerIndex].reason.message,/STALE_REALIZED_HOURS|CONFLICT/);
 assert.equal((await store.readAudit(archivedId)).snapshot.hoursDedicated,receipt.newHoursDedicated);
 assert.equal((await store.readOutbox(receipt.operationId)).publication,'FIRESTORE_ONLY');
 assert.equal((await hours.commit(requests[winnerIndex])).replayed,true);
 const trail=await testFetch(base+'/'+prefix+'_model_c_events/'+receipt.operationId,
  {headers:{authorization:'Bearer '+await getToken()}});
 assert.ok(trail.ok);
 assert.match(JSON.stringify((await trail.json()).fields),/COMPLETED_HOURS_OVERRIDE/);
 const {stdout}=await promisify(execFile)(process.execPath,['--test','prod-legacy-lifecycle-routing-20-test.mjs']);
 assert.match(stdout,/multi-record planning requests stop at the PROD combined-visit boundary/);
 return {approvalAndCancellation:'PASS',combinedSheetsWriterIsolated:'PASS',realizedHours:'PASS',database:databaseId,fixture:id};
}

let active;
const server=createServer(async(req,res)=>{
 const respond=(status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));};
 if(req.method!=='POST'||req.url!=='/verify')return respond(404,{error:'NOT_FOUND'});
 if(active)return respond(409,{error:'CHECK_ALREADY_RUNNING'});
 try{active=run();respond(200,await active);}
 catch(error){console.error(error);respond(500,{error:String(error?.message||error).slice(0,240)});}
 finally{active=null;}
});
if(process.env.AMS_RELEASE_CHECK_ON_START==='true'){
 try{console.log('AMS_RELEASE_CHECK_RESULT '+JSON.stringify(await run()));}
 catch(error){console.error('AMS_RELEASE_CHECK_FAILED '+JSON.stringify({error:error?.message??String(error),stack:error?.stack}));}
}
server.listen(Number(process.env.PORT||8080),'0.0.0.0');
