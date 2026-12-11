import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {commitFirestoreNotificationEvent20,commitFirestoreNotificationScalar20,createAtomicNotificationScalarService20} from './planning-atomic-notification-scalar-20.js';
import {createDevModelCTestDelivery20,readDevModelCNotificationPolicy20} from './planning-model-c-dev-resend-delivery-20.js';
import {createNativeModelCEventDispatcher20} from './planning-model-c-native-event-dispatch-20.js';

for(const kind of ['rule','devMode']){
 for(const mode of ['success','reject','partial','transport','stale']){
  const key=kind==='rule'?'COMING_UP_DAYS':'DEV_NOTIFICATION_MODE';
  const tab=kind==='rule'?'Notification_Rules':'System_Config';
  const original=kind==='rule'?'4':'OFF',next=kind==='rule'?'7':'DRY_RUN';
  let current=original;
  const events=[];
  const gate={
   acquire:async()=>{events.push('lock');return {token:'t'}},
   release:async()=>events.push('release'),
   uncertain:async()=>events.push('uncertain')
  };
  const bridge=createAtomicNotificationScalarService20({
   gate,
   readRows:async sheet=>{
    assert.equal(sheet,tab);events.push('read');
    return kind==='rule'?[['Rule_Key','Value'],[key,current]]:
      [['KEY','DEV'],[key,current]];
   },
   forward:async({operation})=>{
    assert.equal(operation,kind==='rule'?'updateRule':'updateDevMode');
    events.push('forward');
    if(mode==='transport')throw Error('UPSTREAM_TRANSPORT_UNKNOWN');
    if(mode==='success'){current=next;return {ok:true};}
    if(mode==='partial'){current='PARTIAL';return {ok:false};}
    return {ok:false};
   }
  });
  const request={actor:{role:'manager',auditorId:'manager-1'},kind,key,value:next,
   expected:mode==='stale'?'STALE':original};
  if(['stale','partial','transport'].includes(mode)){
   await assert.rejects(bridge.commit(request),mode==='stale'?/STALE_EXPECTED/:
    mode==='partial'?/REJECTED_WRITE_UNCERTAIN/:/UPSTREAM_TRANSPORT_UNKNOWN/);
  }else{
   const result=await bridge.commit(request);
   assert.equal(result.ok,mode==='success');
  }
  assert.deepEqual(events,mode==='stale'?['lock','read','release']:
   mode==='transport'?['lock','read','forward','uncertain']:
   mode==='partial'?['lock','read','forward','read','uncertain']:
   ['lock','read','forward','read','release']);
 }
}
const r15=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
assert.match(r15,/createAtomicNotificationScalarService20/);
assert.match(r15,/const input=\{actor,kind:'rule'/);
assert.match(r15,/const input=\{actor,kind:'devMode'/);
assert.equal(r15.match(/commitFirestoreNotificationScalar20\(\{store:notificationConfigFirestore/g)?.length,2);
assert.match(r15,/planningAtomicNotificationScalar=planningAtomicEnabled/);
console.log('Atomic notification scalar routes: 10 behavior scenarios and R15 wiring PASS');

const nativeActor={role:'manager',auditorId:'test-manager'};
const policyKey='DEV_NOTIFICATION_MODE';
let deliveries=[],conflict=false;
const modeStore={
 async readTable(){
  return {headers:['KEY','DEV'],meta:{revision:1,updateTime:'snapshot'},
   rows:[{key:policyKey,cells:[policyKey,'OFF']},{key:'DEV_TEST_EMAIL',cells:['DEV_TEST_EMAIL','test@example.invalid']}]};
 },
 async commitChanges(changes,options){
  if(conflict)throw Error('REFERENCE_FIRESTORE_CONFLICT');
  deliveries.push({changes,options});
 }
};
const setMode=(value,expected)=>commitFirestoreNotificationScalar20({store:modeStore,actor:nativeActor,kind:'devMode',key:policyKey,value,expected});
assert.equal((await setMode('TEST_TO_SELF','DRY_RUN')).error,'CONFIG_CHANGED_RELOAD_REQUIRED');
assert.equal((await setMode('OFF','OFF')).changed,0);
assert.equal((await setMode('TEST_TO_SELF','OFF')).changed,1);
assert.equal(deliveries.length,1);
assert.equal(deliveries[0].changes[0].meta.updateTime,'snapshot');
assert.equal(deliveries[0].options.auditEvent.changes[0].newValue,'TEST_TO_SELF');
conflict=true;
assert.equal((await setMode('DRY_RUN','OFF')).error,'CONFIG_CHANGED_RELOAD_REQUIRED');

const ruleKey='PENDING_PLANNING_UPCOMING_DAYS';
conflict=false;
const ruleStore={...modeStore,async readTable(){
 return {headers:['RULE_KEY','ACTIVE','VALUE'],meta:{revision:1,updateTime:'snapshot'},
  rows:[[ruleKey,'YES',10],['PENDING_PLANNING_URGENT_DAYS','YES',20],['PENDING_PLANNING_CRITICAL_DAYS','YES',30]]
   .map(cells=>({key:cells[0],cells}))};
}};
const setRule=value=>commitFirestoreNotificationScalar20({store:ruleStore,actor:nativeActor,kind:'rule',key:ruleKey,value,expected:'10'});
assert.equal((await setRule('20')).error,'THRESHOLD_ORDER_INVALID');
assert.equal((await setRule('366')).error,'RULE_VALUE_INVALID');
assert.equal((await setRule('15')).changed,1);
assert.equal(deliveries.length,2);

const eventKey='CB_EXTENSION_APPLIED',testAddress='test@example.invalid';
let deliveryMode='TEST_TO_SELF';
const eventStore={...modeStore,async readTable(table){
 const settings=table==='notification_delivery_settings';
 return {headers:settings?['KEY','DEV']:['EVENT_KEY','ACTIVE','SEND_EMAIL','LOG_ONLY','BUFFER_MINUTES'],
  meta:{revision:1,updateTime:'snapshot'},
  rows:(settings?[[policyKey,deliveryMode],['SEND_NOTIFICATIONS','YES'],['DEV_TEST_EMAIL',testAddress]]:
   [[eventKey,'YES','YES','NO',10],['AUDIT_CANCELLED_BY_MANAGER','YES','YES','NO',3],
    ['AUDIT_PLANNED_BY_MANAGER','YES','YES','NO',7],['ECAS_AUDIT_APPROVAL_DIGEST','YES','YES','NO',30]]).map(cells=>({key:cells[0],cells}))};
}};
const setEvent=(field,value,expected)=>commitFirestoreNotificationEvent20({store:eventStore,actor:nativeActor,key:eventKey,field,value,expected});
assert.equal((await setEvent('ACTIVE',false,false)).error,'CONFIG_CHANGED_RELOAD_REQUIRED');
assert.equal((await setEvent('BUFFER_MINUTES',9,10)).error,'INVALID_BUFFER_MINUTES');
assert.equal((await setEvent('BUFFER_MINUTES',30,10)).bufferMinutes,30);
assert.equal((await setEvent('SEND_EMAIL',false,true)).changed,1);
assert.equal(deliveries.length,4);
assert.equal(deliveries[3].options.auditEvent.changes[0].newValue,'NO');

const extension={kind:'MODEL_C_CERTIFICATION_NOTIFICATION',payload:{action:'EXT_APPLY',auditId:'AUD1',
 changes:[{scopeCode:'MPS-GAP',before:'2027-01-01',after:'2027-04-01'}]}};
const createdAt=new Date().toISOString();
await assert.rejects(readDevModelCNotificationPolicy20({store:eventStore,testRecipient:'other@example.invalid'}),
 /TEST_RECIPIENT_MISMATCH/);
let decide=await readDevModelCNotificationPolicy20({store:eventStore,testRecipient:testAddress});
assert.equal(decide({payload:{eventType:'AUDIT_TRANSFERRED_FROM_AUDITOR'}},{createdAt}).notBefore,Date.parse(createdAt)+180000);
assert.equal(decide({payload:{eventType:'AUDIT_TRANSFERRED_TO_AUDITOR'}},{createdAt}).notBefore,Date.parse(createdAt)+420000);
const reservedClose=Date.parse(createdAt)+600000;
assert.equal(decide({kind:'DEV_ECAS_APPROVAL_BATCH',payload:{eventType:'ECAS_AUDIT_APPROVAL_DIGEST',closesAt:reservedClose}},
 {createdAt}).notBefore,reservedClose,'A policy edit cannot move the end of a reserved digest');
let providerCalls=0,settlement;
const deliver=createDevModelCTestDelivery20({apiKey:'mock',testRecipient:testAddress,fetchImpl:async(_url,request)=>{
 providerCalls++;
 const payload=JSON.parse(request.body);
 assert.deepEqual(payload.to,[testAddress]);
 assert.match(payload.text,/2027-04-01/);
 return {ok:true,json:async()=>({id:'mock-id'})};
}});
const outbox={
 claimNativeModelCEvent:async()=>({leaseToken:'lease',nextEvent:0,events:[extension],createdAt}),
 settleNativeModelCEvent:async(...args)=>{settlement=args;return {state:'checked'}}
};
await createNativeModelCEventDispatcher20({store:outbox,deliver,decide}).run('op');
assert.deepEqual(settlement.slice(2),[0,'DEFER',Date.parse(createdAt)+600000]);
deliveryMode='DRY_RUN';
decide=await readDevModelCNotificationPolicy20({store:eventStore,testRecipient:testAddress});
await createNativeModelCEventDispatcher20({store:outbox,deliver,decide}).run('op');
assert.deepEqual(settlement.slice(2),[1,'SUPPRESS']);
assert.equal(providerCalls,0);
await deliver(extension,{dedupeKey:'a'.repeat(64)});
assert.equal(providerCalls,1);
