import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {auditDevNotificationFailures20,notificationSourceErrors20} from '../.github/scripts/ams-dev-notification-failure-audit.mjs';

const headers=['TimestampCreated','Status','Type','Recipient','Audit ID','Company','Subject',
 'Body','Attempts','LastError','PayloadHash','TimestampSent','Reserved'];
function fixture({rows,queueHeaders=headers,syntheticRows=0,httpStatus=200,incomplete=false,malformed=false}={}){
 const calls=[];
 return{calls,fetchImpl:async(url,options)=>{
  assert.equal(options.method,'GET','No sends, appends or Firestore writes');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.authorization,'Bearer synthetic-token');
  const parsed=new URL(url);
  assert.equal(parsed.origin,'https://sheets.googleapis.com');
  assert.equal(parsed.pathname,'/v4/spreadsheets/1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs/values:batchGet');
  const ranges=parsed.searchParams.getAll('ranges');calls.push(...ranges);
  const valueRanges=ranges.map(range=>{
   if(range==="'Notification Queue'!A1:M1")return{range,values:[queueHeaders]};
   const match=/^'Notification Queue'!([BCEIJKLM])2:([BCEIJKLM])50001$/.exec(range);
   assert.ok(match,'Only permitted diagnostic columns, never recipients or rendered message columns: '+range);
   assert.equal(match[1],match[2]);
   if(malformed)return{range,values:['not-a-row-array']};
   if(syntheticRows)return{range,values:Array.from({length:syntheticRows},()=>['x'])};
   const index=match[1].charCodeAt(0)-65;
   return{range,values:rows.map(row=>[row[index]??''])};
  });
  return{ok:httpStatus===200,status:httpStatus,json:async()=>({valueRanges:incomplete?[]:valueRanges})};
 }};
}
const queueRow=(status,type,error,attempts=1,sent='')=>{
 const row=Array(13).fill('private-content');
 row[1]=status;row[2]=type;row[8]=attempts;row[9]=error;row[11]=sent;
 return row;
};
const rows=[
 queueRow('FAILED','AUDIT_ACCEPTED','NotificationMailGateway Resend send failed HTTP 429: recipient=private@example.test token=secret'),
 queueRow('FAILED','ECAS_AUDIT_CHANGED_DIGEST','NotificationMailGateway: missing Script Property RESEND_API_KEY or NOTIFICATION_RESEND_API_KEY.'),
 queueRow('FAILED','AUDIT_ACCEPTED','NB_missing_ is not defined',2,'old-sent-stamp'),
 queueRow('FAILED','AUDIT_ACCEPTED','secretCredential is not defined',3),
 queueRow('FAILED','AUDIT_ACCEPTED','provider replied for private@example.test',-1),
 queueRow('FAILED','AUDIT_PRIVATE_TOKEN_SECRET','',null),
 queueRow('SENT_DEV_REDIRECT','AUDIT_ACCEPTED','',1),
 queueRow('DELIVERY_UNCONFIRMED','AUDIT_ACCEPTED','',1),
 queueRow('RECEIPT_REPAIR_REQUIRED','AUDIT_ACCEPTED','',1)
];
const setup=fixture({rows});
const report=await auditDevNotificationFailures20({
 getToken:async()=> 'synthetic-token',fetchImpl:setup.fetchImpl,knownReferences:new Set(['NB_missing_']),
 knownEventTypes:new Set(['AUDIT_ACCEPTED','ECAS_AUDIT_CHANGED_DIGEST'])
});
assert.equal(setup.calls.length,6,'One header read plus five fixed diagnostic columns');
assert.equal(report.scannedRows,9);
assert.equal(report.statusCounts.FAILED,6);
assert.equal(report.failureCauses.MAIL_PROVIDER_HTTP_429,1);
assert.equal(report.failureCauses.MAIL_PROVIDER_KEY_MISSING,1);
assert.equal(report.failureCauses.RUNTIME_REFERENCE_MISSING,2);
assert.equal(report.failureCauses.NO_ERROR_TEXT,1);
assert.equal(report.failedWithSentTimestamp,1,'Timestamp evidence is counted without claiming delivery');
assert.deepEqual({...report.missingReferences},{NB_missing_:1});
assert.equal(report.attemptBuckets.INVALID,1);
assert.equal(report.attemptBuckets.MISSING,1);
assert.equal(report.failedEventTypes.OTHER_EVENT,1);
assert.equal(report.failureGroups.reduce((total,group)=>total+group.rows,0),6);
assert.equal(report.deliveryVerified,false);
assert.equal(report.writesAuthorized,false);
assert.equal(report.retryAuthorized,false);
assert.doesNotMatch(JSON.stringify(report),/private@example|private-content|secretCredential|token=secret|old-sent-stamp|AUDIT_PRIVATE_TOKEN_SECRET/);
for(const [error,expected] of [
 ['NotificationMailGateway Resend acceptance ID missing or invalid after HTTP 200','MAIL_PROVIDER_RECEIPT_INVALID'],
 ['NotificationMailGateway Resend fetch failed: private@example.test','MAIL_PROVIDER_FETCH_FAILED'],
 ['Error: message private@example.test failed PERMISSION_DENIED','AUTHORIZATION'],
 ['Error: ECAS_EXTENSION_RENDERER_MISSING_MPS_NUMBER','EXTENSION_RENDERER_MISSING_MPS_NUMBER'],
 ['Error: ECAS_EXTENSION_RENDERER_MISSING_PRIVATE_SECRET','EXTENSION_RENDERER_MISSING_OTHER_FIELD'],
 ['Error: CB_NOTIFICATION_SOURCE_LIMIT','CB_NOTIFICATION_SOURCE_LIMIT']
]){
 const f=fixture({rows:[queueRow('FAILED','AUDIT_ACCEPTED',error)]});
 const result=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',fetchImpl:f.fetchImpl});
 assert.deepEqual({...result.failureCauses},{[expected]:1});
 assert.doesNotMatch(JSON.stringify(result),/private@example|PRIVATE_SECRET/);
}
const empty=fixture({rows:[]});
const emptyReport=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',fetchImpl:empty.fetchImpl});
assert.equal(emptyReport.scannedRows,0);
assert.deepEqual({...emptyReport.statusCounts},{});
const inheritedName=fixture({rows:[queueRow('FAILED','AUDIT_ACCEPTED','toString is not defined')]});
const inheritedReport=await auditDevNotificationFailures20({
 getToken:async()=> 'synthetic-token',fetchImpl:inheritedName.fetchImpl,knownReferences:new Set(['toString'])
});
assert.equal(inheritedReport.missingReferences.toString,1);
const sourceErrors=notificationSourceErrors20('NotificationFixture.js',[
 "throw new Error('Real notification delivery blocked in DEV.' + ' event=' + sensitiveRecipient);",
 "throw Error('CB_NOTIFICATION_SOURCE_LIMIT');",
 "throw Error('It\\'s a fixed diagnostic error.');",
 "throw Error('short');"
].join('\n'));
assert.equal(sourceErrors.length,3);
const sourceFixture=fixture({rows:[
 queueRow('FAILED','AUDIT_ACCEPTED','Error: Real notification delivery blocked in DEV. event=private@example.test'),
 queueRow('FAILED','AUDIT_ACCEPTED','Error: CB_NOTIFICATION_SOURCE_LIMIT'),
 queueRow('FAILED','AUDIT_ACCEPTED',"Error: It's a fixed diagnostic error. private@example.test"),
 queueRow('FAILED','AUDIT_ACCEPTED','Error: PlanningToClientDigest refused partial digest: [{"company":"private@example.test","missing":["mpsNumber","private@example.test","mpsNumber"]}]'),
 queueRow('FAILED','AUDIT_ACCEPTED','Error: PlanningToClientDigest refused partial digest: truncated private@example.test')
]});
const sourceReport=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
 fetchImpl:sourceFixture.fetchImpl,sourceErrors});
