import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createPlanningAtomicRecovery} from './planning-atomic-recovery-20.js';
import {createPlanningDistributedGate} from './planning-distributed-gate-20.js';

const auditId='audit-dispatch-1',operationId='d'.repeat(64),actorId='manager-1',leaseToken='lease-1';
function fixture({failProjection=false}={}){
 const gateDocs=new Map(),outbox=new Map(),audit={auditId,revision:1,pendingOperationId:operationId};
 const snapshot={auditId,status:'Approved',projectionWrites:[{range:'Audit planning!A2:B2',values:[['audit-dispatch-1','Approved']]}],
  projectionPreconditions:[{range:'Audit planning!A2:B2',before:['audit-dispatch-1','Pending Planning']}],
  appendIntents:[{range:'Notification Queue!A:M',values:[['intent-1','PENDING']]}]};
 outbox.set(operationId,{auditId,operationId,actorId,action:'PLAN',revision:1,auditorId:'auditor-1',
  dispatchMetadata:{actorRole:'manager',availabilityLeaseToken:leaseToken},snapshot,state:'PENDING'});
 const adapter={async read(id){return structuredClone(gateDocs.get(id)??null);},
  async compareAndSwap(id,expected,next){if((gateDocs.get(id)?.version??0)!==expected)return false;gateDocs.set(id,structuredClone(next));return true;}};
 const gate=createPlanningDistributedGate(adapter);
 const events={rowWrites:0,appendWrites:0,markProjected:0,leaseRelease:0,leaseUncertain:0,finalize:0,emailSends:0,outboxLists:0};
 const store={
  async listOutbox(){events.outboxLists++;return {entries:[...outbox.values()].map(entry=>structuredClone(entry)),nextPageToken:null};},
  async readOutbox(id){return structuredClone(outbox.get(id)||null);},
  async readAudit(){return structuredClone(audit);},
  async markProjected({operationId:id}){events.markProjected++;outbox.get(id).state='PROJECTED';audit.pendingOperationId=null;return {state:'PROJECTED'};},
  async markUncertain({operationId:id}){outbox.get(id).state='UNCERTAIN';return {state:'UNCERTAIN'};}
 };
 const projector={
  async apply({operationId:id,gateToken,plan,allowMissingAvailabilityRows}){
   assert.equal(id,operationId);assert.deepEqual(plan,snapshot);assert.equal(allowMissingAvailabilityRows,true);
   const current=await gate.read();assert.equal(current.holder.token,gateToken);assert.equal(current.holder.state,'ACTIVE');
   events.rowWrites++;if(failProjection)throw Error('SHEETS_TIMEOUT');
  },
  async inspect(){return {state:failProjection?'MISSING':'MATCH',detail:[{range:'Audit planning!A2:B2'}]};}
 };
 const appendProjector={
  async apply({operationId:id,gateToken,intents}){
   assert.equal(id,operationId);assert.ok(gateToken);assert.deepEqual(intents,snapshot.appendIntents);
   events.appendWrites++;
  },
  async inspect(){return {state:failProjection?'MISSING':'MATCH',count:1};}
 };
 const availabilityService={
  async releasePlanningLease({actor,auditorId:id,token}){assert.equal(actor.role,'manager');assert.equal(id,'auditor-1');assert.equal(token,leaseToken);events.leaseRelease++;},
  async markPlanningLeaseUncertain(){events.leaseUncertain++;}
 };
 const postCommit=async({actor,body,operationId:id})=>{assert.equal(actor.auditorId,actorId);assert.equal(body.auditId,auditId);assert.equal(id,operationId);events.finalize++;return {success:true};};
 const makeRecovery=()=>createPlanningAtomicRecovery({store,projector,appendProjector,gate,availabilityService,postCommit});
 return {gate,store,outbox,audit,snapshot,events,makeRecovery};
}

