import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {managerApprovalBlocks20,resolveManagerApprovalRecipient20 as resolve} from './manager-approve-recipient-20.mjs';
const headers=['Auditor_UID','E-mail','Name'];
const rows=[headers,['uid-1','new@example.test','Auditor One'],['uid-2','other@example.test','Auditor Two']];
assert.equal(resolve({assigned:'old@example.test',assignedUid:'uid-1',auditorValues:rows}),'new@example.test');
assert.equal(resolve({assigned:'Auditor Two',auditorValues:rows}),'other@example.test');
assert.equal(resolve({assigned:'OTHER@EXAMPLE.TEST',auditorValues:rows}),'other@example.test');
assert.throws(()=>resolve({assigned:'old@example.test',auditorValues:rows}),/IDENTITY_NOT_UNIQUE_OR_MISSING/);
assert.throws(()=>resolve({assigned:'',auditorValues:rows}),/RECIPIENT_REQUIRED/);
assert.throws(()=>resolve({assignedUid:'missing',auditorValues:rows}),/UID_NOT_UNIQUE_OR_MISSING/);
assert.throws(()=>resolve({assignedUid:'uid-1',auditorValues:[headers,rows[1],rows[1]]}),/UID_NOT_UNIQUE_OR_MISSING/);
assert.throws(()=>resolve({assignedUid:'uid-1',auditorValues:[['E-mail','Name'],['a@example.test','Auditor One']]}),/IDENTITY_SCHEMA_MISSING/);
assert.throws(()=>resolve({assignedUid:'uid-1',auditorValues:[headers,['uid-1','invalid','Auditor One']]}),/RECIPIENT_REQUIRED/);
assert.throws(()=>resolve({assigned:'Auditor One',auditorValues:[headers,rows[1],['uid-3','third@example.test','Auditor One']]}),/IDENTITY_NOT_UNIQUE_OR_MISSING/);
const source=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
const start=source.indexOf('async function directManagerApprove('),end=source.indexOf('let directAcceptSheetIdsCache20=',start);
assert.ok(start>=0&&end>start);
const handler=source.slice(start,end);
assert.match(source,/import \{[^}]*\bresolveManagerApprovalRecipient20\b[^}]*\} from '\.\/manager-approve-recipient-20\.mjs'/);
assert.match(handler,/resolveManagerApprovalRecipient20\(/);
assert.match(handler,/beforeKey!=='PENDING_APPROVAL'/);
assert.match(handler,/set\(\['Status'\],'Accepted'\)/);
assert.match(handler,/recipientEmail,resultStatus:'Accepted'/);
assert.ok(handler.indexOf('resolveManagerApprovalRecipient20(')<handler.indexOf("set(['Status'],'Accepted')"));
console.log('Manager approve recipient behavior + integration contract PASS (16)');

const slot={date:'2026-12-01',start:'09:00',end:'12:00'};
assert.deepEqual(managerApprovalBlocks20(JSON.stringify({blocks:[slot]})),[slot]);
assert.deepEqual(managerApprovalBlocks20(JSON.stringify({formalHours:9})),[]);
assert.deepEqual(managerApprovalBlocks20(JSON.stringify({blocks:[{...slot,end:'08:00'}]})),[]);

const auditHeaders=['Audit ID','Status','Assigned to','Auditor_UID','Planning JSON','Date - Planned','Hours planned','Company','Company_UID'];
async function approve({plan={blocks:[{...slot,hours:3}]},hours='',status='Pending Approval',failSerialization=0,failScope=false,failAppend=false}={}){
  const mutations=[],appends=[];
  const auditRow=['audit-1',status,'old@example.test','uid-1',JSON.stringify(plan),'2026-12-01',hours,'Company One','company-1'];
  let serializations=0;
  const json={parse:JSON.parse,stringify(value){
    if(++serializations===failSerialization)throw Error('SERIALIZATION_FAILED');
    return JSON.stringify(value);
  }};
  const ctx={
    process:{env:{AMS_RUNTIME_ENV:'DEV'}},JSON:json,createHash,
    clean:v=>String(v==null?'':v).trim(),
    col:(h,names)=>h.findIndex(x=>names.some(n=>x.toLowerCase()===n.toLowerCase())),
    val:(r,i)=>i<0?'':String(r[i]??'').trim(),
    dateOnly:v=>v,managerApprovalBlocks20,resolveManagerApprovalRecipient20:resolve,
    directStatusKey:v=>v.toUpperCase().replace(/[\s-]+/g,'_'),
    directRowRevision:()=> 'revision',
    findAudit:values=>({h:values[0],row:values[1],sourceRow:2}),
    isoLocalStamp:()=> '2026-12-01T12:00:00',
    a1col:()=> 'I',scopeCatalog:()=>{if(failScope)throw Error('SCOPE_FAILED');return [];},scopesForAudit:()=>[],
    withDirectManagerActionLock:async(_id,fn)=>fn(),
    sheetsBatchGet:async()=>[
      {values:[auditHeaders,auditRow]},{values:rows},
      {values:[['Company_UID','MPS number'],['company-1','MPS-1']]},{values:[]}
    ],
    sheetsValuesBatchUpdate:async value=>mutations.push(value),
    sheetsValuesAppend:async(range,value)=>{appends.push({range,value});if(failAppend)throw Error('APPEND_FAILED');}
  };
  const fn=runInNewContext('('+handler.trim()+')',ctx);
  return {mutations,appends,run:()=>fn({email:'manager@example.test'},{auditId:'audit-1'})};
}

for(const [plan,hours,expected] of [
  [{blocks:[{...slot,hours:3}],totalPlannedHours:4},'5',5],
  [{blocks:[{...slot,hours:3}],totalPlannedHours:4},'',4],
  [{blocks:[{...slot,hours:3}],totalPlannedHours:0,totalHours:4},'0',4],
  [{days:[{...slot,hours:3}],totalHours:3.5},'',3.5],
  [[{...slot,hours:1.5},{...slot,hours:2}], '',3.5]
]){
  const fixture=await approve({plan,hours});
  const result=await fixture.run();
  assert.equal(result.newStatus,'Accepted');
  assert.equal(fixture.mutations.length,1);
  assert.equal(fixture.mutations[0][0].values[0][1],'Accepted');
  assert.equal(fixture.appends.length,1);
  const {range,value}=fixture.appends[0];
  assert.equal(range,'Notification Queue!A:M');
  assert.deepEqual(Array.from(value,r=>r.length),[13,13,13]);
  assert.deepEqual(Array.from(value,r=>r[2]),['LIFECYCLE_STATUS_CHANGED','AUDIT_APPROVED','ECAS_AUDIT_APPROVAL_DIGEST']);
  assert.equal(value[1][3],'new@example.test');
  assert.equal(value[2][3],'manager@example.test');
  const ecas=JSON.parse(value[2][12]).payload;
  assert.equal(ecas.plannedHours,expected);
  assert.ok(Number.isFinite(ecas.plannedHours)&&ecas.plannedHours>0);
  assert.equal(ecas.mpsNumber,'MPS-1');
  assert.equal(ecas.auditorUid,'uid-1');
  assert.equal(ecas.resultStatus,'Accepted');
  assert.equal(ecas.config.digestGroup,'ECAS_OPERATIONAL');
  const approval=JSON.parse(value[1][12]).payload;
  assert.equal(approval.recipientEmail,'new@example.test');
  assert.equal(approval.config.digestGroup,'LIFECYCLE_AUDITOR');
}
for(const fixture of [
  await approve({plan:{blocks:[slot]}}),
  await approve({hours:'not-a-number'}),
  await approve({plan:{blocks:[{...slot,hours:-2}]}}),
  await approve({plan:{blocks:[{...slot,hours:3}],totalHours:'Infinity'}}),
  await approve({plan:{blocks:[slot],totalPlannedHours:0}}),
  await approve({plan:{blocks:[{...slot,hours:true}]}}),
  await approve({failScope:true}),
  ...await Promise.all([1,2,3,4].map(failSerialization=>approve({failSerialization})))
]){
  await assert.rejects(fixture.run());
  assert.equal(fixture.mutations.length,0);
  assert.equal(fixture.appends.length,0);
}
const idempotent=await approve({status:'Accepted',plan:{}});
assert.equal((await idempotent.run()).idempotent,true);
assert.equal(idempotent.mutations.length,0);
assert.equal(idempotent.appends.length,0);
const appendFailure=await approve({failAppend:true});
assert.equal((await appendFailure.run()).sideEffectQueue.success,false);
assert.equal(appendFailure.mutations.length,1);
assert.equal(appendFailure.appends.length,1);
console.log('Manager approve actual-function payload preparation PASS');
