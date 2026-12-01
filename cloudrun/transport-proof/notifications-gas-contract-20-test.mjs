import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
const root=new URL('../../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
const writer=read('NotificationManagement20.js');
const testMail=read('NotificationTestMail20.js');
for(const field of ['mpsNumber:', 'auditorName:', 'auditorEmail:', 'contactName:', 'contactEmail:', 'scopes:', 'plannedHours:', 'blocks:']) assert.ok(testMail.includes(field), 'Synthetic fixture missing '+field);
assert.ok(testMail.includes('NB_buildNotification_(key,fixture)'), 'Preview must use canonical renderer');
const config=read('SystemConfig.js');
const entry=read('EntryV5.js');
assert.match(entry,/rawAction==='externalnotification20'/);
assert.match(entry,/V5_ENTRY_externalBridgeBody_\(e\)/);
assert.match(entry,/NotificationManagement20_UpdateEvent\(/);
assert.match(entry,/NotificationTestMail20_Send\(/);
assert.match(entry,/NotificationManagement20_UpdateDevMode\(/);
const server=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
assert.match(writer,/function NotificationManagement20_UpdateEvent\(/);
assert.match(writer,/DEV_ONLY/);
assert.match(writer,/LockService\.getScriptLock/);
assert.match(writer,/CONFIG_CHANGED_RELOAD_REQUIRED/);
assert.match(writer,/Notification_Change_Log/);
assert.match(writer,/ACTOR_IDENTITY_REQUIRED/);
assert.match(writer,/function NotificationManagement20_UpdateDevMode\(/);
assert.match(writer,/DEV_NOTIFICATION_MODE/);
assert.match(writer,/DEV_TEST_EMAIL_REQUIRED/);
assert.ok(!writer.includes('\\\\s@'), 'Email validation must not use double-escaped regex character classes');
assert.ok(writer.includes("actor.indexOf('@')<1"), 'Manager actor email must be validated');
for(const marker of ['INVALID_ACTOR_MISSING','INVALID_ACTOR_LENGTH','INVALID_ACTOR_FORMAT','INVALID_ACTOR_WHITESPACE'])assert.ok(writer.includes(marker),'Missing actor diagnostic: '+marker);
assert.match(testMail,/function NotificationTestMail20_Preview\(/);
assert.match(testMail,/function NotificationTestMail20_Send\(/);
assert.match(testMail,/DEV_TEST_TO_SELF_REQUIRED/);
assert.match(testMail,/NotificationDeliveryGuard_assertOutboundAllowed/);
assert.match(testMail,/SYS_resolveNotificationRecipients_/);
assert.match(config,/function SYS_resolveNotificationRecipients_\(/);
assert.match(config,/function SYS_deliveryResult_\(/);
assert.match(server,/notificationGasCall/);
assert.match(server,/GAS_DEV_DEPLOYMENT_OUTDATED/);
assert.match(server,/notificationDevModeMutation/);
assert.ok(server.includes('notifications-manager-20/dev-mode'));
const html=readFileSync(new URL('./notification-manager-20.html',import.meta.url),'utf8');
assert.match(html,/id="devModeSelect"/);
assert.match(html,/id="saveDevMode"/);
assert.doesNotMatch(server,/NotificationMailGateway_SendEmail/);


const sender=read('NotificationSender.js');
for(const guard of ['function ns_currentEmailPermissions_()', 'function ns_suppressDisabledQueueRows_(', 'var policy = ns_currentEmailPermissions_()', 'var livePolicy = ns_currentEmailPermissions_()', "getSheetByName('Notification_Config')", "setValue('SENT_SUPPRESSED')", 'group.items = allowed', 'group.rows = allowed.map']) {
  assert.ok(sender.includes(guard), 'Dispatch-time notification policy guard missing: '+guard);
}
assert.ok(sender.indexOf('var livePolicy = ns_currentEmailPermissions_()') < sender.indexOf('mail = ns_buildDigestEmail_(group.recipient, group.items)'), 'Filter disabled digest items before rendering');

const gateway=read('NotificationMailGateway.js');
assert.ok(sender.includes("if (env === 'DEV')"), 'DEV test mode must be environment-scoped');
assert.ok(sender.includes("settings.DEV_NOTIFICATION_MODE||'OFF'"), 'DEV mode must be read from System_Config');
assert.ok(sender.includes("settings.DEV_TEST_EMAIL||''"), 'DEV test recipient must come from System_Config');
assert.ok(sender.includes("if (!ns_yesLike_(settings.SEND_NOTIFICATIONS))mode='OFF'"), 'Disabled notification sending must override test mode');
assert.ok(gateway.includes('function NMG_getDevSystemSenderSettings_()'), 'DEV sender identity needs System_Config reader');
for (const field of ['DEFAULT_FROM_EMAIL','DEFAULT_FROM_NAME','DEFAULT_REPLY_TO']) assert.ok(gateway.includes('devSettings.'+field+' ||'), 'System_Config must take priority for '+field);

// Action-from-email phase 1: Manager approval mail is navigation-only.
const approvalMail=read('NotificationRenderer_ApprovalOperational.js');
assert.match(approvalMail,/Review in Manager portal/);
assert.match(approvalMail,/NB_portalBaseUrl20_\('MANAGER'\)/);
assert.match(approvalMail,/NB_htmlAttr_\(reviewUrl\)/);
assert.match(approvalMail,/planning\?auditId=/);
assert.doesNotMatch(approvalMail,/managerPortalUrl\s*\+\s*['"](?:\?|&).*approve/i);

assert.ok(sender.includes("mode:'DEV_UNRECOGNIZED_MODE'"), 'Unknown DEV delivery mode must fail closed');
assert.ok(sender.includes("error:'DEV_NOTIFICATION_MODE must be DRY_RUN or TEST_TO_SELF'"), 'DEV mode contract must be explicit');
assert.ok(gateway.includes('function RUN_NOTIFICATION_SETTINGS_RETIREMENT_DIAGNOSTICS()'), 'Retirement must be gated by diagnostic');
assert.ok(gateway.includes('retirementReady: false'), 'Legacy retirement diagnostic must not authorize sheet deletion');
assert.ok(gateway.includes('RUN_NOTIFICATION_CONSOLIDATION_AUDIT()'), 'Retirement diagnostic must delegate to canonical audit');

const notificationConfig=read('NotificationConfig.js');
assert.ok(notificationConfig.includes('if (devSettings) return defaultValue;'), 'DEV must not fall back to Notification_Settings for missing keys');
assert.ok(notificationConfig.includes('nc_clone_(devSettings || nc_loadSettingsMap_())'), 'DEV settings listing must use System_Config');
const consolidationAudit=read('NotificationConsolidationDiagnostics.js');
assert.match(consolidationAudit,/function RUN_NOTIFICATION_CUTOVER_FREEZE_PRECHECK\(evidence\)/);
assert.match(consolidationAudit,/AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20/);
assert.match(consolidationAudit,/CURRENT_EXECUTING_ACCOUNT_ONLY/);
assert.match(consolidationAudit,/directEditorIdentityEnumeration=evidence\.directEditorIdentityEnumeration===true/);
assert.match(consolidationAudit,/hiddenTriggerVisibilityVerified=evidence\.hiddenTriggerVisibilityVerified===true/);
assert.match(consolidationAudit,/fullMutatingSheetProtectionVerified=evidence\.fullMutatingSheetProtectionVerified===true/);
assert.match(consolidationAudit,/out\.freezeReady=out\.missing\.length===0/);
assert.ok(!/ScriptApp\.deleteTrigger\(|ScriptApp\.newTrigger\(|\.setValue\(|\.setValues\(|MailApp\.|GmailApp\.|UrlFetchApp\.fetch\(/.test(consolidationAudit.slice(consolidationAudit.indexOf('function RUN_NOTIFICATION_CUTOVER_FREEZE_PRECHECK(evidence)'),consolidationAudit.indexOf('/**',consolidationAudit.indexOf('function RUN_NOTIFICATION_CUTOVER_FREEZE_PRECHECK(evidence)'))||consolidationAudit.length)),'Freeze precheck must be read-only');
for (const key of ['DEFAULT_FROM_EMAIL','DEFAULT_FROM_NAME','DEFAULT_REPLY_TO','DEFAULT_BUFFER_MINUTES','RUNNER_ENABLED','RUNNER_FREQUENCY_MINUTES','QUEUE_RETENTION_DAYS','MAIL_PROVIDER','TEST_MODE','TEST_RECIPIENT']) assert.ok(consolidationAudit.includes("'"+key+"'"), 'Canonical migration diagnostic missing '+key);

const rulesBackend=read('NotificationManagement20.js');
const ruleEntry=read('EntryV5.js');
const portal=read('cloudrun/transport-proof/notification-manager-20.html');
const transport=read('cloudrun/transport-proof/server-r15.js');
for(const [name,source,needle] of [
 ['GAS rule writer',rulesBackend,'function NotificationManagement20_UpdateRule('],
 ['DEV guard',rulesBackend,"throw new Error('DEV_ONLY')"],
 ['Technical rule excluded',rulesBackend,"throw new Error('RULE_NOT_EDITABLE')"],
 ['Optimistic concurrency',rulesBackend,"throw new Error('RULE_CHANGED_RELOAD_REQUIRED')"],
 ['Threshold ordering',rulesBackend,"throw new Error('THRESHOLD_ORDER_INVALID')"],
 ['Audit logging',rulesBackend,'AMS_NOTIFICATION_RULES_20'],
 ['Cache invalidation',rulesBackend,'NotificationConfig_ClearCache()'],
 ['GAS bridge',ruleEntry,"b.operation==='updateRule'"],
 ['Cloud Run mutation',transport,'async function notificationRuleMutation('],
 ['Cloud Run endpoint',transport,"u.pathname==='/api/v1/notifications-manager-20/rules'"],
 ['Overview rules',transport,'result.editableRules='],
 ['Portal tab',portal,'data-tab="rules"'],
 ['Portal rule editor',portal,'function renderRules()'],
 ['Portal save',portal,"'/api/v1/notifications-manager-20/rules'"]
])assert.ok(source.includes(needle),name+' missing');
for(const forbidden of ['QUEUE_SHEET_NAME','MANAGER_COMPLETE_LOG_ONLY','COMMENT_ALLOWED_AUDIT_CANCELLED_BY_MANAGER','COMMENT_ALLOWED_AUDIT_DENIED_BY_MANAGER','COMMENT_ALLOWED_AUDIT_REJECTED_BY_MANAGER','COMMENT_ALLOWED_AUDIT_DENIED_BY_AUDITOR']){
 const whitelist=rulesBackend.slice(rulesBackend.indexOf('function NotificationManagement20_UpdateRule('),rulesBackend.indexOf("if(days.indexOf(key)<0",rulesBackend.indexOf('function NotificationManagement20_UpdateRule(')));
 assert.ok(!whitelist.includes("'"+forbidden+"'"),'Unsafe editable rule: '+forbidden);
}

const statusBridge=read('StatusNotificationBridge.js');
const auditorBackend=read('AuditorV5Backend.js');
assert.ok(statusBridge.includes("if (action === ACTION.DENY) return '';"),'Retired DENY must never create notification');
assert.match(auditorBackend,/auditorV5_notifyManager_\(\s*'AUDIT_CANCELLED_BY_AUDITOR'\s*,/,'Legacy auditor deny path must use Cancelled notification');
assert.ok(!transport.includes("'COMMENT_ALLOWED_AUDIT_DENIED_BY_AUDITOR'"),'Legacy denied rule must not be editable in portal');

const consolidation=read('NotificationConsolidationDiagnostics.js');
for(const expected of ['function RUN_NOTIFICATION_CONSOLIDATION_AUDIT()','DEV_ONLY','LAST_RUN_AT','LAST_SUCCESS_AT','LAST_ERROR','LAST_RUN_RESULT_JSON','LAST_RUN_NOTE','legacySheetRetirementReady:false','usageVerified:false','No deletion or destructive migration authorized.'])assert.ok(consolidation.includes(expected),'Consolidation diagnostic missing '+expected);
assert.ok(!consolidation.includes('deleteSheet('),'Consolidation audit must never delete a sheet');
assert.ok(!consolidation.includes('setValue('),'Consolidation audit must be read-only');

const managerOverviewServer=read('cloudrun/transport-proof/server-r15.js');
const overviewHandler=managerOverviewServer.slice(managerOverviewServer.indexOf('async function notificationsManagerOverview('),managerOverviewServer.indexOf('async function notificationGasCall('));
assert.ok(overviewHandler.includes("['System_Config',500]"),'Overview must read canonical System_Config');
assert.ok(!overviewHandler.includes("['Notification_Settings',500]"),'DEV overview must not read legacy settings tab');
assert.ok(!overviewHandler.includes('data.Notification_Settings'),'DEV overview must not derive settings from legacy tab');
assert.ok(overviewHandler.includes('const settingMap=systemMap;'),'DEV overview must use canonical settings');

const notificationConfigSource=read('NotificationConfig.js');
assert.match(notificationConfigSource,/function nc_loadSettingsMap_\(\) \{[\s\S]*?var devSettings = nc_getDevSystemConfigSettings_\(\);[\s\S]*?if \(devSettings\) return nc_clone_\(devSettings\);/,'Direct legacy reader must return canonical DEV System_Config before legacy cache/sheet access');

const retirementGateway=read('NotificationMailGateway.js');
const retirementDiagnostic=retirementGateway.slice(retirementGateway.indexOf('function RUN_NOTIFICATION_SETTINGS_RETIREMENT_DIAGNOSTICS()'),retirementGateway.indexOf('function NMG_getSenderIdentity_()'));
assert.match(retirementDiagnostic,/RUN_NOTIFICATION_CONSOLIDATION_AUDIT\(\)/,'Legacy diagnostic must delegate to canonical audit');
assert.match(retirementDiagnostic,/retirementReady: false/,'Legacy diagnostic must never falsely authorize deletion');
assert.ok(!retirementDiagnostic.includes('nc_loadSettingsMap_'),'Legacy diagnostic must not compare canonical settings with themselves');

assert.match(consolidationAudit,/DEV_SPREADSHEET_ID_MISMATCH/,'Consolidation audit must reject non-DEV workbook');
assert.match(consolidationAudit,/ss\.getId\(\)!=='1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs'/,'Consolidation audit must be pinned to DEV spreadsheet ID');

const triggerInventory=consolidationAudit.slice(consolidationAudit.indexOf('function RUN_NOTIFICATION_TRIGGER_INVENTORY()'));
assert.match(triggerInventory,/DEV_SPREADSHEET_ID_MISMATCH/,'Trigger inventory must reject non-DEV workbook');
assert.match(triggerInventory,/ScriptApp\.getProjectTriggers\(\)/,'Trigger inventory must inspect installed triggers');
assert.match(triggerInventory,/CURRENT_EXECUTING_ACCOUNT_ONLY/,'Trigger inventory must disclose account visibility limit');
assert.match(triggerInventory,/lastRunVerified:false/,'Trigger presence must not be confused with runner execution');
assert.ok(!/ScriptApp\.deleteTrigger\(|ScriptApp\.newTrigger\(|\.setValue\(|MailApp\.|GmailApp\./.test(triggerInventory),'Trigger inventory must be read-only');

const fullAudit=consolidationAudit.slice(consolidationAudit.indexOf('function RUN_NOTIFICATION_CONSOLIDATION_FULL_AUDIT()'));
for(const expected of ['RUN_NOTIFICATION_CONSOLIDATION_AUDIT()','RUN_NOTIFICATION_TRIGGER_INVENTORY()',"sheetSummary('Notification Queue')","sheetSummary('Notification log')","sheetSummary('Notification_Change_Log')","sheetSummary('Notification_Templates')",'legacySheetRetirementReady:false','runtimeIndependenceVerified:false','lastRunVerified:false','statusSampleTruncated']) {
  assert.ok(fullAudit.includes(expected),'Full notification audit missing '+expected);
}
assert.ok(!/\.setValue\(|\.setValues\(|\.deleteSheet\(|\.insertSheet\(|ScriptApp\.newTrigger\(|ScriptApp\.deleteTrigger\(|MailApp\.|GmailApp\.|UrlFetchApp\.fetch\(/.test(fullAudit),'Full notification audit must be read-only');

const freshnessAudit=consolidationAudit.slice(consolidationAudit.indexOf('function RUN_NOTIFICATION_OPERATIONS_EVIDENCE(knownTriggers)'));
for(const expected of ['DEV_SPREADSHEET_ID_MISMATCH',"inspect('Notification Queue'","inspect('Notification log'","inspect('Notification_Change_Log'",'EVIDENCE_ONLY_NOT_EXECUTION_PROOF','noSheetDeletionAuthorized:true'])assert.ok(freshnessAudit.includes(expected),'Freshness evidence missing '+expected);
assert.ok(fullAudit.includes('freshness:RUN_NOTIFICATION_OPERATIONS_EVIDENCE(triggers)'),'Full audit must include freshness evidence');
assert.ok(!/\.setValue\(|\.setValues\(|\.deleteSheet\(|ScriptApp\.newTrigger\(|ScriptApp\.deleteTrigger\(|MailApp\.|GmailApp\.|UrlFetchApp\.fetch\(/.test(freshnessAudit),'Freshness evidence must be read-only');

assert.ok(fullAudit.includes('freshness:RUN_NOTIFICATION_OPERATIONS_EVIDENCE(triggers)'),'Full audit must reuse its scheduler inventory');
assert.match(freshnessAudit,/knownTriggers\|\|RUN_NOTIFICATION_TRIGGER_INVENTORY\(\)/,'Freshness audit must support standalone invocation');
const gasRoot=new URL('../../',import.meta.url);
const gasFiles=readdirSync(gasRoot).filter(name=>name.endsWith('.js'));
const legacyReferences=[];
const templateReferences=[];
for(const name of gasFiles){
  const source=read(name);
  if(source.includes('Notification_Settings'))legacyReferences.push(name);
  if(source.includes('Notification_Templates'))templateReferences.push(name);
}
assert.ok(gasFiles.length>100,'Notification reference inventory unexpectedly incomplete');
assert.ok(templateReferences.includes('NotificationConsolidationDiagnostics.js'),'Template inventory must include diagnostic owner');
console.log('Notification source inventory: GAS files='+gasFiles.length+' legacy-settings refs='+legacyReferences.length+' template refs='+templateReferences.length);
console.log('Notification template references: '+templateReferences.join(', '));
console.log('Notification legacy-settings references: '+legacyReferences.join(', '));

// Auditor email navigation must never reuse legacy direct accept/deny links.
const auditorMail=read('NotificationRenderer_ManagerToAuditorPlanning.js');
const notificationBuilder=read('NotificationBuilder.js');
assert.match(notificationBuilder,/function NB_loadCompanyContactForBriefing_/);
assert.match(notificationBuilder,/out\.contactPhone=companyContact\.contactPhone/);
assert.match(auditorMail,/Contact person: /);
assert.match(auditorMail,/Mobile \/ phone: /);
assert.match(auditorMail,/Manager comment: /);
assert.match(auditorMail,/function NB_managerToAuditorMapsForBlock_/);
assert.match(auditorMail,/var location = NB_managerToAuditorMapsForBlock_\(n,b\) \|\| locationName;/);
assert.match(auditorMail,/var mapsUrl = NB_managerToAuditorMapsForBlock_\(n,b\);/);

assert.match(auditorMail,/Company comments:/);

assert.match(auditorMail,/\?status=APPROVED/);
assert.doesNotMatch(auditorMail,/match\[1\] \+ '\/planning\?auditId='/);
assert.doesNotMatch(auditorMail,/cta\.acceptUrl\s*\|\|/);
assert.match(auditorMail,/NB_portalBaseUrl20_\('AUDITOR'\)/);

// Active self-planning Manager renderer must not produce a broken # link.
const selfPlanManagerMail=read('NotificationRenderer_AuditorToManagerApproval.js');
assert.match(selfPlanManagerMail,/planning\?auditId=/);
assert.doesNotMatch(selfPlanManagerMail,/if \(!url\) url = '#'/);
assert.doesNotMatch(selfPlanManagerMail,/cta\.approvalUrl\s*\|\|/);

// DEV/PROD portal base must resolve through canonical System_Config, not hardcoded service hosts.

assert.match(notificationBuilder,/function NB_portalBaseUrl20_\(/);
assert.match(notificationBuilder,/SYS_getConfig_\(\)/);
assert.doesNotMatch(notificationBuilder,/ams-transport-proof-510075419067/);
for (const renderer of [approvalMail,auditorMail,selfPlanManagerMail]) assert.match(renderer,/NB_portalBaseUrl20_\(/);

// Prevent redirect/phishing by payload-injected portal destinations.
assert.doesNotMatch(auditorMail,/if \(!url\) url = NB_clean_\(cta\.portalUrl/);
assert.doesNotMatch(selfPlanManagerMail,/if \(!url\) url = NB_clean_\(cta\.portalUrl/);

const sharedGrid=read('cloudrun/transport-proof/manager-portal.js');
assert.match(sharedGrid,/function focusEmailAudit20\(/);
assert.match(sharedGrid,/new URLSearchParams\(window\.location\.search\)/);
assert.match(sharedGrid,/focusEmailAudit20\(\);var enrichment=loadOpenEnrichment/);

// Email never promises inline acceptance or carries a non-functional fake button.
assert.match(auditorMail,/Open pending acceptances in Auditor Portal/);
assert.doesNotMatch(auditorMail,/\/email-action\?auditId=/);
assert.doesNotMatch(auditorMail,/html\.push\('<div[^']*Contact details<\/div>'\)/,'Customer contact block must not appear in email');
assert.doesNotMatch(auditorMail,/desc\.push\('Contact details:'\)/,'Customer contacts must not leak into calendar descriptions');
assert.match(auditorMail,/NB_managerToAuditorGoogleCalendarUrl_\(n, b\)/);
assert.match(auditorMail,/NB_managerToAuditorAppleCalendarDataUrl_\(n, b, index\)/);
assert.match(auditorMail,/BEGIN:VCALENDAR/);

assert.doesNotMatch(auditorMail,/Go to portal to accept or deny the audit\.'\) \+ '<\/div>'/);

// Primary email link must be visible before the details and remain navigation-only.

// Synthetic template test mails cannot contain a live ACCEPT action.
assert.match(testMail,/templatePreviewOnly:true/);
assert.match(notificationBuilder,/templatePreviewOnly:data\.templatePreviewOnly===true/);
assert.match(auditorMail,/n\.templatePreviewOnly === true/);
assert.match(auditorMail,/Template preview only/);

const senderDigestSsot=read('NotificationSender.js');
const overview=read('cloudrun/transport-proof/notification-overview-20.mjs');
const dashboard=read('cloudrun/transport-proof/notification-manager-20.html');
const entryBridge=read('EntryV5.js');
const notificationApi=read('cloudrun/transport-proof/server-r15.js');
assert.match(writer,/function NotificationManagement20_UpdateDigestBuffer\(/);
assert.match(writer,/CONFIG_CHANGED_RELOAD_REQUIRED/);
assert.match(writer,/BUFFER_MINUTES/);
assert.match(entryBridge,/b\.operation==='updateDigestBuffer'/);
assert.match(notificationApi,/notificationDigestBufferMutation/);
assert.match(notificationApi,/\/api\/v1\/notifications-manager-20\/digest-buffer/);
assert.match(overview,/bufferMinutes:value\(r,eBuffer\)/);
assert.match(dashboard,/Digest buffer \(minutes\)/);
assert.match(dashboard,/notifications-manager-20\/digest-buffer/);
assert.match(senderDigestSsot,/NB_getEventConfig_\(String\(values\[r\]\[2\]/);
assert.match(senderDigestSsot,/cfg\.bufferMinutes == null/);
const lifecycleDigestSource=read('NotificationRenderer_LifecycleDigest.js');
assert.match(lifecycleDigestSource,/var subject = singleCompany/);
assert.match(lifecycleDigestSource,/Audit status overview — '.?\+digestDate/);
assert.doesNotMatch(lifecycleDigestSource,/var subject = 'Audit status overview — ' \+ auditorName/);
assert.match(lifecycleDigestSource,/function NB_lifecycleDigestIsAuditorRecipient_\(/);
assert.match(lifecycleDigestSource,/AUDIT_CANCELLED_BY_MANAGER:true/);
assert.match(lifecycleDigestSource,/if \(!NB_lifecycleDigestIsAuditorRecipient_\(normalizedItems\)\)/);
assert.match(lifecycleDigestSource,/if \(!NB_lifecycleDigestIsAuditorRecipient_\(items\)\)/);
// Verify auditor recipient header selection without running GAS.
const headerFnSrc=lifecycleDigestSource.slice(
 lifecycleDigestSource.indexOf('function NB_lifecycleDigestIsAuditorRecipient_('),
 lifecycleDigestSource.indexOf('function NB_lifecycleDigestAuditor_(')
);
const headerCheck=new Function(headerFnSrc+';return NB_lifecycleDigestIsAuditorRecipient_;')();
assert.equal(headerCheck([{eventCode:'AUDIT_CANCELLED_BY_MANAGER'}]),true);
assert.equal(headerCheck([{eventCode:'AUDIT_APPROVED'},{eventCode:'AUDIT_CANCELLED_BY_MANAGER'}]),true);
assert.equal(headerCheck([{eventCode:'AUDIT_ACCEPTED'}]),false,'Manager-targeted lifecycle retains auditor attribution');
assert.equal(headerCheck([{eventCode:'AUDIT_ACCEPTED'},{eventCode:'AUDIT_CANCELLED_BY_MANAGER'}]),false,'Mixed groups do not lose audit attribution');
assert.match(senderDigestSsot,/lock\.waitLock\(25000\)/,'Notification sender holds exclusive queue lock for up to 25 seconds');
assert.doesNotMatch(senderDigestSsot,/lock\.waitLock\(25 \* 10\)/,'250ms lock is not sufficient for concurrent GAS triggers');

// Manager acceptance is a canonical Approved -> Accepted transition, not a
// second status writer. Audit trail retains MANAGER actor identity.
const statusSource=read('CoreStatusMachine.js');
const managerAdapter=read('AuditManagerActions.js');
const notificationBridge=read('StatusNotificationBridge.js');
assert.match(statusSource,/ACTION\.ACCEPT && \(r === ROLE\.AUDITOR \|\| r === ROLE\.MANAGER\) && s === STATUS\.APPROVED/);
assert.match(managerAdapter,/accept: 'ACCEPT'/);
assert.match(notificationBridge,/ACTION\.ACCEPT && \(actor === ROLE\.AUDITOR \|\| actor === ROLE\.MANAGER\)/);
assert.match(statusSource,/actorEmail: payload && \(payload\.actorEmail/);
assert.match(notificationBridge,/if \(eventCode === 'AUDIT_ACCEPTED' \|\| \(eventCode === 'AUDIT_APPROVED' && afterStatus === STATUS\.ACCEPTED\)\)/);
const acceptedReconciler=read('NotificationAcceptedReconciler.js');
assert.match(acceptedReconciler,/actorRole: String\(payload\.actorRole \|\| ''\)/,'Durable ACCEPT outbox captures actual role');
assert.match(acceptedReconciler,/StatusNotificationBridge_Dispatch_\('ACCEPT', payload\.actorRole/,'Reconciler never impersonates the Auditor');
assert.match(managerAdapter,/ACCEPT_MANAGER_IDENTITY_REQUIRED/,'Manager on-behalf acceptance cannot be anonymous');
assert.match(managerAdapter,/payload\.acceptedOnBehalf = true/);

// ECAS change/cancel events remain disabled until the external-comment UI,
// previous-communication proof, and final-state reducer are integrated.
const catalog=read('NotificationConfigCanonicalizer.js');
for(const code of ['ECAS_AUDIT_CHANGED_DIGEST','ECAS_AUDIT_CANCELLED_DIGEST']){
 const pos=catalog.indexOf("EVENT_KEY: '"+code+"'");
 assert.ok(pos>=0,'Missing staged ECAS event '+code);
 assert.match(catalog.slice(pos,pos+180),/ACTIVE: 'NO'/,'New ECAS event must remain off until integration');
}
const builder=read('NotificationBuilder.js');
assert.match(builder,/ecasComment:NB_clean_\(data\.ecasComment\)/);
assert.match(builder,/previousBlocks:NB_normalizeBlocks_\(data\.previousBlocks/);
// Execute the canonical transition owner in isolation, including replay denial.
const nextBegin=statusSource.indexOf('function Status_getNextStatus_(');
const nextEnd=statusSource.indexOf('function Status_canTransition_(',nextBegin);
assert.ok(nextBegin>=0&&nextEnd>nextBegin);
const nextStatus=new Function('STATUS','ACTION','ROLE','Status_normalizeStatus_','Status_normalizeAction_','Status_normalizeRole_',
 statusSource.slice(nextBegin,nextEnd)+';return Status_getNextStatus_;')(
 {PENDING_APPROVAL:'PENDING_APPROVAL',APPROVED:'APPROVED',ACCEPTED:'ACCEPTED',COMPLETED:'COMPLETED',PENDING_PLANNING:'PENDING_PLANNING',REJECTED:'REJECTED'},
 {APPROVE:'APPROVE',ACCEPT:'ACCEPT',COMPLETE:'COMPLETE',DENY:'DENY',CANCEL:'CANCEL',REJECT:'REJECT',PLAN:'PLAN'},
 {AUDITOR:'AUDITOR',MANAGER:'MANAGER'},
 x=>x,x=>x,x=>x);
assert.equal(nextStatus('APPROVED','ACCEPT','MANAGER'),'ACCEPTED');
assert.equal(nextStatus('APPROVED','ACCEPT','AUDITOR'),'ACCEPTED');
assert.equal(nextStatus('ACCEPTED','ACCEPT','MANAGER'),'','Never accept twice');
assert.equal(nextStatus('PENDING_APPROVAL','ACCEPT','MANAGER'),'','Never bypass approval');
// External details must survive normalize -> queue -> digest; previous implementation
// dropped these fields after normalization and silently lost ECAS-facing reason.
for (const prop of ['ecasComment','previousPlanningJson','previousBlocks','previousPlannedDates','previousPlannedHours']) {
 assert.ok(builder.includes(prop+': normalized.'+prop),'Queue payload missing '+prop);
}

// Auditor UID is canonical identity; email is transport-only and never a display fallback.
const lifecycleRenderer=read('NotificationRenderer_LifecycleDigest.js');
assert.match(builder,/auditorUid:NB_clean_\(data\.auditorUid/);
assert.match(builder,/auditorUid: normalized\.auditorUid/);
const nameBegin=lifecycleRenderer.indexOf('function NB_lifecycleDigestAuditor_(');
const nameEnd=lifecycleRenderer.indexOf('function NB_lifecycleHasReason_(',nameBegin);
assert.ok(nameBegin>=0&&nameEnd>nameBegin);
const nameFn=new Function('NB_clean_',lifecycleRenderer.slice(nameBegin,nameEnd)+';return NB_lifecycleDigestAuditor_;')(x=>String(x??'').trim());
assert.equal(nameFn('paco@example.org',[{auditorName:'Paco Pelota',auditorEmail:'david@example.org'}]),'Paco Pelota');
assert.equal(nameFn('paco@example.org',[{auditorEmail:'david@example.org'}]),'Auditor','Emails must never become identity labels');
assert.equal(nameFn('paco@example.org',[{auditorName:'david@example.org'}]),'Auditor','Malformed email-like name is not a display name');
assert.match(lifecycleRenderer,/Audit status update — '.?\+singleCompany/);

// Historical DENIED event codes may exist in archives but never appear as Denied
// in current outgoing lifecycle communication.
assert.doesNotMatch(notificationBridge,/ACTION\.DENY && actor === ROLE\.MANAGER/);
assert.doesNotMatch(lifecycleRenderer,/return 'Deny by (manager|auditor)'/);
assert.match(lifecycleRenderer,/if \(code === 'AUDIT_DENIED_BY_MANAGER'\) return 'Historical manager decision \(retired\)'/);
assert.match(lifecycleRenderer,/if \(code === 'AUDIT_DENIED_BY_AUDITOR'\) return 'Historical auditor decision \(retired\)'/);
assert.match(statusSource,/if \(a === ACTION\.DENY\) return '';/);
assert.doesNotMatch(managerAdapter,/deny: 'DENY'/);
const managerPortal=read('ManagerV5UI.html');
assert.doesNotMatch(managerPortal,/mkBtn\("Deny",\s*"btn-deny"/,'Manager Portal must not offer Deny');
assert.doesNotMatch(managerAdapter,/deny:1/,'Manager action alias must not expose retired Deny');
const auditorPortal=read('AuditorPortalV5.html');
assert.doesNotMatch(auditorPortal,/out\.push\(auditorActionButtonHtml_\('deny'/);
assert.doesNotMatch(auditorBackend,/action === "deny" \|\| action === "cancel"/);
assert.equal(nextStatus('APPROVED','CANCEL','AUDITOR'),'','Auditor must not cancel approved');
assert.equal(nextStatus('ACCEPTED','CANCEL','AUDITOR'),'','Auditor must not cancel accepted');
assert.equal(nextStatus('PENDING_APPROVAL','CANCEL','AUDITOR'),'PENDING_PLANNING');

const freezeDiagnostics=read('NotificationConsolidationDiagnostics.js');
const freezeBegin=freezeDiagnostics.indexOf('function RUN_NOTIFICATION_CUTOVER_FREEZE_PRECHECK(evidence)');
const freezeEnd=freezeDiagnostics.indexOf('/**',freezeBegin+1);
assert.ok(freezeBegin>=0&&freezeEnd>freezeBegin);
const freezeSource=freezeDiagnostics.slice(freezeBegin,freezeEnd);
function freezeVm({owner='FIRESTORE',scriptId='1AcQe5wV9uGwABV-Tv1ZXVaSEgXGHuI_au-WFzN3fh4M0L8ezHnfH93xb',triggers=[],sheetProtected=true,evidence={}}={}){
 const names=['Notification Queue','Notification_Config','Notification_Rules','Notification_Templates','Notification_Change_Log'];
 const sheets=new Map(names.map(name=>[name,{
  getProtections:()=>sheetProtected?[{}]:[]
 }]));
 const ss={getId:()=> '1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs',getSheetByName:name=>sheets.get(name)||null};
 const props={getProperty:key=>key==='AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20'?owner:key==='AUDIT_RUNTIME_ENV'?'DEV':null};
 const ctx=vm.createContext({
  SYS_getEnv_:()=> 'DEV',
  PropertiesService:{getScriptProperties:()=>props},
  ScriptApp:{getScriptId:()=>scriptId,getProjectTriggers:()=>triggers.map(handler=>({getHandlerFunction:()=>handler})) ,ProtectionType:{SHEET:'SHEET',RANGE:'RANGE'}},
  SpreadsheetApp:{getActiveSpreadsheet:()=>ss,ProtectionType:{SHEET:'SHEET',RANGE:'RANGE'}},
  Logger:{log:()=>{}}
 });
 vm.runInContext(freezeSource,ctx);
 return ctx.RUN_NOTIFICATION_CUTOVER_FREEZE_PRECHECK(evidence);
}
const completeEvidence={hiddenTriggerVisibilityVerified:true,directEditorIdentityEnumeration:true,fullMutatingSheetProtectionVerified:true};
assert.equal(freezeVm({evidence:completeEvidence}).freezeReady,true,'All explicit freeze evidence should permit ready');
assert.equal(freezeVm().freezeReady,false,'Missing hidden-trigger and direct-editor evidence must fail closed');
assert.equal(freezeVm({evidence:{hiddenTriggerVisibilityVerified:true,directEditorIdentityEnumeration:false,fullMutatingSheetProtectionVerified:true}}).freezeReady,false,'Missing direct-editor evidence must fail closed');
assert.equal(freezeVm({evidence:{hiddenTriggerVisibilityVerified:false,directEditorIdentityEnumeration:true,fullMutatingSheetProtectionVerified:true}}).freezeReady,false,'Missing hidden-trigger evidence must fail closed');
assert.equal(freezeVm({owner:'SHEETS'}).freezeReady,false,'SHEETS owner must leave cutover freeze open');
assert.equal(freezeVm({scriptId:'wrong-script'}).freezeReady,false,'Wrong GAS script identity must leave freeze open');
assert.equal(freezeVm({triggers:['NotificationSender_RunDigest10M']}).freezeReady,false,'Visible legacy digest trigger must leave freeze open');
assert.equal(freezeVm({sheetProtected:false}).freezeReady,false,'Unprotected direct Sheets mutation surface must leave freeze open');

console.log('notifications-gas-contract-20: PASS');