assert.deepEqual({...sourceReport.sourceErrorMatches},{
 'NotificationFixture.js:1':1,'NotificationFixture.js:2':1,'NotificationFixture.js:3':1
});
assert.equal(sourceReport.unmatchedSourceErrors,2);
assert.deepEqual({...sourceReport.rendererMissingFields},{mpsNumber:1,OTHER_FIELD:1});
assert.equal(sourceReport.rendererDetailsUnparseable,1);
assert.equal(sourceReport.failureGroups.reduce((total,group)=>total+group.rows,0),5);
assert.doesNotMatch(JSON.stringify(sourceReport),/private@example|Real notification delivery blocked|fixed diagnostic error/);
const withinLimit=fixture({syntheticRows:49999});
const withinLimitReport=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',fetchImpl:withinLimit.fetchImpl});
assert.equal(withinLimitReport.scannedRows,49999);
assert.equal(withinLimitReport.statusCounts.UNKNOWN_STATUS,49999);
for(const input of [
 {syntheticRows:50000,expected:/SOURCE_TRUNCATED/},
 {rows,queueHeaders:headers.map(h=>h==='LastError'?'Wrong':h),expected:/SCHEMA_MISMATCH/},
 {rows,httpStatus:403,expected:/HTTP_403/},
 {rows,incomplete:true,expected:/SOURCE_INCOMPLETE/},
 {rows,malformed:true,expected:/SOURCE_INCOMPLETE/}
]){
 const f=fixture(input);
 await assert.rejects(()=>auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',fetchImpl:f.fetchImpl}),input.expected);
}
let requests=0;
await assert.rejects(()=>auditDevNotificationFailures20({getToken:async()=>'',fetchImpl:async()=>{requests++;}}),/TOKEN_MISSING/);
assert.equal(requests,0);
const recoveryRow=(status,hash,audit='private-audit-id',snapshot='',type='AUDIT_ACCEPTED')=>{
 const row=queueRow(status,type,'ECAS_EXTENSION_RENDERER_MISSING_MPS_NUMBER');
 row[4]=audit;row[10]=hash;row[12]=snapshot;return row;
};
const repeatedHash='a'.repeat(32),heldHash='b'.repeat(32);
const recoveryFixture=fixture({rows:[
 recoveryRow('FAILED',repeatedHash),
 recoveryRow('FAILED',repeatedHash.toUpperCase(),'private-audit-id','{"payload":{"company":"private-company"}}'),
 recoveryRow('SENT_DEV_REDIRECT',repeatedHash),
 recoveryRow('FAILED',heldHash,'private-audit-id','broken-private-json'),
 recoveryRow('DELIVERY_UNCONFIRMED',heldHash),
 recoveryRow('PENDING',heldHash),
 recoveryRow('SENT_SUPPRESSED',heldHash),
 recoveryRow('FAILED',''),
 recoveryRow('FAILED','private-invalid-hash'),
 recoveryRow('FAILED',repeatedHash,'different-private-audit')
]});
const recoveryReport=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
 fetchImpl:recoveryFixture.fetchImpl,recoveryInventory:true,knownEventTypes:new Set(['AUDIT_ACCEPTED'])});
