import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../NotificationSender.js',import.meta.url),'utf8');
const start=source.indexOf('function ns_sendDueReserved_('),end=source.indexOf('function ns_resetStaleReserved_(',start);
assert.ok(start>=0&&end>start,'Sender function boundary');
const sent=[];
const now=Date.now();
const cfg={sendEmail:true,consolidate:true,bufferMinutes:2,digestGroup:'AUDITOR_OPERATIONAL'};
const reservation=(audit,group,due)=>JSON.stringify({payload:{config:cfg},windowKey:group,groupKey:group,windowDueAtMs:due,rollingExternal:false});
const row=(id,recipient,group,due)=>[new Date(now-180000),'RESERVED','AUDIT_PLANNED_BY_MANAGER',recipient,id,'Company '+id,'Subject','Body',0,'','','',reservation(id,group,due)];
const rows=[['TimestampCreated','Status','Event','Recipient','Audit ID'],row('AUD_ONE','info@agridesk.com','info@agridesk.com|AUDITOR_OPERATIONAL|first',now-1000),row('AUD_TWO','info@agridesk.com','info@agridesk.com|AUDITOR_OPERATIONAL|first',now-1000),row('AUD_THREE','isalia@agriqa.es','isalia@agriqa.es|AUDITOR_OPERATIONAL|first',now-1000),row('AUD_FUTURE','info@agridesk.com','info@agridesk.com|AUDITOR_OPERATIONAL|future',now+60000)];
const ctx={
Notification20_assertLegacyWriteAuthority_:()=>{},
Date,JSON,String,Number,Object,Math,Array,
NS_DEFAULT_FROM_NAME:'AMS',NS_DEFAULT_FROM_EMAIL:'planning@agriqa.es',
ns_parseReserved_:v=>JSON.parse(v),ns_toMs_:v=>new Date(v).getTime(),
ns_normalizeBody_:v=>String(v??''),
ns_currentEmailPermissions_:()=>({AUDIT_PLANNED_BY_MANAGER:true}),
ns_buildDigestEmail_:(to,items)=>({subject:'Digest '+items.length,body:items.map(x=>x.auditId).join(','),htmlBody:'',fromName:'AMS'}),
ns_resolveNotificationDelivery_:to=>({mode:'DRY_RUN',send:false,recipient:'',originalRecipients:[to],overridden:false}),
NotificationDeliveryGuard_assertDeliveryAllowed:()=>{},
NS_sendEmailWithConfiguredIdentity_:(...args)=>sent.push(args),
ns_timestamp_:()=>new Date(now).toISOString(),
ns_escapeHtml_:v=>v,
SpreadsheetApp:{flush:()=>{}}
};
vm.runInNewContext(source.slice(start,end),ctx);
const sheet={getRange:(r,c)=>({getValue:()=>rows[r-1][c-1],setValue:v=>{rows[r-1][c-1]=v;}})};
const result=ctx.ns_sendDueReserved_(sheet,rows);
assert.equal(result.sentGroups,2,'One digest per original auditor');
assert.equal(result.sentRows,3,'Two audits combined for Paco, one for Isalia');
assert.equal(result.failedGroups,0);
assert.equal(sent.length,0,'Simulation never sends actual email');
assert.equal(rows[4][1],'RESERVED','Undue notification remains queued');
for(const index of [1,2,3])assert.equal(rows[index][1],'SENT_SIMULATED');