{
 const f=fixture(),unrelatedOperationId='e'.repeat(64);
 f.outbox.set(unrelatedOperationId,{...structuredClone(f.outbox.get(operationId)),
  auditId:'unrelated-audit',operationId:unrelatedOperationId,state:'PENDING'});
 const holder=await f.gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING'});
 await f.gate.handoff({token:holder.token,operationId});
 const recovery=f.makeRecovery(),server=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
 const dispatchStart=server.indexOf('// A Save may attempt only its own durable operation.');
 const dispatchEnd=Math.max(
  server.indexOf('// Optional settlement scan only reconciles independently verified rows/leases.',dispatchStart),
  server.indexOf('// Start one bounded recovery scan on DEV startup; it never guesses missing writes.',dispatchStart)
 );
 assert.ok(dispatchStart>=0&&dispatchEnd>dispatchStart,'runtime Save dispatcher must be defined before recovery startup');
 const dispatcher=server.slice(dispatchStart,dispatchEnd);
 let dispatchedOperationId,dispatchResult;
 const finished=new Promise(resolve=>{dispatchResult=resolve;});
 const recoveryFacade={async dispatchOperation(id){
  dispatchedOperationId=id;
  const result=await recovery.dispatchOperation(id);
  dispatchResult(result);
  return result;
 }};
 runInNewContext(dispatcher+`dispatchAtomicOutbox('${operationId}');`,{
  planningAtomicRecovery:recoveryFacade,console:{info(){},error(error){throw Error(error);}}
 });
 const result=await finished;
 assert.equal(result.state,'PROJECTED');
 assert.equal(dispatchedOperationId,operationId);
 assert.equal(f.outbox.get(operationId).state,'PROJECTED');
 assert.equal(f.outbox.get(unrelatedOperationId).state,'PENDING',
  'an operation-scoped Save dispatch must leave unrelated pending outbox entries untouched');
 assert.equal(f.events.rowWrites,1);
 assert.equal(f.events.appendWrites,1);
 assert.equal(f.events.outboxLists,0,'operation-scoped dispatch reads only the requested durable outbox record');
 await assert.rejects(()=>recovery.dispatchOperation('not-an-operation-id'),/ATOMIC_DISPATCH_OPERATION_ID_INVALID/);

 let failureLogged=false,resolveFailure;
 const failureObserved=new Promise(resolve=>{resolveFailure=resolve;});
 runInNewContext(dispatcher+`dispatchAtomicOutbox('${operationId}');`,{
  planningAtomicRecovery:{async dispatchOperation(){throw Error('TEST_DISPATCH_FAILURE');}},
  console:{info(){},error(){failureLogged=true;resolveFailure();}}
 });
 await failureObserved;
 assert.equal(failureLogged,true,'a failed async projection is logged and cannot fail the committed route response');
}

{
 const f=fixture(),first=f.makeRecovery(),second=f.makeRecovery();
 const holder=await f.gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING'});
 await f.gate.handoff({token:holder.token,operationId});
 const [a,b]=await Promise.all([first.dispatchPending(),second.dispatchPending()]);
 assert.equal(f.outbox.get(operationId).state,'PROJECTED');
 assert.equal(f.audit.pendingOperationId,null);
 assert.equal((await f.gate.read()).holder,null);
 assert.equal(f.events.rowWrites,1,'only one dispatcher projects the committed snapshot');
 assert.equal(f.events.appendWrites,1,'notification intents are appended once');
 assert.equal(f.events.markProjected,1);
 assert.equal(f.events.leaseRelease,1);
 assert.equal(f.events.finalize,1);
 assert.equal(f.events.emailSends,0,'dispatch enqueues notification intents but never sends mail');
 assert.equal(a.projected+b.projected,1);
}

{
 const f=fixture();
 await f.gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING'});
 // The Save process exits after its Firestore transaction but before handoff.
 // A fresh worker resumes from the durable outbox and the persisted gate.
 const restartedWorker=f.makeRecovery();
 const resumed=await restartedWorker.dispatchPending();
 assert.equal(resumed.projected,1);
 assert.equal(f.outbox.get(operationId).state,'PROJECTED');
 assert.equal(f.audit.pendingOperationId,null);
 assert.equal(f.events.rowWrites,1);
 assert.equal(f.events.appendWrites,1);
 assert.equal(f.events.emailSends,0);
}

{
 const f=fixture();
 delete f.outbox.get(operationId).dispatchMetadata;
 await f.gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING'});
 const outcome=await f.makeRecovery().dispatchPending();
 assert.equal(outcome.projected,0,'legacy lifecycle outboxes must not be handed to the Save dispatcher');
 assert.equal(f.events.rowWrites,0);
 assert.equal((await f.gate.read()).holder.state,'ACTIVE');
}

{
 const f=fixture();
 const holder=await f.gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING'});
 await f.gate.handoff({token:holder.token,operationId});
 await f.gate.claimDispatch({operationId});
 // A claimed worker may still have an in-flight Sheets write. Never steal it
 // based only on a restarted process or elapsed time.
 const resumed=await f.makeRecovery().dispatchPending();
 assert.equal(resumed.projected,0);
 assert.equal(f.events.rowWrites,0);
 assert.equal(f.outbox.get(operationId).state,'PENDING');
 assert.equal((await f.gate.read()).holder.state,'ACTIVE');
}