assert.equal(recoveryFixture.calls.length,9);
const inventory=recoveryReport.recoveryInventory;
assert.equal(inventory.failedHashGroups,3,'Same hash with a different audit must not be merged');
assert.equal(inventory.repeatedHashGroups,1);
assert.equal(inventory.failedRowsInRepeatedHashGroups,2);
assert.equal(inventory.failedRowsWithoutIdentity,1);
assert.equal(inventory.failedRowsWithInvalidHash,1);
assert.equal(inventory.failedRowsWithMissingPayload,4);
assert.equal(inventory.failedRowsWithInvalidPayload,1);
assert.equal(inventory.failedRowsWithPayloadObject,1);
assert.equal(inventory.groups[0].matchingSentRows,1,'Prior send evidence must remain visible for review');
assert.equal(inventory.groups.find(group=>group.matchingHeldRows).matchingActiveRows,1);
assert.equal(inventory.groups.find(group=>group.matchingHeldRows).matchingSuppressedRows,1);
assert.equal(inventory.retryAuthorized,false);
assert.doesNotMatch(JSON.stringify(recoveryReport),/private-|different-private|aaaaaaaa|bbbbbbbb/);
const cbRecipient='private-recipient@example.test',cbEvent='CB_EXT_private-operation';
const cbHash=createHash('md5').update(cbEvent+'|'+cbRecipient).digest('hex');
const cbQueue=[recoveryRow('FAILED',cbHash,'private-audit-id','','CB_EXTENSION_APPLIED')];
const cbFixture=fixture({rows:cbQueue});
const outboxHeaders=['Event_ID','Operation_ID','Audit_ID','Obligation_ID','Company_UID','ScopeCode',
 'Certification_Body_ID','State_After','Created_At','Not_Before','Status','Delivered_At','Details_JSON','Last_Error'];
const cbOutbox=[cbEvent,'private-operation','private-audit-id','private-obligation','private-company',
 'private-scope','ECAS','APPLIED','2026-01-01T10:00:00Z','2026-01-01T10:10:00Z','FAILED','','{"company":"private-company"}','private-error-recipient@example.test'];
function linkedFixture(events){
 return async(url,options)=>{
  const ranges=new URL(url).searchParams.getAll('ranges');
  if(ranges[0]!=="'CB_Extension_Outbox'!A1:P5001")return cbFixture.fetchImpl(url,options);
  assert.equal(options.method,'GET');assert.equal(ranges.length,2);
  assert.equal(ranges[1],"'Notification Queue'!D2:D2",'Read only the representative recipient cell');
  return{ok:true,json:async()=>({valueRanges:[
   {range:ranges[0],values:[outboxHeaders,...events]},{range:ranges[1],values:[[cbRecipient]]}
  ]})};
 };
}
const linked=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
 fetchImpl:linkedFixture([cbOutbox]),recoveryInventory:true,knownEventTypes:new Set(['CB_EXTENSION_APPLIED'])});