// A manager cancellation keeps each original recipient isolated even in DEV redirection.
const cancelRecipientGroups=[];
const cancellationRows=[
 ['TimestampCreated','Status','Event','Recipient','Audit ID'],
 ['auditor.one@example.org','AUDITOR_1'],
 ['auditor.two@example.org','AUDITOR_2']
].slice(1).map((entry,i)=>[
 new Date(now-180000),'RESERVED','AUDIT_CANCELLED_BY_MANAGER',entry[0],entry[1],
 'Test company','Cancellation','Body',0,'','','',
 JSON.stringify({payload:{config:{sendEmail:true,consolidate:true,bufferMinutes:10,digestGroup:'LIFECYCLE_AUDITOR'}},windowKey:'cancel-window',groupKey:entry[0]+'|LIFECYCLE_AUDITOR|cancel-window',windowDueAtMs:now-1000})
]);
cancellationRows.unshift(['TimestampCreated','Status','Event','Recipient','Audit ID']);
const cancelCtx={...ctx,
 ns_currentEmailPermissions_:()=>({AUDIT_CANCELLED_BY_MANAGER:true}),
 ns_buildDigestEmail_:(to,items)=>{cancelRecipientGroups.push([to,items.length]);return{subject:'Cancellation',body:'Body',htmlBody:'',fromName:'AMS'};},
 ns_resolveNotificationDelivery_:to=>({mode:'DRY_RUN',send:false,recipient:'',originalRecipients:[to],overridden:false})
};
vm.runInNewContext(source.slice(start,end),cancelCtx);
const cancelSheet={getRange:(r,c)=>({getValue:()=>cancellationRows[r-1][c-1],setValue:v=>{cancellationRows[r-1][c-1]=v;}})};
const cancelResult=cancelCtx.ns_sendDueReserved_(cancelSheet,cancellationRows);
assert.equal(cancelResult.sentGroups,2,'Cancellations must never be merged across original recipients');
assert.equal(cancelRecipientGroups.length,2);
assert.notEqual(cancelRecipientGroups[0][0],cancelRecipientGroups[1][0]);
assert.ok(cancellationRows.slice(1).every(r=>r[1]==='SENT_SIMULATED'));
assert.equal(sent.length,0,'No test scenario sends live mail');
assert.equal(cancelCtx.ns_sendDueReserved_(cancelSheet,cancellationRows).sentGroups,0,'Re-running sender must not redeliver a completed cancellation');

// Provider exceptions must be recorded as FAILED, never silently marked SENT.
// A subsequent sender pass must not automatically resend an ambiguous failure.
let providerAttempts=0;
const failedRows=[['Header'],[new Date(now-180000),'RESERVED','AUDIT_CANCELLED_BY_MANAGER','paco@example.org','AUD_FAILED','Company','Subject','Body',0,'','','',JSON.stringify({payload:{},windowKey:'W',groupKey:'paco@example.org|W',windowDueAtMs:now-1000})]];
const failureCtx={...ctx,
 ns_currentEmailPermissions_:()=>({AUDIT_CANCELLED_BY_MANAGER:true}),
 ns_buildDigestEmail_:()=>({subject:'Cancellation',body:'Body',htmlBody:''}),
 ns_resolveNotificationDelivery_:to=>({mode:'TEST_TO_SELF',send:true,recipient:'test@example.org',originalRecipients:[to],overridden:true}),
 NS_sendEmailWithConfiguredIdentity_:()=>{providerAttempts++;throw Object.assign(Error('SIMULATED_PROVIDER_REJECTION'),{deliveryRejected:true});}
};
vm.runInNewContext(source.slice(start,end),failureCtx);
const failedSheet={getRange:(r,c)=>({getValue:()=>failedRows[r-1][c-1],setValue:v=>{failedRows[r-1][c-1]=v;}})};
const failureFirst=failureCtx.ns_sendDueReserved_(failedSheet,failedRows);
const failureSecond=failureCtx.ns_sendDueReserved_(failedSheet,failedRows);
assert.equal(failureFirst.failedGroups,1);
assert.equal(failedRows[1][1],'FAILED');
assert.equal(failedRows[1][8],1);
assert.match(failedRows[1][9],/SIMULATED_PROVIDER_REJECTION/);
assert.ok(JSON.parse(failedRows[1][12]).payload,'A rejected delivery must retain its source for reconciliation');
assert.equal(failureSecond.processedGroups,0,'Ambiguous failures must not be resent automatically');
assert.equal(providerAttempts,1);