{
 const f=fixture({failProjection:true}),recovery=f.makeRecovery();
 const holder=await f.gate.acquire({operationId,actorId,kind:'ATOMIC_PLANNING'});
 await f.gate.handoff({token:holder.token,operationId});
 const result=await recovery.dispatchPending();
 assert.equal(result.recoveryRequired,1);
 assert.equal(f.outbox.get(operationId).state,'UNCERTAIN');
 assert.equal(f.audit.pendingOperationId,operationId);
 assert.equal((await f.gate.read()).holder.state,'UNCERTAIN');
 assert.equal(f.events.leaseUncertain,1);
 assert.equal(f.events.markProjected,0);
 assert.equal(f.events.emailSends,0);
 const retry=await recovery.dispatchPending();
 assert.equal(retry.projected,0,'uncertain writes are never blindly retried');
 assert.equal(f.events.rowWrites,1);
}

{
 const source=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
 assert.match(source,/import \{createPlanningAtomicRecovery\} from '\.\/planning-atomic-recovery-20\.js'/,
  'the deployed server must import the exercised recovery implementation');
 const saveStart=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/planning/batch-commit'");
 const saveEnd=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/planning/gas-commit'",saveStart);
 assert.ok(saveStart>=0&&saveEnd>saveStart,'the Save routes must be present in the runtime entrypoint');
 const saveRoutes=source.slice(saveStart,saveEnd);
 assert.doesNotMatch(saveRoutes,/dispatchPending\(/,'Save routes must never scan unrelated pending outbox records');
 assert.match(saveRoutes,/dispatchAtomicOutbox\(result\.operationId\)/);
 assert.match(saveRoutes,/dispatchAtomicOutbox\(outcome\.operationId\)/);
 assert.doesNotMatch(source,/setInterval\(\(\)=>\{void dispatchAtomicOutbox/,
  'queue-wide dispatch must not start on a timer without the dedicated scheduler');

 const directStart=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/planning/direct-commit'&&planningAtomicCommands){");
 const directEnd=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/planning/gas-commit'){",directStart);
 assert.ok(directStart>=0&&directEnd>directStart,'the Manager Planning Save route must be present');
 const operationId='d'.repeat(64),dispatchCalls=[];
 let responseStatus=0,responseBody;
 const req={method:'POST',headers:{cookie:'manager-session'},async *[Symbol.asyncIterator](){yield '{}';}};
 await runInNewContext('(async()=>{'+source.slice(directStart,directEnd)+'})()',{
  req,u:{pathname:'/api/v1/planning/direct-commit'},
  session:async()=>({role:'manager',auditorId:'manager-1'}),
  planningAtomicCommands:{async commit(){return {success:true,commitStatus:'COMMITTED',
   status:'PROJECTION_PENDING',projection:'PROJECTION_PENDING',projectionStatus:'PROJECTION_PENDING',operationId};}},
  dispatchAtomicOutbox(id){dispatchCalls.push(id);return new Promise(()=>{});},
  planningCache:{invalidate(){}},
  res:{writeHead(status){responseStatus=status;},end(raw){responseBody=JSON.parse(raw);}}
 });
 assert.equal(responseStatus,200);
 assert.deepEqual(dispatchCalls,[operationId]);
 assert.equal(responseBody.commitStatus,'COMMITTED');
 assert.equal(responseBody.projectionStatus,'PROJECTION_PENDING',
  'the Save response must not wait for immediate projection dispatch');

 const schedulerStart=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/internal/planning/atomic-outbox-reconcile'){");
 const schedulerEnd=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/internal/swap20/reconcile'){",schedulerStart);
 assert.ok(schedulerStart>=0&&schedulerEnd>schedulerStart,'the dedicated Planning scheduler route must remain present');
 const route=source.slice(schedulerStart,schedulerEnd),calls=[];
 async function invoke({authorized=true,enabled=true,dev=true,recoveryConfigured=true,schedulerConfigured=true}={}){
  let status=0,body='';
  await runInNewContext('(async()=>{'+route+'})()',{
   req:{method:'POST',headers:{authorization:'Bearer scheduler-token'}},
   u:{pathname:'/api/v1/internal/planning/atomic-outbox-reconcile'},
   runtime:{isDev:dev},planningAtomicEnabled:enabled,
   planningSchedulerVerifier:schedulerConfigured?{async verify(){calls.push('verify');return authorized;}}:null,
   planningAtomicRecovery:recoveryConfigured?{
    async dispatchPending({limit}){calls.push('dispatch:'+limit);return {scanned:1,projected:1,recoveryRequired:0,errors:0};},
    async scan({limit}){calls.push('scan:'+limit);return {scanned:1,recovered:1,unresolved:0,errors:0};}
   }:null,
   console:{info(){}},
   res:{writeHead(code){status=code;},end(value){body=value;}}
  });
  return {status,body:status===200?JSON.parse(body):body};
 }
 const unauthorized=await invoke({authorized:false});
 assert.equal(unauthorized.status,403);
 assert.deepEqual(calls,['verify']);
 calls.length=0;
 const disabled=await invoke({enabled:false});
 assert.equal(disabled.status,404);
 assert.deepEqual(calls,[],'feature-off scheduler requests do not inspect or dispatch outboxes');
 assert.equal((await invoke({dev:false})).status,404,'the endpoint is DEV-only');
 assert.equal((await invoke({recoveryConfigured:false})).status,404,'no recovery dependency means no dispatch');
 assert.equal((await invoke({schedulerConfigured:false})).status,404,'no verified OIDC scheduler means no dispatch');
 calls.length=0;
 const accepted=await invoke();
 assert.equal(accepted.status,200);
 assert.deepEqual(calls,['verify','dispatch:100','scan:100']);
 assert.equal(accepted.body.dispatch.projected,1);
 assert.equal(accepted.body.recovery.recovered,1);

 const scheduler=JSON.parse(readFileSync(new URL('./ams-planning-outbox-reconcile-dev.scheduler.json.template',import.meta.url),'utf8'));
 assert.equal(scheduler.name,'projects/${GCP_PROJECT_ID}/locations/europe-west1/jobs/ams-planning-outbox-reconcile-dev');
 assert.equal(scheduler.httpTarget.httpMethod,'POST');
 assert.equal(scheduler.httpTarget.uri,'${AMS_DEV_SERVICE_URL}/api/v1/internal/planning/atomic-outbox-reconcile');
 assert.equal(scheduler.httpTarget.oidcToken.serviceAccountEmail,'${AMS_PLANNING_SCHEDULER_SA_EMAIL}');
 assert.equal(scheduler.httpTarget.oidcToken.audience,'${AMS_PLANNING_SCHEDULER_AUDIENCE}');
 assert.match(scheduler.description,/ams-fase12-dev/);
 assert.ok(!scheduler.name.includes('swap20'),'planning dispatch uses a separate job, not the SWAP scheduler');
 assert.match(route,/planningSchedulerVerifier\.verify\(req\.headers\.authorization\)/);
 assert.doesNotMatch(route,/swap20Scheduler\.verify/,'Planning dispatch has a separate OIDC identity from SWAP');
}
{
 const source=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
 const routeStart=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/internal/swap20/reconcile'){");
 const routeEnd=source.indexOf("if(req.method==='POST'&&u.pathname==='/api/v1/internal/swap20/stage-inactive-proposals'){",routeStart);
 assert.ok(routeStart>=0&&routeEnd>routeStart,'existing OIDC scheduler route must be present');
 const route=source.slice(routeStart,routeEnd),calls=[];
 async function invoke(authorized){
  let status=0,body='';
  await runInNewContext('(async()=>{'+route+'})()',{
   req:{method:'POST',headers:{authorization:'Bearer scheduler-token'}},
   u:{pathname:'/api/v1/internal/swap20/reconcile'},
   runtime:{isDev:true},
   swap20Scheduler:{
    async verify(){return authorized;},
    async reconcile(){calls.push('reconcile');return {ok:true,records:6};}
   },
   planningAtomicRecovery:{
    async dispatchPending({limit}){calls.push('dispatch:'+limit);return {scanned:1,projected:1,recoveryRequired:0,errors:0};},
    async scan({limit}){calls.push('scan:'+limit);return {scanned:1,recovered:1,unresolved:0,errors:0};}
   },
   console:{info(){}},
   res:{writeHead(code){status=code;},end(value){body=value;}}
  });
  return {status,body:status===200?JSON.parse(body):body};
 }
 const rejected=await invoke(false);
 assert.equal(rejected.status,403);
 assert.deepEqual(calls,[],'unauthenticated requests cannot trigger dispatcher or recovery writes');
 const accepted=await invoke(true);
 assert.equal(accepted.status,200);
 assert.deepEqual(calls,['reconcile'],'the SWAP scheduler must not dispatch Planning outbox work');
 assert.equal(accepted.body.planningOutbox,undefined);
}

console.log('Atomic projection dispatch: single-owner handoff, idempotent append, committed receipt, recovery fence, and no mail send passed');
