import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const root = new URL('../', import.meta.url);
const source = name => readFileSync(new URL(name, root), 'utf8');
const devScript = '1AcQe5wV9uGwABV-Tv1ZXVaSEgXGHuI_au-WFzN3fh4M0L8ezHnfH93xb';
const cases = [
  ['NotificationSender.js', 'NotificationSender_RunDigest10M'],
  ['NotificationSender.js', 'NotificationSender_RunDigest'],
  ['NotificationSender.js', 'ns_suppressDisabledQueueRows_'],
  ['NotificationSender.js', 'ns_reservePending_'],
  ['NotificationSender.js', 'ns_sendDueReserved_'],
  ['NotificationSender.js', 'ns_resetStaleReserved_'],
  ['NotificationAcceptedReconciler.js', 'AcceptedNotificationReconciler_Trigger1M'],
  ['NotificationAcceptedReconciler.js', 'AcceptedNotificationReconciler_Trigger10M'],
  ['NotificationAcceptedReconciler.js', 'AcceptedNotificationReconciler_Run_'],
  ['AcceptedNotificationReliabilityFallback.js', 'AcceptedNotificationReliability_Trigger1M'],
  ['AcceptedNotificationReliabilityFallback.js', 'AcceptedNotificationReliability_FallbackRun_'],
  ['NotificationRenderer_WeeklyDigest.js', 'runManagerWeeklyAlert'],
  ['NotificationRenderer_WeeklyDigest.js', 'runAuditorWeeklyAlert'],
  ['NotificationRenderer_WeeklyDigest.js', 'nrm2_queueWeeklyMail_'],
  ['NotificationRenderer_WeeklyDigest.js', 'nrm2_sendEmailRespectingSystemConfig_'],
  ['NotificationRenderer_WeeklyDigest.js', 'nra2_sendEmailRespectingSystemConfig_'],
  ['NotificationRenderer_WeeklyDigest.js', 'RUN_PREVIEW_WEEKLY_MANAGER_DEV_20261021'],
  ['NotificationRenderer_WeeklyDigest.js', 'RUN_PREVIEW_WEEKLY_AUDITORS_DEV_20261021'],
  ['NotificationTestMail20.js', 'NotificationTestMail20_Send'],
  ['NotificationWeeklyAuditorSwap20.js', 'runAuditorWeeklyAlertSwap20'],
  ['NotificationBuilder.js', 'NB_queueNotification_'],
  ['zz_AMS01_NotificationBuildPerfOverride.js', 'NB_queueNotification_'],
  ['NotificationBuilder.js', 'NB_mergeLegacyQueueIntoPrimary_'],
  ['NotificationBuilder.js', 'managerV5_appendAuditTrailToNotificationQueue_'],
  ['AuditManagerToolsShared.js', 'm5t_enqueueScopeReplanNotification_'],
  ['AuditorV5Backend.js', 'auditorV5_queueNotification_'],
  ['ModelCCombinedVisitTrail20.js', 'ModelCCombinedVisitTrail20_emit'],
  ['Testdata.js', '_td_seedNotificationQueue_'],
  ['StatusNotificationBridge.js', 'StatusNotificationBridge_Dispatch_'],
  ['StatusNotificationBridge.js', 'StatusNotificationBridge_QueueWithLock_'],
  ['StatusNotificationBridge.js', 'StatusNotificationBridge_QueueAcceptedExternalDigest_'],
  ['StatusNotificationBridge_PerformanceRoute.js', 'StatusNotificationBridge_QueueWithLock_'],
  ['StatusNotificationBridge_PerformanceRoute.js', 'StatusNotificationBridge_QueueAcceptedExternalDigest_'],
  ['zz_AMS01_StatusNotificationPerfOverride.js', 'StatusNotificationBridge_QueueWithLock_'],
  ['zz_AMS01_StatusNotificationPerfOverride.js', 'StatusNotificationBridge_QueueAcceptedExternalDigest_'],
  ['NotificationManagement20.js', 'NotificationManagement20_UpdateEvent'],
  ['NotificationManagement20.js', 'NotificationManagement20_UpdateDigestBuffer'],
  ['NotificationManagement20.js', 'NotificationManagement20_UpdateDevMode'],
  ['NotificationManagement20.js', 'NotificationManagement20_UpdateRule'],
  ['NotificationConfigCanonicalizer.js', 'RUN_NC_CANON_APPLY'],
  ['NotificationEcasConfigMigration.js', 'RUN_PREPARE_ECAS20_REJECTED_CONFIG_DEV_'],
  ['NotificationQueueDoctor.js', 'RUN_NOTIFICATION_QUEUE_DOCTOR_RESET_RESERVED_DEV'],
  ['NotificationQueueDoctor.js', 'RUN_NOTIFICATION_QUEUE_DOCTOR_FORCE_RESERVED_DUE_DEV'],
  ['NotificationSmokeTools.js', 'nf_forceSmokeRowsDue_'],
  ['NotificationSmokeTools.js', 'nf_queueAndSendSmoke_'],
  ['CB_Extension_Notifications_20.js', 'CB_Extension_Outbox_ReconcileLocked_'],
  ['CB_Extension_Notifications_20.js', 'CB_Extension_Outbox_RecordDelivery_'],
  ['CB_Extension_Notifications_20.js', 'CBN20_set_'],
  ['CB_Extension_Notifications_20.js', 'CBN20_suppressQueue_'],
  ['Swap20CombinedEcasDispatch.js', 'Swap20_tryQueueCombinedEcasLocked_'],
  ['Swap20EcasQueueDispatch.js', 'Swap20_tryQueueCombinedEcasLegacyLocked_'],
  ['Swap20EcasNotificationReconciler.js', 'Swap20_reconcileEcasIntentsLocked_'],
  ['Swap20NotificationIntent.js', 'Swap20_recordNotificationIntentLocked_'],
  ['Swap20NotificationIntent.js', 'Swap20_stageNotificationAfterCommitLocked_'],
  ['NotificationEcasLifecycleCommitted.js', 'ECAS20_QueueCommittedLifecycle_'],
  ['NotificationEcasLifecycleReconciler.js', 'RUN_ECAS20_RECONCILE_DEV_'],
  ['NotificationEcasChangeCancelGate.js', 'ECAS20_SubmitVerifiedChangeCancel_'],
  ['NotificationEcasResendDeliveryReconciler20.js', 'RUN_RECONCILE_ECAS20_RESEND_DELIVERY_DEV_20261022'],
  ['NotificationEcasReceiptWriter20.js', 'RUN_SETUP_ECAS20_RECEIPTS_DEV_20261022'],
  ['ECAS20ReceiptLedger.js', 'RUN_SETUP_ECAS20_RECEIPT_LEDGER_DEV_20261021']
];

