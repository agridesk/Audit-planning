AMS NOTIFICATIONS 2.0 — TECHNICAL README / HANDOVER
Version: 2026-10-18
Scope: GitHub agridesk/Audit-planning, branch dev. Current implementation, not a statement of PROD migration completion.
Status: DEV settings migrated; physical tab retirement NOT approved.

1. PURPOSE
A new maintainer should be able to identify every notification configuration owner, operational data source, and migration constraint without reverse-engineering the spreadsheet.
Single Source of Truth (SSOT): one authoritative configuration owner per setting, never two independently editable copies.

2. CANONICAL SPREADSHEET STRUCTURE (TARGET)
System_Config
  Environment-specific system and transport settings (DEV/PROD columns). DEV is authoritative for sender identity, delivery safeguards, runner flags, mail provider, queue retention, and test routing.
Notification_Config
  Per-event activation, email/log-only policy, recipient routing, digest grouping, buffering and renderer family.
Notification_Rules
  Business rules, thresholds, weekday/hour schedules, allowed comment policies and operational queue-sheet naming. Do not duplicate these values in System_Config.
Notification Queue
  Pending/processing/delivery queue; operational records, NOT configuration.
Notification log
  Historical delivery/audit log; append/history semantics, NOT configuration.
Notification_Change_Log
  Traceable manager configuration changes, NOT a second source of rule values.

TRANSITION-ONLY SHEETS
Notification_Settings
  Historical sender/runner/test settings. DEV canonical readers resolve System_Config first and do not fall back to this tab. PROD compatibility readers still exist. DO NOT DELETE OR EDIT as a way of changing DEV configuration. Contains LAST_RUN_* snapshots from 2026-04-15; these are not proof of current runner health.
Notification_Templates
  Three generic template rows observed in DEV as of 2026-10-18. Runtime dependency has not been proven absent. No full template editor planned; do not delete until renderer/dispatch reference inventory and preview tests establish safe retirement.

3. VERIFIED DEV MIGRATION (2026-10-18)
RUN_NOTIFICATION_CONSOLIDATION_AUDIT output on DEV GAS deployment @352:
  ok=true; migrationVerified=true
  10/10 migrated settings match exactly; zero duplicates in Notification_Settings, System_Config and Notification_Rules.
  Legacy retirementReady=false.
  Explicit blockers:
    PROD_LEGACY_READ_COMPATIBILITY
    LEGACY_RUNTIME_STATE_OWNER_UNVERIFIED
    TEMPLATE_RUNTIME_REFERENCES_UNVERIFIED
Settings verified:
  DEFAULT_FROM_EMAIL, DEFAULT_FROM_NAME, DEFAULT_REPLY_TO,
  DEFAULT_BUFFER_MINUTES, RUNNER_ENABLED, RUNNER_FREQUENCY_MINUTES,
  QUEUE_RETENTION_DAYS, MAIL_PROVIDER, TEST_MODE, TEST_RECIPIENT.
  DEV_NOTIFICATION_MODE and DEV_TEST_EMAIL belong to System_Config and control DEV routing.
  A matching snapshot is evidence of value migration, NOT proof that all code paths are migrated.

4. PRIMARY MODULE MAP
NotificationConfig.js
  Reads Notification_Config and Notification_Rules; NotificationConfig_GetSetting / GetAllSettings and direct nc_loadSettingsMap_ calls resolve DEV System_Config, PROD legacy settings compatibility. Cache is not authoritative.
SystemConfig.js
  System configuration and environment access.
NotificationSender.js
  Queue sending and DEV notification routing; verify guards before changing delivery policy.
NotificationMailGateway.js
  Resend/mail transport, sender identity and legacy retirement diagnostics.
NotificationBuilder.js
  Notification construction and queue generation.
NotificationManagement20.js
  Manager-facing DEV configuration writes and Notification_Change_Log.
NotificationRenderer_*.js
  Event/digest rendering; presentation logic is code-owned unless explicitly configured.