// Provider acceptance and queue receipt persistence are separate outcomes.
// Neither a lost response nor a receipt-write failure authorizes another send.
function deliveryFixture({send,write=()=>{},flush=()=>{}}={}){
 const queue=[['Header'],...['AUD_A','AUD_B'].map(id=>row(id,'test@example.org','delivery-window',now-1000))];
 let calls=0,flushed=false,heldAtSend=false,flushedAtSend=false;
 const runtime={...ctx,
  ns_resolveNotificationDelivery_:to=>({mode:'TEST_TO_SELF',send:true,recipient:'test@example.org',originalRecipients:[to],overridden:true}),
  NS_sendEmailWithConfiguredIdentity_:()=>{
   calls++;
   heldAtSend=queue.slice(1).every(r=>r[1]==='DELIVERY_UNCONFIRMED');
   flushedAtSend=flushed;
   return send?send():{ok:true,provider:'RESEND',id:'11111111-2222-4333-8444-555555555555'};
  },
  SpreadsheetApp:{flush:()=>{flush();flushed=true;}},
  Logger:{log:()=>{}}
 };
 vm.runInNewContext(source.slice(start,end),runtime);
 const target={getRange:(r,c)=>({
  getValue:()=>queue[r-1][c-1],
  setValue:v=>{write(r,c,v);queue[r-1][c-1]=v;}
 })};
 return{queue,runtime,target,calls:()=>calls,heldBeforeSend:()=>heldAtSend&&flushedAtSend,run:()=>runtime.ns_sendDueReserved_(target,queue)};
}
{
 const x=deliveryFixture(),snapshots=x.queue.slice(1).map(row=>row[12]);
 x.runtime.ns_buildDigestEmail_=()=>{throw Error('ECAS_EXTENSION_RENDERER_MISSING_MPS_NUMBER');};
 const result=x.run();
 assert.equal(result.failedRows,2);
 assert.equal(x.calls(),0,'An incomplete render cannot reach the provider');
 assert.deepEqual(x.queue.slice(1).map(row=>row[12]),snapshots,'Rendering failures must not erase the only immutable source binding');
 assert.ok(x.queue.slice(1).every(row=>row[1]==='FAILED'));
 assert.equal(x.run().processedGroups,0,'Preserved provenance must not authorize an automatic retry');
}
{
 let failed=false;
 const x=deliveryFixture({write:(r,c)=>{if(r===3&&c===12&&!failed){failed=true;throw Error('RECEIPT_WRITE_FAILED');}}});
 const result=x.run();
 assert.equal(x.queue[1][1],'SENT_DEV_REDIRECT','A completed receipt must not be overwritten');
 assert.equal(result.receiptRepairGroups,1);
 assert.equal(result.failedGroups,0,'Accepted mail is not a rejected delivery');
 assert.ok(x.heldBeforeSend(),'Every member must be durably held before contacting the provider');
 assert.equal(x.queue[2][1],'RECEIPT_REPAIR_REQUIRED');
 assert.match(x.queue[2][9],/11111111-2222-4333-8444-555555555555/,'Keep provider acceptance evidence for repair');
 assert.ok(x.queue[2][12],'Preserve the source payload');
 assert.equal(x.queue[2][8],1,'Receipt repair must not increment the same attempt twice');
 assert.equal(x.run().processedGroups,0);
 assert.equal(x.calls(),1);
}
{
 let failed=false;
 const x=deliveryFixture({write:(r,c,v)=>{if(r===2&&c===2&&v==='SENT_DEV_REDIRECT'&&!failed){failed=true;throw Error('STATUS_WRITE_FAILED');}}});
 assert.equal(x.run().receiptRepairRows,2);
 assert.ok(x.queue.slice(1).every(r=>r[1]==='RECEIPT_REPAIR_REQUIRED'&&r[12]),'Source snapshots survive a failed final status write');
 assert.equal(x.run().processedGroups,0);
 assert.equal(x.calls(),1);
}
{
 const x=deliveryFixture({send:()=>{throw Error('RESPONSE_LOST');}});
 const result=x.run();
 assert.equal(result.unconfirmedGroups,1);
 assert.ok(x.heldBeforeSend());
 assert.ok(x.queue.slice(1).every(r=>r[1]==='DELIVERY_UNCONFIRMED'&&r[12]));
 assert.equal(x.run().processedGroups,0);
 assert.equal(x.calls(),1);
}
{
 let flushed=false;
 const x=deliveryFixture({flush:()=>{flushed=true;throw Error('FLUSH_FAILED');}});
 assert.equal(x.run().failedGroups,1);
 assert.ok(flushed);
 assert.equal(x.calls(),0,'No provider call without a durably persisted hold');
}
{
 const x=deliveryFixture();
 x.runtime.ns_currentEmailPermissions_=()=>({ECAS_AUDIT_APPROVAL_DIGEST:true});
 x.runtime.ns_resolveNotificationDelivery_=to=>({mode:'LIVE',send:true,recipient:to,originalRecipients:[to],overridden:false});
 x.runtime.PropertiesService={getScriptProperties:()=>({getProperty:()=> 'DEV'})};
 for(const r of x.queue.slice(1)){
  r[2]='ECAS_AUDIT_APPROVAL_DIGEST';
  const reservation=JSON.parse(r[12]);
  reservation.payload.provenance='x'.repeat(49010);
  r[12]=JSON.stringify(reservation);
 }
 assert.equal(x.run().sentRows,2);
 for(const r of x.queue.slice(1)){
  assert.equal(r[1],'SENT');
  assert.equal(JSON.parse(r[12]).payload.provenance.length,49010,'Keep the existing source when the compact receipt exceeds the cell safety limit');
 }
}

