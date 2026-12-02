import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAvailabilityDefaultsPreviewRoute20} from './availability-defaults-preview-route-20.js';

const env={K_SERVICE:'ams-fase12-dev',AMS_DEV_AVAILABILITY_MIGRATION_PREVIEW_ENABLED:'true'};
const privateEmail='secret-auditor@example.com';
let calls=[],actor={role:'manager',auditorId:'manager-uid'},capture={};
const make=overrides=>createAvailabilityDefaultsPreviewRoute20({
 isDev:true,projectId:'audit-management-system-dev',env,
 resolveIdentity:async()=>{calls.push('session');return actor;},
 ...Object.fromEntries(['availability','roster','planning','targets'].map(name=>['read'+name[0].toUpperCase()+name.slice(1),async()=>{
  calls.push(name);return capture[name]??[{email:privateEmail,writerFenceVerified:true,versionBefore:'1',versionAfter:'1'}];
 }])),
 now:()=>new Date('2026-12-02T08:00:00Z'),...overrides
});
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
assert.deepEqual(result.body.issues,[{code:'SOURCE_READ_FAILED',source:'roster'}]);
assert(!JSON.stringify(result.body).includes(privateEmail));
result=await request(make({readTargets:async()=>null}));assert.equal(result.code,409);
assert(result.body.issues.some(x=>x.code==='SOURCE_CAPTURE_INCOMPLETE'&&x.source==='targets'));
const source=await readFile(new URL('./server-r15.js',import.meta.url),'utf8');
assert(source.includes("u.pathname==='/api/v1/manager/availability-defaults-migration-preview'"));
assert(source.includes('await availabilityDefaultsPreview20(req,res);return;'));
assert(!source.includes('verifiedEmailAliases:'));
console.log('availability preview route auth, gating, capture and redaction passed');
