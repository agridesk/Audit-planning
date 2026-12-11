import assert from 'node:assert/strict';
import {test} from 'node:test';
import {productionStaffNotificationPolicy,readProductionEcasExtension,verifyProductionEcasNotice} from './production-staff-notification-policy.mjs';
import {renderProductionEcasExtension} from './production-ecas-extension-mail.mjs';

const now=Date.parse('2026-12-09T15:00:00Z');
const config={headers:['EVENT_KEY','ACTIVE','SEND_EMAIL','LOG_ONLY','RECIPIENT_TARGET','BUFFER_MINUTES'],rows:[
 {cells:['AUDIT_ACCEPTED','YES','YES','NO','MANAGER_DEFAULT',9]},
 {cells:['AUDIT_APPROVED','YES','YES','NO','AUDITOR_ASSIGNED',10]},
 {cells:['AUDIT_COMPLETED','YES','YES','NO','MANAGER_DEFAULT',10]},
 {cells:['ECAS_AUDIT_APPROVAL_DIGEST','YES','YES','NO','ECAS_DEFAULT',10]},
 {cells:['CUSTOMER_AUDIT_APPROVAL_DIGEST','YES','YES','NO','CUSTOMER_CONTACT',10]}
]};
const roster=[{email:'manager@example.test',auditorId:'M1',role:'manager',active:true},
 {email:'auditor@example.test',auditorId:'A1',role:'auditor',active:true},
 {email:'inactive@example.test',auditorId:'A2',role:'auditor',active:false},
 {email:'romboutsrwj@gmail.com',auditorId:'A3',role:'auditor',active:true}];
const event=(eventType,recipientEmail)=>({kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{eventType,recipientEmail,subject:'Audit update',body:'Audit fixture'}});
const policy=(mode,send='YES',liveStaffEnabled=false)=>productionStaffNotificationPolicy({
 settings:{headers:['KEY','PROD'],rows:[{cells:['PROD_NOTIFICATION_MODE',mode]},
  {cells:['SEND_NOTIFICATIONS',send]},{cells:['PROD_TEST_EMAIL','test@example.test']}]},configuration:config,roster,liveStaffEnabled,now:()=>now});

test('OFF and dry run never deliver, and staff mode requires the independent release flag',()=>{
 for(const mode of ['OFF','DRY_RUN','TEST_TO_SELF']){
  const p=policy(mode);
  assert.equal(p.running,false);
  assert.throws(()=>p.envelope(event('AUDIT_APPROVED','auditor@example.test')),/PROD_MAIL_ROUTE_NOT_AUTHORIZED/);
 }
 assert.throws(()=>policy('STAFF_ONLY'),/PROD_STAFF_MAIL_NOT_RELEASED/);
});
test('staff receives only matching active-role messages and external items stay queued',()=>{
 const p=policy('STAFF_ONLY','YES',true);
 assert.equal(p.envelope(event('AUDIT_APPROVED','auditor@example.test')).payload.recipientEmail,'auditor@example.test');
 assert.equal(p.envelope(event('AUDIT_ACCEPTED','manager@example.test')).payload.recipientEmail,'manager@example.test');
 assert.equal(p.envelope(event('AUDIT_COMPLETED')).payload.recipientEmail,'manager@example.test');
 assert.throws(()=>p.envelope(event('AUDIT_COMPLETED','auditor@example.test')),/PROD_MAIL_ROUTE_NOT_AUTHORIZED/);
 for(const malformed of [event('AUDIT_APPROVED','manager@example.test'),event('AUDIT_APPROVED','inactive@example.test'),
  event('ECAS_AUDIT_APPROVAL_DIGEST','manager@example.test'),event('CUSTOMER_AUDIT_APPROVAL_DIGEST','manager@example.test')]){
  assert.throws(()=>p.envelope(malformed),/PROD_MAIL_ROUTE_NOT_AUTHORIZED/);
  assert(p.decide(malformed).notBefore>now);
 }
 assert.deepEqual(p.decide(event('AUDIT_ACCEPTED','manager@example.test'),{createdAt:new Date(now).toISOString()}),{notBefore:now+9*60_000});
});
test('a confirmed ECAS audit routes only to the owner and an absent or conflicting audit fails closed',async()=>{
 const owner='planning@agriqa.es';
 const e=event('ECAS_AUDIT_APPROVAL_DIGEST','other@example.test');
 Object.assign(e.payload,{auditId:'AUD_1',ecasBriefing:{auditId:'AUD_1'}});
 const p=productionStaffNotificationPolicy({settings:{headers:['KEY','PROD'],rows:[
  {cells:['PROD_NOTIFICATION_MODE','STAFF_ONLY']},{cells:['SEND_NOTIFICATIONS','YES']},{cells:['PROD_TEST_EMAIL','romboutsrwj@gmail.com']}]},
  configuration:config,roster,liveStaffEnabled:true,ecasOwnerEnabled:true,now:()=>now});
 const attributable={auditId:'AUD_1',snapshot:{importOrder:{clientCode:'ECAS',externalOrderId:'ORDER_1'}}};
 assert.equal(await verifyProductionEcasNotice(e,async()=>null),false);
 assert.equal(await verifyProductionEcasNotice(e,async()=>({...attributable,auditId:'AUD_2'})),false);
 assert.equal(await verifyProductionEcasNotice(e,async()=>attributable),true);
 assert.equal(p.routing(e).state,'HOLD_EXTERNAL');
 assert.equal(p.routing(e,{verifiedEcas:true}).to,owner);
 const rendered={subject:'ECAS audit',body:'Confirmed audit',htmlBody:'<p>Confirmed audit</p>'};
 assert.equal(p.envelope(e,{verifiedEcas:true,rendered}).payload.recipientEmail,owner);
});

