import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

for (const [file, name, expected] of [
 ['server-r4.js', 'directManagerApprove', 'PROD_LIFECYCLE_CANONICAL_WRITER_REQUIRED'],
 ['server-r4.js', 'directManagerCancel', 'PROD_LIFECYCLE_CANONICAL_WRITER_REQUIRED'],
 ['server-r6.js', 'combinedCommit', 'PROD_COMBINED_VISIT_CANONICAL_WRITER_REQUIRED']
]) {
 test(`${name} fences the legacy writer before any dependencies in PROD`, async () => {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const start = source.indexOf(`\nasync function ${name}(`);
  assert.notEqual(start, -1);
  const end = source.indexOf('\n}', start);
  assert.notEqual(end, -1);
  const reads = [];
  const blockedDependency = key => () => { reads.push(key); throw Error(key); };
  const handler = runInNewContext(source.slice(start, end + 2) + `\n${name};`, {
   process: {env: {AMS_RUNTIME_ENV: 'PROD'}},
   clean: blockedDependency('input'),
   sheetsBatchGet: blockedDependency('sheet read'),
   sheetsValuesBatchUpdate: blockedDependency('sheet write'),
   SID: 'test-sheet'
  });
  await assert.rejects(handler({}, {}), {message: expected});
  assert.deepEqual(reads, []);
 });
}

test('manager action aliases cannot reach the GAS bridge for approval or cancellation in PROD', async () => {
 const source=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
 const start=source.indexOf('\nasync function canonicalManagerAction(');
 assert.notEqual(start,-1);
 const end=source.indexOf('\n}',start);
 const handler=runInNewContext(source.slice(start,end+2)+'\ncanonicalManagerAction;',{
  clean: value=>String(value??'').trim(),
  process:{env:{AMS_RUNTIME_ENV:'PROD',AMS_MANAGER_CANONICAL_GAS_WRITE_ENABLED:'true'}},
  managerCanonicalWriteBridge20(){assert.fail('GAS bridge reached');}
 });
 for(const action of ['approve','cancel']){
  await assert.rejects(handler({role:'manager'},{auditId:'AUD_TEST',action,options:{reason:'Test'}}),
   {message:'PROD_LIFECYCLE_CANONICAL_WRITER_REQUIRED'});
 }
});

test('realized hours route is opt-in in PROD and enforces manager and origin', async () => {
 const source=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
 const start=source.indexOf("  if(req.method==='POST'&&u.pathname==='/api/v1/manager/realized-hours-direct'");
 assert.notEqual(start,-1);
 const end=source.indexOf('\n  }',start);
 const origin='https://ams-prod.example';
 const body={auditId:'AUD_TEST',expectedHoursDedicated:5,hoursDedicated:5.25};
 async function run({role,requestOrigin=origin,enabled=true}){
  const calls=[];
  const route=runInNewContext(`(async function(req,res,u){${source.slice(start,end+4)} return 'fallback';})`,{
   runtime:{isDev:false,origin},planningAtomicRealizedHours:null,prodRealizedHours:enabled?{}:null,
   session:async()=>role?{role}:null,
   respondToAtomicGridLifecycle:async(_req,_res,command)=>calls.push(command)
  });
  let status;
  const req={method:'POST',headers:{origin:requestOrigin},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
  const result=await route(req,{writeHead(code){status=code;},end(){}},{pathname:'/api/v1/manager/realized-hours-direct'});
  return {status,calls,result};
 }
 assert.equal((await run({role:'manager',enabled:false})).result,'fallback');
 assert.equal((await run({})).status,401);
 assert.equal((await run({role:'auditor'})).status,403);
 assert.equal((await run({role:'manager',requestOrigin:'https://other.example'})).status,403);
 const authorized=await run({role:'manager'});
 assert.equal(authorized.calls.length,1);
 assert.equal(authorized.calls[0].action,'REALIZED_HOURS');
 assert.equal(authorized.calls[0].body.hoursDedicated,5.25);
});

test('multi-record planning requests stop at the PROD combined-visit boundary', async () => {
 const source=readFileSync(new URL('./server-r6.js',import.meta.url),'utf8');
 const start=source.indexOf("  if(req.method==='POST'&&u.pathname==='/api/v1/planning/direct-commit')");
 assert.notEqual(start,-1);
 const end=source.indexOf('\n  }',start);
 const route=runInNewContext(`(async function(req,res,u,raw){${source.slice(start,end+4)} return 'fallback';})`,{
  process:{env:{AMS_RUNTIME_ENV:'PROD'}},
  clean: value=>String(value??'').trim(),
  sendJson:(_res,status,body)=>({status,...body}),
  innerSession(){assert.fail('Combined request proceeded into the legacy route');}
 });
 const req={method:'POST'};
 const url={pathname:'/api/v1/planning/direct-commit'};
 for(const selection of [{visitAuditIds:['AUD_B']},{visitMembers:[{auditId:'AUD_B'}]}]){
  const result=await route(req,{},url,JSON.stringify({auditId:'AUD_A',...selection}));
  assert.equal(result.status,409);
  assert.equal(result.error,'PROD_COMBINED_VISIT_CANONICAL_WRITER_REQUIRED');
  assert.equal(result.writeOutcome,'NOT_COMMITTED');
 }
 assert.equal(await route(req,{},url,'{"auditId":"AUD_A"}'),'fallback');
});

test('manager grid and direct aliases route approval and cancellation to the PROD handler', async () => {
 const source=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
 const start=source.indexOf('  const genericManagerAction=u.pathname');
 assert.notEqual(start,-1);
 const end=source.indexOf('\n  }',start);
 const origin='https://ams-prod.example';
 const route=runInNewContext(`(async function(req,res,u){${source.slice(start,end+4)} return 'fallback';})`,{
  runtime:{origin},planningAtomicLifecycle:null,prodManagerLifecycle:{APPROVE:{},CANCEL:{}},
  atomicLifecyclePaths:{'/api/v1/manager/approve-direct':'APPROVE','/api/v1/manager/cancel-direct':'CANCEL'},
  session:async()=>({role:'manager'}),
  proxy(){assert.fail('Approval or cancellation fell back to the legacy proxy');},
  respondToAtomicGridLifecycle:async(_req,res,command)=>{res.command=command;}
 });
 for(const [path,action] of [
  ['/api/v1/manager/action','APPROVE'],['/api/v1/manager/action','CANCEL'],
  ['/api/v1/manager/approve-direct','APPROVE'],['/api/v1/manager/cancel-direct','CANCEL']
 ]){
  const res={};
  await route({method:'POST',headers:{origin},async *[Symbol.asyncIterator](){
   yield JSON.stringify({auditId:'AUD_TEST',action:action.toLowerCase()});
  }},res,{pathname:path});
  assert.equal(res.command.action,action);
  assert.equal(res.command.body.auditId,'AUD_TEST');
 }
});
