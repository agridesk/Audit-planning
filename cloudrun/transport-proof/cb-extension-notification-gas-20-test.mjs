import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
const source=readFileSync(new URL('../../CB_Extension_Notifications_20.js',import.meta.url),'utf8');
const sender=readFileSync(new URL('../../NotificationSender.js',import.meta.url),'utf8');
const renderer=readFileSync(new URL('../../NotificationRenderer_PlanningToClientDigest.js',import.meta.url),'utf8');
const createSheet=rows=>({
 rows:rows.map(x=>x.slice()),
 getLastRow(){return this.rows.length},
 getDataRange(){return{getValues:()=>this.rows.map(x=>x.slice())}},
 getRange(row,col,count=1,width=1){return{
  getValues:()=>this.rows.slice(row-1,row-1+count).map(values=>values.slice(col-1,col-1+width)),
  setValue:value=>{while(this.rows.length<row)this.rows.push([]);this.rows[row-1][col-1]=value}}},
 appendRow(row){this.rows.push(row.slice())}
});
const header=['Event_ID','Operation_ID','Audit_ID','Obligation_ID','Company_UID','ScopeCode','Certification_Body_ID','Action','State_After','Created_At','Not_Before','Status','Notification_Recipient','Delivered_At','Last_Error','Details_JSON'];
const details=JSON.stringify({company:'Example Company',baseExpiry:'2026-12-01',previousExpiry:'2026-12-01',effectiveExpiry:'2027-03-01'});
const apply=['CB_EXT_A','A','AUD','OBL','COMP','GG-CB-A','CB-A','APPLY','APPLIED','2025-11-08T10:00:00Z','2025-11-08T10:10:00Z','BUFFERED','','','',details];
const undo=['CB_EXT_B','B','AUD','OBL','COMP','GG-CB-A','CB-A','UNDO','NOT_APPLIED','2025-11-08T10:21:00Z','2025-11-08T10:31:00Z','BUFFERED','','','',details];
const setup=(events,applied,enabled,options={})=>{
 const sheets={
 'System_Config':createSheet([['KEY','DEV','PROD'],['ENV','DEV','PROD']]),
 'CB_Extension_Outbox':createSheet([header,...events]),
 'Audit_Obligations':createSheet([['Obligation_ID','Company_UID','ScopeCode','Certification_Body_ID','Extension_Applied'],['OBL','COMP','GG-CB-A','CB-A',applied?'Yes':'']]),
 'Config_Scopes':createSheet([['ScopeCode','Certification_Body_ID','Active'],['GG-CB-A','CB-A','TRUE']]),
 'Certification_Bodies':createSheet([['Certification_Body_ID','Display_Name','Active','Notification_Email','Email_Verified','Notification_Enabled'],['CB-A','Body A','TRUE','notify@cb-a.example','TRUE',enabled?'TRUE':'FALSE']]),
 'Notification_Config':createSheet([['EVENT_KEY','ACTIVE','SEND_EMAIL','LOG_ONLY','BUFFER_MINUTES'],['CB_EXTENSION_APPLIED','YES','YES','NO','10'],['CB_EXTENSION_UNDONE','YES','YES','NO','10']]),
 'Notification_Templates':createSheet([['TEMPLATE_KEY','ACTIVE','SUBJECT_TEMPLATE','TEXT_BODY'],['CB_EXTENSION_NOTIFICATION','YES','Extension {{ACTION_LABEL}} — {{COMPANY_NAME}}','Dear {{CERTIFICATION_BODY_NAME}}, {{ACTION_DESCRIPTION}} {{SCOPE_NAME}} expires {{EFFECTIVE_EXPIRY}}']]),
 'Notification Queue':createSheet([['TimestampCreated','Status','Type','Recipient','Audit ID','Company','Subject','Body','Attempts','LastError','PayloadHash','TimestampSent','Reserved']])
 };
 const ss={getId:()=> '1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs',getSheetByName:name=>sheets[name]||null,getSpreadsheetTimeZone:()=>'Europe/Amsterdam'};
 const runtime={Notification20_assertLegacyWriteAuthority_:()=>{},SpreadsheetApp:{getActiveSpreadsheet:()=>ss},
 StatusNotificationBridge_LoadMpsNumberFromCompaniesByUid_:(_ss,uid)=>{
  assert.equal(uid,'COMP');
  return Object.hasOwn(options,'mpsNumber')?options.mpsNumber:'913496';
 },Utilities:{
  formatDate:()=> '2026-11-08 21:00',DigestAlgorithm:{MD5:1},
  computeDigest:(_algorithm,value)=>[...createHash('md5').update(value).digest()]
 }};
 runInNewContext(source,runtime);
 runInNewContext(renderer,runtime);
 return{...runtime,sheets,sandbox:runtime};
};
{
 const x=setup([apply,['CB_EXT_early','early',...undo.slice(2,9),'2025-11-08T10:03:00Z','2025-11-08T10:13:00Z',...undo.slice(11)]],false,false);
 const result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.suppressed,2);
 assert.equal(x.sheets['Notification Queue'].rows.length,1);
 assert.deepEqual(x.sheets.CB_Extension_Outbox.rows.slice(1).map(r=>r[11]),['SUPPRESSED','SUPPRESSED']);
}
{
 const x=setup([apply],true,true),result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.queued,1);
 const row=x.sheets['Notification Queue'].rows[1];
 assert.equal(row[3],'notify@cb-a.example');
 assert.equal(row[6],'Extension Applied — Example Company');
 assert(!row[7].includes('ECAS'));
 const payload=JSON.parse(row[12]).payload;
 assert.equal(x.CB_Extension_Outbox_PreflightSend_([{eventCode:row[2],payload}],row[3]).ok,true);
 assert.throws(()=>x.CB_Extension_Outbox_PreflightSend_([{eventCode:row[2],payload}],'planning@ecas.nl'),/STALE_STATE_OR_RECIPIENT/);
 x.CB_Extension_Outbox_RecordDelivery_([{payload}],'SENT','2026-11-08T21:00:00Z');
 assert.equal(x.sheets.CB_Extension_Outbox.rows[1][11],'SENT');
 x.sheets.Audit_Obligations.rows[1][4]='';
 x.sheets.CB_Extension_Outbox.rows.push(undo.slice());
 const result2=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result2.queued,1);
 assert.equal(x.sheets['Notification Queue'].rows[2][2],'CB_EXTENSION_UNDONE');
}
{
 const x=setup([apply],true,true);
 const devSheet=x.SpreadsheetApp.getActiveSpreadsheet();
 x.SpreadsheetApp.getActiveSpreadsheet=()=>({...devSheet,getId:()=> 'PROD_SPREADSHEET'});
 assert.equal(x.CB_Extension_Outbox_ReconcileLocked_().skipped,'NON_DEV');
 assert.equal(x.sheets['Notification Queue'].rows.length,1);
}
{
 const x=setup([apply],true,true);
 assert.equal(x.CB_Extension_Outbox_ReconcileLocked_().queued,1);
 const queueRow=x.sheets['Notification Queue'].rows[1],payload=JSON.parse(queueRow[12]).payload;
 x.CB_Extension_Outbox_RecordDelivery_([{payload}],'SENT_DEV_REDIRECT','2026-11-08T21:00:00Z');
 assert.equal(x.sheets.CB_Extension_Outbox.rows[1][11],'TESTED');
 assert.equal(x.sheets.CB_Extension_Outbox.rows[1][13],'2026-11-08T21:00:00Z');
 x.sheets.Audit_Obligations.rows[1][4]='';
 x.sheets.CB_Extension_Outbox.rows.push(undo.slice());
 const result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.queued,1,'A TEST_TO_SELF delivery counts as communicated in DEV');
 assert.equal(x.sheets['Notification Queue'].rows[2][2],'CB_EXTENSION_UNDONE');
}