test('EXT and Undo require the committed scope change and route exclusively to the ECAS owner',async()=>{
 const owner='planning@agriqa.es';
 const p=productionStaffNotificationPolicy({settings:{headers:['KEY','PROD'],rows:[
  {cells:['PROD_NOTIFICATION_MODE','STAFF_ONLY']},{cells:['SEND_NOTIFICATIONS','YES']},{cells:['PROD_TEST_EMAIL','romboutsrwj@gmail.com']}]},
  configuration:{...config,rows:[...config.rows,...['CB_EXTENSION_APPLIED','CB_EXTENSION_UNDONE'].map(key=>
   ({cells:[key,'YES','YES','NO','SCOPE_CERTIFICATION_BODY',10]}))]},roster,liveStaffEnabled:true,ecasOwnerEnabled:true,now:()=>now});
 const refs={readTable:async name=>name==='companies'?
  {headers:['Number'],rows:[{key:'CO_1',cells:['4471']}]}:
  {headers:['ScopeCode','DisplayName'],rows:[{cells:['S1','Voorbeeldscope']}]}};
 const audit={auditId:'AUD_1',snapshot:{importOrder:{clientCode:'ECAS',externalOrderId:'ORDER_1'}}};
 for(const action of ['EXT_APPLY','EXT_UNDO']){
  const [before,after]=action==='EXT_APPLY'?['2027-03-01','2027-07-01']:['2027-07-01','2027-03-01'];
  const extension={kind:'MODEL_C_CERTIFICATION_NOTIFICATION',payload:{action,auditId:'AUD_1',companyUid:'CO_1',operationId:'OP_1',
   recipientEmail:'wrong@example.test',changes:[{scopeCode:'S1',obligationId:'OBL_1',before,after}]}};
  const outbox={state:'PROJECTED',action,operationId:'OP_1',auditId:'AUD_1',snapshot:{headers:['Company','Company_UID'],row:['Test & Co','CO_1']},
   modelCExtension:{companyUid:'CO_1',changes:[{scopeCode:'S1',obligationId:'OBL_1',before:{effectiveExpiry:before},after:{effectiveExpiry:after}}]}};
  const reads={readAudit:async()=>audit,readOutbox:async()=>outbox};
  assert.equal(await readProductionEcasExtension(extension,{...reads,readAudit:async()=>null}),null);
  assert.equal(await readProductionEcasExtension(extension,{...reads,readOutbox:async()=>({...outbox,state:'PENDING'})}),null);
  assert.equal(await readProductionEcasExtension(extension,{...reads,readOutbox:async()=>({...outbox,modelCExtension:undefined})}),null);
  const change=await readProductionEcasExtension(extension,reads);
  assert(change);
  const rendered=await renderProductionEcasExtension(change,refs);
  assert.equal(p.routing(extension).state,'HOLD_EXTERNAL');
  assert.deepEqual(p.decide(extension,{verifiedEcas:true,createdAt:new Date(now).toISOString()}),{notBefore:now+600_000});
  const message=p.envelope(extension,{verifiedEcas:true,rendered});
  assert.equal(message.payload.recipientEmail,owner);
  assert.match(message.payload.htmlBody,/Test &amp; Co/);
  assert.match(message.payload.body,new RegExp(action==='EXT_APPLY'?'Verlengd':'Verlenging ingetrokken'));
 }
});

test('the retired mailbox cannot receive staff or test mail',()=>{
 const p=policy('STAFF_ONLY','YES',true);
 assert(!p.allowedRecipients.includes('romboutsrwj@gmail.com'));
 const message=event('AUDIT_APPROVED','romboutsrwj@gmail.com');
 assert.equal(p.decide(message),false);
 assert.throws(()=>p.envelope(message),/PROD_MAIL_ROUTE_NOT_AUTHORIZED/);
 assert.deepEqual(policy('TEST_TO_SELF').allowedRecipients,[]);
});
