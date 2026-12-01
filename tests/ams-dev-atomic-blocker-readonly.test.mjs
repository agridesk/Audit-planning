import assert from 'node:assert/strict';

const op='fa914e8c46ad1ded6d364868f7154059b48af2c36ba51609a6cae1838f35dec4';
const encode=v=>v===null?{nullValue:null}:typeof v==='string'?{stringValue:v}:
 typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:
 Array.isArray(v)?{arrayValue:{values:v.map(encode)}}:
 {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}};
const doc=value=>({fields:{payload:encode(value)}});
const target=Array(30).fill('');
target[18]=8;target[29]='Yes';
const before=target.slice();before[29]='No';
const actual=target.slice();actual[18]=7;actual[29]='No';
const headers=Array(12).fill('');
headers[0]='Total audit time in hours';headers[11]='Allow self planning';
const fixtures=[
 doc({auditId:'AUD-1',state:'UNCERTAIN',revision:4,snapshot:{
  projectionWrites:[{range:'Audit planning!A7:BS7',values:[target]}],
  projectionPreconditions:[{range:'Audit planning!A7:BS7',before}]
 }}),
 doc({auditId:'AUD-1',revision:4,pendingOperationId:op}),
 doc({version:2,holder:{state:'UNCERTAIN',operationId:op}}),
 {valueRanges:[{values:[actual]},{values:[headers]}]}
];
const originalFetch=globalThis.fetch,originalLog=console.log;
const oldToken=process.env.GOOGLE_ACCESS_TOKEN,oldSheet=process.env.AMS_DEV_SHEET_ID;
async function run(label,codecAt){
 const calls=[],logs=[];
 globalThis.fetch=async(url,options)=>{
  assert.ok(calls.length<fixtures.length,'unexpected network request');
  assert.equal(options.method,undefined,'diagnostic must use GET only');
  const parsed=new URL(url);
  const paths=['/ams_planning_20_dev_outbox/'+op,'/ams_planning_20_dev_audits/AUD-1',
   '/ams_planning_write_gate_20_dev/planning-write-gate-v2','/values:batchGet'];
  assert.ok(parsed.pathname.endsWith(paths[calls.length]));
  calls.push(parsed.pathname);
  const data=structuredClone(fixtures[calls.length-1]);
  if(calls.length-1===codecAt)data.fields.planningCodec={mapValue:{fields:{version:{integerValue:'1'}}}};
  return {ok:true,status:200,json:async()=>data};
 };
 console.log=(...args)=>logs.push(args);
 let error;
 try{await import('../.github/scripts/ams-dev-atomic-blocker-readonly.mjs?test='+label);}
 catch(e){error=e;}
 return {calls,logs,error};
}
try{
 process.env.GOOGLE_ACCESS_TOKEN='synthetic-token';process.env.AMS_DEV_SHEET_ID='synthetic-sheet';
 const outbox=await run('outbox',0);
 assert.match(outbox.error?.message||'',/DEV_ATOMIC_UNSUPPORTED_PLANNING_CODEC/);
 assert.equal(outbox.calls.length,1);
 assert.equal(outbox.logs.length,0);
 const audit=await run('audit',1);
 assert.match(audit.error?.message||'',/DEV_ATOMIC_UNSUPPORTED_PLANNING_CODEC/);
 assert.equal(audit.calls.length,2);
 assert.equal(audit.logs.some(x=>x[0]==='DEV_ATOMIC_AUDIT_READ_ONLY'),false);
 const legacy=await run('legacy',-1);
 assert.equal(legacy.error,undefined);
 assert.equal(legacy.calls.length,4);
 assert.equal(legacy.logs.at(-1)[0],'NO_WRITES_NO_PAYLOAD_VALUES_LOGGED');
 const diff=JSON.parse(legacy.logs.find(x=>x[0]==='DEV_ATOMIC_SHEETS_DIFF_READ_ONLY')[1]);
 assert.deepEqual(diff.diffs.map(x=>x.column),[19,30]);
 assert.equal(diff.diffs[1].matchesBefore,true);
}finally{
 globalThis.fetch=originalFetch;console.log=originalLog;
 if(oldToken===undefined)delete process.env.GOOGLE_ACCESS_TOKEN;else process.env.GOOGLE_ACCESS_TOKEN=oldToken;
 if(oldSheet===undefined)delete process.env.AMS_DEV_SHEET_ID;else process.env.AMS_DEV_SHEET_ID=oldSheet;
}
console.log('Atomic blocker read-only codec guard and legacy diagnostics OK');