// ECAS is the single Dutch-language CB; verify the exact ECAS renderer
// selection without relying on a generic Notification_Templates entry.
{
 const x=setup([apply],true,true);
 x.sheets.Audit_Obligations.rows[1][3]='ECAS';
 x.sheets.Config_Scopes.rows[1][1]='ECAS';
 x.sheets.Certification_Bodies.rows[1][0]='ECAS';
 x.sheets.Certification_Bodies.rows[1][1]='ECAS';
 x.sheets.CB_Extension_Outbox.rows[1][6]='ECAS';
 // The generic template can be inactive: ECAS does not use it.
 x.sheets.Notification_Templates.rows[1][1]='NO';
 const queued=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(queued.queued,1);
 const row=x.sheets['Notification Queue'].rows[1];
 const payload=JSON.parse(row[12]).payload;
 assert.equal(payload.certificationBodyId,'ECAS');
 assert.equal(payload.rendererProfile,'ECAS_AUDIT_APPROVAL_DIGEST');
 assert.equal(payload.templateKey,'ECAS_AUDIT_APPROVAL_DIGEST');
 assert.equal(payload.extensionDetails.COMPANY_NAME,'Example Company');
 assert.equal(payload.extensionDetails.MPS_NUMBER,'913496');
 assert.equal(payload.extensionDetails.SCOPE_NAME,'GG-CB-A');
 assert.equal(x.CB_Extension_Outbox_PreflightSend_([{eventCode:row[2],payload}],row[3]).ok,true);
 assert.notEqual(payload.templateKey,'CB_EXTENSION_NOTIFICATION');
}
for(const failure of ['missing-number','missing-lookup','missing-expiry','missing-validator']){
 const x=setup([apply],true,true,{mpsNumber:failure==='missing-number'?'':'913496'});
 x.sheets.Audit_Obligations.rows[1][3]='ECAS';
 x.sheets.Config_Scopes.rows[1][1]='ECAS';
 x.sheets.Certification_Bodies.rows[1][0]='ECAS';
 x.sheets.CB_Extension_Outbox.rows[1][6]='ECAS';
 if(failure==='missing-lookup')x.sandbox.StatusNotificationBridge_LoadMpsNumberFromCompaniesByUid_=undefined;
 if(failure==='missing-validator')x.sandbox.NB_requireEcasExtensionDetails_=undefined;
 if(failure==='missing-expiry')x.sheets.CB_Extension_Outbox.rows[1][15]=JSON.stringify({...JSON.parse(details),previousExpiry:''});
 const result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.queued,0,'Incomplete ECAS payload must not enter the send queue: '+failure);
 assert.equal(result.blocked,1);
 assert.equal(x.sheets['Notification Queue'].rows.length,1);
 assert.equal(x.sheets.CB_Extension_Outbox.rows[1][11],'BLOCKED');
 assert.match(x.sheets.CB_Extension_Outbox.rows[1][14],
  failure==='missing-lookup'?/CB_NOTIFICATION_MPS_LOOKUP_MISSING/:
  failure==='missing-validator'?/CB_NOTIFICATION_ECAS_VALIDATOR_MISSING/:
  failure==='missing-expiry'?/ECAS_EXTENSION_RENDERER_MISSING_PREVIOUS_EXPIRY/:/ECAS_EXTENSION_RENDERER_MISSING_MPS_NUMBER/);
}