// Long digest windows must survive the stale-reservation sweep until due.
const staleStart=source.indexOf('function ns_resetStaleReserved_(');
const staleEnd=source.indexOf('function ns_buildDigestEmail_(',staleStart);
assert.ok(staleStart>0&&staleEnd>staleStart);
const staleCtx={Date,Number,Math,isFinite,JSON,String,
 Notification20_assertLegacyWriteAuthority_:()=>{},
 NS_STALE_RESERVED_MINUTES:60,
 ns_parseReserved_:v=>JSON.parse(v),
 ns_toMs_:v=>new Date(v).getTime(),
 ns_timestamp_:()=>new Date().toISOString()};
vm.runInNewContext(source.slice(staleStart,staleEnd),staleCtx);
const twentyMinutesAgo=Date.now()-20*60000;
const twoHoursAgo=Date.now()-120*60000;
const longWindowRows=[['header'],
 [new Date(twoHoursAgo),'RESERVED','WEEKLY_MANAGER_DIGEST','manager@example.org','A','','','',0,'','','',JSON.stringify({reservedAtMs:twoHoursAgo,windowDueAtMs:Date.now()+40*60000})],
 [new Date(twoHoursAgo),'RESERVED','AUDIT_ACCEPTED','manager@example.org','B','','','',0,'','','',JSON.stringify({reservedAtMs:twoHoursAgo,windowDueAtMs:twentyMinutesAgo})],
 [new Date(twoHoursAgo),'RESERVED','AUDIT_ACCEPTED','manager@example.org','C','','','',0,'','','',JSON.stringify({reservedAtMs:twoHoursAgo,windowDueAtMs:twoHoursAgo})]
];
const staleSheet={getRange:(r,c)=>({setValue:v=>{longWindowRows[r-1][c-1]=v;}})};
assert.equal(staleCtx.ns_resetStaleReserved_(staleSheet,longWindowRows),1);
assert.equal(longWindowRows[1][1],'RESERVED','A future due time is not a stale reservation');
assert.equal(longWindowRows[2][1],'RESERVED','Recently due digest must not be reset before it can be sent');
assert.equal(longWindowRows[3][1],'PENDING','Old overdue reservation may be recovered');
for(const status of ['DELIVERY_UNCONFIRMED','RECEIPT_REPAIR_REQUIRED']){
 longWindowRows[3][1]=status;
 assert.equal(staleCtx.ns_resetStaleReserved_(staleSheet,longWindowRows),0);
 assert.equal(longWindowRows[3][1],status,'Ambiguous delivery is never a stale reservation');
}