assert.equal(linked.recoveryInventory.groups[0].immutableSource.verified,true);
assert.equal(linked.recoveryInventory.groups[0].immutableSource.currentCanonicalStateVerified,false);
assert.equal(linked.recoveryInventory.groups[0].immutableSource.retryAuthorized,false);
assert.equal(linked.recoveryInventory.groups[0].immutableSource.lastErrorCategory,'OTHER_ERROR');
assert.doesNotMatch(JSON.stringify(linked),/private-|example\.test|aaaaaaaa|bbbbbbbb/);
for(const code of ['CB_NOTIFICATION_QUEUE_PROVENANCE_MISSING','CB_NOTIFICATION_QUEUE_PROVENANCE_CONFLICT',
 'CB_NOTIFICATION_QUEUE_PROVENANCE_MISSING private-error-recipient@example.test']){
 const event=cbOutbox.slice();event[event.length-1]=code;
 const result=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
  fetchImpl:linkedFixture([event]),recoveryInventory:true,knownEventTypes:new Set(['CB_EXTENSION_APPLIED'])});
 assert.equal(result.recoveryInventory.groups[0].immutableSource.lastErrorCategory,
  code.includes(' ')?'OTHER_ERROR':code);
 assert.doesNotMatch(JSON.stringify(result),/private-|example\.test/);
}
const ambiguous=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
 fetchImpl:linkedFixture([cbOutbox,cbOutbox]),recoveryInventory:true,knownEventTypes:new Set(['CB_EXTENSION_APPLIED'])});
assert.equal(ambiguous.recoveryInventory.groups[0].immutableSource.verified,false);
assert.equal(ambiguous.recoveryInventory.groups[0].immutableSource.matchCount,2);
const encoded=value=>{
 if(value===null)return{nullValue:null};
 if(typeof value==='string')return{stringValue:value};
 if(typeof value==='boolean')return{booleanValue:value};
 if(typeof value==='number')return{integerValue:String(value)};
 if(Array.isArray(value))return{arrayValue:{values:value.map(encoded)}};
 return{mapValue:{fields:Object.fromEntries(Object.entries(value).map(([key,item])=>[key,encoded(item)]))}};
};
const document=(value,updateTime='2026-01-01T10:00:00Z')=>({updateTime,fields:{payload:encoded(value)}});
async function canonicalFixture({missingCompany=false,missingMps=false,missingObligation=false,
 stateMismatch=false,changed=false,stale=false,metaChanged=false,httpStatus=200,
 missingPlanning=false,planningCompany='private-company',changedPlanning=false,duplicateCompanyHeader=false,
 planningIdMismatch=false,trailingBlankHeaders=false}={}){
 let obligationReads=0,metaReads=0,planningReads=0;const calls=[];
 const companyHeaders=['Company_UID','Number'];
 const fetchImpl=async(url,options)=>{
  const parsed=new URL(url);
  if(parsed.origin==='https://sheets.googleapis.com')return linkedFixture([cbOutbox])(url,options);
  assert.equal(parsed.origin,'https://firestore.googleapis.com');
  assert.equal(options.method,'GET','Canonical inventory must never mutate Firestore');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.authorization,'Bearer synthetic-token');
  const root='/v1/projects/audit-management-system-dev/databases/(default)/documents/';
  assert(parsed.pathname.startsWith(root));const path=parsed.pathname.slice(root.length);calls.push(path);
  if(httpStatus!==200)return{ok:false,status:httpStatus};
  let result;
  if(path==='ams_reference_20_dev_meta/companies'){
   metaReads++;
   result=document({table:'companies',headers:companyHeaders,rowCount:missingCompany?0:1,revision:1,stale},
    metaChanged&&metaReads===4?'2026-01-01T10:01:00Z':undefined);
  }else if(path==='ams_reference_20_dev_companies'){
   result={documents:missingCompany?[]:[{...document({key:'private-company',rowIndex:1,
    cells:['private-company',missingMps?'':'private-mps-number']}),
    name:'projects/audit-management-system-dev/databases/(default)/documents/ams_reference_20_dev_companies/private-company'}]};
  }else if(path==='ams_scope_extension_20_dev_obligation/private-obligation'){
   obligationReads++;
   if(missingObligation)return{ok:false,status:404};
   result=document({obligationId:'private-obligation',companyUid:'private-company',auditId:'private-audit-id',
    scopeCode:'private-scope',linkState:'ACTIVE',extensionApplied:!stateMismatch,pendingProjectionId:''},
    changed&&obligationReads===2?'2026-01-01T10:01:00Z':undefined);
  }else if(path==='ams_scope_extension_20_dev_auditcontext/private-audit-id'){
   result=document({auditId:'private-audit-id',companyUid:'private-company',
    obligationIds:['private-obligation'],writerFenceVerified:false});
  }else if(path==='ams_planning_20_dev_audits/private-audit-id'){
   planningReads++;
   if(missingPlanning)return{ok:false,status:404};
   result=document({auditId:'private-audit-id',snapshot:{auditId:planningIdMismatch?'private-other-audit':'private-audit-id',
    headers:duplicateCompanyHeader?['Company_UID','Company UID']:
     trailingBlankHeaders?['Company_UID','Unused trailing column']:['Company_UID'],
    row:duplicateCompanyHeader?[planningCompany,planningCompany]:[planningCompany]}},
    changedPlanning&&planningReads===2?'2026-01-01T10:01:00Z':undefined);
  }else assert.fail('Unexpected canonical read: '+path);
  return{ok:true,status:200,json:async()=>result};
 };
 return{calls,result:await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
  fetchImpl,recoveryInventory:true,canonicalInventory:true,knownEventTypes:new Set(['CB_EXTENSION_APPLIED'])})};
}
const canonical=await canonicalFixture(),proof=canonical.result.recoveryInventory.groups[0].canonicalInventory;
assert.equal(proof.companyIdentityVerified,true);
assert.equal(proof.mpsNumberPresent,true);
assert.equal(proof.obligationIdentityVerified,true);
assert.equal(proof.contextIdentityVerified,true);
assert.equal(proof.extensionStateMatches,true);
assert.equal(proof.contextWriterFenceMarked,false,'Staged documents are not proof that the legacy writer is fenced');
assert.equal(proof.currentCanonicalStateVerified,false);
assert.equal(proof.retryAuthorized,false);
assert.equal(proof.planningAuditFound,true);
assert.equal(proof.planningAuditIdentityVerified,true);
assert.equal(proof.planningAuditCompanyIdentityReadable,true);
assert.equal(proof.planningAuditSnapshotShape,'HEADERS_ROW');
assert.equal(proof.planningAuditCompanyHeaderMatches,1);
assert.equal(proof.planningAuditCompanyMatchesEvent,true);
assert.equal(proof.planningAuditCompanyChanged,false);
assert.equal(proof.planningAuditCompanyPresentInReference,true);
assert.equal(canonical.result.companyReferenceTableRead,true);
assert.doesNotMatch(JSON.stringify(canonical.result),/private-|example\.test/);
const shortRow=(await canonicalFixture({trailingBlankHeaders:true})).result.recoveryInventory.groups[0].canonicalInventory;
assert.equal(shortRow.planningAuditCompanyIdentityReadable,true,'Omitted trailing empty cells do not erase a populated company UID');
assert.equal(shortRow.planningAuditCompanyMatchesEvent,true);
const changedCompany=(await canonicalFixture({planningCompany:'private-replaced-company'}))
 .result.recoveryInventory.groups[0].canonicalInventory;