StatusNotificationBridge.js
  Lifecycle-to-notification event mapping; auditor Denied legacy action maps to Cancelled.
NotificationConsolidationDiagnostics.js
  DEV-only read-only audit. Function: RUN_NOTIFICATION_CONSOLIDATION_AUDIT.
cloudrun/transport-proof/server-r15.js
  Manager portal API; DEV overview now reads System_Config instead of Notification_Settings, including sender identity and overlap diagnostics. Notification_Settings is not fetched by the overview. Verify other consumers separately.
cloudrun/transport-proof/notification-overview-20.mjs
  Read-only overview aggregation; setting counts are inventory, not authoritative configuration.
  The source change reads up to 49,999 queue rows using summary columns and only the latest 20 FAILED error cells, returning categories rather than raw errors. At 50,000 rows it fails closed. This does not repair queue entries or eliminate GAS writes.
cloudrun/transport-proof/notifications-gas-contract-20-test.mjs
  Regression/contract checks.

5. EVENT AND LEGACY COMPATIBILITY
AUDIT_DENIED_BY_AUDITOR and COMMENT_ALLOWED_AUDIT_DENIED_BY_AUDITOR remain present/active in legacy configuration for historical compatibility. Current auditor Denied UI action is replaced by Cancelled; new canonical paths must not emit the old event. Do not delete historical records or silently reinterpret them.
COMPLETED_ON_BEHALF log-only semantics must be checked in the active event policy; never infer behavior solely from a SEND_EMAIL cell.

6. CHANGE MANAGEMENT / CONFIGURATION OWNERSHIP
To change DEV technical mail/test/runner settings: System_Config DEV column.
To change an event's delivery/routing policy: Notification_Config via authorized manager workflow.
To change business thresholds/schedules/comment policies: Notification_Rules via authorized manager workflow.
Never edit old Notification_Settings expecting a DEV effect.
Never expose RESEND_API_KEY, tokens, script properties or recipient private data in overview/diagnostic responses.
Preserve Notification_Change_Log records; do not repurpose log tabs for editable configuration.
PROD must not be altered as a side effect of DEV cleanup.
Cache invalidation must be verified after changing live configuration.

7. RETIREMENT PLAN — ORDERED, NO DESTRUCTIVE SHORTCUTS
A. DEV manager overview migrated to System_Config in dev commit d2be21c. Enumerate all remaining read/write references to Notification_Settings, including GAS, Cloud Run, triggers, and external consumers; preserve PROD compatibility until independently migrated and verified.
B. Determine real owner of runner status from current queue, sender execution logs, and scheduler; LAST_RUN_* fields in Notification_Settings are stale snapshots, not reliable health monitoring. Implement an operational-status view before removing them.
C. Enumerate every use of Notification_Templates across GAS/Cloud Run/renderers; compare actual rendered messages. If unused, archive its schema and content outside the active workbook before physical removal.
D. Keep historical Denied event and comment rule until event-history migration and rollback constraints are verified. Exclude legacy Denied from new editable UI.
E. Run npm test (cloudrun/transport-proof), GAS diagnostics, and DEV end-to-end queue/send tests with safe DEV routing. Validate notification overview, manager edits, digest schedules, and no unintended outbound email.
F. Complete PROD-specific migration and verify its runtime and settings separately. Only then schedule physical removal of Notification_Settings from each environment.
G. Remove a sheet only after independent backup, reference inventory, sign-off and rollback path. Never delete a sheet solely because the current diagnostic reports 10 matching values.

