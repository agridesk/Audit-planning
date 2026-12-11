import assert from 'node:assert/strict';
import {createScopeExtensionFirestoreStore20} from './model-c-scope-extension-firestore-store-20.mjs';
assert.throws(()=>createScopeExtensionFirestoreStore20({}),/EXT_FIRESTORE_CUTOVER_UNVERIFIED/);
assert.throws(()=>createScopeExtensionFirestoreStore20({migrationVerified:true}),/EXT_FIRESTORE_CUTOVER_UNVERIFIED/);
assert.throws(()=>createScopeExtensionFirestoreStore20({writerFenceVerified:true}),/EXT_FIRESTORE_CUTOVER_UNVERIFIED/);
let reads=0,commits=0;
const payload=v=>({mapValue:{fields:Object.fromEntries(Object.entries(v).map(([key,val])=>[key,typeof val==='number'?{integerValue:String(val)}:typeof val==='string'?{stringValue:val}:{booleanValue:val}]))}});
const current={obligationId:'O1',companyUid:'C1',auditId:'A1',scopeCode:'ABC',linkState:'ACTIVE',revision:1,pendingProjectionId:'',baseExpiry:'2027-01-31',effectiveExpiry:'2027-01-31',windowFrom:'2026-12-01',windowTo:'2027-01-31',extensionApplied:false,extensionMetadata:''};
const fetchImpl=async(url,options={})=>{
 if(url.endsWith(':beginTransaction'))return{ok:true,json:async()=>({transaction:'TX'})};
 if(url.includes('_event/'))return{status:404,ok:false};
 if(url.includes('_auditcontext/'))return{ok:true,json:async()=>({updateTime:'2026-11-01T00:00:00Z',fields:{payload:{mapValue:{fields:{auditId:{stringValue:'A1'},companyUid:{stringValue:'C1'},lifecycleStatus:{stringValue:'PENDING_PLANNING'},writerFenceVerified:{booleanValue:true},obligationIds:{arrayValue:{values:[{stringValue:'O1'}]}}}}}}})};
 if(url.includes('_obligation/')){reads++;return{ok:true,json:async()=>({updateTime:'2026-11-01T00:00:00Z',fields:{payload:payload(current)}})}}
 if(url.endsWith(':commit')){commits++;const body=JSON.parse(options.body);assert.equal(body.writes.length,3);assert(body.writes.every(w=>w.update&&w.currentDocument));assert(body.writes.every(w=>w.update.name.startsWith('projects/audit-management-system-dev/databases/(default)/documents/ams_scope_extension_20_dev_')),'Firestore operational writes must use resource paths, not HTTP URLs');return{ok:true,json:async()=>({writeResults:[{},{},{}]})}}
 throw Error('unexpected mock request '+url);
};
const store=createScopeExtensionFirestoreStore20({projectId:'audit-management-system-dev',getToken:async()=> 'fake',fetchImpl,migrationVerified:true,writerFenceVerified:true});
const receipt=await store.runAtomic({obligationId:'O1',auditId:'A1',scopeCode:'ABC',expectedRevision:1,idempotencyKey:'REQ1',requestDigest:'DIGEST',actorId:'M1',action:'apply',execute:({obligation})=>({obligationId:'O1',expectedRevision:1,nextRevision:2,before:{effectiveExpiry:obligation.effectiveExpiry},after:{effectiveExpiry:'2027-04-30',extensionMetadata:'{"transactionId":"REQ1"}'},transaction:{transactionId:'REQ1',requestDigest:'DIGEST',obligationId:'O1',action:'apply',auditId:'A1',actorUid:'M1'},outbox:{obligationId:'O1',auditId:'A1'}})});
assert.equal(receipt.projection,'PENDING');assert.equal(commits,1);assert.equal(reads,1);
await assert.rejects(()=>store.markProjected({obligationId:'O1',operationId:'REQ1',proof:{verified:false}}),/EXT_PROJECTION_PROOF_INVALID/);
await assert.rejects(()=>store.markProjected({obligationId:'O1',operationId:'REQ1',proof:{verified:true,obligationId:'O1',operationId:'REQ1',rowHash:'bad'}}),/EXT_PROJECTION_PROOF_INVALID/);
assert.equal(typeof store.readOutbox,'function');
assert.equal(typeof store.markProjected,'function');
assert.equal(typeof store.listOutbox,'function');
await assert.rejects(()=>store.listOutbox({pageSize:201}),/EXT_OUTBOX_SCAN_INVALID/);
await assert.rejects(()=>store.listOutbox({pageSize:0}),/EXT_OUTBOX_SCAN_INVALID/);
const batches=[];
const gridStore=createScopeExtensionFirestoreStore20({
 projectId:'audit-management-system-dev',getToken:async()=> 'fake',migrationVerified:true,writerFenceVerified:true,
 fetchImpl:async(url,{body})=>{
  assert.ok(url.endsWith(':runQuery'));
  const {structuredQuery}=JSON.parse(body);
  const filter=structuredQuery.where.fieldFilter;
  assert.equal(filter.field.fieldPath,'payload.auditId');
  assert.equal(filter.op,'IN');
  const group=filter.value.arrayValue.values.map(value=>value.stringValue);
  batches.push(group);
  if(!group.includes('A1'))return {ok:true,json:async()=>[{}]};
  return {ok:true,json:async()=>[
   {document:{name:'path/O1',fields:{payload:payload({...current,extensionApplied:true})}}},
   {document:{name:'path/O2',fields:{payload:payload({...current,obligationId:'O2',linkState:'REMOVED'})}}}
  ]};
 }
});
const ids=Array.from({length:31},(_,index)=>'A'+(index+1));
const [obligations,links]=await gridStore.readGridObligationValues([...ids,'A1']);
assert.deepEqual(batches,[ids.slice(0,30),ids.slice(30)]);
assert.deepEqual(obligations.values.slice(1),[['O1','C1','ABC','','','','Yes','','2027-01-31','2027-01-31','2026-12-01','2027-01-31']]);
assert.deepEqual(links.values.slice(1),[['A1','O1','ACTIVE']]);
console.log('PASS Firestore extension gate and three-write transaction contract');