assert.equal(changedCompany.planningAuditCompanyChanged,true,'Reused audit IDs must not bind an old event to a replacement company');
assert.equal(changedCompany.planningAuditCompanyMatchesEvent,false);
assert.equal(changedCompany.planningAuditCompanyPresentInReference,false);
assert.equal(changedCompany.retryAuthorized,false);
assert.equal(changedCompany.writesAuthorized,false);
assert.doesNotMatch(JSON.stringify(changedCompany),/private-/);
for(const options of [{missingPlanning:true},{duplicateCompanyHeader:true},{planningIdMismatch:true}]){
 const result=(await canonicalFixture(options)).result.recoveryInventory.groups[0].canonicalInventory;
 assert.equal(result.planningAuditCompanyIdentityReadable,false);
 assert.equal(result.planningAuditCompanyChanged,false,'Unreadable or conflicting identity is not evidence of replacement');
}
for(const [options,field] of [
 [{missingCompany:true},'companyIdentityVerified'],[{missingMps:true},'mpsNumberPresent'],
 [{missingObligation:true},'obligationIdentityVerified'],[{stateMismatch:true},'extensionStateMatches']
]){
 const {result}=await canonicalFixture(options);
 assert.equal(result.recoveryInventory.groups[0].canonicalInventory[field],false);
 assert.equal(result.retryAuthorized,false);
}
for(const [options,error] of [
 [{changed:true},/CANONICAL_CHANGED_DURING_READ/],
 [{changedPlanning:true},/CANONICAL_CHANGED_DURING_READ/],
 [{metaChanged:true},/REFERENCE_TABLE_CHANGED_DURING_READ/],
 [{stale:true},/REFERENCE_TABLE_STALE/],
 [{httpStatus:403},/REFERENCE_FIRESTORE_READ_403/]
])await assert.rejects(()=>canonicalFixture(options),error);
await assert.rejects(()=>auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
 canonicalInventory:true}),/INPUT_INVALID/);