8. SAFE RELEASE PRACTICE
GitHub dev is source control; local clasp push/deploy is a separate step. Cloud Run deployment only if its runtime changed.
2026-12-01 Notifications overview candidate: the exact immutable 00439 source
archive plus overview patch 516cf912 was deployed without traffic as
ams-fase12-dev-00447-rem, tag notification-overview-20261201. Source comparison
confirmed 695 original files unchanged, seven modified and one new reader test.
The live/template environment and non-image service specification matched;
startup recovery was disabled. The later codec source commit d99a5121 was not
deployed and is not in 00447. An independent automatic no-traffic build
46641973083 passed; it is not the source of this candidate.
Existing Google/IAP browser access and normal DEV Login as Manager worked on the
tag, which is fenced to overview and health reads and DEV login. The browser
overview displayed 5,005 queue rows, 4,062 FAILED, 23
configured and 20 enabled notifications. The overview API returned HTTP 200,
success=true and readOnly=true: 560 SENT_DEV_REDIRECT, 379 AUDIT_TRAIL, 2 SENT,
2 SENT_SIMULATED and 4,062 FAILED. Its 20 recent failures exposed errorCategory
only, not raw errors. Runtime readiness returned 200, confirmed 00447 and
byte-identical R4 and portal hashes; atomic write health returned 200 with DEV,
readonly=true, safeToPlan=true and locked=false.
GET /api/v1/manager/open, GET /api/v1/notifications-manager-20/send-test and
POST /_readonly-candidate-probe returned 421. The POST probe is a nonexistent
route: no actual business write or send retry was tested or performed. All
516 DEV CI checks passed except existing non-deploying PROD readiness blockers
in unchanged R12/R4/R6; candidate source produced the same three codes.
At candidate verification, regular DEV remained 100% on 00439-kal, whose
overview returned 503. Following a separate promotion decision, gcloud moved
regular DEV traffic from 00439-kal to 00447-rem at 100%. The old 00439 and
candidate 00447 runtime, data and mail specifications matched, with startup
recovery disabled; promotion changed only traffic, not those settings.
The canonical https://ams-fase12-dev-zwtcar7xpa-ew.a.run.app/notifications-manager-20
worked in a real browser. Its API returned 200, success=true, readOnly=true,
5,005 rows and the same counts: 4,062 FAILED, 560 SENT_DEV_REDIRECT, 379
AUDIT_TRAIL, 2 SENT and 2 SENT_SIMULATED. deliveryMode=TEST_TO_SELF and
configurationVerified=true; no raw error field was returned.
Canonical runtime readiness returned 200, identified 00447 and confirmed the
old baseline R4 and portal hashes. Atomic write health returned 200 with DEV,
readonly=true, safeToPlan=true and locked=false; normal GET
/api/v1/manager/open returned 200, success=true and 95 rows.
Codec commit d99a5121 remains neither deployed nor activated. No historical
queue repair, resend, Firestore notification cutover or further authorization
is implied by this evidence.
GAS DEV deployment ID: AKfycbxB6Vs7dTbriWYToqSr6kovvkkkYIs4zj2m69UPevINSDfmu0DO4qUKpjoKpAlvMbqI4g
2026-12-01: this deployment was updated from version 431 to 432 after exact DEV
script/container verification and source backup. Seven notification files now
include delivery uncertainty/receipt holds, hold-aware dedupe and shared ECAS
extension field validation before queue admission. All other source files and
the manifest were preserved; only the two dedupe conditions were patched into
the live NotificationBuilder, preserving its difference from the repository's
separate issue111 queue-lock change. HEAD and version 432 were read back and
verified against the release hash. Historical FAILED rows were not reset or
resent. Source deployment is not live delivery proof or a Firestore cutover.
2026-12-01 follow-up: version 433 preserves Reserved source snapshots on FAILED
as well as on delivery holds. This prevents a rendering/rejection failure from
erasing the event binding used by reconciliation. Only NotificationSender
changed from 432; HEAD, the active version and all other deployments were
verified. This does not reconstruct the 4,062 historical missing snapshots.
2026-12-01 follow-up: version 434 scans Notification Queue history in bounded
1,000-row pages (50,000 physical rows maximum), applying the existing 5,000-row
source budget only to CB notification rows. Filtered rows retain their physical
sheet coordinates. Blocked CB reconciliation now returns ok=false, records
Last_Error even for QUEUED outbox events, and prevents a success-shaped sender
result. Only CB_Extension_Notifications_20 and NotificationSender changed from
433; HEAD, the active version and all 16 other deployments were verified.
No historical queue status, attempt count or missing snapshot was repaired.
Authenticated editor execution is available: the read-only consolidation and
sender environment probes completed successfully. Delivery resolves to
TEST_TO_SELF with recipient override; neither probe sends mail. Scripts.run
API access remains a separate 403 limitation, not an expired publisher login.
2026-12-01 follow-up: version 435 blocks new CB queue appends when an existing
audit/type/hash candidate has a missing or conflicting event snapshot. The hash
is checked against the historical row's recipient, even if the current recipient
changed. This is a hold for review, not recovered source or retry authorization.
Original queue errors, statuses, attempts and payload cells remain untouched.
Only CB_Extension_Notifications_20 changed from 434; HEAD, the active version
and all other deployments were verified by read-only readback.
A controlled execution of the existing sender completed with CB queued=0 and
blocked=1. Read-only run 46638170281 confirmed unchanged queue/status/attempt
counts: 5,005 rows, 4,062 FAILED, all failed attempts=1, no new delivery count.
The SWAP outbox remained disabled. This proves a live no-retry path, not a
successful new notification delivery or Firestore notification cutover.
Read-only recovery run 46632711574 links the 4,057-row CB candidate group to one
immutable event, but its Company_UID is absent from the Firestore Companies
reference. Extension documents exist but differ from the event state and have
no writer-fence marker; they are not current-authority proof. No retry or
master-data fabrication is justified by these observations.
The optional canonical recovery inventory also double-reads the exact planning
audit document and compares its snapshot Company_UID with the immutable event.
It reports only identity/presence flags; a reused audit ID never authorizes
substitution of a replacement company or reconstruction of a historical payload.
Cloud Run DEV: ams-transport-proof; project audit-management-system-dev; region europe-west1.
DEV spreadsheet ID: 1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs
PROD spreadsheet ID: 1J4ykUsgDQc1gNeZJjyOJmQ-rsYnf8ujdwg9uTACmCNw
Never run DEV cleanup against PROD. Environment detection must fail closed.
Do not interpret a successful GAS deployment as a successful Cloud Run release or vice versa.