// Exercise the real transport with an in-memory provider, never live HTTP.
const gateway=readFileSync(new URL('../../NotificationMailGateway.js',import.meta.url),'utf8');
function providerError({code=200,body='{}',lost=false,unreadable=false}={}){
 const runtime={
  UrlFetchApp:{fetch:()=>{if(lost)throw Error('SOCKET_CLOSED');return{getResponseCode:()=>code,getContentText:()=>{if(unreadable)throw Error('RESPONSE_UNREADABLE');return body;}};}}
 };
 vm.runInNewContext(gateway,runtime);
 runtime.NMG_getResendApiKey_=()=> 'synthetic-key';
 try{return{result:runtime.NMG_sendViaResend_({},{})};}catch(error){return{error};}
}
assert.equal(providerError({code:429}).error.deliveryRejected,true);
assert.equal(providerError({code:403}).error.deliveryRejected,true);
assert.equal(providerError({code:500}).error.deliveryUnconfirmed,true);
assert.equal(providerError({code:408}).error.deliveryUnconfirmed,true);
assert.equal(providerError({lost:true}).error.deliveryUnconfirmed,true);
assert.equal(providerError({unreadable:true}).error.deliveryUnconfirmed,true);
assert.equal(providerError({body:'not-json'}).error.deliveryUnconfirmed,true);
assert.equal(providerError().error.deliveryUnconfirmed,true,'A 2xx without an acceptance ID is not a confirmed receipt');
assert.equal(providerError({body:'{"id":"11111111-2222-4333-8444-555555555555"}'}).result.ok,true);

const gatewayRuntime={};
vm.runInNewContext(gateway,gatewayRuntime);
gatewayRuntime.NMG_sendEmail_=()=>{throw Error('LOCAL_CONFIG_MISSING');};
assert.throws(()=>gatewayRuntime.NotificationMailGateway_SendEmail('test@example.org','',''),error=>error.deliveryRejected===true);
gatewayRuntime.NMG_sendEmail_=()=>{throw Object.assign(Error('PROVIDER_OUTCOME_UNKNOWN'),{deliveryUnconfirmed:true});};
assert.throws(()=>gatewayRuntime.NotificationMailGateway_SendEmail('test@example.org','',''),error=>error.deliveryUnconfirmed===true&&error.deliveryRejected!==true);

const runnerStart=source.indexOf('function NotificationSender_RunDigest()');
const runnerEnd=source.indexOf('\nfunction ',runnerStart+10);
assert.ok(runnerStart>=0&&runnerEnd>runnerStart);
for(const scenario of [
 ...[{},{failedGroups:1},{unconfirmedGroups:1},{receiptRepairGroups:1}].map(stats=>({stats,success:Object.keys(stats).length===0})),
 {stats:{},reconcile:()=>({ok:false,blocked:1}),success:false},
 {stats:{},reconcile:()=>{throw Error('CB_NOTIFICATION_SOURCE_LIMIT');},success:false}
]){
 const queue={getDataRange:()=>({getValues:()=>[['header'],['data']]})};
 const runtime={
  Notification20_assertLegacyWriteAuthority_:()=>{},
  LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
  SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>queue})},
  Logger:{log:()=>{}},
  ns_getQueueSheetName_:()=> 'Notification Queue',
  ns_currentEmailPermissions_:()=>({}),
  ns_suppressDisabledQueueRows_:()=>0,ns_resetStaleReserved_:()=>0,ns_reservePending_:()=>0,
  ns_sendDueReserved_:()=>scenario.stats,
  CB_Extension_Outbox_ReconcileLocked_:scenario.reconcile
 };
 vm.runInNewContext(source.slice(runnerStart,runnerEnd),runtime);
 assert.equal(runtime.NotificationSender_RunDigest().success,scenario.success,'Send or reconciliation failures must not produce a success-shaped runner result');
}
console.log('notification-digest-send-simulation: PASS');