async function approvalFixture({missingAudit=false,missingOperation=false,missingOutbox=false,
 wrongAudit=false,wrongOperation=false,wrongHash=false,changedAudit=false,changedOutbox=false,
 corruptPayload=false,unsupportedCodec='',multi=false,invalidSchema=false,invalidOperation=false,
 wrongCanonicalAudit=false,wrongRowAudit=false,wrongRowType=false,wrappedRow=false,
 groupCount=2,canonicalInventory=true,mixedCase=false,multiMembership=''}={}){
 const type='ECAS_AUDIT_APPROVAL_DIGEST',auditId='private-approval-audit',operationId='private-approval-operation';
 const hashes=['c'.repeat(32),'d'.repeat(32)];
 const queue=fixture({rows:[
  ...Array.from({length:groupCount},(_,index)=>recoveryRow('FAILED',
   mixedCase&&index===0?hashes[index].toUpperCase():hashes[index]||index.toString(16).padStart(32,'0'),
   auditId,'',mixedCase&&index===0?type.toLowerCase():type)),
  recoveryRow('FAILED','f'.repeat(32),'private-other-audit','','ECAS_AUDIT_CHANGED_DIGEST')
 ]});
 const intentRows=hashes.map((hash,index)=>{
  const row=Array(13).fill('');
  row[2]=wrongRowType?'ECAS_AUDIT_CHANGED_DIGEST':mixedCase?type.toLowerCase():type;
  row[3]='private-approval-recipient@example.test';row[4]=wrongRowAudit?'private-other-audit':auditId;
  row[5]='private-company-name';row[6]='private-subject';row[7]='private-rendered-message';
  row[10]=wrongHash?'e'.repeat(32):mixedCase&&index===1?hash.toUpperCase():hash;
  row[12]=corruptPayload==='array'?'{"payload":[]}':corruptPayload?'private-corrupt-json':JSON.stringify({payload:{auditId,
   ...(index===0?{mpsNumber:'private-mps-number'}:{}),recipientEmail:'private-approval-recipient@example.test'}});
  return row;
 });
 if(mixedCase){
  const differentAuditCase=intentRows[0].slice();differentAuditCase[4]=auditId.toUpperCase();
  intentRows.push(differentAuditCase);
 }
 if(multiMembership){
  const otherAudit=intentRows[0].slice();otherAudit[4]='private-initiating-audit';
  intentRows.push(otherAudit);
 }
 const calls=[],counts={audits:0,outbox:0};
 const fetchImpl=async(url,options)=>{
  const parsed=new URL(url);
  if(parsed.origin==='https://sheets.googleapis.com')return queue.fetchImpl(url,options);
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  assert.equal(options.headers.authorization,'Bearer synthetic-token');
  assert.equal(parsed.origin,'https://firestore.googleapis.com');
  const root='/v1/projects/audit-management-system-dev/databases/(default)/documents/ams_planning_20_dev_';
  const kind=parsed.pathname===root+'audits/'+auditId?'audits':
   parsed.pathname===root+'outbox/'+operationId?'outbox':null;
  assert.ok(kind,'Only exact audit and its last-operation outbox may be read');
  assert.deepEqual([...new Set(parsed.searchParams.keys())],['mask.fieldPaths']);
  const mask=parsed.searchParams.getAll('mask.fieldPaths');
  assert.ok(mask.includes('planningCodec'),'Codec metadata must not be hidden by the field mask');
  assert.equal(mask.includes('payload.snapshot.appendIntents'),kind==='outbox');
  assert.equal(mask.includes('payload.revision'),kind==='audits');
  counts[kind]++;calls.push(kind);
  if(kind==='audits'&&missingAudit||kind==='outbox'&&missingOutbox)return{ok:false,status:404};
  const value=kind==='audits'?{auditId:wrongCanonicalAudit?'private-wrong-audit':auditId,revision:7,
    ...(missingOperation?{lastOperationId:null}:{lastOperationId:invalidOperation?'../private':operationId})}:
   {auditId:wrongAudit?'private-wrong-audit':auditId,operationId:wrongOperation?'private-wrong-operation':operationId,
    ...(multi?{multi:true,auditIds:[auditId,'private-second-audit']}:{}),
    snapshot:{appendIntents:invalidSchema?{}:[{range:'Notification Queue!A:M',
     values:wrappedRow?intentRows.map(row=>({values:row})):intentRows}]}};
  if(multiMembership&&kind==='outbox'){
   value.multi=true;value.auditId='private-initiating-audit';
   value.auditIds=[value.auditId,auditId];
   value.entities=[{auditId:value.auditId,revision:3},{auditId,revision:7}];
   if(multiMembership==='missing-membership')delete value.auditIds;
   if(multiMembership==='duplicate-audit')value.auditIds.push(auditId);
   if(multiMembership==='duplicate-entity')value.entities[0]={auditId,revision:7};
   if(multiMembership==='revision-conflict')value.entities[1].revision=8;
   if(multiMembership==='invalid-revision')value.entities[0].revision=-1;
   if(multiMembership==='initiator-not-member')value.auditId='private-outside-audit';
   if(multiMembership==='selected-not-member'){
    value.auditIds[1]='private-other-audit';value.entities[1].auditId='private-other-audit';
   }
   if(multiMembership==='entity-mismatch')value.entities[1].auditId='private-other-audit';
   if(multiMembership==='audit-case-mismatch')value.entities[1].auditId=auditId.toUpperCase();
   if(multiMembership==='not-explicit')delete value.multi;
   if(multiMembership==='missing-revision')delete value.entities[1].revision;
   if(multiMembership==='over-limit'||multiMembership==='at-limit'){
    value.auditIds.push(...Array.from({length:multiMembership==='at-limit'?13:14},(_,index)=>'private-extra-'+index));
    value.entities.push(...value.auditIds.slice(2).map(auditId=>({auditId,revision:0})));
   }
   value.entities.reverse();
  }
  if(multiMembership==='missing-audit-revision'&&kind==='audits')delete value.revision;
  const raw=document(value,(kind==='audits'&&changedAudit||kind==='outbox'&&changedOutbox)&&counts[kind]===2?
   '2026-01-01T10:01:00Z':undefined);
  if(unsupportedCodec===kind)raw.fields.planningCodec=encoded({version:1,nestedArrayPaths:['private-codec-path']});
  return{ok:true,status:200,json:async()=>raw};
 };
 const result=await auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',fetchImpl,
  recoveryInventory:true,canonicalInventory,knownEventTypes:new Set([type,'ECAS_AUDIT_CHANGED_DIGEST'])});
 assert.doesNotMatch(JSON.stringify(result),/private-|example\.test|cccccccc|dddddddd|eeeeeeee|ffffffff/);
 return{result,calls,proofs:result.recoveryInventory.groups.filter(group=>group.eventType===type)
  .map(group=>group.approvalIntentInventory)};
}
const approval=await approvalFixture();
assert.deepEqual(approval.calls,['audits','outbox','audits','outbox'],'Two groups for the same audit reuse one stable lookup');
assert.equal(approval.result.recoveryInventory.groups.at(-1).approvalIntentInventory,undefined,'Other event types are excluded');
for(const proof of approval.proofs){
 assert.equal(proof.canonicalAuditFound,true);assert.equal(proof.canonicalAuditIdentityVerified,true);
 assert.equal(proof.currentOperationFound,true);assert.equal(proof.outboxFound,true);
 assert.equal(proof.currentOperationIdentityVerified,true);
 assert.equal(proof.outboxIdentityVerified,true);assert.equal(proof.exactQueueRowMatchCount,1);
 assert.equal(proof.payloadObjectPresent,true);assert.equal(proof.reason,'EXACT_QUEUE_ROW_MATCH');
 assert.equal(proof.limitation,'CURRENT_LAST_OPERATION_ONLY_NOT_FULL_IMMUTABLE_HISTORY_SEARCH');
 for(const field of ['zeroMatchesProveLoss','renderabilityVerified','currentCanonicalStateVerified',
  'providerDeliveryVerified','retryAuthorized','writesAuthorized'])assert.equal(proof[field],false);
}
assert.equal(approval.proofs[0].mpsNumberFieldPresent,true);
assert.equal(approval.proofs[1].mpsNumberFieldPresent,false);
const normalizedApproval=await approvalFixture({mixedCase:true});
assert.deepEqual(normalizedApproval.proofs,approval.proofs,
 'Type and MD5 lettercase follow existing group normalization, but Audit ID remains case-sensitive');