9. OPERATOR CHECKLIST
- Confirm active environment and target spreadsheet.
- Inspect System_Config DEV_NOTIFICATION_MODE / DEV_TEST_EMAIL / SEND_NOTIFICATIONS.
- Check Notification_Config for event enablement and log-only rules.
- Check Notification_Rules for schedules and thresholds.
- Inspect Notification Queue and Notification log for actual delivery state.
- Inspect Notification_Change_Log for manager edits.
- Run RUN_NOTIFICATION_CONSOLIDATION_AUDIT in NotificationConsolidationDiagnostics.js to check DEV migration and retirement blockers; it never mutates data.
- Treat any 'legacySheetRetirementReady=false' as a prohibition on deleting the sheet.

10. DOCUMENT GOVERNANCE
This README describes verified DEV status as of 2026-10-18. It is not an instruction to deploy or delete. Update it alongside any changes to configuration ownership, schema, API consumers, environment isolation, and tab retirement. Older AMS roadmaps V2.7 and earlier are not authoritative.

11. FOLLOW-UP CONSOLIDATION (2026-10-18)
Direct nc_loadSettingsMap_ now guards DEV and returns canonical System_Config settings before legacy cache or sheet access. Contract regression test added. GAS DEV deployment required for this change; PROD legacy behavior remains.

12. LEGACY DIAGNOSTIC SAFETY (2026-10-18)
RUN_NOTIFICATION_SETTINGS_RETIREMENT_DIAGNOSTICS in NotificationMailGateway.js is now a backward-compatible alias to RUN_NOTIFICATION_CONSOLIDATION_AUDIT, DEV-only. It always returns retirementReady=false and exposes the canonical blockers. Previously it could compare the DEV System_Config map with itself through nc_loadSettingsMap_ and incorrectly claim retirement readiness. Never treat settings parity as tab deletion authorization. Requires GAS DEV deployment.