function context(owner, {script = devScript, env = 'DEV'} = {}) {
  const calls = {sheet: 0, mail: 0, fetch: 0};
  const forbidden = kind => () => { calls[kind]++; throw Error('unexpected ' + kind); };
  const props = {getProperty: key => key === 'AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20' ? owner :
    key === 'AUDIT_RUNTIME_ENV' ? env : null};
  const ctx = {
    PropertiesService: {getScriptProperties: () => props},
    ScriptApp: {getScriptId: () => script},
    SpreadsheetApp: {getActiveSpreadsheet: forbidden('sheet'), getActive: forbidden('sheet'), openById: forbidden('sheet')},
    MailApp: {sendEmail: forbidden('mail')}, UrlFetchApp: {fetch: forbidden('fetch')},
    Logger: {log() {}}
  };
  vm.createContext(ctx);
  vm.runInContext(source('NotificationBuilder.js'), ctx);
  return {ctx, calls};
}

for (const owner of ['FIRESTORE', 'UNKNOWN', ' ', 'firestore']) {
  for (const [file, name] of cases) {
    const {ctx, calls} = context(owner);
    if (file !== 'NotificationBuilder.js') vm.runInContext(source(file), ctx);
    assert.throws(() => ctx[name](), /NOTIFICATION_(?:GAS_WRITER_FENCED|AUTHORITY_INVALID)/, `${owner}: ${name}`);
    assert.deepEqual(calls, {sheet: 0, mail: 0, fetch: 0}, `${owner}: ${name}`);
  }
  const {ctx, calls} = context(owner);
  assert.throws(() => ctx.NB_getQueueSheet_(null, true), /NOTIFICATION_(?:GAS_WRITER_FENCED|AUTHORITY_INVALID)/);
  assert.deepEqual(calls, {sheet: 0, mail: 0, fetch: 0});
}
for (const [file, name] of [
  ['AuditLifecycleService.js', 'Lifecycle_emitAuditTrail_'],
  ['CompletionService.js', 'completionService_appendHoursAuditTrail_']
]) {
  for (const owner of ['FIRESTORE', 'UNKNOWN']) {
    const {ctx, calls} = context(owner);
    vm.runInContext(source(file), ctx);
    const result = ctx[name]();
    assert.equal(result.success, false);
    assert.match(result.message, /NOTIFICATION_(?:GAS_WRITER_FENCED|AUTHORITY_INVALID)/);
    assert.deepEqual(calls, {sheet: 0, mail: 0, fetch: 0});
  }
}
for (const options of [{script: 'wrong-script'}, {env: 'PROD'}, {env: ''}]) {
  const {ctx, calls} = context('FIRESTORE', options);
  assert.throws(() => ctx.NB_queueNotification_(), /NOTIFICATION_AUTHORITY_(?:SCRIPT|ENV)_MISMATCH/);
  assert.deepEqual(calls, {sheet: 0, mail: 0, fetch: 0});
}
{
  const {ctx, calls} = context(null);
  ctx.PropertiesService.getScriptProperties = () => { throw Error('PROPERTIES_UNAVAILABLE'); };
  assert.throws(() => ctx.NB_queueNotification_(), /PROPERTIES_UNAVAILABLE/);
  assert.deepEqual(calls, {sheet: 0, mail: 0, fetch: 0});
}
for (const owner of [null, '', 'SHEETS']) {
  for (const options of [{}, {script: 'prod-script', env: 'PROD'}]) {
    const {ctx} = context(owner, options);
    assert.doesNotThrow(() => ctx.Notification20_assertLegacyWriteAuthority_());
    vm.runInContext(source('NotificationRenderer_WeeklyDigest.js'), ctx);
    ctx.SpreadsheetApp.getActiveSpreadsheet = () => ({getSheetByName: () => null});
    assert.equal(ctx.runManagerWeeklyAlert().error, 'Audit planning not found');
  }
  const {ctx} = context(owner);
  vm.runInContext(source('NotificationRenderer_WeeklyDigest.js'), ctx);
  const rows = [];
  const queue = {appendRow: row => rows.push(row), getLastRow: () => rows.length + 1};
  ctx.LockService = {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})};
  ctx.NB_recentQueueDuplicate_ = () => ({found: false});
  ctx.nrm2_payloadHash_ = () => 'synthetic-hash';
  const result = ctx.nrm2_queueWeeklyMail_({getSheetByName: () => queue},
    {recipient: 'test@example.invalid', eventKey: 'WEEKLY_MANAGER_DIGEST'});
  assert.equal(result.status, 'PENDING');
  assert.equal(rows.length, 1);
  assert.equal(rows[0][1], 'PENDING');
}
for (const owner of [null, 'SHEETS', 'FIRESTORE']) {
  const {ctx, calls} = context(owner);
  vm.runInContext(source('NotificationMailGateway.js'), ctx);
  ctx.NMG_getProvider_ = () => 'RESEND';
  ctx.NMG_getSenderIdentity_ = () => ({fromEmail: 'sender@example.invalid', fromName: 'Test'});
  ctx.NMG_getResendApiKey_ = () => 'synthetic-key';
  ctx.UrlFetchApp.fetch = () => {
    calls.fetch++;
    return {getResponseCode: () => 200, getContentText: () => '{"id":"11111111-2222-4333-8444-555555555555"}'};
  };
  const auth = source('AuthService.js');
  const start = auth.indexOf('  function sendLoginCodeMail_(');
  const end = auth.indexOf('  function normalizeMailGatewayResult_(', start);
  assert.ok(start >= 0 && end > start);
  ctx.CFG = {OTP_TTL_SECONDS: 600};
  ctx.htmlEscape_ = value => String(value);
  vm.runInContext(auth.slice(start, end), ctx);
  assert.equal(ctx.sendLoginCodeMail_('test@example.invalid', '123456').ok, true);
  assert.equal(calls.fetch, 1);
}
console.log(`Notification GAS owner fence: ${cases.length} boundaries, aliases, legacy and auth transport verified`);