const multiApproval=await approvalFixture({multiMembership:'valid'});
assert.deepEqual(multiApproval.calls,approval.calls,'Multi membership needs no extra document reads');
for(const proof of multiApproval.proofs){
 assert.equal(proof.multiAuditMembershipVerified,true);
 assert.equal(proof.outboxIdentityVerified,true);assert.equal(proof.currentOperationIdentityVerified,true);
 assert.equal(proof.exactQueueRowMatchCount,1,'Global appendIntents must exclude another member audit with the same hash');
 assert.equal(proof.payloadObjectPresent,true);assert.equal(proof.reason,'EXACT_QUEUE_ROW_MATCH');
 for(const field of ['currentCanonicalStateVerified','providerDeliveryVerified','retryAuthorized','writesAuthorized'])
  assert.equal(proof[field],false);
}
const maxMembers=await approvalFixture({multiMembership:'at-limit'});
assert.deepEqual(maxMembers.calls,approval.calls,'Fifteen members still require only the selected audit and current outbox');
assert.equal(maxMembers.proofs[0].multiAuditMembershipVerified,true);
for(const multiMembership of ['missing-membership','duplicate-audit','duplicate-entity','revision-conflict',
 'invalid-revision','initiator-not-member','selected-not-member','entity-mismatch','audit-case-mismatch',
 'not-explicit','missing-revision','missing-audit-revision','over-limit']){
 const {proofs}=await approvalFixture({multiMembership});
 for(const proof of proofs){
  assert.equal(proof.reason,'MULTI_AUDIT_AMBIGUOUS',multiMembership);
  assert.equal(proof.multiAuditMembershipVerified,false);assert.equal(proof.outboxIdentityVerified,false);
  assert.equal(proof.exactQueueRowMatchCount,0);assert.equal(proof.payloadObjectPresent,false);
  assert.equal(proof.retryAuthorized,false);
 }
}
const multiCodec=await approvalFixture({multiMembership:'valid',unsupportedCodec:'outbox'});
assert.equal(multiCodec.proofs[0].reason,'UNSUPPORTED_CODEC');
assert.equal(multiCodec.proofs[0].multiAuditMembershipVerified,false);
for(const [options,reason] of [
 [{missingAudit:true},'AUDIT_NOT_FOUND'],[{missingOperation:true},'CURRENT_OPERATION_MISSING'],
 [{missingOutbox:true},'OUTBOX_NOT_FOUND'],[{wrongHash:true},'NO_EXACT_QUEUE_ROW_MATCH'],
 [{wrongRowAudit:true},'NO_EXACT_QUEUE_ROW_MATCH'],[{wrongRowType:true},'NO_EXACT_QUEUE_ROW_MATCH'],
 [{corruptPayload:true},'CORRUPT_PAYLOAD'],[{unsupportedCodec:'audits'},'UNSUPPORTED_CODEC'],
 [{corruptPayload:'array'},'CORRUPT_PAYLOAD'],
 [{unsupportedCodec:'outbox'},'UNSUPPORTED_CODEC'],[{multi:true},'MULTI_AUDIT_AMBIGUOUS']
]){
 const {proofs,calls}=await approvalFixture(options);
 for(const proof of proofs){
  assert.equal(proof.reason,reason);assert.equal(proof.retryAuthorized,false);
  assert.equal(proof.payloadObjectPresent,false);assert.equal(proof.mpsNumberFieldPresent,false);
  if(reason==='UNSUPPORTED_CODEC'||reason==='MULTI_AUDIT_AMBIGUOUS')assert.equal(proof.outboxIdentityVerified,false);
  if(options.missingAudit)assert.equal(proof.canonicalAuditFound,false);
  if(options.missingOperation)assert.equal(proof.currentOperationFound,false);
  if(options.missingOutbox)assert.equal(proof.outboxFound,false);
 }
 if(options.unsupportedCodec==='audits')assert.deepEqual(calls,['audits','audits'],'Never interpret codec wrappers');
}
for(const [options,error] of [
 [{wrongCanonicalAudit:true},/AUDIT_IDENTITY_INVALID/],
 [{wrongAudit:true},/OUTBOX_IDENTITY_INVALID/],[{wrongOperation:true},/OUTBOX_IDENTITY_INVALID/],
 [{changedAudit:true},/APPROVAL_CHANGED_DURING_READ/],[{changedOutbox:true},/APPROVAL_CHANGED_DURING_READ/],
 [{invalidOperation:true},/OPERATION_ID_INVALID/],[{invalidSchema:true},/INTENTS_INVALID/],
 [{wrappedRow:true},/ROW_INVALID/],
 [{groupCount:21},/APPROVAL_GROUP_LIMIT/]
])await assert.rejects(()=>approvalFixture(options),error);
assert.deepEqual((await approvalFixture({canonicalInventory:false})).calls,[],'Default recovery mode does not read Firestore');
const badRecoverySchema=fixture({rows:[],queueHeaders:headers.map(h=>h==='Reserved'?'Wrong':h)});
await assert.rejects(()=>auditDevNotificationFailures20({getToken:async()=> 'synthetic-token',
 fetchImpl:badRecoverySchema.fetchImpl,recoveryInventory:true}),/SCHEMA_MISMATCH/);
const workflow=readFileSync(new URL('../.github/workflows/ams-dev-notification-failure-audit.yml',import.meta.url),'utf8');
assert.match(workflow,/github\.ref == 'refs\/heads\/dev'/);
assert.match(workflow,/"scope":\["https:\/\/www\.googleapis\.com\/auth\/spreadsheets\.readonly","https:\/\/www\.googleapis\.com\/auth\/datastore"\]/);
assert.match(workflow,/--recovery-inventory --canonical-inventory/);
assert.doesNotMatch(workflow,/gcloud (?:run deploy|.*add-iam-policy-binding)|clasp|DEPLOY_TOKEN.*node/);
assert.match(workflow,/if \[\[ "\$code" != 200 \]\]; then exit 1; fi/,'No alternative-principal fallback');
console.log('Notification failure audit: read-only scope, complete counts, redaction and fail-closed bounds passed');