assert(sender.includes('CB_Extension_Outbox_ReconcileLocked_'),'GAS sender must invoke the reconciler');
for(const snapshot of ['', '{invalid', JSON.stringify({payload:{cbEventId:'DIFFERENT_EVENT'}})]){
 const x=setup([apply],true,true);
 x.CB_Extension_Outbox_ReconcileLocked_();
 const row=x.sheets['Notification Queue'].rows[1];
 row[1]='FAILED';row[8]=1;row[9]='Original renderer failure';row[12]=snapshot;
 const original=row.slice();
 x.sheets.Certification_Bodies.rows[1][3]='changed-recipient@cb-a.example';
 const result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.ok,false);
 assert.equal(result.queued,0,'A lost or conflicting source snapshot must never create a new send intent');
 assert.equal(x.sheets['Notification Queue'].rows.length,2);
 assert.deepEqual(row,original,'Recovery guards preserve the complete original queue evidence');
 assert.match(x.sheets.CB_Extension_Outbox.rows[1][14],snapshot.includes('DIFFERENT_EVENT')?
  /CB_NOTIFICATION_QUEUE_PROVENANCE_CONFLICT/:/CB_NOTIFICATION_QUEUE_PROVENANCE_MISSING/);
}
{
 const x=setup([apply],true,true),queue=x.sheets['Notification Queue'];
 queue.rows.push(['','FAILED','CB_EXTENSION_APPLIED','notify@cb-a.example','AUD','','','',1,
  'Historical failure',createHash('md5').update('CB_EXT_OLDER|notify@cb-a.example').digest('hex'),'','']);
 assert.equal(x.CB_Extension_Outbox_ReconcileLocked_().queued,1,'An unrelated older event hash must not block a verified new event');
 assert.equal(queue.rows.length,3);
}
{
 const x=setup([apply],true,true),queue=x.sheets['Notification Queue'];
 for(let i=0;i<5005;i++)queue.rows.push(['','AUDIT_TRAIL','AUDIT_ACCEPTED']);
 assert.equal(x.CB_Extension_Outbox_ReconcileLocked_().queued,1,'Unrelated history must not consume the CB intent budget');
 const physicalRow=queue.rows.length-1,original=queue.rows[1].slice();
 assert.equal(queue.rows[physicalRow][1],'PENDING');
 x.sheets.Audit_Obligations.rows[1][4]='';
 const result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.suppressed,1);
 assert.equal(queue.rows[physicalRow][1],'SENT_SUPPRESSED','Filtered rows must retain their physical sheet coordinates');
 assert.deepEqual(queue.rows[1],original,'Unrelated history must not be modified');
}
{
 const x=setup([apply],true,true),queue=x.sheets['Notification Queue'];
 for(let i=0;i<5000;i++)queue.rows.push(['','FAILED','CB_EXTENSION_APPLIED']);
 assert.throws(()=>x.CB_Extension_Outbox_ReconcileLocked_(),/CB_NOTIFICATION_SOURCE_LIMIT/,'The original CB-row limit must remain enforced');
 queue.getLastRow=()=>50001;
 assert.throws(()=>x.CB_Extension_Outbox_ReconcileLocked_(),/CB_NOTIFICATION_QUEUE_HISTORY_LIMIT/,'Physical history scans must also be bounded');
}
{
 const x=setup([apply],true,true);
 x.CB_Extension_Outbox_ReconcileLocked_();
 const row=x.sheets['Notification Queue'].rows[1],snapshot=row[12];
 row[1]='FAILED';
 const result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.ok,false);
 assert.equal(result.queued,0);
 assert.equal(x.sheets['Notification Queue'].rows.length,2,'A failed intent remains bound and is not appended again');
 assert.equal(row[12],snapshot);
 assert.equal(x.sheets.CB_Extension_Outbox.rows[1][11],'QUEUED');
 assert.match(x.sheets.CB_Extension_Outbox.rows[1][14],/CB_NOTIFICATION_QUEUE_FAILED/,'A queued outbox must expose the failed queue receipt');
}
for(const status of ['DELIVERY_UNCONFIRMED','RECEIPT_REPAIR_REQUIRED']){
 const x=setup([apply],true,true);
 assert.equal(x.CB_Extension_Outbox_ReconcileLocked_().queued,1);
 x.sheets['Notification Queue'].rows[1][1]=status;
 const result=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(result.queued,0,'A delivery requiring review must not be re-enqueued');
 assert.equal(result.blocked,1);
 assert.equal(x.sheets['Notification Queue'].rows.length,2);
 assert.equal(x.sheets.CB_Extension_Outbox.rows[1][11],'QUEUED','Ambiguous mail is not a confirmed CB receipt');
 x.sheets.Audit_Obligations.rows[1][4]='';
 x.sheets.CB_Extension_Outbox.rows.push(undo.slice());
 const undone=x.CB_Extension_Outbox_ReconcileLocked_();
 assert.equal(undone.suppressed,0,'An unknown earlier delivery forbids assuming no communicated net change');
 assert.equal(undone.queued,0);
 assert.equal(undone.blocked,1);
 assert.equal(x.sheets.CB_Extension_Outbox.rows[2][11],'BLOCKED');
 assert.equal(x.sheets['Notification Queue'].rows.length,2);
}
assert(sender.includes('CB_Extension_Outbox_PreflightSend_'),'GAS sender must verify CB immediately before email');
assert(sender.includes('CB_Extension_Outbox_RecordDelivery_'),'GAS sender must record actual delivery');
assert(sender.includes("/^CB_EXTENSION_(APPLIED|UNDONE)$/"),'CB events must bypass legacy renderer');
console.log('cb-extension-notification-gas-20 PASS');