13. ENVIRONMENT ISOLATION HARDENING (2026-10-18)
RUN_NOTIFICATION_CONSOLIDATION_AUDIT requires BOTH SYS_getEnv_() === DEV and the exact DEV spreadsheet ID; it fails closed with DEV_SPREADSHEET_ID_MISMATCH for any other workbook, including PROD. Regression test added. Requires GAS DEV deployment.

14. READ-ONLY TRIGGER INVENTORY (2026-10-18)
RUN_NOTIFICATION_TRIGGER_INVENTORY (NotificationConsolidationDiagnostics.js) lists digest and weekly notification triggers visible to the executing GAS account, flags duplicate managed handlers and legacy digest handlers, and explicitly does NOT certify last execution. It requires DEV environment and exact DEV spreadsheet ID. Google Apps Script project trigger visibility is account-scoped; missing triggers are not proof that another account has none. Does not mutate triggers or sheets, send email or touch PROD. Run in GAS DEV after deployment and preserve its JSON output for runner ownership investigation.

15. BATCH CONSOLIDATION / SINGLE-INVOCATION DIAGNOSTIC (2026-10-18)
RUN_NOTIFICATION_CONSOLIDATION_FULL_AUDIT combines canonical config migration checks, managed trigger inventory, queue status distribution, delivery log status distribution, configuration change-log inventory, and template tab schema/row counts. Read-only DEV only. Status distribution samples at most the latest 20,000 rows per sheet and explicitly flags truncation. No addresses, mail bodies, tokens, or row-level personal data are included. This is operational evidence, NOT a proof of scheduler execution or authority to delete tabs.
Static source spot-check: NotificationBuilder.js, NotificationSender.js, NotificationConfig.js, NotificationRenderer_SharedHtmlHelpers.js, NotificationTestMail20.js and Cloud Run server-r15.js contain no literal Notification_Templates reference. This is NOT a complete repository-wide or dynamic reference proof; template retirement remains blocked.
After one GAS DEV deployment, execute only RUN_NOTIFICATION_CONSOLIDATION_FULL_AUDIT and retain the JSON result. It subsumes the prior separate config and trigger diagnostic calls.

16. DEV FULL AUDIT FINDINGS AND FRESHNESS EXTENSION (2026-10-18)
Operator output: 10/10 migrated settings match; 1 visible digest CLOCK trigger, no visible weekly manager/auditor triggers, no duplicate managed handlers, six unrelated visible triggers. Trigger inventory is scoped to executing account. Notification Queue: 504 rows (305 SENT_DEV_REDIRECT, 195 AUDIT_TRAIL, 2 SENT, 2 SENT_SIMULATED); no PENDING/RESERVED in sampled queue. Notification log: 141 rows; change log: 9 rows; template tab: 3 rows. No runtime execution proof; retirement remains blocked.
RUN_NOTIFICATION_CONSOLIDATION_FULL_AUDIT now includes a freshness section with latest parseable timestamps and age in minutes for queue creation/send, delivery log and configuration change log. Date fields are sampled to a maximum of 20,000 rows each; truncation is explicit. Dates are evidence of activity, not evidence of trigger ownership or scheduler health. No trigger creation or destructive actions are authorized. One GAS DEV deployment and one full-audit invocation suffice for the next validation.

17. LARGER-BATCH FINALIZATION (2026-10-18)
GAS DEV @357 was confirmed by operator. The combined diagnostic now reuses a single trigger inventory snapshot across scheduler and freshness sections; independent RUN_NOTIFICATION_OPERATIONS_EVIDENCE remains callable. Contract tests now scan every root GAS .js source file for literal Notification_Settings and Notification_Templates references and print file names, allowing an evidence-based source inventory in one npm test execution. This is static literal coverage only: dynamic sheet-name construction, externally installed triggers, external consumers and PROD still require independent verification. Do not delete either legacy tab on the basis of the scan. Review npm test output for the printed reference inventory.
