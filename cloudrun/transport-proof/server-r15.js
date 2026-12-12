import {readStrategicPlanning30} from './strategic-planning-30.mjs';
import {operationalDay20 as strategicOperationalDay30} from './audit-day-policy-20.mjs';
import {previewAuditOrderCsv30} from './audit-order-import-preview-30.mjs';
import {createProdPortalOriginAlias20} from './prod-portal-origin-alias-20.mjs';
import {staffReady20,observerReady20,createStaffObserverStore20,observerAuthorizedAudits20} from './staff-observer-store-20.js';
import {observerSessionHint20,observerGridRows20,renderObserverGrid20} from './observer-audit-grid-20.js';
import {createCombinedVisitSave20,createGroupedVisitSave20} from './planning-grouped-visit-save-20.js';
import {createCompanyScopeFirestore20} from './company-scope-firestore-20.js';
import {companyFirstCertificationDate20} from './company-management-readmodel-20.js';
import {createAuditRejectionReasons20} from './audit-rejection-reasons-20.js';
import {createAuditorHistoryFirestore20} from './auditor-history-firestore-20.js';
import {archivedGridBuilder20} from './planning-grid-source-registry-20.js';
import {setFirestoreGridObligationSource20} from './planning-grid-source-registry-20.js';
import {createPlanningSwapRoutes20} from './planning-swap-routes-20.mjs';
import {createNativeModelCCancel20} from './planning-model-c-native-cancel-20.js';
import {createNativeModelCApprove20} from './planning-model-c-native-approve-20.js';
import {completedPlannedHours20,createNativeModelCComplete20} from './planning-model-c-native-complete-20.js';
import {createNativeModelCReject20} from './planning-model-c-native-reject-20.js';
import {buildModelCExtensionWriteSet20} from './planning-model-c-extension-writeset-20.js';
import {createScopeExtensionFirestoreStore20} from './model-c-scope-extension-firestore-store-20.mjs';
import {createExtensionNotificationDispatch20} from './planning-extension-notification-dispatch-20.js';
import {verifySwapDevRuntimeParity,inspectSwapDevAuditSources} from './swap-dev-backfill-cli-20.mjs';
import {createSwapLegacyJournalArchive,classifySwapLegacyJournal} from './swap-legacy-journal-archive-20.mjs';
/** AMS DEV Availability 2.0 entrypoint. All existing R12 routes are preserved by proxy.
 * Enable only after Firestore IAM/database preflight and DEV-only deployment approval.
 */
import http from 'node:http';
import {resolveAmsRuntimeConfig,canonicalDevEntry20} from './runtime-environment-20.mjs';
import {verifyProdRuntimeIdentity} from './prod-runtime-identity-20.mjs';
import {runtimeBundleProof20} from './runtime-bundle-proof-20.mjs';
import {notificationOverview,projectNativeNotificationOverview} from './notification-overview-20.mjs';
import {buildCbNotificationOverview20} from './certification-body-notification-overview-20.mjs';
import {buildRotationManager20} from './rotation-manager-20.mjs';
import {companyMapLocations20,companyMapWorkload20} from './company-map-data-20.mjs';
import {createRotationRealizedAuditFirestoreStore20,portalCompletedDate20,prepareRotationRealizedAuditMigration20,rotationRealizedAuditRows20} from './rotation-realized-audit-firestore-20.mjs';
import {diagnoseRotationUid20} from './rotation-uid-reconciliation-20.mjs';
import {previewModelCVisitComposition20,firestoreModelCVisitInputs20} from './model-c-scope-visit-preview-20.mjs';
import {createNativeReadjustTimeService20,prepareNativeReadjustTime20,readjustLocation20,readjustOnsite20} from './planning-native-readjust-20.js';
import {requiredTogetherScopePairs20,requiredTogetherScopeGroups20,assertScopeSplitAllowed20,createFirestoreAddOnVisitValidator20,parentCertificatesFromFollowup20,withAddOnVisitExceptions20} from './scope-dependency-policy-20.mjs';
import {devCutoverFreezeDecision20} from './dev-cutover-freeze-20.mjs';
import {devCutoverConsole20} from './dev-cutover-console-20.mjs';
import {resolveAuditorScopeQualifications20} from './auditor-scope-qualifications-20.js';
import {assertAuditorQualificationFirestoreRoster20,createAuditorScopeQualificationsFirestore20} from './auditor-scope-qualifications-firestore-20.js';
import {createSwapFirestoreReadmodel} from './swap-firestore-readmodel-20.mjs';
import {createSwapProposalIndex} from './swap-proposal-index-20.mjs';
import {createSwapIndexScheduler} from './swap-index-scheduler-20.mjs';
import {createSwapFirestoreDevTransport} from './swap-firestore-dev-transport-20.mjs';
import {resolveSwapExpectedAvailabilityDocuments} from './swap-expected-availability-count-20.mjs';
import {createSwapDirectProposalStore} from './swap-direct-proposal-store-20.mjs';
import {createConceptReservationFirestoreStore} from './concept-reservation-firestore-store-20.js';
import {createConceptReservationBridge20} from './concept-reservation-bridge-20.js';

import {URL} from 'node:url';
import {extReadOnlyPreview20,extPreviewRequestAllowed20} from './dev-ext-readonly-preview-20.mjs';
import {createAvailabilityHttpRouter} from './availability-http-api-20.js';
import {createAvailabilityService} from './availability-storage-service-20.js';
import {enforceAvailabilityHardGate20} from './availability-planning-hard-gate-20.js';
import {createFirestoreAvailabilityAdapter} from './availability-firestore-adapter-20.js';
import {createPlanningFirestoreAuthority} from './planning-firestore-authority-20.js';
import {createPlanningDistributedGate,hasPlanningWriterTerminationEvidence,hasPlanningRecoveryWriterTerminationEvidence} from './planning-distributed-gate-20.js';
import {createPlanningOutboxReconciler} from './planning-outbox-reconciler-20.js';
import {createPlanningAtomicFirestoreStore,isPlanningDocumentId20} from './planning-atomic-firestore-store-20.js';
import {createPlanningAtomicCommandService} from './planning-atomic-command-service-20.js';
import {assertGasPlanningPreview20,normalizeGasPlanningRequest20,resolveGasPlanningManager20,resolveGasPlanningTarget20} from './planning-gas-bridge-20.mjs';
import {createPlanningSchedulerOidcVerifier} from './planning-scheduler-oidc-20.mjs';
import {createAtomicSelfPlanningService20} from './planning-atomic-self-planning-service-20.js';
import {createAtomicExtensionService20} from './planning-atomic-extension-service-20.js';
import {createAtomicConfigurationBridge20,atomicConfigurationRoutes20} from './planning-atomic-config-bridge-20.js';
import {createAtomicScopeAdminService20,atomicScopeAdminRoutes20} from './planning-atomic-scope-admin-20.js';
import {createAtomicCompanyScopesService20,atomicCompanyScopeRoutes20} from './planning-atomic-company-scopes-20.js';
import {createAtomicAuditorGovernanceService20,atomicAuditorGovernanceRoutes20} from './planning-atomic-auditor-governance-20.js';
import {createAtomicAuditorIdentityService20,atomicAuditorIdentityRoute20} from './planning-atomic-auditor-identity-20.js';
import {commitFirestoreNotificationEvent20,commitFirestoreNotificationScalar20,createAtomicNotificationScalarService20} from './planning-atomic-notification-scalar-20.js';
import {createVisitCompositionAtomicService20} from './visit-composition-atomic-service-20.js';
import {prepareSeparateCompositionAuthority20} from './visit-composition-separate-authority-preflight-20.mjs';
import {managerVisitCompositionPage20} from './visit-composition-manager-page-20.mjs';
import {planningCutoverCompatibility20} from './planning-cutover-compatibility-20.mjs';
import {createPlanningLifecycleAtomicService} from './planning-lifecycle-atomic-service-20.js';
import {createPlanningMultiLifecycleService} from './planning-multi-lifecycle-service-20.js';
import {createNativePlanningTransfer20,createPlanningAtomicTransferService} from './planning-atomic-transfer-service-20.js';
import {createPlanningAtomicRecovery} from './planning-atomic-recovery-20.js';
import {createPlanningNoMailTestConfig} from './planning-no-mail-test-guard-20.js';
import {previewFirestoreNotification20,sendFirestoreNotificationTest20} from './notification-template-preview-20.js';
import {createPlanningAtomicForwardRecovery20} from './planning-atomic-forward-recovery-20.js';
import {createVisitCompositionForwardRecovery20} from './visit-composition-forward-recovery-20.js';
import {createAtomicSelfPlanningRescue20} from './planning-atomic-self-planning-rescue-20.js';
import {createPartialTimestampRepair20} from './planning-atomic-partial-timestamp-repair-20.js';
import {createRejectPhoneRecovery20} from './planning-reject-phone-recovery-20.js';
import {createPlanningAtomicParityVerifier} from './planning-atomic-parity-verifier-20.js';
import {buildPlanningValuesFromAudits20,compareManagerGridOutputs20,comparePlanningGridSources20,diagnoseCanonicalPlanningParity20,previewPlanningNumericRepresentation20,createVersionedPlanningAuditSource20,listAllPlanningAudits20,scopeDefaultHours20} from './planning-firestore-grid-projection-20.js';
import {executeSnapshotShapeUpgrades20,planSnapshotShapeUpgrades20} from './planning-snapshot-shape-upgrade-20.js';
import {nativeSinglePlanPreflight20,nativeSinglePlanSource20,setNativeSinglePlanSource20,firestoreToolkitBaseSource20,readFirestoreScopeDependencies20,setFirestoreScopeDependenciesSource20,managerGridBuilder20,setFirestoreGridAuditSource20,setFirestoreGridReferenceSource20,setFirestoreToolkitBaseSource20,firestoreToolkitRotationBuilder20} from './planning-grid-source-registry-20.js';
import {createGridReferenceSource20,createReferenceTablesFirestoreStore20,createVersionedReferenceTableReader20,referenceMatrix20} from './reference-tables-firestore-20.js';
import {createPlanningFirestoreRoster20} from './planning-firestore-roster-20.js';
import {createReferenceTablesGateway20} from './reference-tables-gateway-20.js';
import {createScopeConstraintManagement20} from './scope-constraint-management-20.js';
import {createFirestoreCriticalPeriods20} from './planning-critical-period-20.js';
import {createAuditPlanningWriteGuard20} from './audit-planning-write-guard-20.js';
import {createPlanningGlobalClaimsParity} from './planning-global-claims-parity-20.js';
import {createPlanningCutoverDataAudit} from './planning-cutover-data-audit-20.js';
import {enforcePlanningAtomicCutover20,validatePlanningAtomicRuntime20,classifiedPlanningCutoverPaths20,planningAtomicRetiredHttpRoutes20,planningAtomicDeferredManagementRoutes20,planningAtomicRetiredManagementRoutes20} from './planning-atomic-cutover-guard-20.js';
import {createPlanningSheetsWritesetProjector} from './planning-sheets-writeset-projector-20.js';
import {createPlanningSheetsAppendProjector} from './planning-sheets-append-projector-20.js';
import {createRealizedHoursAtomicService20,createRealizedHoursBatchProjector20} from './realized-hours-atomic-service-20.js';
import {createPlanningBackfillRunner} from './planning-atomic-backfill-20.js';
import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {createPlanningOverlayService} from './availability-planning-overlay-service-20.js';
import {createOperationalFirestoreBoundary20} from './operational-firestore-boundary-20.js';
import {firestoreCalendarSlots20,toolkitCalendarDays20} from './availability-firestore-calendar-20.js';
import {createPlanningReadCache} from './availability-planning-read-cache-20.js';
import {planLegacyHardMigration} from './availability-legacy-hard-migration-plan-20.js';
import {migrateLegacyHardHistory} from './availability-hard-history-migration-20.js';

const port=Number(process.env.PORT||8080);
const innerPort=port+1;
async function resolveProject(){
 const configured=process.env.GOOGLE_CLOUD_PROJECT||process.env.GCP_PROJECT||'';
 if(configured)return configured;
 try{
  const r=await fetch('http://metadata.google.internal/computeMetadata/v1/project/project-id',{headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(2500)});
  if(r.ok)return (await r.text()).trim();
 }catch{}
 return '';
}
const runtime=resolveAmsRuntimeConfig(process.env,await resolveProject());
if(!runtime.isDev)await verifyProdRuntimeIdentity(runtime.runtimeServiceAccount);
const operationalFirestoreBoundary=createOperationalFirestoreBoundary20(globalThis.fetch,{always:runtime.firestoreOnly===true});
const prodFirestoreOnly=!runtime.isDev&&runtime.firestoreOnly===true;
function withCompanyMapNavigation20(html) {
 const link=runtime.firestoreOnly
  ? '<a class="ams-nav20-control" data-portal-section="company-map" href="/company-map">Company map</a>'
  : '';
 return html.replace('<!-- company-map-navigation -->',link);
}
const project=runtime.project;
process.env.AMS_GCP_PROJECT=project;
process.env.GOOGLE_CLOUD_PROJECT=project;
const spreadsheet=runtime.spreadsheet;
process.env.AMS_RUNTIME_ENV=runtime.mode;
process.env.AMS_SSOT_SPREADSHEET_ID=spreadsheet;
if(!runtime.isDev){
 process.env.AMS_GAS_WRITE_URL=runtime.gasWriteUrl;
 process.env.AMS_ALLOWED_ORIGIN=runtime.origin;
 process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY=runtime.firestoreOnly?'':process.env.AMS_PROD_EXTERNAL_WRITE_BRIDGE_KEY;
 process.env.AMS_SESSION_SIGNING_SECRET=process.env.AMS_PROD_SESSION_SIGNING_SECRET;
}
if(runtime.firestoreOnly){
 delete process.env.DEV_SSOT_SPREADSHEET_ID;
 delete process.env.GAS_DEV_WRITE_URL;
 delete process.env.AMS_GAS_WRITE_URL;
 delete process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY;
 globalThis.fetch=operationalFirestoreBoundary.fetch;
}
process.env.PORT=String(innerPort);
await import('./server-r12.js');
process.env.PORT=String(port);
const tokenState={token:'',expires:0,inflight:null};
async function getToken(){
 if(tokenState.token&&Date.now()<tokenState.expires-60000)return tokenState.token;
 if(tokenState.inflight)return tokenState.inflight;
 const request=(async()=>{
  const r=await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',{headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Error('METADATA_TOKEN_'+r.status);
  const j=await r.json();
  if(!j.access_token)throw Error('METADATA_TOKEN_MISSING');
  tokenState.token=j.access_token;tokenState.expires=Date.now()+(Number(j.expires_in)||300)*1000;
  return tokenState.token;
 })();
 tokenState.inflight=request;
 try{return await request;}finally{if(tokenState.inflight===request)tokenState.inflight=null;}
}
async function getRoster(){
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent("'Auditors'!A1:AZ500");
 const r=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
 if(!r.ok)throw Error('AUDITOR_ROSTER_READ_'+r.status);
 const rows=(await r.json()).values||[];
 if(!Array.isArray(rows)||rows.length>=500)throw Error('AUDITOR_ROSTER_SOURCE_TRUNCATED');
 const headers=(rows[0]||[]).map(v=>String(v).trim().toLowerCase().replace(/[\s_-]+/g,''));
 const idx=(...names)=>names.map(n=>headers.indexOf(n.toLowerCase().replace(/[\s_-]+/g,''))).find(i=>i>=0)??-1;
 const email=idx('Email','E-mail'),uid=idx('Auditor UID','AuditorUID','UID','Auditor ID','AuditorID'),name=idx('Auditor Name','Full Name','Name','Display Name'),role=idx('Role'),active=idx('Active');
 if(email<0||uid<0||role<0)throw Error('AUDITOR_ROSTER_CANONICAL_COLUMNS_MISSING');
 const allRecords=rows.slice(1).filter(r=>r.some(v=>String(v??'').trim())).map(r=>({auditorId:String(r[uid]||'').trim(),email:String(r[email]||'').trim().toLowerCase(),displayName:String((name>=0?r[name]:null)||r[email]||'').trim(),role:String(r[role]||'').trim().toLowerCase(),active:active<0||['yes','true','1','active','x'].includes(String(r[active]||'').trim().toLowerCase())}));
 if(allRecords.some(r=>!r.auditorId||!r.email||!r.role))throw Error('AUDITOR_ROSTER_INCOMPLETE_IDENTITY');
 if(new Set(allRecords.map(x=>x.auditorId)).size!==allRecords.length||new Set(allRecords.map(x=>x.email)).size!==allRecords.length)throw Error('AUDITOR_ROSTER_DUPLICATE_IDENTITY');
 const records=allRecords.filter(x=>x.active);
 return records;
}
// Reuse the canonical roster briefly; session still comes from the signed local identity endpoint.
let swapRosterCache={until:0,rows:null,inflight:null};
async function swapRoster(){
 if(swapRosterCache.rows&&Date.now()<swapRosterCache.until)return swapRosterCache.rows;
 if(swapRosterCache.inflight)return swapRosterCache.inflight;
 swapRosterCache.inflight=getRoster().then(rows=>{
  swapRosterCache.rows=rows;swapRosterCache.until=Date.now()+60000;return rows;
 }).finally(()=>{swapRosterCache.inflight=null;});
 return swapRosterCache.inflight;
}
// Reads share the short roster cache; mutation validation reads fresh and refreshes it.
async function rosterFor({fresh=false}={}){
 if(!fresh)return swapRoster();
 const rows=await getRoster();
 swapRosterCache.rows=rows;swapRosterCache.until=Date.now()+60000;
 return rows;
}
async function session(req,{firestoreRoster=false}={}){
 const r=await fetch('http://127.0.0.1:'+innerPort+'/api/v1/session',{headers:{cookie:String(req.headers.cookie||'')},redirect:'manual'});
 if(!r.ok)return null;
 const j=await r.json().catch(()=>null);
 if(j?.ok!==true||!j.identity?.email)return null;
 const role=String(j.identity.role||'').trim().toLowerCase();
 if(!['auditor','manager'].includes(role))return null;
 const email=String(j.identity.email).trim().toLowerCase();
 // The verified R12 session grants the role; the roster provides the immutable UID.
 // Managers and auditors use the same canonical identity resolution.
 const useFirestore=firestoreRoster||planningFirestoreReadEnabled;
 const records=useFirestore?await getPlanningRoster():await swapRoster();
 const signedAuditorUid=String(j.identity.auditorUid||'').trim();
 const user=useFirestore&&role==='auditor'&&signedAuditorUid
  ?records.find(x=>x.auditorId===signedAuditorUid&&x.email===email)
  :records.find(x=>x.email===email);
 if(!user?.auditorId||user.role!==role)throw Error('AVAILABILITY_AUDITOR_UID_UNRESOLVED');
 return {role,email,auditorId:user.auditorId};
}
const adapter=createFirestoreAvailabilityAdapter({projectId:project,getToken,collection:runtime.isDev?'ams_availability_20_dev':runtime.availabilityCollection});
const service=createAvailabilityService(adapter);
const planningAdapter=runtime.isDev?createFirestoreAvailabilityAdapter({projectId:project,getToken,collection:'ams_planning_authority_20_dev'}):null;
const scope20FirestoreQualificationsEnabled=runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'
 &&process.env.AMS_SCOPE20_FIRESTORE_QUALIFICATIONS_READ_ENABLED==='true';
const scope20QualificationsStore=scope20FirestoreQualificationsEnabled
 ?createAuditorScopeQualificationsFirestore20({projectId:project,getToken}):null;
async function scope20QualificationSnapshot(auditors){
 if(!scope20QualificationsStore)throw Error('QUALIFICATION_FIRESTORE_READ_DISABLED');
 const snapshot=await scope20QualificationsStore.readSnapshot();
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)
  +'/values/'+encodeURIComponent("'Auditors'!A1:AZ");
 const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},cache:'no-store'});
 if(!response.ok)throw Error('QUALIFICATION_FIRESTORE_ROSTER_READ_'+response.status);
 const fullRoster=(await response.json()).values;
 if(!Array.isArray(fullRoster))throw Error('QUALIFICATION_FIRESTORE_ROSTER_UNAVAILABLE');
 assertAuditorQualificationFirestoreRoster20(fullRoster,snapshot);
 assertAuditorQualificationFirestoreRoster20(auditors,snapshot);
 return snapshot;
}
const planningAuthority=planningAdapter?createPlanningFirestoreAuthority(planningAdapter):null;
const planningAuthorityEnabled=runtime.isDev&&process.env.AMS_DEV_FIRESTORE_PLANNING_AUTHORITY_ENABLED==='true';
const planningAtomicEnabled=runtime.isDev&&process.env.AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED==='true';
const planningFirestoreReadEnabled=planningAtomicEnabled||runtime.firestoreOnly;
const prodNativeReadjustEnabled=prodFirestoreOnly&&process.env.AMS_PROD_NATIVE_READJUST_ENABLED==='true';
const prodPlanningStore=prodFirestoreOnly?createPlanningAtomicFirestoreStore({
 projectId:project,getToken,prefix:'ams_planning_20_prod',productionNativeWorkflow:true,
 productionNativeReadjust:prodNativeReadjustEnabled,automaticReadjustEcas:prodNativeReadjustEnabled
}):null;
const prodObligationReadStore=prodFirestoreOnly?createScopeExtensionFirestoreStore20({
 projectId:project,getToken,prefix:'ams_scope_extension_20_prod',productionReadOnly:true
}):null;
const prodQualificationReadStore=prodFirestoreOnly?createAuditorScopeQualificationsFirestore20({
 projectId:project,getToken,productionReadOnly:true
}):null;
const prodReservationStore=prodFirestoreOnly?createConceptReservationFirestoreStore({
 projectId:project,getToken,productionReleaseOnly:true
}):null;
const readReferenceStore=planningFirestoreReadEnabled?createReferenceTablesFirestoreStore20({
 projectId:project,getToken,productionReadOnly:prodFirestoreOnly
}):null;
const prodCompanyManagement=prodFirestoreOnly?createReferenceTablesFirestoreStore20({
 projectId:project,getToken,productionCompanyManagement:true
}):null;
const planningNoMailTest=createPlanningNoMailTestConfig({
 enabledValue:process.env.AMS_DEV_NO_MAIL_TEST_ENABLED,
 operationId:process.env.AMS_DEV_NO_MAIL_TEST_OPERATION_ID,
 managerUid:process.env.AMS_DEV_NO_MAIL_TEST_MANAGER_UID,
 isDev:runtime.isDev,serviceName:process.env.K_SERVICE,planningAtomicEnabled
});
const conceptReservationsFirestoreEnabled=runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'&&
 process.env.AMS_DEV_CONCEPT_RESERVATIONS_FIRESTORE_ENABLED==='true'&&
 process.env.AMS_DEV_CONCEPT_RESERVATIONS_FULL_CUTOVER_ENABLED==='true';
const conceptReservationStore=conceptReservationsFirestoreEnabled
 ?createConceptReservationFirestoreStore({projectId:project,getToken}):null;
const nativeConceptBridge=createConceptReservationBridge20({
 enabled:conceptReservationsFirestoreEnabled&&planningAtomicEnabled,
 runtimeEnv:process.env.AMS_RUNTIME_ENV,serviceName:process.env.K_SERVICE,
 bridgeKey:process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY,store:conceptReservationStore,
 resolveIdentity:async(email,role)=>{
  const candidates=(await getPlanningRoster()).filter(person=>person.email===email&&person.role.toUpperCase()===role&&person.active!==false);
  if(candidates.length!==1||!candidates[0].auditorId)throw Error('CONCEPT_RESERVATION_IDENTITY_NOT_UNIQUE');
  return {auditorUid:candidates[0].auditorId,role,active:true};
 }
});
const compositionWriteRequested=process.env.AMS_DEV_VISIT_COMPOSITION_WRITE_ENABLED==='true';
if(compositionWriteRequested&&(!runtime.isDev||!planningAtomicEnabled||
 process.env.AMS_DEV_LEGACY_WRITERS_FROZEN_VERIFIED!=='true'))
 throw Error('VISIT_COMPOSITION_WRITE_AUTHORITY_NOT_READY');
// Preparation creates only the bounded backfill/parity readers. It does not
// activate Firestore authority, global write fencing or lifecycle dispatch.
const planningAtomicPrepEnabled=runtime.isDev&&process.env.AMS_DEV_ATOMIC_PREFLIGHT_ENABLED==='true';
validatePlanningAtomicRuntime20({enabled:planningAtomicEnabled,legacyWriterRetired:process.env.AMS_GAS_LIFECYCLE_WRITER_RETIRED_VERIFIED==='true',managerOwnerShared:process.env.AMS_MANAGER_LIFECYCLE_OWNER_SHARED_VERIFIED==='true',backfillParityVerified:process.env.AMS_DEV_ATOMIC_BACKFILL_PARITY_VERIFIED==='true',liveWriterRouteParityVerified:process.env.AMS_DEV_ATOMIC_LIVE_WRITER_ROUTE_PARITY_VERIFIED==='true',otherAuthorityEnabled:planningAuthorityEnabled,deferredManagementRoutes:planningAtomicDeferredManagementRoutes20});
const singleSavePilotAuditId=runtime.isDev?String(process.env.AMS_DEV_MODEL_C_PILOT_AUDIT_ID||''):'';
const planningAtomicStore=(planningAtomicEnabled||planningAtomicPrepEnabled)?createPlanningAtomicFirestoreStore({projectId:project,getToken,singleSavePilotAuditId,
 automaticReadjustEcas:runtime.isDev&&process.env.AMS_DEV_AUTOMATIC_READJUST_ECAS==='true'}):null;
const planningFirestoreRoster20=planningFirestoreReadEnabled||planningAtomicPrepEnabled?createPlanningFirestoreRoster20(
 createVersionedReferenceTableReader20(readReferenceStore??createReferenceTablesFirestoreStore20({projectId:project,getToken}))):null;
async function getPlanningRoster(){
 if(!planningFirestoreRoster20)throw Error('PLANNING_FIRESTORE_UID_ROSTER_NOT_ENABLED');
 return planningFirestoreRoster20.list();
}
const readToolkitReference20=readReferenceStore?createVersionedReferenceTableReader20(readReferenceStore):null;
const criticalPeriods20=readToolkitReference20?createFirestoreCriticalPeriods20({
 store:readReferenceStore,
 readRealizedAudits:()=>{
  if(!rotationHistoryStore)throw Error('PLANNING_CRITICAL_PERIOD_HISTORY_UNAVAILABLE');
  return rotationHistoryStore.read();
 }
}):null;
const scopeConstraintManagement=readToolkitReference20
 ?createScopeConstraintManagement20(createReferenceTablesFirestoreStore20({projectId:project,getToken})):null;
const validateAddOnVisit=readToolkitReference20&&(runtime.firestoreOnly||runtime.isDev&&process.env.AMS_DEV_SCOPE_ADD_ON_POLICY_ENABLED==='true')
 ?createFirestoreAddOnVisitValidator20({readTable:readToolkitReference20,readRealizedAudits:()=>rotationHistoryStore.read(),
  readParentCertificates:async companyUid=>parentCertificatesFromFollowup20(await readVersionedPlanningAudits(),companyUid)})
 :null;
const readVersionedPlanningAudits=planningFirestoreReadEnabled?createVersionedPlanningAuditSource20(prodPlanningStore??planningAtomicStore):null;
if(planningFirestoreReadEnabled){
 const readReference=readToolkitReference20;
 setFirestoreScopeDependenciesSource20(async()=>referenceMatrix20(await readReference('scope_dependencies')));
 const readAudits=readVersionedPlanningAudits;
 setFirestoreToolkitBaseSource20(async({includePreassignment=false,workspaceAuditId,auditorGrid=false,includeIdentityVersions=false}={})=>{
  const [records,auditors,scopes,companies,history]=await Promise.all([
   readAudits(),readReference('auditors'),readReference('config_scopes'),readReference('companies'),rotationHistoryStore.read()
  ]);
  const scopeRows=referenceMatrix20(scopes);
  const planning=buildPlanningValuesFromAudits20(records,{includePreassignment});
  const auditorRows=referenceMatrix20(auditors);
  const base=[planning,auditorRows,scopeRows,referenceMatrix20(companies),rotationRealizedAuditRows20(history,scopeRows)];
  if(auditorGrid){
   const gridQualificationStore=prodQualificationReadStore??verifiedNativeSaveQualifications??scope20QualificationsStore;
   if(!gridQualificationStore)throw Error('AUDITOR_GRID_FIRESTORE_QUALIFICATIONS_UNAVAILABLE');
   const [qualification,identityVersions]=await Promise.all([gridQualificationStore.readSnapshot(),
    includeIdentityVersions?readReference('auditor_identity_versions'):null]);
   assertAuditorQualificationFirestoreRoster20(auditorRows,qualification);
   return [...base,{qualificationRelations:qualification.relations,identityVersions}];
  }
  if(!workspaceAuditId)return base;
  const [headers,...rows]=planning;
  const auditColumn=headers.indexOf('Audit ID'),companyColumn=headers.indexOf('Company_UID');
  const auditRow=rows.find(row=>String(row[auditColumn]??'').trim()===workspaceAuditId);
  if(!auditRow)return base;
  const companyUid=String(auditRow[companyColumn]??'').trim();
  const contextStore=prodObligationReadStore??createScopeExtensionFirestoreStore20({projectId:project,getToken,migrationVerified:true,writerFenceVerified:true});
  const qualificationStore=prodQualificationReadStore??verifiedNativeSaveQualifications??scope20QualificationsStore;
  if(!qualificationStore)throw Error('TOOLKIT_FIRESTORE_QUALIFICATIONS_UNAVAILABLE');
  const [companyObligations,qualification]=await Promise.all([
   contextStore.readCompanyObligations(companyUid),qualificationStore.readSnapshot()
  ]);
  assertAuditorQualificationFirestoreRoster20(auditorRows,qualification);
  const obligations=[['Obligation_ID','ScopeCode','Company_UID','Formal_Hours','Effective_Expiry_Date',
   'Planning_Window_From','Planning_Window_To','Obligation_State','Cycle_Key']];
  const links=[['Audit_ID','Obligation_ID','Link_State']];
  const companyAuditIds=new Set(rows.filter(row=>String(row[companyColumn]??'').trim()===companyUid)
   .map(row=>String(row[auditColumn]??'').trim()));
  for(const item of companyObligations){
   if(item.linkState!=='ACTIVE'||!companyAuditIds.has(item.auditId))continue;
   if(item.pendingProjectionId)throw Error('TOOLKIT_FIRESTORE_OBLIGATION_PENDING');
   obligations.push([item.obligationId,item.scopeCode,companyUid,item.formalHours??'',item.effectiveExpiry??'',
    item.windowFrom??'',item.windowTo??'',item.obligationState,item.cycleKey??'']);
   links.push([item.auditId,item.obligationId,'ACTIVE']);
  }
  const criticalPeriods=criticalPeriods20?await criticalPeriods20({companyUid,realizedAudits:history,scopes:companyObligations
   .filter(item=>companyAuditIds.has(item.auditId)&&item.linkState==='ACTIVE'&&
    ['OPEN','LINKED_TO_VISIT'].includes(item.obligationState)&&item.windowFrom&&item.windowTo&&item.windowFrom<=item.windowTo)
   .map(item=>({auditId:item.auditId,scopeCode:item.scopeCode,expirySource:item.expirySource,
    window:{from:item.windowFrom,through:item.windowTo}}))}):[];
  return [...base,{obligations,links,qualificationRelations:qualification.relations,criticalPeriods,
   reservationStore:prodReservationStore??verifiedNativeSaveReservations??conceptReservationStore}];
 });
}
// Manager Grid reads Firestore instead of Sheets only with this explicit DEV flag; r4 falls back to Sheets on any error.
const gridFirestoreReadEnabled=runtime.firestoreOnly||runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'&&
 process.env.AMS_DEV_FIRESTORE_GRID_READ_ENABLED==='true'&&Boolean(planningAtomicStore);
if(gridFirestoreReadEnabled)setFirestoreGridAuditSource20(createVersionedPlanningAuditSource20(prodPlanningStore??planningAtomicStore));
if(prodObligationReadStore)setFirestoreGridObligationSource20(prodObligationReadStore.readGridObligationValues);
// Reference tables for the Grid from Firestore (only together with the Grid flag); r4 falls back to Sheets on error.
const gridReferenceFirestoreReadEnabled=gridFirestoreReadEnabled&&(runtime.firestoreOnly||process.env.AMS_DEV_FIRESTORE_REFERENCE_READ_ENABLED==='true');
if(gridReferenceFirestoreReadEnabled)setFirestoreGridReferenceSource20(createGridReferenceSource20(readToolkitReference20??createVersionedReferenceTableReader20(createReferenceTablesFirestoreStore20({projectId:project,getToken}))));
// Reference tables write-through (DEV only): every in-process Sheets write to Auditors/Companies/Config_Scopes
// commits to Firestore first; Sheets is the projection. The optional facade serves their value reads from Firestore.
// Both stay off in traffic until GAS writers and manual Sheet edits on these tabs are fenced.
const referenceGatewayWriteEnabled=!runtime.firestoreOnly&&runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'&&process.env.AMS_DEV_FIRESTORE_REFERENCE_WRITE_ENABLED==='true';
const referenceGatewayFacadeReadEnabled=referenceGatewayWriteEnabled&&process.env.AMS_DEV_FIRESTORE_REFERENCE_FACADE_READ_ENABLED==='true';
const nativeReferenceProfiles=runtime.isDev&&(runtime.firestoreOnly||referenceGatewayFacadeReadEnabled);
if(referenceGatewayWriteEnabled){
 const originalFetch=globalThis.fetch;
 const referenceGateway=createReferenceTablesGateway20({spreadsheetId:spreadsheet,fetchImpl:originalFetch,readEnabled:referenceGatewayFacadeReadEnabled,
  store:createReferenceTablesFirestoreStore20({projectId:project,getToken,fetchImpl:originalFetch}),log:x=>console.log(JSON.stringify(x))});
 globalThis.fetch=referenceGateway.fetch;
}
// Golf 2 (DEV): Sheets writes to Audit planning outside the atomic projectors are attributed per caller.
// observe = log only, enforce = refuse (409) before Sheets. Atomic projectors use the trusted path.
const auditPlanningGuardMode=!runtime.firestoreOnly&&runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'?String(process.env.AMS_DEV_AUDIT_PLANNING_WRITE_GUARD||'').trim():'';
const auditPlanningGuard=['observe','enforce'].includes(auditPlanningGuardMode)?createAuditPlanningWriteGuard20({spreadsheetId:spreadsheet,fetchImpl:globalThis.fetch,mode:auditPlanningGuardMode,log:x=>console.log(JSON.stringify(x))}):null;
const atomicProjectionFetch=auditPlanningGuard?auditPlanningGuard.trustedFetch:globalThis.fetch;
if(auditPlanningGuard)globalThis.fetch=auditPlanningGuard.fetch;
globalThis.fetch=operationalFirestoreBoundary.fetch;
const rotationHistoryMigrationEnabled=runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev';
const rotationHistoryFirestoreReadEnabled=rotationHistoryMigrationEnabled&&
 process.env.AMS_DEV_ROTATION_HISTORY_FIRESTORE_READ_ENABLED==='true'&&
 process.env.AMS_DEV_ROTATION_HISTORY_WRITERS_CUTOVER_VERIFIED==='true';
const rotationHistoryStore=rotationHistoryMigrationEnabled||runtime.firestoreOnly
 ?createRotationRealizedAuditFirestoreStore20({projectId:project,getToken,productionReadOnly:prodFirestoreOnly}):null;
const planningGlobalGate=(planningAuthorityEnabled||planningFirestoreReadEnabled)?createPlanningDistributedGate(createFirestoreAvailabilityAdapter({
 projectId:project,getToken,collection:prodFirestoreOnly?'ams_planning_write_gate_20_prod':'ams_planning_write_gate_20_dev'
})):null;
async function writeNativeReferenceProfile20({actor,path,body,cookie,origin,staffProvision=false}){
 const operationId=createHash('sha256').update(JSON.stringify([actor.auditorId,path,body])).digest('hex');
 const lock=await planningGlobalGate.acquire({operationId,actorId:actor.auditorId,kind:'ATOMIC_CONFIG_SERIALIZED'});
 let confirmed=false;
 try{
  const upstream=await fetch('http://127.0.0.1:'+(port+9)+path,{
   method:'POST',redirect:'manual',headers:{'content-type':'application/json',cookie,origin,...(staffProvision?{'x-ams-staff-provision':process.env.AMS_SESSION_SIGNING_SECRET}:{})},
   body:JSON.stringify(body)
  });
  const payload=await upstream.json();
  const generic=['COMPANY_SAVE_FAILED','AUDITOR_COMPANY_SAVE_UNCONFIRMED','AUDITOR_PROFILE_SAVE_UNCONFIRMED'];
  const confirmedConflict=payload?.detail==='REFERENCE_FIRESTORE_CONFLICT';
  const rejected=payload?.ok===false&&(confirmedConflict||
   [400,401,403,409,413].includes(upstream.status)&&!generic.includes(payload.error));
  if(upstream.ok&&payload?.ok===true||rejected){
   await planningGlobalGate.release({token:lock.token,verified:true,proof:'FIRESTORE_REFERENCE_PROFILE_OUTCOME'});
   confirmed=true;
  }
  return {status:upstream.status,payload};
 }finally{
  if(!confirmed)await planningGlobalGate.uncertain({token:lock.token,reason:'FIRESTORE_REFERENCE_PROFILE_OUTCOME_UNKNOWN'});
 }
}
async function readRotationHistorySource({includeCompleted=true}={}){
 const ranges=["'Config_Scopes'!A1:AZ100","'Auditors'!A1:AZ500",...(includeCompleted?["'Log realized audits'!A1:AZ10000"]:[])];
 const tables=await Promise.all(ranges.map(async(range,index)=>{
  const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
  const response=await fetch(endpoint,{headers:{authorization:'Bearer '+await getToken()}});
  if(!response.ok)throw Error('ROTATION_HISTORY_SOURCE_READ_'+response.status);
  const rows=(await response.json()).values||[];
  if(!rows.length||rows.length>=[100,500,10000][index])throw Error('ROTATION_HISTORY_SOURCE_TRUNCATED');
  return rows;
 }));
 return {scopeRows:tables[0],auditorRows:tables[1],completedRows:includeCompleted?tables[2]:null};
}
async function readBoundedJson(req,limit=4096){
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('ROTATION_HISTORY_REQUEST_TOO_LARGE');chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{throw Error('ROTATION_HISTORY_REQUEST_INVALID');}
}
async function readPlanningRows({unformatted=false}={}){
 // Existing DEV Audit planning tab; bounded read, never a full-sheet hot-path scan.
 // Fail closed if configured maximum is reached: a truncated source is unsafe.
 const range='Audit planning!A1:BW2000';
 const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range));
 if(unformatted){url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');url.searchParams.set('dateTimeRenderOption','FORMATTED_STRING');}
 const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
 if(!response.ok)throw Error('CANONICAL_PLANNING_READ_'+response.status);
 const rows=(await response.json()).values;
 if(!Array.isArray(rows)||rows.length===0||rows.length>=2000)throw Error('CANONICAL_PLANNING_INCOMPLETE');
 return rows;
}
async function verifyUncertainPlanningLeaseInSheets(lease){
 if(!lease||!['UNCERTAIN',undefined,'ACTIVE'].includes(lease.state)||!lease.auditId||!lease.auditorEmail||!Array.isArray(lease.plannedBlocks)||!lease.plannedBlocks.length)return false;
 const planning=await readPlanningRows(),head=planning[0].map(x=>String(x||'').trim());
 const idCol=head.indexOf('Audit ID'),emailCol=head.indexOf('Assigned to'),jsonCol=head.indexOf('Planning JSON');
 if([idCol,emailCol,jsonCol].some(x=>x<0))throw Error('PLANNING_RECONCILIATION_SCHEMA_INVALID');
 const matches=planning.slice(1).filter(row=>String(row[idCol]||'').trim()===lease.auditId);
 if(matches.length!==1||String(matches[0][emailCol]||'').trim().toLowerCase()!==lease.auditorEmail)return false;
 let parsed;try{parsed=JSON.parse(matches[0][jsonCol]||'{}');}catch{return false;}
 const key=x=>String(x.date||'')+'|'+String(x.start||'')+'|'+String(x.end||'');
 const expected=lease.plannedBlocks.map(key).sort(),actual=(Array.isArray(parsed)?parsed:Array.isArray(parsed.blocks)?parsed.blocks:[]).map(key).sort();
 if(expected.length!==actual.length||expected.some((x,i)=>x!==actual[i]))return false;
 const range='Auditor Availability!A1:M2000',url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
 const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
 if(!response.ok)throw Error('PLANNING_RECONCILIATION_AVAILABILITY_READ_'+response.status);
 const values=(await response.json()).values||[],headers=(values[0]||[]).map(x=>String(x||'').trim());
 const indices=['Date','Auditor_Email','First_Audit_Start_Time','First_Audit_End_Time','Audit_ID_1','Second_Audit_Start_Time','Second_Audit_End_Time','Audit_ID_2'].map(x=>headers.indexOf(x));
 if(indices.some(x=>x<0)||values.length>=2000)throw Error('PLANNING_RECONCILIATION_AVAILABILITY_INCOMPLETE');
 return lease.plannedBlocks.every(b=>values.slice(1).some(row=>String(row[indices[0]]||'').slice(0,10)===b.date&&String(row[indices[1]]||'').trim().toLowerCase()===lease.auditorEmail&&([[indices[2],indices[3],indices[4]],[indices[5],indices[6],indices[7]]].some(([start,end,id])=>String(row[start]||'').trim()===b.start&&String(row[end]||'').trim()===b.end&&String(row[id]||'').trim()===lease.auditId))));
}
const planningOutboxReconciler=planningAuthorityEnabled?createPlanningOutboxReconciler({
 adapter:planningAdapter,authority:planningAuthority,
 verify:async commit=>{
  const email=String(commit.projectionPayload?.auditorEmail||'').trim().toLowerCase();
  if(!email)return {state:'UNKNOWN'};
  const matching=await verifyUncertainPlanningLeaseInSheets({state:'UNCERTAIN',auditId:commit.auditId,auditorEmail:email,plannedBlocks:commit.blocks});
  return {state:matching?'MATCH':'UNKNOWN'};
 }
}):null;
const planningGlobalClaimsParity=planningAtomicStore?createPlanningGlobalClaimsParity({
 store:planningAtomicStore,readPlanningRows,getRoster:getPlanningRoster
}):null;
const planningAtomicParity=planningAtomicStore?createPlanningAtomicParityVerifier({
 store:planningAtomicStore,readPlanningRows,getRoster:getPlanningRoster
}):null;
const planningCutoverDataAudit=planningAtomicStore?createPlanningCutoverDataAudit({
 store:planningAtomicStore,auditParity:planningAtomicParity,claimsParity:planningGlobalClaimsParity
}):null;
const planningAtomicBackfill=planningAtomicStore?createPlanningBackfillRunner({
 atomicStore:planningAtomicStore,readPlanningRows,getRoster:getPlanningRoster
}):null;
const planningAtomicProjector=planningAtomicEnabled&&!runtime.firestoreOnly?createPlanningSheetsWritesetProjector({
 spreadsheetId:spreadsheet,getToken,fetchImpl:atomicProjectionFetch,verifyFence:async({operationId,gateToken})=>{
  const gate=await planningGlobalGate.read();
  if(gate.holder?.token!==gateToken||gate.holder.operationId!==operationId||gate.holder.state!=='ACTIVE')throw Error('PLANNING_ATOMIC_DISTRIBUTED_FENCE_LOST');
 }
}):null;
const modelCNativeCutover=runtime.isDev&&process.env.AMS_DEV_MODEL_C_NATIVE_PUBLICATION_ENABLED==='true';
if(runtime.isDev&&runtime.firestoreOnly&&(!modelCNativeCutover||!planningAtomicEnabled))
 throw Error('AMS_DEV_FIRESTORE_NATIVE_WORKFLOW_REQUIRED');
const companyScopeFirestore=(modelCNativeCutover||prodFirestoreOnly)?createCompanyScopeFirestore20(
 prodCompanyManagement??createReferenceTablesFirestoreStore20({projectId:project,getToken}),{
  planning:prodPlanningStore??planningAtomicStore,
  async readAuditHeaders(){
   const readBase=firestoreToolkitBaseSource20();
   if(!readBase)throw Error('SCOPE_AUDIT_SCHEMA_UNAVAILABLE');
   const [planning]=await readBase();
   return planning[0];
  },
  async validateDestination({companyUid,scopeCode,destination,source,windowFrom,windowThrough}){
   if(!validateAddOnVisit||destination==='EXISTING'&&(!source||source.removed))throw Error('SCOPE_AUDIT_POLICY_UNVERIFIED');
   const contextStore=prodObligationReadStore??extensionModelCContext;
   const context=source?await contextStore.readAuditContext({auditId:source.auditId,companyUid}):null;
   const existing=await contextStore.readCompanyObligations(companyUid);
   if(existing.some(item=>item.scopeCode===scopeCode&&['OPEN','LINKED_TO_VISIT'].includes(item.obligationState)))
    throw Error('SCOPE_AUDIT_ALREADY_OPEN');
   const visitScopeCodes=destination==='EXISTING'
    ?[...existing.filter(item=>item.auditId===source.auditId&&item.linkState==='ACTIVE').map(item=>item.scopeCode),scopeCode]
    :[scopeCode];
   if(destination==='EXISTING'&&visitScopeCodes.length!==context.obligations.length+1)
    throw Error('SCOPE_AUDIT_TARGET_CONTEXT_UNVERIFIED');
   const assessments=[];
   const exceptions=await validateAddOnVisit({companyUid,visitScopeCodes,preview:true,assessments,
    blocks:[{date:windowFrom},{date:windowThrough}]});
   if(destination==='NEW'){
    const assessment=assessments.find(item=>item.scopeCode===scopeCode);
    if(assessment&&assessment.decision!=='INITIAL_ADD_ON_WITH_VALID_PARENT')
     throw Error('ADD_ON_'+assessment.decision);
   }
   const dependencies=await readFirestoreScopeDependencies20();
   if(destination==='NEW'){
    const paired=withAddOnVisitExceptions20(dependencies,exceptions);
    for(const parent of new Set(existing.map(item=>item.scopeCode).filter(code=>code!==scopeCode))){
     const rules=requiredTogetherScopePairs20({dependencies:paired,scopeCodes:[parent,scopeCode]});
     if(rules.some(rule=>rule.childScopeCode===scopeCode))throw Error('SCOPE_AUDIT_REQUIRES_PARENT_VISIT');
    }
   }
   for(const assessment of assessments){
    if(assessment.scopeCode!==scopeCode||assessment.decision==='INITIAL_ADD_ON_WITH_VALID_PARENT')continue;
    await validateAddOnVisit({companyUid,visitScopeCodes,blocks:[{date:windowFrom},{date:windowThrough}]});
   }
   return {cycleKey:windowThrough.slice(0,4)};
  }
 }):null;
const auditorHistoryFirestore=modelCNativeCutover||prodFirestoreOnly
 ?createAuditorHistoryFirestore20({projectId:project,getToken,productionReadOnly:prodFirestoreOnly}):null;
const pilotRevision=String(process.env.AMS_DEV_MODEL_C_PILOT_REVISION||'');
const modelCSinglePilot=pilotRevision&&process.env.K_REVISION===pilotRevision?Object.freeze({
 auditId:String(process.env.AMS_DEV_MODEL_C_PILOT_AUDIT_ID||''),
 companyUid:String(process.env.AMS_DEV_MODEL_C_PILOT_COMPANY_UID||''),
 managerUid:String(process.env.AMS_DEV_MODEL_C_PILOT_MANAGER_UID||''),
 recipientEmail:String(process.env.AMS_DEV_MODEL_C_PILOT_RECIPIENT||'').trim().toLowerCase()
}):null;
if(modelCSinglePilot&&(!runtime.isDev||process.env.K_SERVICE!=='ams-fase12-dev'||modelCNativeCutover||planningNoMailTest||
 !/^(?:AUD_|TEST_)[^/\s]{1,220}$/.test(modelCSinglePilot.auditId)||!modelCSinglePilot.companyUid||!modelCSinglePilot.managerUid||
 !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(modelCSinglePilot.recipientEmail)))
 throw Error('MODEL_C_SINGLE_PILOT_CONFIG_INVALID');
const modelCSinglePilotFor=(actor,body)=>{
 if(!modelCSinglePilot||String(body?.auditId||'').trim()!==modelCSinglePilot.auditId)return null;
 if(actor?.role!=='manager'||actor.auditorId!==modelCSinglePilot.managerUid||actor.gasPlanningBridge===true)
  throw Error('MODEL_C_SINGLE_PILOT_ACTOR_DENIED');
 return modelCSinglePilot;
};
const pilotQualificationStore=modelCSinglePilot?createAuditorScopeQualificationsFirestore20({projectId:project,getToken}):null;
const pilotReservationStore=modelCSinglePilot?createConceptReservationFirestoreStore({projectId:project,getToken}):null;
const verifiedNativeSaveEnabled=runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'&&
 planningAtomicEnabled&&process.env.AMS_DEV_MODEL_C_VERIFIED_NATIVE_SAVE_ENABLED==='true';
const verifiedNativeSaveFor=async body=>verifiedNativeSaveEnabled&&planningAtomicStore.hasNativePlanWriterFence(body.auditId);
const cloudLegacyPlanningBlockedIds=runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'
 ?new Set(String(process.env.AMS_DEV_BLOCK_LEGACY_PLANNING_AUDITS||'').split('|').map(id=>id.trim()).filter(Boolean)):new Set();
const cloudLegacyPlanningBlocked=body=>cloudLegacyPlanningBlockedIds.has(String(body?.auditId||'').trim());
const cloudLegacyPlanningError=()=>Object.assign(Error('LEGACY_PLANNING_WRITER_BLOCKED'),{writeOutcome:'NOT_COMMITTED'});
function rejectCloudLegacyPlanning(res){
 res.writeHead(409,{'content-type':'application/json','cache-control':'no-store'});
 res.end(JSON.stringify({success:false,error:'LEGACY_PLANNING_WRITER_BLOCKED',writeOutcome:'NOT_COMMITTED'}));
}
async function planningAtomicPreflight20({actor,body}){
 if(actor?.role==='auditor'){
  const canonical=await (prodPlanningStore??planningAtomicStore).readAudit(body.auditId);
  if(canonical?.preassignment){
   const snapshot=canonical.snapshot;
   const assignedIndex=snapshot.headers.findIndex(x=>['auditor_uid','assigned_auditor_uid'].includes(String(x??'').trim().toLowerCase()));
   const assigned=String(snapshot.row[assignedIndex]??'').trim();
   const preassigned=canonical.preassignment.auditorUid;
   if((assigned||preassigned)&&actor.auditorId!==assigned&&actor.auditorId!==preassigned)
    throw Error('AUDITOR_SELF_PLANNING_NOT_AUTHORIZED');
  }
 }
 if(runtime.firestoreOnly||modelCNativeCutover||modelCSinglePilotFor(actor,body)||await verifiedNativeSaveFor(body)){
  if(actor?.gasPlanningBridge===true)throw Error('MODEL_C_LEGACY_PLANNING_BRIDGE_FENCED');
  return operationalFirestoreBoundary.run('native-model-c-single-save',()=>nativeSinglePlanPreflight20({actor,body}));
 }
 if(cloudLegacyPlanningBlocked(body))throw cloudLegacyPlanningError();
 const payload={...body,authorityPreflight:true};
 let response;
 if(actor?.gasPlanningBridge===true){
  const key=String(process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY||'');
  if(key.length<16||process.env.AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED!=='true')
   throw Error('PLANNING_GAS_BRIDGE_NOT_CONFIGURED');
  const roster=await getPlanningRoster(),manager=resolveGasPlanningManager20(roster,actor.email),
   target=resolveGasPlanningTarget20(roster,body.auditorUid);
  if(manager.auditorId!==actor.auditorId||target.email!==body.auditorEmail)
   throw Error('PLANNING_GAS_BRIDGE_IDENTITY_CHANGED');
  payload.auditorName=target.displayName;
  response=await fetch('http://127.0.0.1:'+(port+9)+'/api/v1/internal/planning/direct-preflight',{
   method:'POST',headers:{'content-type':'application/json','x-ams-bridge-key':key},
   body:JSON.stringify({identity:{role:actor.role,email:actor.email,auditorId:actor.auditorId},body:payload}),
   redirect:'manual'
  });
 }else{
  response=await fetch('http://127.0.0.1:'+innerPort+'/api/v1/planning/direct-commit',{
   method:'POST',headers:{'content-type':'application/json',cookie:String(actor.cookie||'')},
   body:JSON.stringify(payload),redirect:'manual'
  });
 }
 const result=await response.json().catch(()=>null);
 if(!response.ok||result?.success!==true||result?.authorityPreflight!==true)
  throw Error('PLANNING_ATOMIC_BUSINESS_PREFLIGHT_FAILED_'+String(result?.error||response.status).slice(0,80));
 if(actor?.gasPlanningBridge===true)assertGasPlanningPreview20(result,body);
 return result;
}
const planningAtomicAppendProjector=planningAtomicEnabled&&!runtime.firestoreOnly?createPlanningSheetsAppendProjector({
 spreadsheetId:spreadsheet,getToken,fetchImpl:atomicProjectionFetch,verifyFence:async({operationId,gateToken})=>{
  const gate=await planningGlobalGate.read();
  if(gate.holder?.token!==gateToken||gate.holder.operationId!==operationId||gate.holder.state!=='ACTIVE')throw Error('PLANNING_ATOMIC_APPEND_FENCE_LOST');
 }
}):null;
const planningPostCommit20=async({actor,body})=>{
 const selectedReservationStore=prodReservationStore??(modelCSinglePilotFor(actor,body)?pilotReservationStore:
  await verifiedNativeSaveFor(body)?verifiedNativeSaveReservations:conceptReservationStore);
 if(!selectedReservationStore)return {success:true,released:false,reason:'FIRESTORE_RESERVATION_CUTOVER_DISABLED'};
 const result=await selectedReservationStore.release({
  auditId:String(body?.auditId||'').trim(),actorUid:String(actor?.auditorId||'').trim(),
  actorRole:String(actor?.role||'').toUpperCase(),reason:'CANONICAL_COMMIT'
 });
 const alreadyFinal=result.reason==='NOT_FOUND'||result.reason==='ALREADY_RELEASED';
 return {success:result.released===true||alreadyFinal,released:result.released===true,reason:result.reason,
  repairRequired:result.released!==true&&!alreadyFinal};
};
const planningAtomicCommands=planningFirestoreReadEnabled?createPlanningAtomicCommandService({
 nativeModelCOnly:runtime.firestoreOnly||modelCNativeCutover, pilotFor:modelCSinglePilotFor,
 atomicStore:prodPlanningStore??planningAtomicStore,gate:planningGlobalGate,availabilityService:service,
 hardGate:enforceAvailabilityHardGate20,projector:planningAtomicProjector,appendProjector:planningAtomicAppendProjector,roster:getPlanningRoster,
 postCommit:planningPostCommit20,noMailTest:planningNoMailTest,
 preflight:planningAtomicPreflight20
}):null;
const planningAtomicConfigBridge=planningAtomicEnabled&&!runtime.firestoreOnly?createAtomicConfigurationBridge20({
 gate:planningGlobalGate,
 readRows:async tab=>{
  const ranges={Companies:'Companies!A1:Y2500',Auditors:'Auditors!A1:AZ1000',Config_Scopes:'Config_Scopes!A1:Z128'};
  const range=ranges[tab];if(!range)throw Error('ATOMIC_CONFIG_TAB_UNSUPPORTED');
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+
   '/values/'+encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},redirect:'manual'});
  if(!response.ok)throw Error('ATOMIC_CONFIG_READ_'+response.status);
  const rows=(await response.json()).values;
  if(!Array.isArray(rows)||!rows.length)throw Error('ATOMIC_CONFIG_SOURCE_EMPTY');
  const limit={Companies:2500,Auditors:1000,Config_Scopes:128}[tab];
  if(rows.length>=limit)throw Error('ATOMIC_CONFIG_SOURCE_TRUNCATED');
  return rows;
 },
 forward:async({path,body,cookie,origin})=>{
  const response=await fetch('http://127.0.0.1:'+(port+9)+path,{
   method:'POST',redirect:'manual',
   headers:{'content-type':'application/json',cookie,origin},
   body:JSON.stringify(body)});
  return {status:response.status,payload:await response.json().catch(()=>null)};
 }
}):null;
const planningAtomicScopeAdmin=planningAtomicEnabled&&!runtime.firestoreOnly?createAtomicScopeAdminService20({
 gate:planningGlobalGate,
 readRows:async tab=>{
  if(!['Config_Scopes','ScopeVersions'].includes(tab))throw Error('ATOMIC_SCOPE_SOURCE_FORBIDDEN');
  const limit=tab==='Config_Scopes'?128:1000;
  const range="'"+tab+"'!A1:AZ"+limit;
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+
   '/values/'+encodeURIComponent(range)+'?valueRenderOption=FORMATTED_VALUE';
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('ATOMIC_SCOPE_SOURCE_READ_'+response.status);
  return (await response.json()).values||[];
 },
 forward:async({path,body,cookie,origin})=>{
  const response=await fetch('http://127.0.0.1:'+(port+9)+path,{
   method:'POST',redirect:'manual',
   headers:{'content-type':'application/json',cookie,origin},
   body:JSON.stringify(body)});
  return {status:response.status,payload:await response.json().catch(()=>null)};
 }
}):null;
const planningAtomicCompanyScopes=planningAtomicEnabled&&!runtime.firestoreOnly?createAtomicCompanyScopesService20({
 gate:planningGlobalGate,
 readRows:async tab=>{
  if(!['Company_Scopes','Company_Scope_Hours'].includes(tab))throw Error('ATOMIC_COMPANY_SCOPES_TAB_FORBIDDEN');
  const range="'"+tab+"'!A1:M3000";
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+
   '/values/'+encodeURIComponent(range)+'?valueRenderOption=FORMATTED_VALUE';
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('ATOMIC_COMPANY_SCOPES_READ_'+response.status);
  return (await response.json()).values||[];
 },
 forward:async({path,body,cookie,origin})=>{
  const response=await fetch('http://127.0.0.1:'+(port+9)+path,{
   method:'POST',redirect:'manual',
   headers:{'content-type':'application/json',cookie,origin},
   body:JSON.stringify(body)});
  return {status:response.status,payload:await response.json().catch(()=>null)};
 }
}):null;
const planningAtomicAuditorGovernance=planningAtomicEnabled&&!runtime.firestoreOnly?createAtomicAuditorGovernanceService20({
 gate:planningGlobalGate,
 readRows:async tab=>{
  const limits={Auditors:1000,Config_Scopes:200,Auditor_Identity_Versions:2000};
  const limit=limits[tab];if(!limit)throw Error('ATOMIC_AUDITOR_GOVERNANCE_TAB_FORBIDDEN');
  const range="'"+tab+"'!A1:AZ"+limit;
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+
   '/values/'+encodeURIComponent(range)+'?valueRenderOption=FORMATTED_VALUE';
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('ATOMIC_AUDITOR_GOVERNANCE_SOURCE_READ_'+response.status);
  return (await response.json()).values||[];
 },
 forward:async({path,body,cookie,origin})=>{
  const response=await fetch('http://127.0.0.1:'+(port+9)+path,{
   method:'POST',redirect:'manual',
   headers:{'content-type':'application/json',cookie,origin},
   body:JSON.stringify(body)});
  return {status:response.status,payload:await response.json().catch(()=>null)};
 }
}):null;
const planningAtomicAuditorIdentity=planningAtomicEnabled&&!runtime.firestoreOnly?createAtomicAuditorIdentityService20({
 gate:planningGlobalGate,
 readRows:async tab=>{
  const limits={Auditors:1000,Auditor_Identity_Versions:2000,'Audit planning':2500,Auditor_Tokens:1024};
  const limit=limits[tab];
  if(!limit)throw Error('ATOMIC_AUDITOR_IDENTITY_SOURCE_FORBIDDEN');
  const maxCol=tab==='Auditor_Identity_Versions'?'P':tab==='Audit planning'?'BW':tab==='Auditor_Tokens'?'Z':'AZ';
  const range="'"+tab+"'!A1:"+maxCol+limit;
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+
   '/values/'+encodeURIComponent(range)+'?valueRenderOption=FORMATTED_VALUE';
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('ATOMIC_AUDITOR_IDENTITY_READ_'+response.status);
  return (await response.json()).values||[];
 },
 forward:async({path,body,cookie,origin})=>{
  const response=await fetch('http://127.0.0.1:'+(port+9)+path,{
   method:'POST',redirect:'manual',
   headers:{'content-type':'application/json',cookie,origin},
   body:JSON.stringify(body)});
  return {status:response.status,payload:await response.json().catch(()=>null)};
 }
}):null;
const planningAtomicNotificationScalar=planningAtomicEnabled&&!runtime.firestoreOnly?createAtomicNotificationScalarService20({
 gate:planningGlobalGate,
 readRows:async tab=>{
  if(!['Notification_Rules','System_Config'].includes(tab))throw Error('ATOMIC_NOTIFICATION_TAB_FORBIDDEN');
  const range="'"+tab+"'!A1:AZ500";
  const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+
   '/values/'+encodeURIComponent(range);
  const response=await fetch(endpoint,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('ATOMIC_NOTIFICATION_SOURCE_READ_'+response.status);
  return (await response.json()).values||[];
 },
 forward:async({actor,kind,key,value,expected})=>kind==='rule'
  ?notificationGasCall(actor,'updateRule',{ruleKey:key,value,expected})
  :notificationGasCall(actor,'updateDevMode',{mode:value,expected})
}):null;
const notificationConfigFirestore=runtime.firestoreOnly||runtime.isDev&&process.env.AMS_DEV_FIRESTORE_NOTIFICATION_CONFIG_ENABLED==='true'
 ?createReferenceTablesFirestoreStore20({projectId:project,getToken,productionNotificationAdmin:prodFirestoreOnly}):null;
const notificationPreviewFirestore=runtime.firestoreOnly||runtime.isDev&&process.env.AMS_DEV_FIRESTORE_NOTIFICATION_PREVIEW_ENABLED==='true'
 ?notificationConfigFirestore||createReferenceTablesFirestoreStore20({projectId:project,getToken}):null;
const notificationTestFirestore=runtime.isDev&&notificationPreviewFirestore&&process.env.AMS_DEV_FIRESTORE_NOTIFICATION_TEST_ENABLED==='true'
 ?notificationPreviewFirestore:null;
const extensionNotificationDispatch=runtime.isDev&&planningAtomicEnabled&&!runtime.firestoreOnly?createExtensionNotificationDispatch20({
 store:planningAtomicStore,
 createProjector:({verifyFence,onWrite})=>{
  const signal=AbortSignal.timeout(15000);
  return createPlanningSheetsAppendProjector({spreadsheetId:spreadsheet,getToken,verifyFence,onWrite,
   fetchImpl:(url,options)=>atomicProjectionFetch(url,{...options,signal})});
 }
}):null;
const extensionModelCContext=runtime.isDev&&process.env.AMS_DEV_MODEL_C_LIFECYCLE_WRITE_ENABLED==='true'?
 createScopeExtensionFirestoreStore20({projectId:project,getToken,
  migrationVerified:process.env.AMS_SCOPE_EXTENSION_MIGRATION_VERIFIED==='true',
  writerFenceVerified:process.env.AMS_SCOPE_EXTENSION_WRITER_FENCE_VERIFIED==='true'}):null;
if(modelCNativeCutover&&extensionModelCContext)
 setFirestoreGridObligationSource20(auditIds=>operationalFirestoreBoundary.run('manager-grid-obligations',
  ()=>extensionModelCContext.readGridObligationValues(auditIds)));
if(modelCNativeCutover&&(!extensionModelCContext||!planningAtomicEnabled||
 process.env.AMS_SCOPE_EXTENSION_AUTHORITY!=='FIRESTORE'||
 process.env.AMS_DEV_MODEL_C_NATIVE_EVENT_DELIVERY_VERIFIED!=='true'))
 throw Error('MODEL_C_NATIVE_PUBLICATION_CUTOVER_UNVERIFIED');
const scopedSinglePilotContext=modelCSinglePilot?createScopeExtensionFirestoreStore20({projectId:project,getToken,
 singlePilotAuditId:modelCSinglePilot.auditId}):null;
const verifiedNativeSaveContext=verifiedNativeSaveEnabled?
 createScopeExtensionFirestoreStore20({projectId:project,getToken,migrationVerified:true,writerFenceVerified:true}):null;
const verifiedNativeSaveQualifications=verifiedNativeSaveEnabled?
 createAuditorScopeQualificationsFirestore20({projectId:project,getToken}):null;
const verifiedNativeSaveReservations=verifiedNativeSaveEnabled?
 createConceptReservationFirestoreStore({projectId:project,getToken}):null;
if(runtime.firestoreOnly||modelCNativeCutover||modelCSinglePilot||verifiedNativeSaveEnabled){
 if(!planningFirestoreReadEnabled)
  throw Error('MODEL_C_NATIVE_PLAN_ANCILLARY_SOURCES_UNVERIFIED');
 setNativeSinglePlanSource20(async({auditId,readjust=false})=>{
  const pilot=modelCSinglePilot?.auditId===auditId;
  const contextStore=prodObligationReadStore??(pilot?scopedSinglePilotContext:(verifiedNativeSaveContext??extensionModelCContext));
  const saveQualifications=prodQualificationReadStore??(pilot?pilotQualificationStore:(verifiedNativeSaveQualifications??scope20QualificationsStore));
  const saveReservations=prodReservationStore??(pilot?pilotReservationStore:(verifiedNativeSaveReservations??conceptReservationStore));
  if(!contextStore||!saveQualifications||!saveReservations)
   throw Error('MODEL_C_NATIVE_PLAN_ANCILLARY_SOURCES_UNVERIFIED');
  const [audit,base,qualification]=await Promise.all([
   (prodPlanningStore??planningAtomicStore).readAudit(auditId),firestoreToolkitBaseSource20()(),saveQualifications.readSnapshot()
  ]);
  const statuses=readjust?['Pending Approval','Approved','Accepted']:['Pending Planning'];
  if(!audit||audit.removed||audit.pendingOperationId||!statuses.includes(audit.snapshot?.status))
   throw Error('MODEL_C_NATIVE_PLAN_AUDIT_UNVERIFIED');
  const headers=audit.snapshot.headers,companyIndex=headers.indexOf('Company_UID');
  const companyUid=companyIndex<0?'':String(audit.snapshot.row[companyIndex]??'').trim();
  if(!companyUid||headers.lastIndexOf('Company_UID')!==companyIndex)
   throw Error('MODEL_C_NATIVE_PLAN_COMPANY_UNVERIFIED');
  if(modelCSinglePilot&&auditId===modelCSinglePilot.auditId&&companyUid!==modelCSinglePilot.companyUid)
   throw Error('MODEL_C_SINGLE_PILOT_COMPANY_MISMATCH');
  const context=await contextStore.readAuditContext({auditId,companyUid});
  const native=firestoreModelCVisitInputs20(context,{auditId,companyUid,status:audit.snapshot.status});
  native.obligations[0].push('Cycle_Key');
  for(let i=0;i<context.obligations.length;i++)native.obligations[i+1].push(context.obligations[i].cycleKey??'');
  const [planning,auditors,scopes,companies,history]=base;
  assertAuditorQualificationFirestoreRoster20(auditors,qualification);
  const modelCPlan={companyUid,...(context.pilotEvidenceRef?{pilotEvidenceRef:context.pilotEvidenceRef}:{}),formalHours:context.obligations.reduce((sum,item)=>sum+item.formalHours,0),
   obligationRevisions:Object.fromEntries(context.obligations.map(item=>[item.obligationId,item.revision]))};
  return {planning,auditors,scopes,companies,history,...native,preassignment:audit.preassignment,
   validateAddOnVisit:validateAddOnVisit?input=>validateAddOnVisit({...input,firstAddOnConfirmations:audit.snapshot.firstAddOnConfirmations}):null,
   criticalPeriods:criticalPeriods20?input=>criticalPeriods20({...input,scopes:input.scopes.map(scope=>({
    ...scope,expirySource:context.obligations.find(item=>item.scopeCode===scope.scopeCode)?.expirySource
   }))}):null,
   qualificationRelations:qualification.relations,reservationStore:saveReservations,modelCPlan,
   formalHoursByObligation:Object.fromEntries(context.obligations.map(item=>[item.obligationId,item.formalHours]))};
 });
}
const extensionContext=prodObligationReadStore??extensionModelCContext;
const extensionPlanningStore=prodPlanningStore??planningAtomicStore;
const nativeExtension=prodFirestoreOnly||modelCNativeCutover;
const planningAtomicExtension=(prodFirestoreOnly||planningAtomicEnabled)?createAtomicExtensionService20({
 nativeModelCOnly:nativeExtension,
 deferNotification:Boolean(extensionNotificationDispatch),
 buildModelCWriteSet:extensionContext?input=>buildModelCExtensionWriteSet20({
  ...input,readContext:extensionContext.readAuditContext,readCompanyObligations:extensionContext.readCompanyObligations,
  readDependencies:readFirestoreScopeDependencies20,readOutbox:extensionPlanningStore.readOutbox
 }):undefined,
 store:extensionPlanningStore,gate:planningGlobalGate,projector:planningAtomicProjector,
 appendProjector:planningAtomicAppendProjector,
 preflight:async({actor,body})=>{
  const response=await fetch('http://127.0.0.1:'+(port+9)+'/api/v1/manager/extension-obligation-command',{
   method:'POST',redirect:'manual',
   headers:{'content-type':'application/json',cookie:String(actor.cookie||''),
    origin:'https://ams-fase12-dev-zwtcar7xpa-ew.a.run.app'},
   body:JSON.stringify(body)
  });
  const payload=await response.json().catch(()=>null);
  if(!response.ok||payload?.success!==true||payload?.authorityPreflight!==true)
   throw Error('EXT_ATOMIC_PREFLIGHT_FAILED_'+String(payload?.error||response.status).slice(0,90));
  return payload;
 }
}):null;
const planningAtomicSelfPlanning=(prodFirestoreOnly||planningAtomicEnabled)?createAtomicSelfPlanningService20({
 store:prodPlanningStore??planningAtomicStore,gate:planningGlobalGate,firestoreOnly:true
}):null;
const groupedVisitSaveEnabled=runtime.isDev&&verifiedNativeSaveEnabled&&
 process.env.AMS_DEV_FIRESTORE_GROUPED_VISIT_SAVE_ENABLED==='true';
const groupedVisitSave=groupedVisitSaveEnabled?createGroupedVisitSave20({
 store:planningAtomicStore,gate:planningGlobalGate,readSource:nativeSinglePlanSource20,
 readDependencies:readFirestoreScopeDependencies20,readRoster:getPlanningRoster,validateVisit:nativeSinglePlanPreflight20,
 availabilityService:service,hardGate:enforceAvailabilityHardGate20
}):null;
const standaloneVisitComposition=runtime.isDev&&runtime.firestoreOnly&&compositionWriteRequested&&groupedVisitSaveEnabled?
 createGroupedVisitSave20({store:planningAtomicStore,gate:planningGlobalGate,readSource:nativeSinglePlanSource20,
  readDependencies:readFirestoreScopeDependencies20,readRoster:getPlanningRoster,validateVisit:nativeSinglePlanPreflight20,
  availabilityService:service,hardGate:enforceAvailabilityHardGate20,allowMultipleVisits:true}):null;
const separateScopeSave=prodFirestoreOnly&&process.env.AMS_PROD_SEPARATE_SCOPE_SAVE_ENABLED==='true'?
 createGroupedVisitSave20({store:prodPlanningStore,gate:planningGlobalGate,readSource:nativeSinglePlanSource20,
  readDependencies:readFirestoreScopeDependencies20,readRoster:getPlanningRoster,validateVisit:nativeSinglePlanPreflight20,
  availabilityService:service,hardGate:enforceAvailabilityHardGate20}):standaloneVisitComposition?groupedVisitSave:null;
const combinedVisitSave=(prodFirestoreOnly&&process.env.AMS_PROD_COMBINED_VISIT_ENABLED==='true'||
 modelCNativeCutover&&groupedVisitSaveEnabled)?createCombinedVisitSave20({
 store:prodPlanningStore??planningAtomicStore,gate:planningGlobalGate,readSource:nativeSinglePlanSource20,
 readRoster:getPlanningRoster,validateVisit:nativeSinglePlanPreflight20,availabilityService:service,hardGate:enforceAvailabilityHardGate20
}):null;
const readjustStore=prodPlanningStore??planningAtomicStore;
async function validateNativeReadjustVisit20({actor,audit,auditor,planningJson}){
 const planning=JSON.parse(planningJson);
 const result=await nativeSinglePlanPreflight20({actor,readjust:true,body:{authorityPreflight:true,auditId:audit.auditId,
  auditorUid:auditor.auditorId,auditorEmail:auditor.email,auditorName:auditor.displayName,
  sourceRevision:audit.snapshot.sourceRevision,blocks:Array.isArray(planning)?planning:planning.blocks}});
 return result.success===true&&result.authorityPreflight===true;
}
const nativeReadjustTime=(prodNativeReadjustEnabled||modelCNativeCutover&&process.env.AMS_DEV_NATIVE_READJUST_ENABLED==='true')?createNativeReadjustTimeService20({
 store:readjustStore,gate:planningGlobalGate,availabilityService:service,hardGate:enforceAvailabilityHardGate20,
 readRoster:getPlanningRoster,validateVisit:validateNativeReadjustVisit20
}):null;
const readyDateAdjustmentEnabled=Boolean(nativeReadjustTime&&(prodNativeReadjustEnabled||
 runtime.isDev&&process.env.AMS_DEV_READY_DATE_ADJUSTMENT==='true'));
const planningAtomicComposition=compositionWriteRequested&&!runtime.firestoreOnly?createVisitCompositionAtomicService20({
 modelCCompositionEnabled:runtime.isDev&&process.env.AMS_DEV_MODEL_C_LIFECYCLE_WRITE_ENABLED==='true',
 store:planningAtomicStore,gate:planningGlobalGate,availabilityService:service,
 hardGate:enforceAvailabilityHardGate20,projector:planningAtomicProjector,
 appendProjector:planningAtomicAppendProjector,
 preflight:async({actor,body})=>{
  if(actor?.role!=='manager'||body?.composition!=='SEPARATELY')
   throw Error('VISIT_COMPOSITION_MANAGER_SPLIT_REQUIRED');
  const sources=[
   ['Audit_Obligations','AA',2000],['Audit_Visit_Obligations','F',2000],
   ['Config_Scopes','Z',250],
   ['Auditors',scope20FirestoreQualificationsEnabled?'AZ':'AF',scope20FirestoreQualificationsEnabled?1001:500],
   ...(!scope20FirestoreQualificationsEnabled?[['Auditor_Scope_Qualifications','C',5000]]:[]),
   ['Companies','AZ',1200],['Log realized audits','AZ',2500],['Concept Reservations','P',2000],
   ['Auditor Availability','AB',2500],['Audit planning','BW',2000]
  ];
  const endpoint=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values:batchGet');
  endpoint.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
  endpoint.searchParams.set('dateTimeRenderOption','FORMATTED_STRING');
  for(const [name,width,limit] of sources)
   endpoint.searchParams.append('ranges',name==='Concept Reservations'&&conceptReservationsFirestoreEnabled
    ?"'Config_Scopes'!A1:A1":"'"+name+"'!A1:"+width+limit);
  const response=await fetch(endpoint.toString(),{headers:{authorization:'Bearer '+await getToken()},cache:'no-store'});
  if(!response.ok)throw Error('VISIT_COMPOSITION_SOURCE_READ_'+response.status);
  const data=(await response.json()).valueRanges;
  if(!Array.isArray(data)||data.length!==sources.length)
   throw Error('VISIT_COMPOSITION_SOURCE_BATCH_INCOMPLETE');
  const tables={};
  for(let i=0;i<sources.length;i++){
   const rows=data[i]?.values||[];
   if(!Array.isArray(rows)||!rows.length||rows.length>=sources[i][2])
    throw Error('VISIT_COMPOSITION_SOURCE_TRUNCATED_'+sources[i][0]);
   tables[sources[i][0]]=rows;
  }
  if(scope20FirestoreQualificationsEnabled)
   tables['Auditor_Scope_Qualifications']=(await scope20QualificationSnapshot(tables['Auditors'])).relations;
  const planningRows=tables['Audit planning'],
   sourceCanonical=await planningAtomicStore.readAudit(body.auditId);
  const people=tables['Auditors'],header=people[0]||[],
   emailColumn=header.indexOf('E-mail'),uidColumn=header.indexOf('Auditor_UID');
  if(emailColumn<0||uidColumn<0)throw Error('VISIT_COMPOSITION_AUDITOR_SCHEMA_MISSING');
  const availabilityVersions={};
  const canonicalAuditors=await getPlanningRoster();
  for(const visit of body.visits||[]){
   const uid=String(visit?.auditorUid||'').trim(),
    canonical=canonicalAuditors.filter(x=>x.role==='auditor'&&String(x.auditorId||'').trim()===uid&&x.active!==false),
    matches=people.slice(1).filter(row=>String(row[uidColumn]||'').trim()===uid);
   if(!uid||canonical.length!==1||matches.length!==1||!String(matches[0][uidColumn]||'').trim())
    throw Error('VISIT_COMPOSITION_AUDITOR_IDENTITY_INVALID');
   const email=String(canonical[0].email||'').trim().toLowerCase();
   if(!email||String(matches[0][emailColumn]||'').trim().toLowerCase()!==email)
    throw Error('VISIT_COMPOSITION_AUDITOR_SOURCE_PARITY_MISMATCH');
   visit.auditorEmail=email;
   if(availabilityVersions[uid]===undefined){
    const document=await service.read({role:'manager',id:actor.auditorId},uid);
    availabilityVersions[uid]=document.version;
   }
  }
  let reservationRows=tables['Concept Reservations'];
  if(conceptReservationsFirestoreEnabled){
   const reservation=await conceptReservationStore.read(String(body.auditId||'').trim());
   reservationRows=[['Audit ID','State','Released At','Released By','Release Reason','Updated At'],
    ...(reservation?.state==='ACTIVE'?[[
     reservation.auditId,reservation.state,'','','',reservation.updatedAt||''
    ]]:[])];
  }
  // Enforce from freshly reread canonical rows inside the atomic
  // transaction preflight, not from client-provided preview metadata.
  const activeLinks=tables['Audit_Visit_Obligations'],linkHead=activeLinks[0]||[],
   linkAudit=linkHead.indexOf('Audit_ID'),linkObligation=linkHead.indexOf('Obligation_ID'),
   linkState=linkHead.indexOf('Link_State'),
   obRows=tables['Audit_Obligations'],obHead=obRows[0]||[],
   obId=obHead.indexOf('Obligation_ID'),obScope=obHead.indexOf('ScopeCode');
  if([linkAudit,linkObligation,linkState,obId,obScope].some(x=>x<0))
   throw Error('COMPOSITION_SPLIT_DEPENDENCY_SOURCE_SCHEMA_INVALID');
  const activeIds=new Set(activeLinks.slice(1).filter(row=>
   String(row[linkAudit]||'').trim()===String(body.auditId)&&
   String(row[linkState]||'').trim().toUpperCase()==='ACTIVE').map(row=>String(row[linkObligation]||'').trim()));
  const selectedCodes=obRows.slice(1).filter(row=>activeIds.has(String(row[obId]||'').trim()))
   .map(row=>String(row[obScope]||'').trim());
  if(selectedCodes.length!==activeIds.size)throw Error('COMPOSITION_SPLIT_DEPENDENCY_LINK_UNRESOLVED');
  assertScopeSplitAllowed20({dependencies:await readFirestoreScopeDependencies20(),scopeCodes:selectedCodes});
  return prepareSeparateCompositionAuthority20({
   actor,body,sourceCanonical,planningRows,availabilityVersions,
   obligationRows:tables['Audit_Obligations'],linkRows:tables['Audit_Visit_Obligations'],
   scopeRows:tables['Config_Scopes'],auditorRows:tables['Auditors'],
   qualificationRows:tables['Auditor_Scope_Qualifications'],
   companyRows:tables['Companies'],realizedRows:tables['Log realized audits'],
   reservationRows,availabilityRows:tables['Auditor Availability']
  });
 }
}):null;
const atomicLifecyclePaths={
 '/api/v1/manager/approve-direct':'APPROVE',
 '/api/v1/manager/accept-direct':'ACCEPT',
 '/api/v1/manager/reject-direct':'REJECT',
 '/api/v1/manager/cancel-direct':'CANCEL',
 '/api/v1/manager/complete-direct':'COMPLETE'
};
async function auditorLifecyclePreflight({cookie,body,action}){
 const payload=JSON.stringify({...body,action});
 const origin=new URL(runtime.origin);
 // R12 through R5 rewrite Host. Use Node HTTP for the established R4
 // loopback port so Origin and Host reach the original guard unchanged.
 return new Promise((resolve,reject)=>{
  const request=http.request({
   hostname:'127.0.0.1',port:port+9,path:'/api/v1/auditor/action',method:'POST',
   headers:{host:origin.host,origin:origin.origin,cookie:String(cookie||''),
    'content-type':'application/json','content-length':Buffer.byteLength(payload)}
  },response=>{
   const chunks=[];
   response.on('data',chunk=>chunks.push(chunk));
   response.on('error',reject);
   response.on('end',()=>{
    const status=response.statusCode||503;
    resolve(new Response(Buffer.concat(chunks),{status}));
   });
  });
  request.on('error',reject);
  request.setTimeout(25000,()=>request.destroy(Error('AUDITOR_PREFLIGHT_TIMEOUT')));
  request.end(payload);
 });
}
const planningAtomicLifecycle=planningAtomicEnabled&&!runtime.firestoreOnly?createPlanningLifecycleAtomicService({
 atomicStore:planningAtomicStore,gate:planningGlobalGate,projector:planningAtomicProjector,
 appendProjector:planningAtomicAppendProjector,roster:getPlanningRoster,
 preflight:async({actor,body,action})=>{
  const route=Object.keys(atomicLifecyclePaths).find(k=>atomicLifecyclePaths[k]===action);
  if(!route)throw Error('LIFECYCLE_ATOMIC_ROUTE_UNSUPPORTED');
  const r=actor.role==='auditor'?await auditorLifecyclePreflight({cookie:actor.cookie,body,action}):
   await fetch('http://127.0.0.1:'+innerPort+route,{method:'POST',redirect:'manual',
    headers:{'content-type':'application/json',cookie:String(actor.cookie||'')},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>null);
  if(!r.ok||data?.success!==true||data?.authorityPreflight!==true)throw Error('LIFECYCLE_ATOMIC_PREFLIGHT_FAILED_'+String(data?.error||r.status).slice(0,80));
  return data;
 }
}):null;
const modelCLifecycleEnabled=runtime.isDev&&process.env.AMS_DEV_MODEL_C_LIFECYCLE_WRITE_ENABLED==='true';
if(modelCLifecycleEnabled&&(!planningAtomicEnabled||process.env.AMS_SCOPE_EXTENSION_AUTHORITY!=='FIRESTORE'||
 process.env.AMS_DEV_LEGACY_WRITERS_FROZEN_VERIFIED!=='true'||
 process.env.AMS_SCOPE_EXTENSION_WRITER_FENCE_VERIFIED!=='true'||
 process.env.AMS_SCOPE_EXTENSION_MIGRATION_VERIFIED!=='true'))
 throw Error('PLANNING_MULTI_MODEL_C_CUTOVER_UNVERIFIED');
const planningMultiLifecycle=planningAtomicEnabled&&!runtime.firestoreOnly?createPlanningMultiLifecycleService({
 modelCLifecycleEnabled,
 atomicStore:planningAtomicStore,gate:planningGlobalGate,projector:planningAtomicProjector,
 appendProjector:planningAtomicAppendProjector,
 preflight:async({actor,body,action})=>{
  const path=action==='REJECT'?'/api/v1/manager/reject-direct':'/api/v1/manager/complete-direct';
  const r=actor.role==='auditor'?await auditorLifecyclePreflight({cookie:actor.cookie,body,action}):
   await fetch('http://127.0.0.1:'+innerPort+path,{method:'POST',redirect:'manual',
    headers:{'content-type':'application/json',cookie:String(actor.cookie||'')},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>null);
  if(!r.ok||data?.authorityPreflight!==true||data?.success!==true)throw Error('PLANNING_MULTI_PREFLIGHT_FAILED_'+String(data?.error||r.status).slice(0,100));
  return data;
 }
}):null;
const planningAtomicInternalComplete=planningAtomicEnabled&&!runtime.firestoreOnly?createPlanningMultiLifecycleService({
 modelCLifecycleEnabled,
 atomicStore:planningAtomicStore,gate:planningGlobalGate,projector:planningAtomicProjector,
 appendProjector:planningAtomicAppendProjector,
 preflight:async({body})=>{
  const key=String(process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY||'');
  if(!key)throw Error('AUDITOR_COMPLETE_ATOMIC_BRIDGE_UNCONFIGURED');
  const r=await fetch('http://127.0.0.1:'+(port+9)+'/api/v1/internal/auditor/complete-direct',{
   method:'POST',redirect:'manual',
   headers:{'content-type':'application/json','x-ams-bridge-key':key},
   body:JSON.stringify(body)
  });
  const data=await r.json().catch(()=>null);
  if(!r.ok||data?.authorityPreflight!==true||data?.success!==true)
   throw Error('AUDITOR_COMPLETE_ATOMIC_PREFLIGHT_FAILED_'+String(data?.error||r.status).slice(0,100));
  return data;
 }
}):null;
const prodRealizedHoursStore=runtime.mode==='PROD'&&process.env.AMS_PROD_REALIZED_HOURS_FIRESTORE_ENABLED==='true'
 ?createPlanningAtomicFirestoreStore({projectId:runtime.project,getToken,prefix:'ams_planning_20_prod',productionRealizedHours:true}):null;
const prodRealizedHours=prodRealizedHoursStore?createRealizedHoursAtomicService20({native:true,store:prodRealizedHoursStore}):null;
const prodArchive=prodRealizedHoursStore?(()=>{
 const references=createVersionedReferenceTableReader20(
  createReferenceTablesFirestoreStore20({projectId:runtime.project,getToken,productionReadOnly:true}));
 return {references,roster:createPlanningFirestoreRoster20(references),
  history:createRotationRealizedAuditFirestoreStore20({projectId:runtime.project,getToken,productionReadOnly:true}),
  audits:createVersionedPlanningAuditSource20(prodRealizedHoursStore)};
})():null;
const planningAtomicRealizedHours=runtime.isDev&&planningAtomicEnabled?runtime.firestoreOnly?
 createRealizedHoursAtomicService20({native:true,store:planningAtomicStore}):createRealizedHoursAtomicService20({
 native:modelCNativeCutover,
 store:planningAtomicStore,gate:planningGlobalGate,
 prepareProjection:createRealizedHoursBatchProjector20({
  readArchive:planningAtomicProjector.inspect,readTrail:planningAtomicAppendProjector.inspect,
  verifyFence:async({operationId,gateToken})=>{
   const {holder}=await planningGlobalGate.read();
   if(holder?.operationId!==operationId||holder?.token!==gateToken||holder.state!=='ACTIVE')throw Error('REALIZED_HOURS_FENCE_LOST');
  },
  readTabs:async()=>{
   const response=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'?fields=sheets(properties(sheetId,title))',
    {headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('REALIZED_HOURS_BATCH_METADATA_FAILED');
   return (await response.json()).sheets;
  },
  writeBatch:async requests=>{
   const response=await atomicProjectionFetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+':batchUpdate',
    {method:'POST',headers:{authorization:'Bearer '+await getToken(),'content-type':'application/json'},body:JSON.stringify({requests}),signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('REALIZED_HOURS_BATCH_WRITE_FAILED');
  }
 }),
 roster:getRoster,signingKey:process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY,
 readLog:async()=>{
  const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent("'Log realized audits'!A1:AZ10000"));
  url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
  url.searchParams.set('dateTimeRenderOption','FORMATTED_STRING');
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('REALIZED_HOURS_LOG_READ_FAILED');
  return (await response.json()).values;
 }
}):null;
function gridActionFailure20(error,action){
 const raw=String(error?.message||'');
 const safe=['STALE_REALIZED_HOURS','STALE_SELF_PLANNING_VALUE'].includes(raw)||/^(?:LIFECYCLE_|PLANNING_MULTI_|SELF_PLANNING_|REALIZED_HOURS_|MODEL_C_NATIVE_REJECT_|REJECT_REASON_)[A-Z0-9_]{1,130}$/.test(raw);
 const reference=/^[a-f0-9]{64}$/.test(error?.operationId||'')?error.operationId:randomUUID();
 const writeOutcome=['NOT_COMMITTED','COMMITTED','PROJECTED'].includes(error?.writeOutcome)?error.writeOutcome:'UNKNOWN';
 console.error('[AMS_GRID_ACTION_ERROR]',JSON.stringify({action,reference,writeOutcome,errorCode:raw.slice(0,160),revision:process.env.K_REVISION}));
 return {success:false,error:safe?raw:'GRID_ACTION_FAILED',writeOutcome,reference};
}
const nativeLifecycleContext=prodObligationReadStore??verifiedNativeSaveContext??extensionModelCContext;
const nativeLifecycleQualifications=prodQualificationReadStore??verifiedNativeSaveQualifications??scope20QualificationsStore;
const nativeLifecycleDependencies=nativeLifecycleContext?{
 store:prodPlanningStore??planningAtomicStore,gate:planningGlobalGate,
 readContext:nativeLifecycleContext.readAuditContext,readCompanyObligations:nativeLifecycleContext.readCompanyObligations,
 readReference:readToolkitReference20,readDependencies:readFirestoreScopeDependencies20,
 qualifySuccessor:async(auditorUid,scopeCodes)=>{
  if(!nativeLifecycleQualifications)throw Error('MODEL_C_NATIVE_QUALIFICATIONS_UNAVAILABLE');
  const [roster,scopeTable,qualifications]=await Promise.all([
   readToolkitReference20('auditors'),readToolkitReference20('config_scopes'),nativeLifecycleQualifications.readSnapshot()
  ]);
  const auditors=referenceMatrix20(roster);
  assertAuditorQualificationFirestoreRoster20(auditors,qualifications);
  const resolved=resolveAuditorScopeQualifications20({auditors,catalog:referenceMatrix20(scopeTable),
   relations:qualifications.relations,auditorUid});
  const qualified=new Set(resolved.qualifiedScopeCodes.map(scope=>String(scope).trim().toUpperCase()));
  return scopeCodes.every(scope=>qualified.has(scope.toUpperCase()));
 }
}:null;
const nativeComplete=nativeLifecycleDependencies?createNativeModelCComplete20({
 ...nativeLifecycleDependencies,notifyCompletion:Boolean(prodPlanningStore)
}):null;
const rejectContext=nativeLifecycleContext;
const rejectReferences=rejectContext?(readReferenceStore??createReferenceTablesFirestoreStore20({projectId:project,getToken})):null;
const rejectionReasons=(runtime.firestoreOnly||modelCNativeCutover)&&rejectReferences?createAuditRejectionReasons20(rejectReferences):null;
const nativeReject=rejectContext?createNativeModelCReject20({
 store:prodPlanningStore??planningAtomicStore,gate:planningGlobalGate,readContext:rejectContext.readAuditContext,
 resolveReason:rejectionReasons?.resolve,production:prodFirestoreOnly,
 readCompanyObligations:rejectContext.readCompanyObligations,readReference:async table=>{
  const snapshot=await rejectReferences.readTable(table);
  if(!snapshot?.meta||snapshot.meta.stale)throw Error('MODEL_C_REJECT_REFERENCE_UNVERIFIED');
  return snapshot;
 }
}):null;
const globalNativeApprove=modelCNativeCutover&&(runtime.firestoreOnly||process.env.AMS_DEV_MODEL_C_NATIVE_APPROVE_ENABLED==='true');
const nativeApprove=globalNativeApprove||verifiedNativeSaveEnabled?
 createNativeModelCApprove20({store:planningAtomicStore,gate:planningGlobalGate,readRoster:getPlanningRoster}):null;
const nativeAccept=modelCNativeCutover||verifiedNativeSaveEnabled?
 createNativeModelCApprove20({store:planningAtomicStore,gate:planningGlobalGate,readRoster:getPlanningRoster,action:'ACCEPT'}):null;
const nativeCancel=modelCNativeCutover||verifiedNativeSaveEnabled?
 createNativeModelCCancel20({store:planningAtomicStore,gate:planningGlobalGate,readRoster:getPlanningRoster}):null;
const nativeReadjustReplan=nativeReadjustTime?createNativeModelCCancel20({
 store:readjustStore,gate:planningGlobalGate,readRoster:getPlanningRoster,readjust:true
}):null;
const prodManagerLifecycle=prodFirestoreOnly?{
 APPROVE:createNativeModelCApprove20({store:prodPlanningStore,gate:planningGlobalGate,readRoster:getPlanningRoster}),
 ACCEPT:createNativeModelCApprove20({store:prodPlanningStore,gate:planningGlobalGate,readRoster:getPlanningRoster,action:'ACCEPT',automaticTransferNotice:true}),
 CANCEL:createNativeModelCCancel20({store:prodPlanningStore,gate:planningGlobalGate,readRoster:getPlanningRoster,
  notifyEcas:true,allowHistoricalUnclaimed:true}),
 COMPLETE:nativeComplete,REJECT:nativeReject
}:runtime.mode==='PROD'&&process.env.AMS_PROD_MANAGER_LIFECYCLE_FIRESTORE_ENABLED==='true'?(()=>{
 const store=createPlanningAtomicFirestoreStore({
  projectId:runtime.project,getToken,prefix:'ams_planning_20_prod',productionManagerLifecycle:true
 });
 const roster=createPlanningFirestoreRoster20(createVersionedReferenceTableReader20(
  createReferenceTablesFirestoreStore20({projectId:runtime.project,getToken,productionReadOnly:true})));
 const gate=createPlanningDistributedGate(createFirestoreAvailabilityAdapter({
  projectId:runtime.project,getToken,collection:'ams_planning_write_gate_20_prod'
 }));
 const deps={store,gate,readRoster:()=>roster.list()};
 return {APPROVE:createNativeModelCApprove20(deps),CANCEL:createNativeModelCCancel20(deps)};
})():null;
async function respondToAtomicGridLifecycle(req,res,{actor,body,action}){
 const native=prodManagerLifecycle?.[action]??(action==='APPROVE'?(globalNativeApprove||await verifiedNativeSaveFor(body)?nativeApprove:null):
  action==='ACCEPT'&&(modelCNativeCutover||await verifiedNativeSaveFor(body))?nativeAccept:
  action==='CANCEL'&&(modelCNativeCutover||await verifiedNativeSaveFor(body))?nativeCancel:
  action==='COMPLETE'&&(modelCNativeCutover||await verifiedNativeSaveFor(body))?nativeComplete:
  action==='REJECT'&&(modelCNativeCutover||await verifiedNativeSaveFor(body))?nativeReject:
  action==='SELF_PLANNING'?planningAtomicSelfPlanning:
  action==='REALIZED_HOURS'?(prodRealizedHours||(modelCNativeCutover?planningAtomicRealizedHours:null)):null);
 if(modelCNativeCutover&&['APPROVE','ACCEPT','CANCEL','COMPLETE','REJECT'].includes(action)&&!native)
  throw Error('MODEL_C_NATIVE_ACTION_HANDLER_UNAVAILABLE');
 if(!native&&cloudLegacyPlanningBlocked(body)){rejectCloudLegacyPlanning(res);return;}
 const service=native?{commit:input=>operationalFirestoreBoundary.run('native-model-c-'+action,()=>native.commit(input))}:
  action==='REALIZED_HOURS'?planningAtomicRealizedHours:action==='SELF_PLANNING'?planningAtomicSelfPlanning:
  ['COMPLETE','REJECT'].includes(action)?planningMultiLifecycle:planningAtomicLifecycle;
 const stream=runtime.isDev&&req.headers.accept==='application/x-ndjson'
  &&['/api/v1/manager/action','/api/v1/auditor/action','/api/v1/manager/self-planning-direct','/api/v1/manager/realized-hours-direct'].includes(String(req.url||'').split('?')[0]);
 let receiptSent=false;
 const result=await service.commit({actor,body,action,onCommitted:stream?receipt=>{
  if(res.destroyed)return;
  res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store'});
  receiptSent=true;
  res.write(JSON.stringify({type:'COMMITTED',...receipt})+'\n');
 }:undefined}).catch(error=>{
  if(!runtime.isDev&&!['SELF_PLANNING','CANCEL','REJECT'].includes(action))throw error;
  const failure=gridActionFailure20(error,action);
  if(res.destroyed)return null;
  if(receiptSent)res.end(JSON.stringify({type:'SYNC_UNCONFIRMED',...failure})+'\n');
  else{
   res.writeHead(failure.writeOutcome==='NOT_COMMITTED'?409:503,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(failure));
  }
  return null;
 });
 if(!result)return;
 planningCache.invalidate();
 if(res.destroyed)return;
 if(receiptSent){
  res.end(JSON.stringify({type:'PROJECTED',result:{...result,action}})+'\n');
 }else{
  res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify(result));
 }
}
async function readProdTransferCandidates({actor,auditId,fromUid}){
 const [audit,roster]=await Promise.all([prodPlanningStore.readAudit(auditId),getPlanningRoster()]);
 if(!audit||audit.removed||audit.pendingOperationId||audit.auditorId!==fromUid||!audit.blocks?.length||
    !['Pending Approval','Approved','Accepted'].includes(audit.snapshot?.status))
  throw Error('TRANSFER_SOURCE_MISMATCH');
 const source=roster.find(record=>record.auditorId===fromUid&&record.role==='auditor');
 if(!source?.email)throw Error('TRANSFER_SOURCE_UID_UNKNOWN');
 const sourceRevision=audit.snapshot.sourceRevision;
 const eligible=[],excluded=[];
 for(const candidate of roster.filter(record=>record.role==='auditor'&&record.active!==false&&record.auditorId!==fromUid)){
  const entry={auditorUid:candidate.auditorId,email:candidate.email,name:candidate.displayName};
  try{
   const result=await nativeSinglePlanPreflight20({actor,readjust:true,transferFromUid:fromUid,body:{
    authorityPreflight:true,auditId,sourceRevision,blocks:audit.blocks,
    auditorUid:entry.auditorUid,auditorEmail:entry.email,auditorName:entry.name}});
   if(result.success!==true||result.authorityPreflight!==true)throw Error('TRANSFER_PLAN_UNVERIFIED');
   eligible.push({...entry,planningWarnings:[],dateRecheckRequired:false});
  }catch(error){
   const code=String(error.message||'TRANSFER_PLAN_UNVERIFIED').split(' · ')[0];
   excluded.push({...entry,reasons:[/^[A-Z0-9_]+$/.test(code)?code:'TRANSFER_PLAN_UNVERIFIED']});
  }
 }
 return {ok:true,auditId,sourceRevision,eligible,excluded,sourceName:source.displayName,sourceEmail:source.email};
}

const planningAtomicTransfer=(prodFirestoreOnly||modelCNativeCutover)?createNativePlanningTransfer20({
 store:prodPlanningStore??planningAtomicStore,gate:planningGlobalGate,keepBookingOnly:prodFirestoreOnly,
 availabilityService:service,hardGate:enforceAvailabilityHardGate20,
 readCandidates:prodFirestoreOnly?readProdTransferCandidates:async({actor,auditId,fromUid})=>{
  const params=new URLSearchParams({auditId,fromUid});
  const response=await fetch('http://127.0.0.1:'+innerPort+'/api/v1/manager/auditor-management/audit/transfer-candidates?'+params,
   {redirect:'manual',headers:{cookie:actor.cookie}});
  const result=await response.json();
  if(!response.ok||result.ok!==true||!Array.isArray(result.eligible))throw Error(result.error||'TRANSFER_CANDIDATES_FAILED');
  return result;
 }
}):planningAtomicEnabled&&!runtime.firestoreOnly?createPlanningAtomicTransferService({
 store:planningAtomicStore,gate:planningGlobalGate,projector:planningAtomicProjector,appendProjector:planningAtomicAppendProjector,
 preflight:async({actor,body})=>{
  const r=await fetch('http://127.0.0.1:'+innerPort+'/api/v1/manager/auditor-management/audit/transfer',
   {method:'POST',redirect:'manual',headers:{'content-type':'application/json',cookie:String(actor.cookie||'')},
    body:JSON.stringify(body)});
  const data=await r.json().catch(()=>null);
  if(!r.ok||data?.authorityPreflight!==true||data?.success!==true)throw Error('TRANSFER_ATOMIC_PREFLIGHT_FAILED_'+String(data?.error||r.status).slice(0,100));
  return data;
 }
}):null;
const planningAtomicRecovery=planningAtomicEnabled&&!runtime.firestoreOnly?createPlanningAtomicRecovery({
 store:planningAtomicStore,projector:planningAtomicProjector,appendProjector:planningAtomicAppendProjector,
 gate:planningGlobalGate,availabilityService:service,postCommit:planningPostCommit20,noMailTest:planningNoMailTest
}):null;
const rejectPhoneOperation='45b4763f8c3300eac8f6b82dad15efd41438ae119df815bb8e05d8d30e5048cb';
async function readRejectPhone(){
 const read=async render=>{
  const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values:batchGet');
  url.searchParams.set('valueRenderOption',render);
  url.searchParams.append('ranges','Companies!E1');
  url.searchParams.append('ranges','Companies!E84');
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
  if(!response.ok)throw Error('REJECT_PHONE_READ_HTTP_'+response.status);
  const ranges=(await response.json()).valueRanges;
  if(!Array.isArray(ranges)||ranges.length!==2)throw Error('REJECT_PHONE_READ_INCOMPLETE');
  return ranges.map(x=>x.values?.[0]?.[0]);
 };
 const formula=await read('FORMULA'),value=await read('UNFORMATTED_VALUE');
 const gridUrl=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet));
 gridUrl.searchParams.append('ranges','Companies!E84');
 gridUrl.searchParams.set('fields','sheets(data(rowData(values(userEnteredValue))))');
 const gridResponse=await fetch(gridUrl,{headers:{authorization:'Bearer '+await getToken()}});
 if(!gridResponse.ok)throw Error('REJECT_PHONE_GRID_HTTP_'+gridResponse.status);
 const grid=await gridResponse.json();
 const entered=grid.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values?.[0]?.userEnteredValue;
 if(formula[0]!==value[0])throw Error('REJECT_PHONE_HEADER_CHANGED');
 return {header:formula[0],formula:formula[1],value:value[1],entered};
}
const planningRejectPhoneRecovery=runtime.isDev&&planningAtomicRecovery?createRejectPhoneRecovery20({
 store:planningAtomicStore,gate:planningGlobalGate,projector:planningAtomicProjector,recovery:planningAtomicRecovery,
 appendProjector:createPlanningSheetsAppendProjector({spreadsheetId:spreadsheet,getToken,
  verifyFence:async({operationId,gateToken})=>{
   const current=await planningGlobalGate.read();
   if(current.holder?.operationId!==operationId||current.holder.token!==gateToken||
      current.holder.state!=='RECOVERING')throw Error('REJECT_PHONE_APPEND_FENCE_LOST');
  }}),
 readPhone:readRejectPhone,
 writePhone:async({operationId,token,value})=>{
  if(operationId!==rejectPhoneOperation||typeof value!=='string'||!/^\+\d{1,3}-\d{3,15}$/.test(value))
   throw Error('REJECT_PHONE_WRITE_SCOPE_INVALID');
  const verify=async()=>{
   const holder=(await planningGlobalGate.read()).holder;
   if(holder?.operationId!==operationId||holder.token!==token||holder.state!=='RECOVERING')
    throw Error('REJECT_PHONE_WRITE_FENCE_LOST');
  };
  await verify();
  const current=await readRejectPhone(),parts=/^\+(\d+)-(\d+)$/.exec(value);
  if(current.header!=='Contactperson phone'||![value,'='+value].includes(current.formula)||
     ![value,'='+value].includes(current.entered?.formulaValue)||
     current.value!==Number(parts[1])-Number(parts[2]))throw Error('REJECT_PHONE_WRITE_SOURCE_CHANGED');
  await verify();
  const cell='Companies!E84';
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(cell)+'?valueInputOption=RAW';
  const response=await fetch(url,{method:'PUT',headers:{authorization:'Bearer '+await getToken(),'content-type':'application/json'},
   body:JSON.stringify({range:cell,majorDimension:'ROWS',values:[[value]]})});
  if(!response.ok)throw Error('REJECT_PHONE_WRITE_HTTP_'+response.status);
  const receipt=await response.json();
  if(Number(receipt.updatedCells)!==1||![cell,"'Companies'!E84"].includes(receipt.updatedRange))
   throw Error('REJECT_PHONE_WRITE_ACK_INVALID');
  await verify();
 }
}):null;
const planningAtomicForwardRecovery=planningAtomicRecovery?createPlanningAtomicForwardRecovery20({
 store:planningAtomicStore,gate:planningGlobalGate,recovery:planningAtomicRecovery,availabilityService:service,
 noMailTest:planningNoMailTest,
 projector:createPlanningSheetsWritesetProjector({spreadsheetId:spreadsheet,getToken,
  verifyFence:async({operationId,gateToken})=>{
   const current=await planningGlobalGate.read();
   if(current.holder?.operationId!==operationId||current.holder.token!==gateToken||
      current.holder.state!=='RECOVERING')throw Error('ATOMIC_FORWARD_RECOVERY_FENCE_LOST');
  }}),
 appendProjector:createPlanningSheetsAppendProjector({spreadsheetId:spreadsheet,getToken,
  verifyFence:async({operationId,gateToken})=>{
   const current=await planningGlobalGate.read();
   if(current.holder?.operationId!==operationId||current.holder.token!==gateToken||
      current.holder.state!=='RECOVERING')throw Error('ATOMIC_FORWARD_RECOVERY_APPEND_FENCE_LOST');
  }})
}):null;
const visitCompositionForwardRecovery=planningAtomicRecovery?createVisitCompositionForwardRecovery20({
 store:planningAtomicStore,gate:planningGlobalGate,recovery:planningAtomicRecovery,availabilityService:service,
 projector:createPlanningSheetsWritesetProjector({spreadsheetId:spreadsheet,getToken,
  verifyFence:async({operationId,gateToken})=>{
   const current=await planningGlobalGate.read();
   if(current.holder?.operationId!==operationId||current.holder.token!==gateToken||
      current.holder.state!=='RECOVERING')throw Error('COMPOSITION_FORWARD_RECOVERY_FENCE_LOST');
  }}),
 appendProjector:createPlanningSheetsAppendProjector({spreadsheetId:spreadsheet,getToken,
  verifyFence:async({operationId,gateToken})=>{
   const current=await planningGlobalGate.read();
   if(current.holder?.operationId!==operationId||current.holder.token!==gateToken||
      current.holder.state!=='RECOVERING')throw Error('COMPOSITION_FORWARD_RECOVERY_APPEND_FENCE_LOST');
  }})
}):null;
const planningSelfPlanningRescue=planningAtomicRecovery?createAtomicSelfPlanningRescue20({
 store:planningAtomicStore,gate:planningGlobalGate,projector:planningAtomicProjector,
 readHeaders:async()=>{
  const range='Audit planning!S1:AD1';
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
  if(!response.ok)throw Error('SELF_PLANNING_RESCUE_HEADER_HTTP_'+response.status);
  const values=(await response.json()).values?.[0]||[];
  return {S:String(values[0]||'').trim(),AD:String(values[11]||'').trim()};
 },
 readHour:async()=>{
  const range='Audit planning!S7';
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE';
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
  if(!response.ok)throw Error('SELF_PLANNING_RESCUE_HOUR_HTTP_'+response.status);
  return (await response.json()).values?.[0]?.[0];
 },
 writeToggle:async({operationId,token,cell,value})=>{
  if(cell!=='Audit planning!AD7'||!['Yes','No'].includes(value))
   throw Error('SELF_PLANNING_RESCUE_WRITE_SCOPE_INVALID');
  const before=await planningGlobalGate.read();
  if(before.holder?.operationId!==operationId||before.holder.token!==token||
     before.holder.state!=='RECOVERING')throw Error('SELF_PLANNING_RESCUE_FENCE_LOST');
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(cell)+'?valueInputOption=RAW';
  const response=await atomicProjectionFetch(url,{method:'PUT',headers:{
   authorization:'Bearer '+await getToken(),'content-type':'application/json'
  },body:JSON.stringify({range:cell,majorDimension:'ROWS',values:[[value]]})});
  if(!response.ok)throw Error('SELF_PLANNING_RESCUE_WRITE_HTTP_'+response.status);
  const receipt=await response.json();
  if(![cell,"'Audit planning'!AD7"].includes(receipt.updatedRange)||Number(receipt.updatedCells)!==1)
   throw Error('SELF_PLANNING_RESCUE_WRITE_ACK_INVALID');
  const after=await planningGlobalGate.read();
  if(after.holder?.operationId!==operationId||after.holder.token!==token||
     after.holder.state!=='RECOVERING')throw Error('SELF_PLANNING_RESCUE_POST_FENCE_LOST');
 }
}):null;
const planningPartialTimestampRepair=planningAtomicForwardRecovery?createPartialTimestampRepair20({
 store:planningAtomicStore,gate:planningGlobalGate,recovery:planningAtomicRecovery,
 projector:planningAtomicProjector,
 appendProjector:createPlanningSheetsAppendProjector({spreadsheetId:spreadsheet,getToken,
  verifyFence:async({operationId,gateToken})=>{
   const current=await planningGlobalGate.read();
   if(current.holder?.operationId!==operationId||current.holder.token!==gateToken||
      current.holder.state!=='RECOVERING')throw Error('PARTIAL_REPAIR_FENCE_LOST');
  }}),
 readHeader:async()=>{
  const u='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent('Auditor Availability!L1');
  const response=await fetch(u,{headers:{authorization:'Bearer '+await getToken()}});
  if(!response.ok)throw Error('PARTIAL_REPAIR_HEADER_HTTP_'+response.status);
  const data=await response.json();
  return String(data.values?.[0]?.[0]||'').trim();
 },
 writeRaw:async({operationId,token,replacement})=>{
  if(!Array.isArray(replacement)||replacement.length!==2||
     replacement.some(x=>!/^Auditor Availability!L(1067|1068)$/.test(x.range)||
      !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(x.value))||
     new Set(replacement.map(x=>x.range)).size!==2)
   throw Error('PARTIAL_REPAIR_RAW_SCOPE_INVALID');
  const current=await planningGlobalGate.read();
  if(current.holder?.operationId!==operationId||current.holder.token!==token||
     current.holder.state!=='RECOVERING')throw Error('PARTIAL_REPAIR_RAW_FENCE_LOST');
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values:batchUpdate';
  const response=await fetch(url,{method:'POST',headers:{
    authorization:'Bearer '+await getToken(),'content-type':'application/json'},
   body:JSON.stringify({valueInputOption:'RAW',data:replacement.map(x=>({range:x.range,values:[[x.value]]}))})});
  if(!response.ok)throw Error('PARTIAL_REPAIR_RAW_HTTP_'+response.status);
  const receipt=await response.json();
  if(Number(receipt.totalUpdatedCells)!==2)throw Error('PARTIAL_REPAIR_RAW_ACK_INVALID');
  const after=await planningGlobalGate.read();
  if(after.holder?.operationId!==operationId||after.holder.token!==token||
     after.holder.state!=='RECOVERING')throw Error('PARTIAL_REPAIR_RAW_POST_FENCE_LOST');
 }
}):null;
// A Save may attempt only its own durable operation. The scheduler owns queue-wide dispatch.
const dispatchingOperations=new Set();
function dispatchAtomicOutbox(operationId){
 if(!planningAtomicRecovery)return;
 if(typeof operationId!=='string'||!/^[a-f0-9]{64}$/.test(operationId)){
  console.error('[AMS_ATOMIC_DISPATCH_REJECTED]',JSON.stringify({reason:'INVALID_OPERATION_ID'}));
  return;
 }
 if(dispatchingOperations.has(operationId))return;
 dispatchingOperations.add(operationId);
 void Promise.resolve().then(()=>planningAtomicRecovery.dispatchOperation(operationId))
  .then(result=>{
   if(result?.state&&result.state!=='SKIPPED')
    console.info('[AMS_ATOMIC_DISPATCH]',JSON.stringify({operationId,...result}));
  })
  .catch(error=>console.error('[AMS_ATOMIC_DISPATCH_ERROR]',JSON.stringify({
   operationId,error:String(error?.message||error).slice(0,160)
  })))
  .finally(()=>dispatchingOperations.delete(operationId));
}
// Start one bounded recovery scan on DEV startup; it never guesses missing writes.
if(planningAtomicRecovery&&process.env.AMS_DEV_ATOMIC_RECOVERY_STARTUP_ENABLED==='true'){
 let inFlight=false;
 async function reconcileAtomicOutbox(){
  if(inFlight)return;
  inFlight=true;
  try{
   const result=await planningAtomicRecovery.scan({limit:100});
   console.info('[AMS_ATOMIC_RECOVERY_SCAN]',JSON.stringify(result));
  }catch(error){console.error('[AMS_ATOMIC_RECOVERY_SCAN_ERROR]',String(error?.message||error).slice(0,160));}
  finally{inFlight=false;}
 }
 void reconcileAtomicOutbox();
 const interval=setInterval(()=>{void reconcileAtomicOutbox();},300000);
 interval.unref();
}
const planningCache=createPlanningReadCache({load:readPlanningRows,ttlMs:10000});
const scopeNamesCache=createPlanningReadCache({load:async()=>{
 if(readToolkitReference20)return referenceMatrix20(await readToolkitReference20('config_scopes'));
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent("'Config_Scopes'!A1:AZ250");
 const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
 if(!response.ok)throw Error('CANONICAL_SCOPE_CONFIG_READ_'+response.status);
 const rows=(await response.json()).values;
 if(!Array.isArray(rows)||!rows.length)throw Error('CANONICAL_SCOPE_CONFIG_MISSING');
 return rows;
},ttlMs:30000});
async function readScopeNames(){
 const rows=await scopeNamesCache.read(),headers=(rows[0]||[]).map(x=>String(x||'').trim().toLowerCase().replace(/[\s_-]+/g,''));
 const idx=(...names)=>names.map(n=>headers.indexOf(n.toLowerCase().replace(/[\s_-]+/g,''))).find(i=>i>=0)??-1;
 const slot=idx('SlotKey','Slot','ScopeSlot'),name=idx('DisplayName','Name','ScopeName','ScopeCode');
 if(slot<0||name<0)throw Error('CANONICAL_SCOPE_CONFIG_HEADERS_MISSING');
 const map={};for(const row of rows.slice(1)){const k=String(row[slot]||'').trim().toUpperCase(),v=String(row[name]||'').trim();if(/^SCOPE_\d+$/.test(k)&&v)map[k]=v;}return map;
}
const overlay=createPlanningOverlayService({
 readCanonicalSlots:planningFirestoreReadEnabled?async range=>{
  const store=prodPlanningStore??planningAtomicStore;
  const [audits,claims]=await Promise.all([listAllPlanningAudits20(store),store.readCalendarClaims(range)]);
  return firestoreCalendarSlots20(audits,{...range,claims});
 }:null,
 service,
 readPlanningRows:planningCache.read,
 readScopeNames,
 readCanonicalSwaps:async()=>!nativePlanningSwap&&swap20GridReadEnabled
  ?swap20DirectTransport.canonicalGridDates({actor:{role:'manager',email:process.env.AMS_DEV_MANAGER_EMAIL||''}})
  :{ok:true,rows:[]},
 readInactiveSwapEvidence:async auditId=>{
  if(!planningAtomicStore)return null;
  const audit=await planningAtomicStore.readAudit(auditId);
  if(!audit?.lastProjectedOperationId)return null;
  const record=await planningAtomicStore.readOutboxWithCreateTime(audit.lastProjectedOperationId);
  return {audit,record};
 },
 listCanonicalAuditors:async({fresh=false}={})=>{
  const roster=await (planningFirestoreReadEnabled?getPlanningRoster():rosterFor({fresh}));
  return roster.filter(x=>x.auditorId&&!x.auditorId.startsWith('manager:')).map(x=>({auditorId:x.auditorId,email:x.email,blockedWeekdays:x.blockedWeekdays}));
 }
});
const availability=createAvailabilityHttpRouter({service:overlay,resolveIdentity:req=>session(req,{firestoreRoster:planningAtomicEnabled}),listAuditors:async actor=>{
 const roster=await (planningFirestoreReadEnabled?getPlanningRoster():rosterFor());
 return {
  directory:roster.filter(x=>actor.role==='auditor'?x.auditorId===actor.auditorId:x.role==='auditor').map(x=>({auditorId:x.auditorId,displayName:x.displayName})),
  canonicalAuditors:roster.filter(x=>x.auditorId&&!x.auditorId.startsWith('manager:'))
 };
}});
async function legacyAvailabilityDiagnostic(req,res){
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(403);res.end();return;}
 const range="'Auditor Availability'!A1:AZ2000";
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
 const r=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
 if(!r.ok)throw Error('LEGACY_AVAILABILITY_READ_'+r.status);
 const rows=(await r.json()).values||[];
 if(rows.length>=2000)throw Error('LEGACY_AVAILABILITY_SCAN_LIMIT');
 const headers=rows[0]||[];
 const required=['Date','Auditor_Email','Available','Status_1','Status_2'];
 const missing=required.filter(x=>!headers.includes(x));
 res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
 const at=name=>headers.indexOf(name);
 const statusCols=[at('Status_1'),at('Status_2')].filter(i=>i>=0);
 const availableCol=at('Available'),dateCol=at('Date'),emailCol=at('Auditor_Email');
 const migrationPlan=planLegacyHardMigration({rows,roster:await getRoster(),verifiedEmailAliases:[{oldEmail:'romboutsrwj@gmail.com',newEmail:'info@agridesk.com',uid:'7ab11689-692c-4aa9-8056-c106f249bdae'}]});
 const counts={recurringDefault:0,weekendDefault:0,manualHardCandidate:0,manualAmbiguous:0,occupancy:0,unclassified:0};
 const statusCounts={};const candidates=[];
 for(let n=1;n<rows.length;n++){
  const row=rows[n],statuses=statusCols.map(i=>String(row[i]||'').trim().toUpperCase()).filter(Boolean);
  for(const state of statuses)statusCounts[state]=(statusCounts[state]||0)+1;
  const hasAudit=at('Audit_ID_1')>=0&&Boolean(row[at('Audit_ID_1')])||at('Audit_ID_2')>=0&&Boolean(row[at('Audit_ID_2')]);
  if(hasAudit){counts.occupancy++;continue;}
  if(statuses.includes('DEFAULT_WEEKEND_SOFT')){counts.weekendDefault++;continue;}
  if(statuses.includes('DEFAULT_AUDITOR_BLOCKED_SOFT')){counts.recurringDefault++;continue;}
  if(statuses.includes('MANUAL_AUDITOR_BLOCKED_SOFT')||statuses.includes('USER_MANUAL')||statuses.includes('MANUAL_AUDITOR_BLOCKED_HARD')){
   if(statuses.includes('MANUAL_AUDITOR_BLOCKED_SOFT')&&statuses.includes('USER_MANUAL')&&dateCol>=0&&emailCol>=0&&row[dateCol]&&row[emailCol]&&String(row[availableCol]||'').toUpperCase()==='NO'){counts.manualHardCandidate++;candidates.push(n+1);}
   else counts.manualAmbiguous++;
   continue;
  }
  if(statuses.length||availableCol>=0&&String(row[availableCol]||'').toUpperCase()==='NO')counts.unclassified++;
 }
 res.end(JSON.stringify({success:true,readOnly:true,rows:Math.max(0,rows.length-1),missing,legacySource:'Auditor Availability',statusCounts,classification:counts,manualHardMigrationCandidateRows:candidates.slice(0,100),candidatesTruncated:candidates.length>100,migration:'NOT_APPLIED',hardMigrationPlan:migrationPlan}));
}
async function legacyHardMigration(req,res){
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(403,{'cache-control':'no-store'});res.end('Manager session required');return;}
 const host=String(req.headers.host||'');
 const origin=String(req.headers.origin||'');
 if(req.method==='POST'&&(!origin||new URL(origin).host!==host||new URL(origin).protocol!=='https:')){res.writeHead(403);res.end('Invalid origin');return;}
 const range="'Auditor Availability'!A1:AZ2000";
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
 const source=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
 if(!source.ok)throw Error('LEGACY_AVAILABILITY_READ_'+source.status);
 const rows=(await source.json()).values||[];
 if(rows.length>=2000)throw Error('LEGACY_AVAILABILITY_SCAN_LIMIT');
 const plan=planLegacyHardMigration({rows,roster:await getRoster(),verifiedEmailAliases:[{oldEmail:'romboutsrwj@gmail.com',newEmail:'info@agridesk.com',uid:'7ab11689-692c-4aa9-8056-c106f249bdae'}]});
 if(req.method==='GET'){
  const result=await migrateLegacyHardHistory({plan,adapter,dryRun:true});
  res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end('<!doctype html><meta charset="utf-8"><title>DEV HARD migration</title><h2>DEV historical HARD migration</h2><p>Read-only check: '+result.total+' legacy records, '+result.alreadyMigrated+' already migrated, '+result.toCreate+' to create. PROD untouched.</p><form method="post"><button type="submit">Migrate historical HARD records to DEV Firestore</button></form>');
  return;
 }
 if(req.method!=='POST'){res.writeHead(405);res.end();return;}
 const result=await migrateLegacyHardHistory({plan,adapter,dryRun:false});
 res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
 res.end(JSON.stringify(result));
}
async function ecasTransferReview(req,res){
 const send=(code,body)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
 if(!runtime.isDev||!planningAtomicStore)return send(404,{error:'ECAS_REVIEW_UNAVAILABLE'});
 const actor=await session(req);
 if(actor?.role!=='manager')return send(actor?403:401,{error:'MANAGER_SESSION_REQUIRED'});
 if(req.method==='GET'){
  const items=await planningAtomicStore.listNativeNotificationOverview();
  return send(200,{items:items.flatMap(item=>item.review?[item.review]:[])});
 }
 if(req.headers.origin!=='https://'+req.headers.host)return send(403,{error:'ORIGIN_REJECTED'});
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)return send(413,{error:'REQUEST_TOO_LARGE'});}
 let body;try{body=JSON.parse(raw);}catch{return send(400,{error:'INVALID_JSON'});}
 const operationId=String(body?.operationId??''),recipientEmail=String(body?.recipientEmail??'').trim().toLowerCase(),reason=String(body?.reason??'').trim();
 if(!/^[A-Za-z0-9_-]{1,200}_ECAS_RELEASE$/.test(operationId)||recipientEmail.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipientEmail)||!reason||reason.length>2000)
  return send(400,{error:'ECAS_RELEASE_INPUT_INVALID'});
 try{
  const result=await planningAtomicStore.releaseEcasTransfer({operationId,actorUid:actor.auditorId||actor.email,recipientEmail,reason});
  return send(200,{ok:true,...result});
 }catch(error){
  if(/^ECAS_RELEASE_/.test(error.message))return send(409,{error:error.message});
  throw error;
 }
}
async function notificationsManagerOverview(req,res){
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
 const firestoreConfig=runtime.firestoreOnly||runtime.isDev&&process.env.AMS_DEV_FIRESTORE_NOTIFICATION_CONFIG_ENABLED==='true';
 const firestoreQueue=firestoreConfig||runtime.isDev&&process.env.AMS_DEV_FIRESTORE_NOTIFICATION_QUEUE_ENABLED==='true';
 if(firestoreQueue&&!readToolkitReference20)throw Error('NOTIFICATION_FIRESTORE_SOURCE_UNAVAILABLE');
 const sources=[['Notification_Config',500],['Notification_Rules',500],['System_Config',500]];
 const data={};
 for(const [tab,limit] of sources){
  if(firestoreConfig){
   const table=tab==='System_Config'?'notification_delivery_settings':tab.toLowerCase();
   data[tab]=referenceMatrix20(await readToolkitReference20(table));
   continue;
  }
  const range="'"+tab+"'!A1:AZ"+limit;
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
  const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
  if(!response.ok)throw Error('NOTIFICATION_OVERVIEW_SOURCE_UNAVAILABLE');
  const rows=(await response.json()).values||[];
  if(rows.length>=limit)throw Error('NOTIFICATION_OVERVIEW_SOURCE_TRUNCATED');
  data[tab]=rows;
 }
 const rules=data.Notification_Rules||[];
 const head=(rules[0]||[]).map(x=>String(x||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,''));
 const keyCol=head.indexOf('RULEKEY'),valueCol=head.indexOf('VALUE');
 const queueRule=rules.slice(1).find(row=>keyCol>=0&&String(row[keyCol]||'').trim().toUpperCase()==='QUEUE_SHEET_NAME');
 const configuredQueue=queueRule&&valueCol>=0?String(queueRule[valueCol]||'').trim():'';
 let nativeQueues,nativeScopeRows;
 if(firestoreQueue){
  const store=prodPlanningStore??planningAtomicStore;
  if(!store)throw Error('NOTIFICATION_FIRESTORE_OUTBOX_UNAVAILABLE');
  const [items,scopes]=await operationalFirestoreBoundary.run('notification-outbox',()=>Promise.all([
   store.listNativeNotificationOverview(),readToolkitReference20('config_scopes')
  ]));
  const [headers,...rows]=referenceMatrix20(scopes);
  nativeScopeRows=prodFirestoreOnly&&!headers.includes('Certification_Body_ID')?
   [[...headers,'Certification_Body_ID'],...rows]:[headers,...rows];
  nativeQueues=projectNativeNotificationOverview(items,nativeScopeRows);
 }
 const queueName=configuredQueue||'Notification Queue';
 let queue=nativeQueues?.queue;
 if(!nativeQueues){
 if(!queueName||queueName.length>100||/[\x00-\x1f]/.test(queueName))throw Error('NOTIFICATION_QUEUE_NAME_INVALID');
 const queueRange="'"+queueName.replace(/'/g,"''")+"'!A1:AZ5000";
 const queueUrl='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(queueRange);
 const queueResponse=await fetch(queueUrl,{headers:{authorization:'Bearer '+await getToken()}});
 if(!queueResponse.ok)throw Error('NOTIFICATION_QUEUE_UNAVAILABLE');
 queue=(await queueResponse.json()).values||[];
 if(queue.length>=5000)throw Error('NOTIFICATION_QUEUE_SOURCE_TRUNCATED');
 }
 const sysRowsForCount=data.System_Config||[];const sysHeadersForCount=(sysRowsForCount[0]||[]).map(v=>String(v||'').trim().toUpperCase());const devColForCount=sysHeadersForCount.indexOf(runtime.mode);const systemSettingsForCount=[['SETTING_KEY','SETTING_VALUE']];if(devColForCount>=0)for(const row of sysRowsForCount.slice(1)){const key=String(row[0]||'').trim().toUpperCase();if(key)systemSettingsForCount.push([key,'CONFIGURED']);}
 const result=notificationOverview({config:data.Notification_Config,rules:data.Notification_Rules,settings:systemSettingsForCount,queue});
 if(nativeQueues)result.queue.source='FIRESTORE';
 if(runtime.isDev||runtime.firestoreOnly){
  const cbInputs={};
  for(const [name,limit] of [['Certification_Bodies',200],['Config_Scopes',128],['CB_Extension_Outbox',2500],['Notification_Templates',200]]){
   if(nativeQueues&&name==='CB_Extension_Outbox'){
    cbInputs[name]=nativeQueues.cbOutbox;
    continue;
   }
   if(firestoreConfig&&['Certification_Bodies','Notification_Templates'].includes(name)){
    cbInputs[name]=referenceMatrix20(await readToolkitReference20(name.toLowerCase()));
    continue;
   }
   if(name==='Config_Scopes'&&readToolkitReference20){
    cbInputs[name]=nativeScopeRows??referenceMatrix20(await readToolkitReference20('config_scopes'));
    continue;
   }
   const range="'"+name+"'!A1:AZ"+limit;
   const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
   const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()}});
   if(!response.ok)throw Error('CB_DASHBOARD_SOURCE_UNAVAILABLE_'+name);
   const rows=(await response.json()).values||[];
   if(rows.length>=limit)throw Error('CB_DASHBOARD_SOURCE_TRUNCATED_'+name);
   cbInputs[name]=rows;
  }
  result.cbNotifications=buildCbNotificationOverview20({bodies:cbInputs.Certification_Bodies,
   scopes:cbInputs.Config_Scopes,outbox:cbInputs.CB_Extension_Outbox,config:data.Notification_Config});
  const templateRows=cbInputs.Notification_Templates,templateHeaders=(templateRows[0]||[]).map(x=>String(x||'').trim());
  const idx=k=>templateHeaders.indexOf(k);
  if(['TEMPLATE_KEY','SUBJECT_TEMPLATE','TEXT_BODY','ACTIVE'].some(k=>idx(k)<0))throw Error('CB_TEMPLATE_SCHEMA_INVALID');
  result.cbNotificationTemplates=templateRows.slice(1).filter(r=>/^CB_EXTENSION_NOTIFICATION$/.test(String(r[idx('TEMPLATE_KEY')]||''))).map(r=>({
   templateKey:String(r[idx('TEMPLATE_KEY')]),subject:String(r[idx('SUBJECT_TEMPLATE')]||''),
   body:String(r[idx('TEXT_BODY')]||''),active:String(r[idx('ACTIVE')]||'').toUpperCase()==='YES'
  }));
 }
 const sys=data.System_Config||[];const envHeaders=(sys[0]||[]).map(v=>String(v||'').trim().toUpperCase());const envCol=envHeaders.indexOf(runtime.mode);const systemMap={};for(const row of sys.slice(1)){const key=String(row[0]||'').trim().toUpperCase();if(key&&envCol>=0)systemMap[key]=String(row[envCol]||'').trim();}
 // Environment-specific notification settings are owned exclusively by System_Config; do not read legacy Notification_Settings.
 const settingMap=systemMap;
 const duplicateDiagnostics=[];
 for(const [tab,rows,keys] of [['Notification_Config',data.Notification_Config,['EVENTKEY']],['Notification_Rules',data.Notification_Rules,['RULEKEY']],['System_Config',data.System_Config,['KEY','SETTINGKEY']]]){
  const header=(rows[0]||[]).map(v=>String(v||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,''));
  const index=keys.map(k=>header.indexOf(k)).find(i=>i>=0)??(tab==='System_Config'?0:-1);
  if(index<0){duplicateDiagnostics.push({tab,issue:'KEY_COLUMN_NOT_FOUND'});continue;}
  const seen=new Map();
  rows.slice(1).forEach((row,i)=>{const key=String(row[index]||'').trim().toUpperCase();if(!key)return;const found=seen.get(key)||[];found.push(i+2);seen.set(key,found);});
  for(const [key,lines] of seen)if(lines.length>1)duplicateDiagnostics.push({tab,key,rows:lines,issue:'DUPLICATE_KEY'});
 }
 const editableRuleKeys=new Set(['COMING_UP_DAYS','PENDING_PLANNING_UPCOMING_DAYS','PENDING_PLANNING_URGENT_DAYS','PENDING_PLANNING_CRITICAL_DAYS','WEEKLY_MANAGER_SEND_DAY','WEEKLY_MANAGER_SEND_HOUR','WEEKLY_AUDITOR_SEND_DAY','WEEKLY_AUDITOR_SEND_HOUR','COMMENT_ALLOWED_AUDIT_APPROVED','COMMENT_ALLOWED_AUDIT_ACCEPTED','COMMENT_ALLOWED_AUDIT_COMPLETED','COMMENT_ALLOWED_AUDIT_CANCELLED_BY_AUDITOR']);
 const activeCol=head.indexOf('ACTIVE'),unitCol=head.indexOf('UNIT'),descriptionCol=head.indexOf('DESCRIPTION'),groupCol=head.indexOf('RULEGROUP');
 result.editableRules=rules.slice(1).filter(row=>keyCol>=0&&editableRuleKeys.has(String(row[keyCol]||'').trim().toUpperCase())).map(row=>({key:String(row[keyCol]||'').trim().toUpperCase(),value:String(row[valueCol]??'').trim(),active:String(row[activeCol]||'').trim().toUpperCase()==='YES',unit:String(row[unitCol]||'').trim(),description:String(row[descriptionCol]||'').trim(),group:String(row[groupCol]||'').trim()}));
 result.configurationDiagnostics={duplicates:duplicateDiagnostics,destructiveCleanupAllowed:false};
 const isDev=runtime.isDev;
 const mode=String(systemMap[isDev?'DEV_NOTIFICATION_MODE':'PROD_NOTIFICATION_MODE']||'').toUpperCase();
 const send=String(systemMap.SEND_NOTIFICATIONS||'').toUpperCase();
 const validMode=['OFF','DRY_RUN','TEST_TO_SELF'].includes(mode)||!isDev&&mode==='STAFF_ONLY';
 const validSend=['TRUE','FALSE','YES','NO','1','0'].includes(send);
 result.deliveryPolicy={environment:runtime.mode,mode:validMode?mode:'UNKNOWN',sendNotifications:validSend?send:'UNKNOWN',
  testRecipientConfigured:Boolean(systemMap[isDev?'DEV_TEST_EMAIL':'PROD_TEST_EMAIL']),senderName:systemMap.DEFAULT_FROM_NAME||'',
  replyToConfigured:Boolean(systemMap.DEFAULT_REPLY_TO),configurationVerified:envCol>=0&&validMode&&validSend,
  overlapKeys:['DEV_NOTIFICATION_MODE','NOTIFICATION_TEST_MODE','TEST_MODE','DEV_TEST_EMAIL','TEST_RECIPIENT'].filter(k=>Object.hasOwn(systemMap,k)||Object.hasOwn(settingMap,k))};
 res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
 res.end(JSON.stringify({success:true,...result}));
}

async function notificationGasCall(actor,operation,payload,gasAction){
 // Apps Script's ContentService response uses an ephemeral googleusercontent URL.
 // Retry only requests proven read-only; never replay a proposal, ACK, commit,
 // notification send or any other mutation after an uncertain response.
 if(gasAction==='externalswap20'&&['preview','getProposal','listPending','listIndexSeed'].includes(operation)){
  let lastError;
  for(let attempt=0;attempt<2;attempt++){
   try{return await notificationGasCallOnce(actor,operation,payload,gasAction);}
   catch(err){
    lastError=err;
    if(!/^NOTIFICATION_GAS_(HTTP_404_REDIRECT_GET|INVALID_RESPONSE_(HTML|AUTH_HTML|EMPTY))$/.test(String(err?.message||'')))throw err;
    if(attempt===0)console.warn('[SWAP20_READONLY_GAS_RETRY]',JSON.stringify({operation,reason:String(err.message)}));
   }
  }
  throw lastError;
 }
 return notificationGasCallOnce(actor,operation,payload,gasAction);
}
async function notificationGasCallOnce(actor,operation,payload,gasAction){
 const endpoint=process.env.AMS_GAS_WRITE_URL||process.env.GAS_DEV_WRITE_URL,secret=process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY;
 if(!endpoint||!secret)throw Error('NOTIFICATION_GAS_BRIDGE_UNAVAILABLE');
 const u=new URL(endpoint);if(u.protocol!=='https:')throw Error('NOTIFICATION_GAS_HTTPS_REQUIRED');
 u.searchParams.set('action','externalnotification20');
 if(gasAction==='externalswap20')u.searchParams.set('action','externalswap20');
 let result,stage='post';
 const bridgeStarted=Date.now();
 const swapBridge=gasAction==='externalswap20';
 const swapOperationId=swapBridge?String(payload?.operationId||'').slice(0,100):'';
 try{
  const first=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({bridgeKey:secret,actorRole:gasAction==='externalswap20'&&actor.role==='auditor'?'auditor':'manager',actorEmail:actor.email,operation,...payload}),redirect:'manual',signal:AbortSignal.timeout(swapBridge?45000:60000)});
  result=first;
  if(swapBridge)console.info('[SWAP20_BRIDGE_PHASE_PERF]',JSON.stringify({operation,operationId:swapOperationId,phase:'postResponse',ms:Date.now()-bridgeStarted,httpStatus:first.status}));
  // Apps Script ContentService redirects its JSON response to googleusercontent.
  // Follow the response with GET; never replay the write POST or forward the bridge secret.
  if([301,302,303,307,308].includes(first.status)){
   const location=first.headers.get('location');
   if(!location)throw Error('NOTIFICATION_GAS_REDIRECT_MISSING');
   const target=new URL(location,u);
   if(target.protocol!=='https:'||!target.hostname.endsWith('.googleusercontent.com'))throw Error('NOTIFICATION_GAS_REDIRECT_REJECTED');
   stage='redirect_get';
   result=await fetch(target,{method:'GET',redirect:'follow',signal:AbortSignal.timeout(swapBridge?15000:60000)});
   if(swapBridge)console.info('[SWAP20_BRIDGE_PHASE_PERF]',JSON.stringify({operation,operationId:swapOperationId,phase:'redirectResponse',ms:Date.now()-bridgeStarted,httpStatus:result.status}));
  }
 }catch(err){
  const cause=err?.message?.startsWith('NOTIFICATION_GAS_')?err.message:(err?.cause?.code||err?.name||'NETWORK_ERROR');
  console.error('[NOTIFICATION_GAS_BRIDGE]',JSON.stringify({operation,operationId:swapOperationId,stage,cause:String(cause).slice(0,80),ms:Date.now()-bridgeStarted}));
  throw Error(String(cause).startsWith('NOTIFICATION_GAS_')?cause:'NOTIFICATION_GAS_TRANSPORT_'+String(cause).replace(/[^A-Z0-9_]/gi,'_'));
 }
 if(swapBridge)console.info('[SWAP20_BRIDGE_PHASE_PERF]',JSON.stringify({operation,operationId:swapOperationId,phase:'responseReady',ms:Date.now()-bridgeStarted,httpStatus:result.status}));
 if(!result.ok){
  console.error('[NOTIFICATION_GAS_BRIDGE]',JSON.stringify({operation,stage,status:result.status,host:new URL(result.url).hostname}));
  throw Error('NOTIFICATION_GAS_HTTP_'+result.status+'_'+stage.toUpperCase());
 }
 const raw=await result.text();
 let data;
 try{data=JSON.parse(raw);}catch{
  const type=String(result.headers.get('content-type')||'').toLowerCase();
  const start=raw.slice(0,300).toLowerCase();
  const kind=start.includes('accounts.google.com')||start.includes('signin')||start.includes('sign in')?'AUTH_HTML':start.includes('<!doctype html')||start.includes('<html')?'HTML':raw.trim()===''?'EMPTY':'NON_JSON';
  console.error('[NOTIFICATION_GAS_BRIDGE]',JSON.stringify({operation,phase:'decode',status:result.status,contentType:type.slice(0,90),bytes:raw.length,kind,host:new URL(result.url).hostname}));
  throw Error('NOTIFICATION_GAS_INVALID_RESPONSE_'+kind);
 }
 if(data?.error==='UNHANDLED_POST')return {ok:false,error:'GAS_DEV_DEPLOYMENT_OUTDATED'};
 return data;
}
// SWAP 2.0 Manager Grid: signed DEV-only preview and proposal transport.
// Never changes Accepted audit planning; canonical commit remains separately gated.
// Cache signed, role-scoped SWAP lists per identity to avoid repeated 10s GAS calls.
// A cold cache still needs GAS; mutations immediately invalidate both role views.
// Opt-in only; no Firestore data used until explicit DEV readiness approval.
const swap20MirrorEnabled=runtime.isDev&&process.env.AMS_SWAP20_FIRESTORE_MIRROR_ENABLED==='true'&&process.env.AMS_SWAP20_PROPOSAL_INDEX_ENABLED!=='true';
const swap20Mirror=swap20MirrorEnabled?createSwapFirestoreReadmodel({project,getToken}):null;
const swap20IndexEnabled=runtime.isDev&&process.env.AMS_SWAP20_PROPOSAL_INDEX_ENABLED==='true';
// Authenticated GAS authority attestation. The read is cached briefly to avoid
// reintroducing full GAS latency on every direct Firestore mutation.
let swap20AuthorityUntil=0,swap20AuthorityInflight=null;
async function swap20VerifyGasWriteAuthority(){
 if(Date.now()<swap20AuthorityUntil){
  if(Date.now()>swap20AuthorityUntil-60000&&!swap20AuthorityInflight)swap20RefreshGasWriteAuthority().catch(()=>false);
  return true;
 }
 return swap20RefreshGasWriteAuthority();
}
async function swap20RefreshGasWriteAuthority(){
 if(swap20AuthorityInflight)return swap20AuthorityInflight;
 const roster=await getPlanningRoster();
 const manager=roster.find(row=>row.role==='manager'&&row.active&&/^\S+@\S+\.\S+$/.test(row.email||''));
 const email=manager?.email||'';
 if(!email)return false;
 swap20AuthorityInflight=(async()=>{
  const reply=await notificationGasCall({role:'manager',email},'writeAuthority',{},'externalswap20');
  if(reply?.ok!==true||reply.authority!=='FIRESTORE'||reply.firestoreExclusive!==true)
   return false;
  swap20AuthorityUntil=Date.now()+120000;
  return true;
 })().catch(()=>false).finally(()=>{swap20AuthorityInflight=null;});
 return swap20AuthorityInflight;
}
const prodNativeSwapChecks={
 async validate(actor,audit,times){
  const [auditor]= (await getPlanningRoster()).filter(person=>person.role==='auditor'&&person.active===true&&person.auditorId===audit.auditorId);
  if(!auditor||!audit.blocks?.length||times.length!==audit.blocks.length)throw Error('SWAP_AUDITOR_OR_SCHEDULE_UNVERIFIED');
  const blocks=audit.blocks.map((block,index)=>({...block,...times[index]}));
  const valid=await validateNativeReadjustVisit20({actor,audit,auditor,planningJson:JSON.stringify(blocks)}).catch(error=>{
   if(/^PLANNING_(CRITICAL_PERIOD_|OUTSIDE_)/.test(error.message))throw Error('SWAP_VISIT_REQUIREMENTS_UNMET');
   throw error;
  });
  if(!valid)
   throw Error('SWAP_VISIT_REQUIREMENTS_UNMET');
  const briefing=await prodPlanningStore.readReadjustEcasBriefing(audit).catch(error=>{
   if(error.message==='READJUST_ECAS_EVIDENCE_UNVERIFIED')throw Error('SWAP_PRIOR_ECAS_CONFIRMATION_UNVERIFIED');
   throw error;
  });
  if(!briefing)throw Error('SWAP_PRIOR_ECAS_CONFIRMATION_UNVERIFIED');
  return {auditId:audit.auditId,auditorId:auditor.auditorId,email:auditor.email,blocks};
 },
 async available(actor,target){
  const document=await service.read({role:'manager',id:actor.auditorId},target.auditorId);
  this.verifyLease({document,blocks:target.blocks});
 },
 async acquire(actor,target,blocks){
  const leaseActor={role:'manager',id:actor.auditorId};
  const lease=await service.acquirePlanningLease({actor:leaseActor,auditorId:target.auditorId,
   auditId:target.auditId,auditorEmail:target.email,plannedBlocks:blocks});
  return {actor:leaseActor,auditorId:target.auditorId,token:lease.token,document:lease.document,blocks};
 },
 verifyLease({document,blocks}){
  try{enforceAvailabilityHardGate20({document,blocks});}
  catch(error){if(error.message.startsWith('AVAILABILITY_HARD_BLOCK_'))throw Error('SWAP_AUDITOR_UNAVAILABLE');throw error;}
 },
 async release({actor,auditorId,token},safe){
  return safe?service.releasePlanningLease({actor,auditorId,token}):
   service.markPlanningLeaseUncertain({actor,auditorId,token,reason:'SWAP_PLANNING_COMMIT_UNCERTAIN'});
 }
};
const nativePlanningSwap=prodFirestoreOnly&&prodNativeReadjustEnabled&&prodPlanningStore&&
 process.env.AMS_PROD_NATIVE_PLANNING_SWAP_ENABLED==='true'
 ?createPlanningSwapRoutes20(prodPlanningStore,planningGlobalGate,validateAddOnVisit,prodNativeSwapChecks)
 :runtime.isDev&&planningAtomicStore&&process.env.AMS_DEV_NATIVE_PLANNING_SWAP_ENABLED==='true'
  ?createPlanningSwapRoutes20(planningAtomicStore,planningGlobalGate,validateAddOnVisit):null;
const swap20DirectTransport=runtime.isDev?createSwapFirestoreDevTransport({project,getToken,enabled:process.env.AMS_SWAP20_DIRECT_COMMIT_ENABLED==='true',proposalEnabled:process.env.AMS_SWAP20_DIRECT_PROPOSAL_ENABLED==='true',canonicalCutoverVerified:process.env.AMS_SWAP20_CANONICAL_CUTOVER_VERIFIED==='true',expectedAvailabilityDocuments:resolveSwapExpectedAvailabilityDocuments(process.env),verifySourceFreeze:swap20VerifyGasWriteAuthority,
 authorize:async(actor,operationId)=>actor?.role==='manager'&&Boolean(actor?.email)&&/^[A-Za-z0-9_-]{8,100}$/.test(operationId),
 resolveCanonicalAuditorUids:async({owners})=>{
  const roster=await getPlanningRoster();
  return owners.map(email=>{
   const record=roster.find(row=>row.email===String(email||'').trim().toLowerCase()&&row.role==='auditor'&&row.active);
   if(!record?.auditorId)throw Error('SWAP_DIRECT_CANONICAL_AUDITOR_UNRESOLVED');
   return record.auditorId;
  });
 },
 authorizeCanonicalAuditor:async(actor)=>{
  if(actor?.role!=='auditor'||!actor.email||!actor.auditorId)return null;
  const roster=await getPlanningRoster();
  const record=roster.find(row=>row.email===actor.email&&row.role==='auditor'&&row.active);
  return record?.auditorId===actor.auditorId?record.auditorId:null;
 }}):null;
const swap20Index=swap20IndexEnabled?createSwapProposalIndex({project,getToken}):null;
const swap20CanonicalProposalStore=runtime.isDev&&process.env.AMS_SWAP20_CANONICAL_PROPOSAL_MIRROR==='true'?createSwapDirectProposalStore({project,getToken}):null;
const swap20DirectReady=Boolean(runtime.isDev&&swap20DirectTransport&&process.env.AMS_SWAP20_DIRECT_COMMIT_ENABLED==='true'&&process.env.AMS_SWAP20_CANONICAL_CUTOVER_VERIFIED==='true');
const swap20DirectRequested=runtime.isDev&&process.env.AMS_SWAP20_DIRECT_ROUTE==='true';
const swap20DirectRouteEnabled=swap20DirectRequested&&swap20DirectReady;
const swap20ProposalRouteEnabled=swap20DirectRequested&&process.env.AMS_SWAP20_CANONICAL_CUTOVER_VERIFIED==='true'&&process.env.AMS_SWAP20_DIRECT_PROPOSAL_ENABLED==='true';
const swap20GridReadEnabled=swap20DirectRequested&&process.env.AMS_SWAP20_CANONICAL_CUTOVER_VERIFIED==='true';

const swap20MigrationProposalReader=runtime.isDev?createSwapDirectProposalStore({project,getToken}):null;
const swap20LegacyArchive=runtime.isDev?createSwapLegacyJournalArchive({project,getToken}):null;
async function swap20GasJournalFullRows(){
 const range=encodeURIComponent("'AMS_Swap_20_Journal'!A2:E3000");
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+range;
 const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('SWAP_LEGACY_JOURNAL_SOURCE_'+response.status);
 const rows=(await response.json()).values||[];
 if(rows.length>=2999)throw Error('SWAP_LEGACY_JOURNAL_TRUNCATED');
 return rows;
}

async function swap20GasJournalInventory(){
 const range=encodeURIComponent("'AMS_Swap_20_Journal'!A2:C3000");
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+range;
 const response=await fetch(url,{headers:{authorization:'Bearer '+await getToken()},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('SWAP_MIGRATION_GAS_JOURNAL_READ_'+response.status);
 const rows=(await response.json()).values||[];
 if(rows.length>=2999)throw Error('SWAP_MIGRATION_JOURNAL_INVENTORY_TRUNCATED');
 if(rows.some(row=>!row[0]||!/^[A-Za-z0-9_-]{8,100}$/.test(String(row[0]))||
    !Number.isSafeInteger(Number(row[1]))||Number(row[1])<1||
    !['PREPARED','WRITING','COMMITTED','ROLLING_BACK','ROLLED_BACK','FAILED','CONFLICT'].includes(String(row[2]))))
  throw Error('SWAP_MIGRATION_JOURNAL_SOURCE_INVALID');
 return new Set(rows.map(row=>String(row[0])));
}
const swap20Scheduler=swap20Index&&process.env.AMS_SWAP20_SCHEDULER_SA_EMAIL&&process.env.AMS_SWAP20_SCHEDULER_AUDIENCE?createSwapIndexScheduler({index:swap20Index,roster:swapRoster,gasCall:notificationGasCall,serviceEmail:process.env.AMS_SWAP20_SCHEDULER_SA_EMAIL,audience:process.env.AMS_SWAP20_SCHEDULER_AUDIENCE,
 readCanonicalProposal:operationId=>swap20MigrationProposalReader.read(operationId),
 readJournalOperationIds:swap20GasJournalInventory,
 stageCanonicalProposal:input=>swap20MigrationProposalReader.stageFromGas(input),
 readHistoricalJournalRows:swap20GasJournalFullRows,
 classifyHistoricalJournal:classifySwapLegacyJournal,
 stageHistoricalJournal:input=>swap20LegacyArchive.stage(input)}):null;
const planningSchedulerVerifier=runtime.isDev&&process.env.AMS_PLANNING_SCHEDULER_SA_EMAIL&&process.env.AMS_PLANNING_SCHEDULER_AUDIENCE?
 createPlanningSchedulerOidcVerifier({serviceEmail:process.env.AMS_PLANNING_SCHEDULER_SA_EMAIL,audience:process.env.AMS_PLANNING_SCHEDULER_AUDIENCE}):null;
const swap20Lists=new Map();
const swap20ListInflight=new Map();
let swap20ListGeneration=0;
function swap20ListKey(actor){return actor.role+":"+actor.email;}
function swap20InvalidateLists(){swap20ListGeneration++;swap20Lists.clear();swap20ListInflight.clear();}
async function swap20InvalidateMirror(actor){
 if(!swap20Mirror)return;
 // No mutation may be called "complete" while stale local role data is retained.
 // Opposite-role mirror is not authoritatively invalidated by this process.
 try{await swap20Mirror.bumpEpoch();}catch(e){console.error('[SWAP20_MIRROR_INVALIDATION_FAILED]',String(e?.message||e));}
}
async function swap20ReadList(actor){
 const key=swap20ListKey(actor),now=Date.now(),cached=swap20Lists.get(key);
 if(cached&&cached.expires>now){console.info('[SWAP20_LIST_PERF]',JSON.stringify({role:actor.role,source:'CACHE',ms:Date.now()-now}));return cached.data;}
 if(swap20ListInflight.has(key))return swap20ListInflight.get(key);
 const started=Date.now(),generation=swap20ListGeneration;
 let source='GAS';
 const call=(async()=>{
 if(swap20Index){
  try{
   const started=Date.now(),direct=await swap20Index.read(actor);
   if(direct){source='FIRESTORE_INDEX';if(direct.ok===true&&generation===swap20ListGeneration)swap20Lists.set(key,{data:direct,expires:Date.now()+3000});console.info('[SWAP20_INDEX_PERF]',JSON.stringify({role:actor.role,source:'FIRESTORE_INDEX',ms:Date.now()-started}));return direct;}
  }catch(e){console.error('[SWAP20_INDEX_READ_FALLBACK]',String(e?.message||e).slice(0,130));}
 }
  if(swap20Mirror){
   try{
    const gen=await swap20Mirror.epoch();const mirrored=gen?await swap20Mirror.read(actor,gen):null;
    if(mirrored&&await swap20Mirror.epoch()===gen){source='FIRESTORE_MIRROR';if(mirrored.ok===true&&generation===swap20ListGeneration)swap20Lists.set(key,{data:mirrored,expires:Date.now()+3000});console.info('[SWAP20_MIRROR_PERF]',JSON.stringify({role:actor.role,source:'FIRESTORE',ms:Date.now()-started}));return mirrored;}
   }catch(e){console.warn('[SWAP20_MIRROR_FALLBACK]',String(e?.message||e).slice(0,120));}
  }
  const gasStarted=Date.now();
 const canonical=await notificationGasCall(actor,swap20Index&&actor.role==='manager'?'listIndexSeed':'listPending',{},'externalswap20');
 console.info('[SWAP20_LIST_PHASE_PERF]',JSON.stringify({role:actor.role,phase:'gasRead',ms:Date.now()-gasStarted,ok:canonical?.ok===true}));
  if(swap20Mirror&&canonical?.ok===true){
   try{const gen=await swap20Mirror.epoch();if(gen)await swap20Mirror.save(actor,canonical,gen);}catch(e){console.warn('[SWAP20_MIRROR_SAVE_FAILED]',String(e?.message||e).slice(0,120));}
  }
  if(swap20Index&&actor.role==='manager'){
   if(canonical?.ok!==true||!Array.isArray(canonical.records))throw Error('SWAP_INDEX_CANONICAL_SEED_UNAVAILABLE');
   const indexSyncStarted=Date.now();
   const meta=await swap20Index.meta();
   if(!meta)await swap20Index.bootstrap(canonical.records);
   else if(meta.data.status==='READY')await swap20Index.reconcile(canonical.records);
   console.info('[SWAP20_LIST_PHASE_PERF]',JSON.stringify({role:actor.role,phase:'indexSync',ms:Date.now()-indexSyncStarted,records:canonical.records.length}));
   return swap20Index.project(actor,canonical.records);
  }
  return canonical;
 })().then(async data=>{
  console.info('[SWAP20_LIST_PERF]',JSON.stringify({role:actor.role,source,ms:Date.now()-started,ok:data?.ok===true}));
  if(data?.ok===true&&generation===swap20ListGeneration)swap20Lists.set(key,{data,expires:Date.now()+(swap20Index?3000:12000)});
  return data;
 }).catch(err=>{console.error('[SWAP20_LIST_PERF]',JSON.stringify({role:actor.role,source:'GAS',ms:Date.now()-started,ok:false,code:String(err?.message||'UNKNOWN').slice(0,90)}));throw err;}).finally(()=>{if(swap20ListInflight.get(key)===call)swap20ListInflight.delete(key);});
 swap20ListInflight.set(key,call);
 return call;
}
async function swap20FastPreview(actor,data){
 if(!runtime.isDev||process.env.AMS_SWAP20_FAST_PREVIEW_ENABLED!=='true'||!swap20DirectTransport)return null;
 const started=Date.now();
 try{
  const result=await swap20DirectTransport.preview(data);
  if(result?.ok===true){
   console.info('[SWAP20_FAST_PREVIEW]',JSON.stringify({role:actor.role,source:'FIRESTORE_PROVISIONAL',ms:Date.now()-started,eligible:result.eligible===true}));
   return result;
  }
  console.warn('[SWAP20_FAST_PREVIEW_FALLBACK]',JSON.stringify({ms:Date.now()-started,reason:'INCOMPLETE_OR_UNMIGRATED_PAIR'}));
 }catch(error){
  console.warn('[SWAP20_FAST_PREVIEW_FALLBACK]',JSON.stringify({ms:Date.now()-started,code:String(error?.message||error).slice(0,100)}));
 }
 return null;
}
async function swap20FastProposalRead(actor,operationId){
 if(!runtime.isDev||process.env.AMS_SWAP20_FAST_PROPOSAL_READ_ENABLED!=='true'||!swap20Index)return null;
 try{
  const p=await swap20Index.readProposal(operationId);
  if(!p)return null;
  console.info('[SWAP20_FAST_PROPOSAL_READ]',JSON.stringify({role:actor.role,operationId,source:'VERIFIED_FIRESTORE_INDEX'}));
  return {ok:true,readOnly:true,operationId:p.operationId,auditA:p.auditA,auditB:p.auditB,status:p.status,
   blocksA:p.blocksA,blocksB:p.blocksB,requiredAuditorUids:p.requiredAuditorUids,
   acknowledgedAuditorUids:p.acknowledgedAuditorUids,internalReason:p.internalReason||'',
   ecasComment:p.ecasComment||'',dateChanged:p.dateChanged===true,
   commitEnabled:false,journalStage:'UNVERIFIED',journalRequiresManualReview:true};
 }catch(error){
  console.error('[SWAP20_FAST_PROPOSAL_READ_FALLBACK]',String(error?.message||error).slice(0,130));
  return null;
 }
}
async function swap20GasOperation(actor,operation,data){
 if(!swap20Index||!['propose','withdraw','commit','respond'].includes(operation))
  return notificationGasCall(actor,operation,data,'externalswap20');
 const op=String(data.operationId||'');
 const started=Date.now();
 const acquired=await swap20Index.begin(op);
 if(!acquired){
  const state=await swap20Index.meta();
  console.error('[SWAP20_MUTATION_BLOCKED]',JSON.stringify({operation,operationId:op,indexStatus:state?.data?.status||'MISSING',indexOperationId:state?.data?.operationId||'',ms:Date.now()-started}));
  throw Error('SWAP_INDEX_NOT_READY_OR_BUSY');
 }
 console.info('[SWAP20_MUTATION_PERF]',JSON.stringify({operation,phase:'indexBegin',ms:Date.now()-started}));
 let result;
 try{result=await notificationGasCall(actor,operation,data,'externalswap20');}
 catch(e){
  console.error('[SWAP20_MUTATION_UNCERTAIN]',JSON.stringify({operation,operationId:op,phase:'gasTransport',ms:Date.now()-started,code:String(e?.message||e).slice(0,160)}));
  throw e;
 }
 if(result?.ok===true){
  if(!result._mirrorEvent||result._mirrorEvent.operationId!==op){
   console.error('[SWAP20_MUTATION_UNCERTAIN]',JSON.stringify({operation,operationId:op,phase:'missingCanonicalEvent',ms:Date.now()-started}));
   throw Error('SWAP_INDEX_CANONICAL_EVENT_MISSING');
  }
  try{
   if(swap20CanonicalProposalStore){
    const proposal=result._mirrorEvent;
    const prior=await swap20CanonicalProposalStore.read(op);
    if(!prior){
     if(operation!=='propose')throw Error('SWAP_CANONICAL_PROPOSAL_MISSING');
     const created=await swap20CanonicalProposalStore.create(proposal);
     if(!created.ok)throw Error('SWAP_CANONICAL_PROPOSAL_CREATE_CONFLICT');
    }else{
     const updated=await swap20CanonicalProposalStore.compareAndSet(op,prior.updateTime,proposal,()=>true);
     if(!updated.ok)throw Error('SWAP_CANONICAL_PROPOSAL_REVISION_CONFLICT');
    }
   }
   await swap20Index.finish(op,result._mirrorEvent);
  }
  catch(e){
   console.error('[SWAP20_MUTATION_UNCERTAIN]',JSON.stringify({operation,operationId:op,phase:'indexFinish',ms:Date.now()-started,code:String(e?.message||e).slice(0,160)}));
   throw e;
  }
 }else{
  await swap20Index.abort(op);
 }
 console.info('[SWAP20_MUTATION_PERF]',JSON.stringify({operation,phase:'complete',ms:Date.now()-started,ok:result?.ok===true,status:result?.status||'',error:result?.error||''}));
 return result;
}
async function swap20ManagerRequest(req,res,operation){
 if(!runtime.isDev&&!nativePlanningSwap){res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({ok:false,code:'SWAP_PRODUCTION_DISABLED'}));return;}
 const actor=await session(req,{firestoreRoster:!!nativePlanningSwap});
 if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
 if(operation==='canonicalGridDates'&&!nativePlanningSwap&&!swap20GridReadEnabled){res.writeHead(409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify({ok:false,code:'SWAP_DIRECT_GRID_DISABLED'}));return;}
 let originOk=false;
 try{const origin=new URL(String(req.headers.origin||''));originOk=origin.protocol==='https:'&&origin.host===String(req.headers.host||'');}catch{}
 if(!originOk){res.writeHead(403,{'cache-control':'no-store'});res.end('ORIGIN_REJECTED');return;}
 let raw='';
 for await(const chunk of req){raw+=chunk;if(raw.length>3000){res.writeHead(413);res.end('SWAP_REQUEST_TOO_LARGE');return;}}
 let body;
 try{body=JSON.parse(raw);}catch{res.writeHead(400);res.end('INVALID_JSON');return;}
 if(!body||typeof body!=='object'||Array.isArray(body)){res.writeHead(400);res.end('INVALID_SWAP_REQUEST');return;}
 const data={};
 if(operation==='preview'||operation==='propose'||operation==='diagnosePair'){
  data.auditA=String(body.auditA||'').trim();data.auditB=String(body.auditB||'').trim();
  if(!data.auditA||!data.auditB||data.auditA===data.auditB||
     data.auditA.length>140||data.auditB.length>140){res.writeHead(400);res.end('INVALID_SWAP_PAIR');return;}
 }
 if(operation==='propose'){
  data.operationId=String(body.operationId||'').trim();
  data.internalReason=String(body.internalReason||'').trim();
  data.ecasComment=String(body.ecasComment||'').trim();
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(data.operationId)||
     !data.internalReason||!data.ecasComment||data.internalReason.length>500||data.ecasComment.length>1000){
   res.writeHead(400);res.end('INVALID_SWAP_PROPOSAL');return;
  }
 }
 if(operation==='getProposal'||operation==='withdraw'||operation==='commit'){
  data.operationId=String(body.operationId||'').trim();
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(data.operationId)){res.writeHead(400);res.end('INVALID_SWAP_OPERATION_ID');return;}
 }
 // Exclusive DEV ownership: never fall back to GAS if direct route was requested
 // but its safety preconditions are not fulfilled.
 if(operation!=='canonicalGridDates'&&operation!=='listPending'&&!(swap20ProposalRouteEnabled&&['propose','getProposal'].includes(operation))&&!nativePlanningSwap&&swap20DirectRequested&&!swap20DirectRouteEnabled){
  res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify({ok:false,code:'SWAP_DIRECT_CUTOVER_NOT_READY'}));
  return;
 }
 const swap20RequestStarted=Date.now();
 const result=nativePlanningSwap?(operation==='canonicalGridDates'?{ok:true,rows:[]}:await operationalFirestoreBoundary.run('native-planning-swap',()=>nativePlanningSwap(operation,data,actor))):operation==='eligibleAudits'
  ?(swap20DirectRouteEnabled?await swap20DirectTransport.eligibleAuditIds({actor}):{ok:false,code:'SWAP_DIRECT_SELECTION_DISABLED'})
  :operation==='diagnosePair'
   ?(swap20DirectRouteEnabled?await swap20DirectTransport.diagnosePair({...data,actor}):{ok:false,code:'SWAP_DIRECT_SELECTION_DISABLED'})
   :operation==='canonicalGridDates'
   ?await swap20DirectTransport.canonicalGridDates({actor})
   :operation==='listPending'
  ?(swap20GridReadEnabled?await swap20DirectTransport.list({actor}):planningAtomicEnabled||swap20DirectRequested?{ok:false,code:'SWAP_DIRECT_LIST_DISABLED'}:await swap20ReadList(actor))
  :operation==='preview'
   ?(swap20DirectRouteEnabled?await swap20DirectTransport.preview(data):(await swap20FastPreview(actor,data))||await swap20GasOperation(actor,operation,data))
   :operation==='propose'&&(swap20DirectRouteEnabled||swap20ProposalRouteEnabled)
   ?await swap20DirectTransport.propose({...data,actor})
   :operation==='propose'&&planningAtomicEnabled
   ?{ok:false,code:'SWAP_DIRECT_PROPOSE_DISABLED'}
   :operation==='getProposal'&&(swap20DirectRouteEnabled||swap20ProposalRouteEnabled)
   ?await swap20DirectTransport.getProposal({...data,actor})
   :operation==='getProposal'&&planningAtomicEnabled
   ?{ok:false,code:'SWAP_DIRECT_GET_PROPOSAL_DISABLED'}
   :operation==='getProposal'
   ?await swap20GasOperation(actor,operation,data)
   :operation==='withdraw'&&swap20DirectRouteEnabled
   ?await swap20DirectTransport.withdraw({operationId:data.operationId,actor})
   :operation==='commit'&&swap20DirectRouteEnabled
   ?await swap20DirectTransport.commit({operationId:data.operationId,actor})
   :await swap20GasOperation(actor,operation,data);
 // Status is read-only: expose the separate index write gate so that
 // canonical CONFIRMED/NOT_STARTED cannot be mistaken for end-to-end readiness.
 if(operation==='getProposal'&&!nativePlanningSwap&&!swap20DirectRouteEnabled&&!swap20ProposalRouteEnabled&&result?.ok===true&&swap20Index){
  try{const indexState=await swap20Index.meta();result.indexStatus=indexState?.data?.status||'MISSING';result.indexOperationId=indexState?.data?.operationId||'';result.commitEnabled=result.commitEnabled===true&&result.indexStatus==='READY';}
  catch(err){result.indexStatus='UNAVAILABLE';result.commitEnabled=false;console.error('[SWAP20_INDEX_STATUS_FAILED]',String(err?.message||err).slice(0,140));}
 }
 if(['propose','withdraw','commit'].includes(operation)&&result?.ok===true){
  swap20InvalidateLists();
  if(nativePlanningSwap&&operation==='commit')planningCache.invalidate();
  if(!nativePlanningSwap&&!planningAtomicEnabled)await swap20InvalidateMirror(actor);
 }
 if(operation==='canonicalGridDates')console.info('[SWAP_CANONICAL_GRID_DIAG]',JSON.stringify({ok:result?.ok===true,returnedRows:Array.isArray(result?.rows)?result.rows.length:-1,ms:Date.now()-swap20RequestStarted,revision:process.env.K_REVISION||'UNAVAILABLE'}));
 console.info('[SWAP20_REQUEST_PERF]',JSON.stringify({role:'manager',operation,ms:Date.now()-swap20RequestStarted,ok:result?.ok===true}));
 res.writeHead(result?.ok===true?200:409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
 res.end(JSON.stringify(Object.fromEntries(Object.entries(result||{}).filter(([k])=>k!=='_mirrorEvent'))));return;
}
// Auditor SWAP 2.0 inbox and ACK. UID is resolved independently by GAS.
async function swap20AuditorRequest(req,res,operation){
 if(!runtime.isDev&&!nativePlanningSwap){res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({ok:false,code:'SWAP_PRODUCTION_DISABLED'}));return;}
 const actor=await session(req,{firestoreRoster:true});
 if(!actor||actor.role!=='auditor'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Auditor session required');return;}
 let originOk=false;
 try{const origin=new URL(String(req.headers.origin||''));originOk=origin.protocol==='https:'&&origin.host===String(req.headers.host||'');}catch{}
 if(!originOk){res.writeHead(403,{'cache-control':'no-store'});res.end('ORIGIN_REJECTED');return;}
 let raw='';
 for await(const chunk of req){raw+=chunk;if(raw.length>1200){res.writeHead(413);res.end('SWAP_RESPONSE_TOO_LARGE');return;}}
 let body;
 try{body=JSON.parse(raw);}catch{res.writeHead(400);res.end('INVALID_JSON');return;}
 if(!body||typeof body!=='object'||Array.isArray(body)){res.writeHead(400);res.end('INVALID_SWAP_REQUEST');return;}
 const data={};
 if(operation==='respond'){
  data.operationId=String(body.operationId||'').trim();
  data.decision=String(body.decision||'').trim().toUpperCase();
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(data.operationId)||
     !['ACKNOWLEDGE','DECLINE'].includes(data.decision)){
   res.writeHead(400);res.end('INVALID_AUDITOR_SWAP_RESPONSE');return;
  }
 }
 if(operation!=='listPending'&&!nativePlanningSwap&&swap20DirectRequested&&!swap20DirectRouteEnabled){
  res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify({ok:false,code:'SWAP_DIRECT_CUTOVER_NOT_READY'}));return;
 }
 const swap20RequestStarted=Date.now();
 const result=nativePlanningSwap?(operation==='canonicalGridDates'?{ok:true,rows:[]}:await operationalFirestoreBoundary.run('native-planning-swap',()=>nativePlanningSwap(operation,data,actor))):operation==='listPending'
  ?(swap20GridReadEnabled?await swap20DirectTransport.list({actor}):planningAtomicEnabled||swap20DirectRequested?{ok:false,code:'SWAP_DIRECT_LIST_DISABLED'}:await swap20ReadList(actor))
  :operation==='respond'&&swap20DirectRouteEnabled
   ?await swap20DirectTransport.respond({...data,actor})
   :await swap20GasOperation(actor,operation,data);
 if(operation==='respond'&&result?.ok===true){swap20InvalidateLists();if(!nativePlanningSwap)await swap20InvalidateMirror(actor);}
 console.info('[SWAP20_REQUEST_PERF]',JSON.stringify({role:'auditor',operation,ms:Date.now()-swap20RequestStarted,ok:result?.ok===true}));
 res.writeHead(result?.ok===true?200:409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
 res.end(JSON.stringify(Object.fromEntries(Object.entries(result||{}).filter(([k])=>k!=='_mirrorEvent'))));return;
}
async function notificationPreviewOrSend(req,res,operation){
 const actor=await session(req);if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
 const origin=String(req.headers.origin||''),host=String(req.headers.host||'');
 if(!origin||new URL(origin).host!==host||!origin.startsWith('https://')){res.writeHead(403);res.end();return;}
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1024){res.writeHead(413);res.end();return;}}
 let body;try{body=JSON.parse(raw);}catch{res.writeHead(400);res.end();return;}
 const eventKey=String(body.eventKey||'').trim().toUpperCase();
 if(!/^[A-Z][A-Z0-9_]{1,100}$/.test(eventKey)){res.writeHead(400);res.end();return;}
 if(operation==='preview'&&notificationPreviewFirestore){
  const preview=await previewFirestoreNotification20({store:notificationPreviewFirestore,eventKey});
  res.writeHead(preview?200:409,{'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify(preview?{ok:true,preview}:{ok:false,error:'UNKNOWN_NOTIFICATION_EVENT'}));
  return;
 }
 if(operation==='sendTest'&&notificationTestFirestore){
  const apiKey=process.env.AMS_DEV_NOTIFICATION_RESEND_API_KEY;
  const testRecipient=process.env.AMS_DEV_MODEL_C_TEST_RECIPIENTS;
  if(!apiKey||!testRecipient){
   res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({ok:false,error:'DEV_TEST_PROVIDER_UNAVAILABLE'}));return;
  }
  const dedupeKey=createHash('sha256').update('preview-test:'+randomUUID()).digest('hex');
  const result=await sendFirestoreNotificationTest20({store:notificationTestFirestore,eventKey,apiKey,testRecipient,dedupeKey});
  res.writeHead(result.deliveryStatus==='UNCONFIRMED'?202:result.ok?200:409,{'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify(result));return;
 }
 let data;
 try{data=await notificationGasCall(actor,operation,{eventKey});}
 catch(err){
  if(operation==='sendTest'&&/^NOTIFICATION_GAS_(HTTP_404_REDIRECT_GET|INVALID_RESPONSE_|TRANSPORT_)/.test(String(err.message||''))){
   res.writeHead(202,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({ok:true,deliveryStatus:'UNCONFIRMED',message:'The test request reached GAS but its response could not be verified. Email may have been sent. Check the receiving inbox before trying again.'}));
   return;
  }
  throw err;
 }
 res.writeHead(data.ok?200:409,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));
}
async function notificationDevModeMutation(req,res){
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
 const origin=String(req.headers.origin||''),host=String(req.headers.host||'');
 if(!origin||new URL(origin).host!==host||!origin.startsWith('https://')){res.writeHead(403);res.end('ORIGIN_REJECTED');return;}
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1024){res.writeHead(413);res.end();return;}}
 let body;try{body=JSON.parse(raw);}catch{res.writeHead(400);res.end('INVALID_JSON');return;}
 const mode=String(body.mode||''),expected=String(body.expected||'');
 if(!['OFF','DRY_RUN','TEST_TO_SELF'].includes(mode)||!['OFF','DRY_RUN','TEST_TO_SELF'].includes(expected)){res.writeHead(400);res.end('INVALID_DEV_MODE');return;}
 const input={actor,kind:'devMode',key:'DEV_NOTIFICATION_MODE',value:mode,expected};
 const data=notificationConfigFirestore?await commitFirestoreNotificationScalar20({store:notificationConfigFirestore,...input}):
  planningAtomicNotificationScalar?await planningAtomicNotificationScalar.commit(input):await notificationGasCall(actor,'updateDevMode',{mode,expected});
 res.writeHead(data.ok?200:409,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));
}
async function notificationRuleMutation(req,res){
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
 const origin=String(req.headers.origin||''),host=String(req.headers.host||'');
 let validOrigin=false;try{const u=new URL(origin);validOrigin=u.protocol==='https:'&&u.host===host;}catch{}
 if(!validOrigin){res.writeHead(403);res.end('ORIGIN_REJECTED');return;}
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048){res.writeHead(413);res.end();return;}}
 let body;try{body=JSON.parse(raw);}catch{res.writeHead(400);res.end('INVALID_JSON');return;}
 const key=String(body.ruleKey||'').trim().toUpperCase(),value=body.value,expected=body.expected;
 const editable=new Set(['COMING_UP_DAYS','PENDING_PLANNING_UPCOMING_DAYS','PENDING_PLANNING_URGENT_DAYS','PENDING_PLANNING_CRITICAL_DAYS','WEEKLY_MANAGER_SEND_DAY','WEEKLY_MANAGER_SEND_HOUR','WEEKLY_AUDITOR_SEND_DAY','WEEKLY_AUDITOR_SEND_HOUR','COMMENT_ALLOWED_AUDIT_APPROVED','COMMENT_ALLOWED_AUDIT_ACCEPTED','COMMENT_ALLOWED_AUDIT_COMPLETED','COMMENT_ALLOWED_AUDIT_CANCELLED_BY_AUDITOR']);
 if(!editable.has(key)||typeof value!=='string'||typeof expected!=='string'||value.length>30||expected.length>30){res.writeHead(400);res.end('INVALID_RULE_MUTATION');return;}
 const input={actor,kind:'rule',key,value,expected};
 const data=notificationConfigFirestore?await commitFirestoreNotificationScalar20({store:notificationConfigFirestore,...input}):
  planningAtomicNotificationScalar?await planningAtomicNotificationScalar.commit(input):await notificationGasCall(actor,'updateRule',{ruleKey:key,value,expected});
 res.writeHead(data.ok?200:409,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));
}
async function notificationDigestBufferMutation(req,res){
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
 let validOrigin=false;try{const origin=new URL(String(req.headers.origin||''));validOrigin=origin.protocol==='https:'&&origin.host===String(req.headers.host||'');}catch{}
 if(!validOrigin){res.writeHead(403);res.end('ORIGIN_REJECTED');return;}
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048){res.writeHead(413);res.end();return;}}
 let body;try{body=JSON.parse(raw);}catch{res.writeHead(400);res.end('INVALID_JSON');return;}
 const key=String(body.eventKey||'').trim().toUpperCase(),minutes=body.minutes,expected=body.expected;
 const valid=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=1440;
 if(!/^[A-Z][A-Z0-9_]{1,100}$/.test(key)||!valid(minutes)||!valid(expected)||(/^CB_EXTENSION_(APPLIED|UNDONE)$/.test(key)&&minutes<10)){res.writeHead(400);res.end('INVALID_BUFFER_MUTATION');return;}
 const data=notificationConfigFirestore?await commitFirestoreNotificationEvent20({store:notificationConfigFirestore,
  actor,key,field:'BUFFER_MINUTES',value:minutes,expected}):await notificationGasCall(actor,'updateDigestBuffer',{eventKey:key,minutes,expected});
 res.writeHead(data.ok?200:409,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));
}
async function notificationEventMutation(req,res){
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
 const origin=String(req.headers.origin||'');
 const host=String(req.headers.host||'');
 if(!origin||new URL(origin).host!==host||!origin.startsWith('https://')){res.writeHead(403);res.end('ORIGIN_REJECTED');return;}
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>4096){res.writeHead(413);res.end();return;}chunks.push(chunk);}
 let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{res.writeHead(400);res.end('INVALID_JSON');return;}
 const key=String(body.eventKey||'').trim().toUpperCase(),field=String(body.field||'');
 if(!/^[A-Z][A-Z0-9_]{1,100}$/.test(key)||!['ACTIVE','SEND_EMAIL'].includes(field)||typeof body.value!=='boolean'||typeof body.expected!=='boolean'){res.writeHead(400);res.end('INVALID_MUTATION');return;}
 if(notificationConfigFirestore){
  const data=await commitFirestoreNotificationEvent20({store:notificationConfigFirestore,
   actor,key,field,value:body.value,expected:body.expected});
  res.writeHead(data.ok?200:409,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));return;
 }
 let eventGateLock=null,eventWriteAttempted=false,eventReadbackVerified=false;
 try{
 if(planningAtomicEnabled){
  if(!planningGlobalGate)throw Error('NOTIFICATION_EVENT_ATOMIC_GATE_MISSING');
  const operationId=createHash('sha256').update(JSON.stringify({key,field,value:body.value,expected:body.expected,actorId:actor.auditorId})).digest('hex');
  eventGateLock=await planningGlobalGate.acquire({operationId,actorId:String(actor.auditorId),kind:'ATOMIC_NOTIFICATION_EVENT_SERIALIZED'});
 }
 const range="'Notification_Config'!A1:AZ500";
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/';
 const headers={authorization:'Bearer '+await getToken()};
 const read=await fetch(base+encodeURIComponent(range),{headers});
 if(!read.ok)throw Error('NOTIFICATION_CONFIG_READ_FAILED');
 const rows=(await read.json()).values||[];
 const h=(rows[0]||[]).map(x=>String(x||'').toUpperCase().replace(/[^A-Z0-9]/g,''));
 const keyCol=h.indexOf('EVENTKEY'),col=h.indexOf(field.replace(/[^A-Z0-9]/g,''));
 if(keyCol<0||col<0)throw Error('NOTIFICATION_SCHEMA_MISMATCH');
 const matches=rows.slice(1).map((r,i)=>({r,i})).filter(x=>String(x.r[keyCol]||'').trim().toUpperCase()===key);
 if(matches.length!==1){res.writeHead(409);res.end('EVENT_NOT_UNIQUE');return;}
 const current=['YES','TRUE','1','ON'].includes(String(matches[0].r[col]||'').toUpperCase());
 if(current!==body.expected){res.writeHead(409);res.end('RELOAD_REQUIRED');return;}
 eventWriteAttempted=true;
 const data=await notificationGasCall(actor,'updateEvent',{eventKey:key,changes:{[field]:body.value},expected:{[field]:body.expected}});
 if(data.ok===true){
  const afterResponse=await fetch(base+encodeURIComponent(range),{headers,signal:AbortSignal.timeout(12000)});
  if(!afterResponse.ok)throw Error('NOTIFICATION_EVENT_READBACK_FAILED');
  const afterRows=(await afterResponse.json()).values||[];
  const afterHeader=(afterRows[0]||[]).map(x=>String(x||'').toUpperCase().replace(/[^A-Z0-9]/g,''));
  const afterKeyCol=afterHeader.indexOf('EVENTKEY'),afterCol=afterHeader.indexOf(field.replace(/[^A-Z0-9]/g,''));
  if(afterKeyCol<0||afterCol<0)throw Error('NOTIFICATION_EVENT_READBACK_SCHEMA');
  const afterMatches=afterRows.slice(1).filter(row=>String(row[afterKeyCol]||'').trim().toUpperCase()===key);
  const actual=afterMatches.length===1&&['YES','TRUE','1','ON'].includes(String(afterMatches[0][afterCol]||'').toUpperCase());
  if(afterMatches.length!==1||actual!==body.value)throw Error('NOTIFICATION_EVENT_READBACK_MISMATCH');
  eventReadbackVerified=true;
 }else{
  // A rejected CAS can safely unlock only after an independent unchanged read.
  const afterResponse=await fetch(base+encodeURIComponent(range),{headers,signal:AbortSignal.timeout(12000)});
  if(!afterResponse.ok)throw Error('NOTIFICATION_EVENT_REJECTED_READBACK_FAILED');
  const afterRows=(await afterResponse.json()).values||[];
  const afterHeader=(afterRows[0]||[]).map(x=>String(x||'').toUpperCase().replace(/[^A-Z0-9]/g,''));
  const afterKeyCol=afterHeader.indexOf('EVENTKEY'),afterCol=afterHeader.indexOf(field.replace(/[^A-Z0-9]/g,''));
  const afterMatches=afterRows.slice(1).filter(row=>String(row[afterKeyCol]||'').trim().toUpperCase()===key);
  if(afterKeyCol<0||afterCol<0||afterMatches.length!==1||
   ['YES','TRUE','1','ON'].includes(String(afterMatches[0][afterCol]||'').toUpperCase())!==current)
   throw Error('NOTIFICATION_EVENT_REJECTED_WRITE_UNCERTAIN');
  eventReadbackVerified=true;
 }
 if(eventGateLock){
  await planningGlobalGate.release({token:eventGateLock.token,verified:true,proof:'NOTIFICATION_EVENT_READBACK_VERIFIED'});
  eventGateLock=null;
 }
 res.writeHead(data.ok?200:409,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));
 }finally{
  if(eventGateLock){
   if(eventWriteAttempted&&!eventReadbackVerified)
    await planningGlobalGate.uncertain({token:eventGateLock.token,reason:'NOTIFICATION_EVENT_WRITE_UNCONFIRMED'});
   else await planningGlobalGate.release({token:eventGateLock.token,verified:true,proof:'NOTIFICATION_EVENT_NO_WRITE_ATTEMPT'});
  }
 }
}
async function notificationCbSettingMutation(req,res){
 if(!runtime.isDev){res.writeHead(404);res.end('Not found');return;}
 const actor=await session(req);
 if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager session required');return;}
 let authorized=false;
 try{const origin=new URL(String(req.headers.origin||''));authorized=origin.protocol==='https:'&&origin.host===String(req.headers.host||'');}catch{}
 if(!authorized){res.writeHead(403);res.end('ORIGIN_REJECTED');return;}
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384){res.writeHead(413);res.end('REQUEST_TOO_LARGE');return;}}
 let body;try{body=JSON.parse(raw)}catch{res.writeHead(400);res.end('INVALID_JSON');return;}
 const kind=String(body.kind||''),id=String(body.id||'').trim(),field=String(body.field||''),value=body.value,expected=body.expected;
 const allowed=kind==='body'?['Notification_Email','Email_Verified','Notification_Enabled']:kind==='template'?['SUBJECT_TEMPLATE','TEXT_BODY']:[];
 const idPattern=kind==='body'?/^[A-Z][A-Z0-9_-]{1,60}$/:/^CB_EXTENSION_NOTIFICATION$/;
 if(!allowed.includes(field)||!idPattern.test(id)||typeof value!=='string'||typeof expected!=='string'||value.length>8000||expected.length>8000){
  res.writeHead(400);res.end('CB_SETTING_INPUT_INVALID');return;
 }
 if(kind==='body'){
  if(field==='Notification_Email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())){res.writeHead(400);res.end('CB_EMAIL_INVALID');return;}
  if(field!=='Notification_Email'&&!['TRUE','FALSE'].includes(value)){res.writeHead(400);res.end('CB_BOOLEAN_INVALID');return;}
 }else{
  if(!value.trim()||(field==='SUBJECT_TEMPLATE'&&value.length>200)||value.includes('<script')){res.writeHead(400);res.end('CB_TEMPLATE_INVALID');return;}
  const placeholders=[...value.matchAll(/\{\{([A-Z_]+)\}\}/g)].map(x=>x[1]);
  if(placeholders.some(x=>!['CERTIFICATION_BODY_NAME','COMPANY_NAME','SCOPE_NAME','BASE_EXPIRY','EFFECTIVE_EXPIRY','PREVIOUS_EXPIRY','PREVIOUS_WINDOW_FROM','PREVIOUS_WINDOW_TO','NEW_WINDOW_FROM','NEW_WINDOW_TO','CHANGED_AT','ACTION_LABEL','ACTION_DESCRIPTION'].includes(x))){
   res.writeHead(400);res.end('CB_TEMPLATE_PLACEHOLDER_INVALID');return;
  }
 }
 if(notificationConfigFirestore){
  const table=kind==='body'?'certification_bodies':'notification_templates';
  const {headers,rows,meta}=await notificationConfigFirestore.readTable(table);
  const record=rows.find(row=>row.key===id),column=headers.indexOf(field);
  if(!record||column<0){res.writeHead(409);res.end('CB_SETTING_RECORD_NOT_UNIQUE');return;}
  const current=String(record.cells[column]??'');
  if(current!==expected){res.writeHead(409);res.end('CB_SETTING_STALE_RELOAD_REQUIRED');return;}
  const emailRequiresReverification=kind==='body'&&field==='Notification_Email'&&value!==current;
  if(value!==current){
   const cells=[...record.cells],changes=[{field,old:current,newValue:value}];
   cells[column]=value;
   const at=new Date().toISOString();
   if(emailRequiresReverification){
    const verified=headers.indexOf('Email_Verified');
    if(verified<0)throw Error('CB_VERIFICATION_SCHEMA_MISSING');
    changes.push({field:'Email_Verified',old:String(cells[verified]??''),newValue:'FALSE'});
    cells[verified]='FALSE';
   }
   const updated=headers.indexOf(kind==='body'?'Updated_At':'LAST_UPDATED');
   if(updated>=0)cells[updated]=at;
   try{
    await notificationConfigFirestore.commitChanges([{table,meta,headers,rowCount:rows.length,
     writer:'CLOUD_RUN_NOTIFICATION_ADMIN',puts:[{row:{...record,cells}}]}],
     {auditEvent:{id:'NOTIFICATION_CB_'+randomUUID(),actorUid:actor.auditorId,entityUid:id,
      action:'NOTIFICATION_CB_EDIT',at,changes}});
   }catch(error){
    if(error.message==='REFERENCE_FIRESTORE_CONFLICT'){res.writeHead(409);res.end('CB_SETTING_STALE_RELOAD_REQUIRED');return;}
    throw error;
   }
  }
  res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
  res.end(JSON.stringify({ok:true,kind,id,field,emailRequiresReverification}));return;
 }
 // The legacy Sheets writer uses the shared planning gate.
 let configWriteGateLock=null,configWriteAttempted=false,configReadbackVerified=false;
 try{
 if(planningAtomicEnabled){
  if(!planningGlobalGate)throw Error('CB_SETTING_ATOMIC_GATE_MISSING');
  const operationId=createHash('sha256').update(JSON.stringify({kind,id,field,value,expected,actorId:actor.auditorId})).digest('hex');
  configWriteGateLock=await planningGlobalGate.acquire({operationId,actorId:String(actor.auditorId),kind:'ATOMIC_CB_SETTING_SERIALIZED'});
 }
 const sheet=kind==='body'?'Certification_Bodies':'Notification_Templates',key=kind==='body'?'Certification_Body_ID':'TEMPLATE_KEY';
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/';
 const authorization='Bearer '+await getToken(),url=base+encodeURIComponent("'"+sheet+"'!A1:AZ1000");
 const fetched=await fetch(url,{headers:{authorization},signal:AbortSignal.timeout(12000)});
 if(!fetched.ok)throw Error('CB_SETTING_SOURCE_UNAVAILABLE');
 const rows=(await fetched.json()).values||[],h=(rows[0]||[]).map(x=>String(x||'').trim());
 const index=h.indexOf(field),identity=h.indexOf(key);
 if(index<0||identity<0)throw Error('CB_SETTING_SCHEMA_MISSING');
 const matched=rows.slice(1).map((r,i)=>({r,row:i+2})).filter(x=>String(x.r[identity]||'').trim()===id);
 if(matched.length!==1){res.writeHead(409);res.end('CB_SETTING_RECORD_NOT_UNIQUE');return;}
 const current=String(matched[0].r[index]??'');
 if(current!==expected){res.writeHead(409);res.end('CB_SETTING_STALE_RELOAD_REQUIRED');return;}
 const col=n=>{let out='';for(n++;n;n=Math.floor((n-1)/26))out=String.fromCharCode(65+(n-1)%26)+out;return out;};
 const updates=[{range:"'"+sheet+"'!"+col(index)+matched[0].row,values:[[value]]}];
 if(kind==='body'&&field==='Notification_Email'&&value!==expected){
  const verifiedIndex=h.indexOf('Email_Verified');
  if(verifiedIndex<0)throw Error('CB_VERIFICATION_SCHEMA_MISSING');
  updates.push({range:"'"+sheet+"'!"+col(verifiedIndex)+matched[0].row,values:[['FALSE']]});
 }
 if(kind==='body'){
  const updatedIndex=h.indexOf('Updated_At');
  if(updatedIndex>=0)updates.push({range:"'"+sheet+"'!"+col(updatedIndex)+matched[0].row,values:[[new Date().toISOString()]]});
 }
 const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values:batchUpdate';
 configWriteAttempted=true;
 const committed=await fetch(endpoint,{method:'POST',headers:{authorization,'content-type':'application/json'},
  body:JSON.stringify({valueInputOption:'RAW',data:updates}),signal:AbortSignal.timeout(12000)});
 if(!committed.ok)throw Error('CB_SETTING_WRITE_FAILED');
 const checked=await fetch(base+encodeURIComponent("'"+sheet+"'!"+col(index)+matched[0].row),{headers:{authorization},signal:AbortSignal.timeout(12000)});
 if(!checked.ok||String(((await checked.json()).values||[])[0]?.[0]??'')!==value)throw Error('CB_SETTING_READBACK_NOT_CONFIRMED');
 if(kind==='body'&&field==='Notification_Email'&&value!==expected){
  const verifiedIndex=h.indexOf('Email_Verified');
  const verify=await fetch(base+encodeURIComponent("'"+sheet+"'!"+col(verifiedIndex)+matched[0].row),{headers:{authorization},signal:AbortSignal.timeout(12000)});
  if(!verify.ok||String(((await verify.json()).values||[])[0]?.[0]??'').toUpperCase()!=='FALSE')
   throw Error('CB_SETTING_EMAIL_VERIFICATION_READBACK_FAILED');
 }
 configReadbackVerified=true;
 if(configWriteGateLock){
  await planningGlobalGate.release({token:configWriteGateLock.token,verified:true,proof:'CB_SETTING_SHEETS_READBACK_VERIFIED'});
  configWriteGateLock=null;
 }
 console.info('[CB_NOTIFICATION_CONFIG_CHANGED]',JSON.stringify({kind,id,field,actor:actor.auditorId||actor.email,changed:value!==expected}));
 res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
 res.end(JSON.stringify({ok:true,kind,id,field,emailRequiresReverification:kind==='body'&&field==='Notification_Email'&&value!==expected}));
 }finally{
  if(configWriteGateLock){
   if(configWriteAttempted&&!configReadbackVerified)
    await planningGlobalGate.uncertain({token:configWriteGateLock.token,reason:'CB_SETTING_SHEETS_WRITE_UNCONFIRMED'});
   else
    await planningGlobalGate.release({token:configWriteGateLock.token,verified:true,
     proof:configReadbackVerified?'CB_SETTING_SHEETS_READBACK_VERIFIED':'CB_SETTING_NO_WRITE_ATTEMPT'});
  }
 }
}
async function proxy(req,res,bufferedBody){
 const writerPath=new URL(req.url||'/','http://localhost').pathname;
 // The R12..R5 localhost proxies replace Host, breaking the strict R4
 // same-origin guards on these two DEV-only manager actions. Route only
 // these verified, authenticated-in-R4 actions directly to R4 (port+9).
 // No other API path skips the existing proxy chain.
 const directDevManagerWrite=runtime.isDev&&req.method==='POST'&&
  (writerPath==='/api/v1/manager/self-planning-direct'||
   writerPath==='/api/v1/manager/extension-obligation-command');
 const url='http://127.0.0.1:'+(directDevManagerWrite?port+9:innerPort)+(req.url||'/');
 const headers={...req.headers};delete headers.host;delete headers.connection;delete headers['content-length'];
 // Narrow preflight browser authentication adapter. The public tag Origin
 // must exactly match Host; only login/logout POST is forwarded with the
 // canonical DEV Origin required by the R5 authentication bridge. No business
 // writer, API mutation or cross-origin request receives this exception.
 const preflightHost='preflight---ams-fase12-dev-zwtcar7xpa-ew.a.run.app';
 const recoveryHost='r1-recovery---ams-fase12-dev-zwtcar7xpa-ew.a.run.app';
 const preflightAuthRoutes=new Set(['/auth/otp/request','/auth/otp/verify','/auth/dev-login','/auth/logout']);
 const noMailCandidateHost='savep0-a4327095-nomail---ams-fase12-dev-zwtcar7xpa-ew.a.run.app';
 const noMailAuthRoutes=new Set(['/auth/otp/request','/auth/otp/verify','/auth/logout']);
 const requestHost=String(req.headers.host||'').toLowerCase();
 const emailTestAuthRoute=runtime.isDev&&requestHost==='auditor-email-test---'+new URL(runtime.origin).hostname&&
  Boolean(process.env.AMS_DEV_AUDITOR_EMAIL_TEST_UID)&&['/auth/dev-login','/auth/logout'].includes(writerPath);
 const existingPreflightAuthRoute=[preflightHost,recoveryHost].includes(requestHost)&&preflightAuthRoutes.has(writerPath);
 const noMailCandidateAuthRoute=requestHost===noMailCandidateHost&&noMailAuthRoutes.has(writerPath);
 if(runtime.isDev&&req.method==='POST'&&(emailTestAuthRoute||
    process.env.AMS_DEV_PREFLIGHT_READONLY_BROWSER_ENABLED==='true'&&(existingPreflightAuthRoute||noMailCandidateAuthRoute))){
  const expectedPreflightOrigin='https://'+requestHost;
  const requestOrigin=String(req.headers.origin||'');
  // The login HTML deliberately uses Referrer-Policy: no-referrer.
  // Native HTML forms can consequently submit Origin: null or omit Origin.
  // Protected Fetch Metadata proves a same-origin top-level browser form
  // navigation; only the DEV login route can use this narrow exception.
  const samePreflightForm=(existingPreflightAuthRoute||emailTestAuthRoute)&&writerPath==='/auth/dev-login'&&
   (!requestOrigin||requestOrigin==='null')&&
   String(req.headers['sec-fetch-site']||'')==='same-origin'&&
   String(req.headers['sec-fetch-mode']||'')==='navigate'&&
   String(req.headers['sec-fetch-dest']||'')==='document';
  if(requestOrigin!==expectedPreflightOrigin&&!samePreflightForm){
   res.writeHead(403,{'cache-control':'no-store'});res.end('PREFLIGHT_AUTH_ORIGIN_FORBIDDEN');return;
  }
  // R5 accepts an absent Origin but checks any supplied Origin against its
  // independently configured AUTH_ORIGIN. The browser Origin has already
  // been strictly verified here. Do not invent a canonical Origin: it can
  // differ from the historical R5 DEV_ALLOWED_ORIGIN in deployed revisions.
  // Strip it only on explicitly allowlisted authentication paths.
  delete headers.origin;
 }
 const init={method:req.method,headers,redirect:'manual'};
 if(bufferedBody!==undefined)init.body=bufferedBody;
 else if(!['GET','HEAD'].includes(req.method)){const chunks=[];for await(const c of req)chunks.push(c);init.body=Buffer.concat(chunks);}
 if(directDevManagerWrite){
  // Validate the browser's same-origin pair at the public entrypoint, then
  // forward that exact pair to the R4 self-planning guard via localhost.
  let origin;
  try{origin=new URL(String(req.headers.origin||''));}catch{}
  const externalHost=String(req.headers.host||'').trim();
  const knownDevOrigin=runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'
    &&['https://ams-fase12-dev-zwtcar7xpa-ew.a.run.app',
        'https://ams-fase12-dev-510075419067.europe-west1.run.app',
        'https://scope-test---ams-fase12-dev-zwtcar7xpa-ew.a.run.app'].includes(origin?.origin);
   if(req.method!=='POST'||!origin||origin.protocol!=='https:'||
      (origin.host!==externalHost&&!knownDevOrigin)){
   res.writeHead(403,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({ok:false,error:'ORIGIN_FORBIDDEN'}));return;
  }
  headers.host=externalHost;
  headers.origin=origin.origin;
 }
 enforcePlanningAtomicCutover20({enabled:planningAtomicEnabled,method:req.method,path:writerPath});
 if((planningAuthorityEnabled||planningAtomicEnabled)&&req.method==='POST'&&/^\/api\/v1\/(?:manager\/(?:approve-direct|accept-direct|reject-direct|cancel-direct|complete-direct|action|auditor-management\/audit\/transfer)|internal\/auditor\/complete-direct|auditor\/action)$/.test(writerPath))throw Error('PLANNING_AUTHORITY_WRITER_NOT_MIGRATED');
 let planningLease=null,planningLeaseActor=null,planningForwarded=false,planningWriteConfirmed=false,planningIntent=null,planningProjectionVerified=false,planningGlobalLock=null;
 try{
 if(runtime.isDev&&req.method==='POST'&&new URL(req.url||'/','http://localhost').pathname==='/api/v1/planning/direct-commit'){
  const actor=await session(req);
  if(!actor)throw Error('PLANNING_SESSION_REQUIRED');
  if((init.body?.length||0)>65536)throw Error('PLANNING_BODY_TOO_LARGE');
  let body;try{body=JSON.parse(init.body?.toString('utf8')||'{}');}catch{throw Error('PLANNING_BODY_INVALID');}
  if(!['manager','auditor'].includes(actor.role))throw Error('PLANNING_ROLE_FORBIDDEN');
  const suppliedAuditorId=body.auditorUid??body.auditorId,
   requestedAuditorId=String(actor.role==='auditor'?actor.auditorId:(suppliedAuditorId||'')).trim();
  if(!requestedAuditorId||actor.role==='auditor'&&suppliedAuditorId!==undefined&&String(suppliedAuditorId).trim()!==requestedAuditorId)
   throw Error('PLANNING_AUDITOR_UID_REQUIRED');
  const candidates=(await getPlanningRoster()).filter(x=>x.role==='auditor'&&String(x.auditorId||'').trim()===requestedAuditorId&&x.active!==false);
  if(candidates.length!==1)throw Error('PLANNING_AUDITOR_UID_UNRESOLVED');
  if(actor.role==='auditor'&&actor.auditorId!==candidates[0].auditorId)throw Error('PLANNING_AUDITOR_IDENTITY_MISMATCH');
  const email=String(candidates[0].email||'').trim().toLowerCase();
  if(!email)throw Error('PLANNING_AUDITOR_EMAIL_UNRESOLVED');
  body={...body,auditorUid:requestedAuditorId,auditorEmail:email};
  planningLeaseActor={role:actor.role,id:actor.auditorId};
  planningLease=await service.acquirePlanningLease({actor:planningLeaseActor,auditorId:candidates[0].auditorId,auditId:String(body.auditId||'').trim(),auditorEmail:email,plannedBlocks:body.blocks});
  const doc=planningLease.document;
  if(!Number.isSafeInteger(doc.version)||doc.version<0)throw Error('PLANNING_AVAILABILITY_VERSION_INVALID');
  enforceAvailabilityHardGate20({document:doc,blocks:body.blocks});
  if(planningAuthorityEnabled){
   const operationId=createHash('sha256').update(JSON.stringify({auditId:body.auditId,auditorId:candidates[0].auditorId,sourceRevision:body.sourceRevision,blocks:body.blocks,actorId:planningLeaseActor.id})).digest('hex');
   planningGlobalLock=await planningGlobalGate.acquire({operationId,actorId:planningLeaseActor.id,kind:'DIRECT_PLANNING'});
  }
  if(planningAuthorityEnabled){
   const requestId=createHash('sha256').update(JSON.stringify({auditId:body.auditId,auditorId:candidates[0].auditorId,sourceRevision:body.sourceRevision,blocks:body.blocks,actorId:planningLeaseActor.id})).digest('hex');
   const staged=await planningAuthority.stage({auditId:String(body.auditId||'').trim(),auditorId:candidates[0].auditorId,actorId:planningLeaseActor.id,sourceRevision:body.sourceRevision,blocks:body.blocks,requestId,projectionPayload:body});
   // Replays must not call the legacy Sheets writer a second time. A projected replay
   // needs a read/receipt path, not a duplicate mutation; unresolved intents fail closed.
   if(staged.replayed)throw Error(staged.commit.state==='PROJECTED'?'PLANNING_ALREADY_PROJECTED':'PLANNING_PROJECTION_PENDING');
   planningIntent=staged.commit;
  }
 }
 if(planningLease)planningForwarded=true;
 const r=await fetch(url,init);const h={};r.headers.forEach((v,k)=>{if(k!=='set-cookie'&&!['content-length','connection','transfer-encoding'].includes(k))h[k]=v;});const multiCookies=r.headers.getSetCookie();if(multiCookies.length)h['set-cookie']=multiCookies;
 const responseBody=Buffer.from(await r.arrayBuffer());
 if(planningLease){let outcome=null;try{outcome=JSON.parse(responseBody.toString('utf8'));}catch{}planningWriteConfirmed=r.ok&&outcome?.success===true&&(outcome?.directCommit===true||(outcome?.idempotent===true&&String(outcome?.owner||'').startsWith('CLOUD_RUN_DIRECT_SHEETS_')));}
 const mutationPath=new URL(req.url||'/','http://localhost').pathname;
 const planningWriter=/^\/api\/v1\/(?:manager\/(?:approve-direct|accept-direct|reject-direct|cancel-direct|complete-direct|action|auditor-management\/audit\/transfer)|internal\/auditor\/complete-direct|planning\/direct-commit|auditor\/action)$/;
 if(req.method==='POST'&&r.ok&&planningWriter.test(mutationPath)){
  try{const outcome=JSON.parse(responseBody.toString('utf8'));if(outcome?.success!==false&&outcome?.ok!==false)planningCache.invalidate();}catch{}
 }
 if(planningLease&&planningForwarded&&!planningWriteConfirmed)throw Error('PLANNING_COMMIT_OUTCOME_UNCERTAIN');
 if(planningIntent){
   const verified=await verifyUncertainPlanningLeaseInSheets({...planningLease.document.planningLease,state:'UNCERTAIN'});
   if(!verified)throw Error('PLANNING_PROJECTION_NOT_VERIFIED');
   await planningAuthority.transition({auditId:planningIntent.auditId,commitId:planningIntent.id,from:'PENDING',to:'PROJECTED',detail:'VERIFIED_SHEETS_PROJECTION'});
   planningProjectionVerified=true;
  }
 if(planningLease){await service.releasePlanningLease({actor:planningLeaseActor,auditorId:planningLease.auditorId,token:planningLease.token});planningLease=null;}
 res.writeHead(r.status,h);res.end(responseBody);
 }finally{
 try{
  if(planningLease){
   if(planningIntent&&planningForwarded&&!planningProjectionVerified)await planningAuthority.transition({auditId:planningIntent.auditId,commitId:planningIntent.id,from:'PENDING',to:'UNCERTAIN',detail:'SHEETS_WRITE_UNCONFIRMED'});
   if(!planningForwarded)await service.releasePlanningLease({actor:planningLeaseActor,auditorId:planningLease.auditorId,token:planningLease.token});
   else await service.markPlanningLeaseUncertain({actor:planningLeaseActor,auditorId:planningLease.auditorId,token:planningLease.token,reason:planningWriteConfirmed?'LEASE_RELEASE_FAILED':'SHEETS_WRITE_UNCONFIRMED'});
  }
 }finally{
  if(planningGlobalLock){
   if(!planningForwarded)await planningGlobalGate.release({token:planningGlobalLock.token,verified:true,proof:'NO_WRITE_ATTEMPT'});
   else if(planningProjectionVerified)await planningGlobalGate.release({token:planningGlobalLock.token,verified:true,proof:'FIRESTORE_AND_SHEETS_VERIFIED'});
   else await planningGlobalGate.uncertain({token:planningGlobalLock.token,reason:'WRITE_OUTCOME_UNCERTAIN'});
  }
 }
}}
const applyProdPortalOriginAlias20=createProdPortalOriginAlias20(runtime,process.env.AMS_PROD_PORTAL_ALIAS);
http.createServer(async(req,res)=>{
 try{
  if(!applyProdPortalOriginAlias20(req)){
   res.writeHead(403,{'cache-control':'no-store','content-type':'application/json; charset=utf-8'});
   res.end(JSON.stringify({ok:false,error:'ORIGIN_FORBIDDEN'}));
   return;
  }
  const entry=canonicalDevEntry20({isDev:runtime.isDev,service:process.env.K_SERVICE,
   host:req.headers.host,method:req.method,url:req.url,
   taggedPreflightReadOnly:process.env.AMS_DEV_PREFLIGHT_READONLY_BROWSER_ENABLED==='true',
   auditorEmailTestEnabled:Boolean(process.env.AMS_DEV_AUDITOR_EMAIL_TEST_UID)});
  if(entry.action!=='PASS'){
   const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
   if(entry.action==='REDIRECT')headers.location=entry.location;
   else headers['content-type']='application/json; charset=utf-8';
   res.writeHead(entry.status,headers);
   res.end(entry.action==='REDIRECT'?'':JSON.stringify({ok:false,error:'CANONICAL_DEV_URL_REQUIRED'}));
   return;
  }
  const u=new URL(req.url||'/','http://localhost');
  if(['/manager/strategic-planning','/manager/strategic-planning/client.js','/api/v1/manager/strategic-planning'].includes(u.pathname)){
   const reply=(status,body,type='application/json; charset=utf-8')=>{
    res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff',
     'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
    res.end(typeof body==='string'?body:JSON.stringify(body));
   };
   if(!runtime.isDev||!planningAtomicStore||!readToolkitReference20||!planningFirestoreRoster20)
    return reply(404,{error:'STRATEGIC_PLANNING_UNAVAILABLE'});
   if(req.method!=='GET')return reply(405,{error:'METHOD_NOT_ALLOWED'});
   const actor=await session(req,{firestoreRoster:true});
   const roster=actor?.role==='manager'?await getPlanningRoster():[];
   if(!roster.some(person=>person.role==='manager'&&person.active===true&&person.auditorId===actor.auditorId))
    return reply(actor?403:401,{error:'STRATEGIC_MANAGER_REQUIRED'});
   if(u.pathname.startsWith('/manager/')){
    const script=u.pathname.endsWith('.js');
    const {readFile}=await import('node:fs/promises');
    const page=await readFile(new URL(script?'./strategic-planning-30-client.js':'./strategic-planning-30.html',import.meta.url),'utf8');
    return reply(200,page,script?'application/javascript; charset=utf-8':'text/html; charset=utf-8');
   }
   const period={asOf:strategicOperationalDay30(new Date().toISOString()),
    mode:u.searchParams.get('mode')||undefined,year:Number(u.searchParams.get('year')),
    from:u.searchParams.get('from'),through:u.searchParams.get('through')};
   try{
    return reply(200,await readStrategicPlanning30({
     store:planningAtomicStore,readReference:readToolkitReference20,roster,period
    }));
   }catch(error){
    const code=String(error?.message||'');
    if(/^DEMAND_(?:YEAR|PERIOD|PERIOD_MODE)_INVALID$/.test(code)||code==='STRATEGIC_PERIOD_TOO_LONG')
     return reply(422,{error:code});
    return reply(503,{error:'STRATEGIC_SOURCES_UNAVAILABLE'});
   }
  }
  const auditOrderImportPage=u.pathname==='/manager/audit-order-import',
   auditOrderImportClient=u.pathname==='/manager/audit-order-import/client.js',
   auditOrderImportPreview=u.pathname==='/api/v1/manager/audit-order-import/preview';
  if(auditOrderImportPage||auditOrderImportClient||auditOrderImportPreview){
   const reply=(status,body)=>{
    res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify(body));
   };
   if(!runtime.isDev||!readReferenceStore||!planningAtomicStore||!planningFirestoreRoster20)
    return reply(404,{ok:false,error:'IMPORT_PREVIEW_UNAVAILABLE'});
   if(req.method!==(auditOrderImportPreview?'POST':'GET'))
    return reply(405,{ok:false,error:'METHOD_NOT_ALLOWED'});
   if(auditOrderImportPreview&&req.headers.origin!==runtime.origin)
    return reply(403,{ok:false,error:'ORIGIN_FORBIDDEN'});
   const actor=await session(req,{firestoreRoster:true});
   const roster=actor?.role==='manager'?await getPlanningRoster():[];
   if(!roster.some(person=>person.role==='manager'&&person.active===true&&person.auditorId===actor.auditorId))
    return reply(actor?403:401,{ok:false,error:'IMPORT_MANAGER_REQUIRED'});
   if(auditOrderImportPreview){
    try{
     const input=await readBoundedJson(req,400000);
     return reply(200,await previewAuditOrderCsv30({
      store:readReferenceStore,planning:planningAtomicStore,actorUid:actor.auditorId,input
     }));
    }catch(error){
     const code=String(error?.message||'');
     return /^IMPORT_[A-Z0-9_]+$/.test(code)
      ?reply(422,{ok:false,error:code})
      :reply(503,{ok:false,error:'IMPORT_PREVIEW_FAILED'});
    }
   }
   const {readFile}=await import('node:fs/promises');
   const file=auditOrderImportPage?'audit-order-import-30.html':'audit-order-import-30-client.js';
   const body=await readFile(new URL('./'+file,import.meta.url));
   res.writeHead(200,{
    'content-type':auditOrderImportPage?'text/html; charset=utf-8':'application/javascript; charset=utf-8',
    'cache-control':'no-store','x-content-type-options':'nosniff',
    'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
   });
   res.end(body);return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/session'&&u.searchParams.get('displayName')==='1'&&planningFirestoreReadEnabled){
   const headers={cookie:String(req.headers.cookie||'')};
   if(req.headers.origin)headers.origin=req.headers.origin;
   const response=await fetch('http://127.0.0.1:'+innerPort+'/api/v1/session',{headers,redirect:'manual'});
   const payload=await response.json();
   if(response.ok&&payload.identity){
    const identity=payload.identity;
    const matches=(await getPlanningRoster().catch(()=>[])).filter(user=>user.active!==false&&
     user.email===String(identity.email).trim().toLowerCase()&&user.role===String(identity.role).toLowerCase()&&
     (!identity.auditorUid||identity.auditorUid===user.auditorId));
    if(matches.length===1&&matches[0].displayName)identity.displayName=matches[0].displayName;
   }
   res.writeHead(response.status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(payload));return;
  }
  if(observerSessionHint20(req.headers.cookie)&&!(req.method==='POST'&&u.pathname==='/auth/logout')){
   const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
   if(!observerReady20(process.env)||req.method!=='GET'||u.pathname!=='/'){
    res.writeHead(403,headers);res.end('Observer access is limited to the audit grid.');return;
   }
   const response=await fetch('http://127.0.0.1:'+innerPort+'/api/v1/session',{
    headers:{cookie:String(req.headers.cookie||'')},redirect:'manual',signal:AbortSignal.timeout(5000)
   });
   const {identity}=response.ok?await response.json():{};
   const account=identity?.role==='Observer'?await createStaffObserverStore20({getToken,production:!runtime.isDev}).read(identity.email):null;
   if(!account?.active){
    res.writeHead(303,{...headers,location:'/','set-cookie':[
     (runtime.isDev?'ams_dev_session':'ams_prod_session')+'=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax',
     'ams_auth_device=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax'
    ]});res.end();return;
   }
   const html=await operationalFirestoreBoundary.run('observer-audit-grid',async()=>{
    const audits=observerAuthorizedAudits20(await readVersionedPlanningAudits(),account,{production:prodFirestoreOnly});
    const search=u.searchParams.get('q'),sort=u.searchParams.get('sort'),direction=u.searchParams.get('dir');
    if(!audits.length)return renderObserverGrid20([],search,sort,direction,account.name);
    const [scopeValues,companyValues,auditorValues]=await Promise.all(
     ['config_scopes','companies','auditors'].map(async name=>referenceMatrix20(await readToolkitReference20(name)))
    );
    const planningValues=buildPlanningValuesFromAudits20(audits,{skipUnsupportedShapes:true,includePreassignment:true});
    const {rows}=managerGridBuilder20()(planningValues,'',scopeValues,companyValues,auditorValues);
    const blocks=new Map(audits.map(audit=>[audit.auditId,audit.blocks]));
    return renderObserverGrid20(observerGridRows20(rows,scopeValues,account.scopeCodes,companyValues,blocks),search,sort,direction,account.name);
   });
   res.writeHead(200,{...headers,'content-type':'text/html; charset=utf-8','referrer-policy':'no-referrer',
    'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
   res.end(html);return;
  }
  if(u.pathname==='/api/v1/manager/staff'){
   const reply=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   const devStaff=staffReady20(process.env)&&planningGlobalGate&&nativeReferenceProfiles;
   const prodDirectoryOnly=prodFirestoreOnly&&!observerReady20(process.env)&&req.method==='GET';
   if(!devStaff&&!prodDirectoryOnly&&(runtime.isDev||!observerReady20(process.env)||!readReferenceStore))return reply(404,{ok:false,error:'STAFF_UNAVAILABLE'});
   if(!['GET','POST'].includes(req.method))return reply(405,{ok:false,error:'METHOD_NOT_ALLOWED'});
   if(req.method==='POST'&&req.headers.origin!==runtime.origin)return reply(403,{ok:false,error:'STAFF_ORIGIN_FORBIDDEN'});
   const actor=await session(req,{firestoreRoster:true});
   const roster=actor?.role==='manager'?await getPlanningRoster():[];
   if(!roster.some(person=>person.role==='manager'&&person.active===true&&person.auditorId===actor.auditorId))
    return reply(actor?403:401,{ok:false,error:'STAFF_MANAGER_REQUIRED'});
   if(prodDirectoryOnly)return reply(200,{ok:true,observers:[],readOnly:true,profileEditable:true});
   const observers=createStaffObserverStore20({getToken,production:!runtime.isDev});
   if(req.method==='GET'){
    try{return reply(200,{ok:true,observers:await observers.list(),
     ...(prodFirestoreOnly?{readOnly:true,profileEditable:true,observerEditable:true}:{})});}
    catch{return reply(503,{ok:false,error:'STAFF_OBSERVER_READ_FAILED'});}
   }
   let body;
   try{body=await readBoundedJson(req,8000);}
   catch{return reply(400,{ok:false,error:'STAFF_INPUT_INVALID'});}
   if(body?.command==='observer'){
    try{
     const [rosterTable,versions,catalog]=await Promise.all([
      readReferenceStore.readTable('auditors'),readReferenceStore.readTable('auditor_identity_versions'),readToolkitReference20('config_scopes')
     ]);
     const column=catalog.headers.findIndex(name=>String(name).toLowerCase().replace(/[^a-z]/g,'')==='scopecode');
     const active=catalog.headers.findIndex(name=>String(name).toLowerCase()==='active');
     const archived=catalog.headers.findIndex(name=>String(name).toLowerCase()==='archived');
     const scopes=new Set(catalog.rows.filter(row=>(active<0||!/^(no|false|0)$/i.test(String(row.cells[active])))&&
      (archived<0||!/^(yes|true|1|x)$/i.test(String(row.cells[archived])))).map(row=>String(row.cells[column]||'').trim().toUpperCase()).filter(Boolean));
     return reply(200,{ok:true,observer:await observers.save({actor,body,scopes,roster:rosterTable,versions})});
    }catch(error){
     const known=['STAFF_OBSERVER_INPUT_INVALID','STAFF_EMAIL_ALREADY_IN_USE','STAFF_RECORD_CHANGED_OR_EMAIL_EXISTS'];
     return reply(known.includes(error.message)?409:503,{ok:false,error:known.includes(error.message)?error.message:'STAFF_OBSERVER_WRITE_UNCONFIRMED'});
    }
   }
   if(!devStaff)return reply(404,{ok:false,error:'STAFF_OPERATION_UNAVAILABLE'});
   const provisioning=body?.command==='create'&&['Auditor','Manager'].includes(body.role);
   const activation=body?.command==='active'&&roster.some(person=>person.role==='auditor'&&person.email===body.email);
   const managerEdit=body?.command==='manager-profile';
   if(!provisioning&&!activation&&!managerEdit)return reply(400,{ok:false,error:'STAFF_INPUT_INVALID'});
   const path=managerEdit?'/api/v1/internal/staff/manager-profile':'/api/v1/manager/auditor-management/'+(provisioning?'create':'active/save');
   const result=await writeNativeReferenceProfile20({actor,path,body,cookie:String(req.headers.cookie||''),
    origin:runtime.origin,staffProvision:provisioning||managerEdit});
   return reply(result.status,result.payload);
  }

  if(u.pathname==='/api/v1/internal/planning/direct-preflight'){
   res.writeHead(404,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:false,error:'NOT_FOUND'}));return;
  }
  const companyCreateFirestoreEnabled=Boolean(prodCompanyManagement||runtime.isDev&&modelCNativeCutover&&rejectReferences);
  const cutoverFreeze=devCutoverFreezeDecision20({
   isDev:runtime.isDev,
   freezeEnabled:process.env.AMS_DEV_CUTOVER_HTTP_WRITE_FREEZE_ENABLED==='true',
   method:req.method,path:u.pathname,
   backfillWriteEnabled:process.env.AMS_DEV_ATOMIC_BACKFILL_WRITE_ENABLED==='true',
   legacyWritersFrozen:process.env.AMS_DEV_LEGACY_WRITERS_FROZEN_VERIFIED==='true',
   atomicPlanningEnabled:planningFirestoreReadEnabled,
   groupedVisitSaveEnabled:Boolean(groupedVisitSave),
   scopeConstraintManagementEnabled:Boolean(scopeConstraintManagement),
   companyScopeFirestoreEnabled:Boolean(companyScopeFirestore),
   companyCreateFirestoreEnabled,
   addOnConfirmationEnabled:Boolean(modelCNativeCutover&&validateAddOnVisit),
   nativeNotificationPreview:Boolean(notificationPreviewFirestore),
   nativeNotificationTestMail:Boolean(notificationTestFirestore),
   nativeReadjustTimeEnabled:Boolean(nativeReadjustTime),
   nativeEcasReviewEnabled:Boolean(modelCNativeCutover&&planningAtomicStore),
   conceptReservationBridgeEnabled:conceptReservationsFirestoreEnabled,
   swapDirectRouteEnabled:swap20DirectRouteEnabled,
   swapProposalRouteEnabled:swap20ProposalRouteEnabled,
  swapDirectWriteRoutesEnabled:process.env.AMS_SWAP20_DIRECT_WRITE_ROUTES_ENABLED==='true'
  });
  if(!cutoverFreeze.allow){
   res.writeHead(cutoverFreeze.status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({success:false,error:cutoverFreeze.error}));return;
  }

  if(planningAtomicEnabled&&['POST','PUT','PATCH','DELETE'].includes(String(req.method||''))&&
     planningAtomicRetiredManagementRoutes20.includes(u.pathname)){
   res.writeHead(410,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({success:false,error:'LEGACY_MIGRATION_ROUTE_RETIRED_AFTER_ATOMIC_CUTOVER'}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/internal/concept-reservations'&&planningAtomicEnabled){
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536){res.writeHead(413);res.end();return;}}
   let body;try{body=JSON.parse(raw||'{}');}catch{res.writeHead(400);res.end();return;}
   const result=await operationalFirestoreBoundary.run('concept-reservations',()=>nativeConceptBridge.handle({
    method:req.method,path:u.pathname,headers:req.headers,body
   }));
   res.writeHead(result.status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result.payload));return;
  }
  // Retired EXT endpoints must never reach legacy Sheets/Firestore owners.
  // The active Manager Grid uses /manager/extension-obligation-command.
  if(planningAtomicEnabled&&['POST','PUT','PATCH','DELETE'].includes(String(req.method||''))&&
     planningAtomicRetiredHttpRoutes20.includes(u.pathname)){
   res.writeHead(410,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({success:false,error:'LEGACY_EXT_ROUTE_RETIRED_USE_MODEL_C_COMMAND'}));return;
  }
  // Single cutover fence at the public entrypoint, including routes handled
  // directly in R15 before the legacy proxy chain can be reached.
  enforcePlanningAtomicCutover20({enabled:planningAtomicEnabled,method:req.method,path:u.pathname});
  // DEV maintenance closes every HTTP entry point unless the isolated copy has a strict read-only gate.
  // No mutation, session or method may bypass the writer freeze on the canonical service.
  // The existing maintenance switch remains enabled in both services.
  const extPreview=extReadOnlyPreview20(process.env);
  if(process.env.AMS_RUNTIME_ENV==='DEV'&&process.env.AMS_DEV_MAINTENANCE_MODE==='true'&&!extPreview){
   res.writeHead(503,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','retry-after':'300'});
   res.end(JSON.stringify({ok:false,code:'AMS_DEV_MAINTENANCE',message:'DEV maintenance: all requests are temporarily unavailable'}));return;
  }
  // The canonical Fase 1.2 DEV service may leave the isolated EXT preview only
  // after an explicit normal-grid opt-in. Existing deployments remain fail-closed.
  const normalDevGrid=runtime.isDev
   &&process.env.K_SERVICE==='ams-fase12-dev'
   &&process.env.AMS_DEV_NORMAL_GRID_ENABLED==='true'
   &&process.env.AMS_DEV_MAINTENANCE_MODE!=='true'
   &&process.env.AMS_DEV_EXT_READONLY_PREVIEW!=='true';
  if(runtime.isDev&&process.env.K_SERVICE==='ams-fase12-dev'&&!extPreview&&!normalDevGrid){
   res.writeHead(503,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({ok:false,code:'EXT_PREVIEW_CONFIG_INCOMPLETE'}));return;
  }
  if(extPreview&&!extPreviewRequestAllowed20({method:req.method,path:u.pathname,env:process.env})){
   res.writeHead(423,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-ams-preview':'READ_ONLY'});
   res.end(JSON.stringify({ok:false,code:'AMS_EXT_PREVIEW_READ_ONLY',message:'EXT preview: write and unverified routes are disabled'}));return;
  }
  if(req.method==='POST'&&(planningAtomicLifecycle||runtime.firestoreOnly)&&u.pathname==='/api/v1/auditor/action'){
   const host=String(req.headers.host||'').toLowerCase();
   const origin=String(req.headers.origin||'');
   const devHosts=[new URL(runtime.origin).host,'ams-fase12-dev-510075419067.europe-west1.run.app',
    'ams-transport-proof-510075419067.europe-west1.run.app'];
   if(origin!=='https://'+host||!(runtime.isDev?devHosts.includes(host):origin===runtime.origin)){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'ORIGIN_FORBIDDEN'}));return;
   }
   const actor=await session(req);
   if(actor?.role!=='auditor'){res.writeHead(403);res.end(JSON.stringify({success:false,error:'AUDITOR_REQUIRED'}));return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)throw Error('AUDITOR_ATOMIC_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('AUDITOR_ATOMIC_BODY_INVALID');}
   const action=String(body.action||'').toUpperCase();
   if(!['ACCEPT','CANCEL','COMPLETE'].includes(action))throw Error('AUDITOR_ATOMIC_ACTION_NOT_MIGRATED');
   const actorCtx={...actor,cookie:String(req.headers.cookie||'')};
   await respondToAtomicGridLifecycle(req,res,{actor:actorCtx,body,action});return;
  }
  const genericManagerAction=u.pathname==='/api/v1/manager/action';
  const prodManagerAction=prodManagerLifecycle&&(genericManagerAction||Object.hasOwn(prodManagerLifecycle,atomicLifecyclePaths[u.pathname]));
  if(req.method==='POST'&&(prodManagerAction||(planningAtomicLifecycle||runtime.isDev&&runtime.firestoreOnly)&&(atomicLifecyclePaths[u.pathname]||genericManagerAction))){
   const actor=await session(req);
   if(actor?.role!=='manager'||(prodManagerAction||runtime.firestoreOnly)&&req.headers.origin!==runtime.origin){res.writeHead(403,{'content-type':'application/json'});res.end(JSON.stringify({success:false,error:actor?.role!=='manager'?'MANAGER_REQUIRED':'PROD_MANAGER_SAME_ORIGIN_REQUIRED'}));return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('LIFECYCLE_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('LIFECYCLE_BODY_INVALID');}
   const action=atomicLifecyclePaths[u.pathname]||(genericManagerAction?String(body?.action||'').trim().toUpperCase():null);
   if(!['APPROVE','ACCEPT','REJECT','CANCEL','COMPLETE'].includes(action))throw Error('LIFECYCLE_ATOMIC_ACTION_NOT_MIGRATED');
   if(prodManagerAction&&!Object.hasOwn(prodManagerLifecycle,action)){await proxy(req,res,Buffer.from(raw));return;}
   const actorCtx={...actor,cookie:String(req.headers.cookie||'')};
   await respondToAtomicGridLifecycle(req,res,{actor:actorCtx,body,action});return;
  }
  if(req.method==='GET'&&u.pathname==='/planning-readjust-panel-20.js'){
   if(!nativeReadjustTime||(await session(req))?.role!=='manager'){res.writeHead(404);res.end();return;}
   const {readFile}=await import('node:fs/promises');
   res.writeHead(200,{'content-type':'application/javascript; charset=utf-8','cache-control':'no-store'});
   res.end(await readFile(new URL('./planning-readjust-panel-20.js',import.meta.url)));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/ready-date-adjustment'){
   const reply=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
   if(!readyDateAdjustmentEnabled)return reply(404,{error:'ADJUSTMENT_UNAVAILABLE'});
   if(req.headers.origin!==runtime.origin)return reply(403,{error:'ORIGIN_REJECTED'});
   const actor=await session(req);
   const body=await readBoundedJson(req,16384);
   if(!actor)return reply(401,{error:'SESSION_REQUIRED'});
   if(!isPlanningDocumentId20(body?.auditId))return reply(400,{error:'ADJUSTMENT_INPUT_INVALID'});
   const requiredRole={propose:'manager',accept:'auditor',decline:'auditor'}[body.intent];
   if(!requiredRole)return reply(400,{error:'ADJUSTMENT_INPUT_INVALID'});
   if(actor.role!==requiredRole)return reply(403,{error:'ADJUSTMENT_REQUEST_FORBIDDEN'});
   try{
    const audit=await readjustStore.readAudit(body.auditId);
    if(!audit)return reply(404,{error:'READJUST_AUDIT_NOT_FOUND'});
    let result;
    if(body.intent==='propose'&&actor.role==='manager'){
     if(!Array.isArray(body.dates)||body.dates.length!==audit.blocks.length)return reply(400,{error:'ADJUSTMENT_INPUT_INVALID'});
     const blocks=audit.blocks.map((block,index)=>({date:body.dates[index],start:block.start,end:block.end}));
     const change=prepareNativeReadjustTime20({audit,actorRole:'manager',actorUid:actor.auditorId,allowDateChange:true,
      expectedSourceRevision:body.baseRevision,requestedBlocks:blocks,reason:'Proposed date change',now:new Date().toISOString()});
     if(change.unchanged)return reply(400,{error:'ADJUSTMENT_DATE_UNCHANGED'});
     const [auditor,...duplicates]=(await getPlanningRoster()).filter(person=>
      person.auditorId===audit.auditorId&&person.role==='auditor'&&person.active!==false);
     if(!auditor||duplicates.length||!await validateNativeReadjustVisit20({actor,audit,auditor,
      planningJson:change.nextSnapshot.planningJson}))return reply(409,{error:'ADJUSTMENT_VISIT_NOT_ELIGIBLE'});
     result=await readjustStore.saveReadyAdjustment({auditId:body.auditId,actor,proposalId:randomUUID(),baseRevision:body.baseRevision,
      bookingRevision:body.bookingRevision,blocks,scopes:[],externalReason:body.externalReason});
    }else if(actor.role==='auditor'&&audit.auditorId===actor.auditorId){
     const proposal=audit.snapshot.readyAdjustment;
     if(!proposal||proposal.proposalId!==body.proposalId||proposal.state!=='AWAITING_ACCEPTANCE')
      return reply(409,{error:'ADJUSTMENT_NOT_PENDING'});
     if(body.intent==='decline')result=await readjustStore.declineReadyAdjustment({auditId:body.auditId,actor,proposalId:body.proposalId});
     else if(body.intent==='accept')result=await nativeReadjustTime({actor,proposal,body:{auditId:body.auditId,
      expectedRevision:proposal.bookingRevision,expectedSourceRevision:proposal.baseRevision,requestedBlocks:proposal.blocks,
      reason:'Accepted proposed audit date',externalReason:proposal.externalReason}});
     else return reply(400,{error:'ADJUSTMENT_INPUT_INVALID'});
    }else return reply(403,{error:'ADJUSTMENT_REQUEST_FORBIDDEN'});
    planningCache.invalidate();
    return reply(200,{success:true,result});
   }catch(error){return reply(409,{error:String(error.message||'ADJUSTMENT_FAILED')});}
  }
  if(['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/manager/readjust-time'){
   const reply=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
   if(!nativeReadjustTime)return reply(404,{error:'READJUST_UNAVAILABLE'});
   const actor=await session(req);
   if(actor?.role!=='manager')return reply(actor?403:401,{error:'MANAGER_SESSION_REQUIRED'});
   if(req.method==='GET'){
    const auditId=String(u.searchParams.get('auditId')??'').trim();
    if(!auditId)return reply(200,{enabled:true,today:new Date().toISOString().slice(0,10)});
    if(!isPlanningDocumentId20(auditId))return reply(400,{error:'READJUST_INPUT_INVALID'});
    const audit=await readjustStore.readAudit(auditId);
    if(!audit)return reply(404,{error:'READJUST_AUDIT_NOT_FOUND'});
    try{
     prepareNativeReadjustTime20({audit,actorRole:actor.role,actorUid:actor.auditorId,expectedSourceRevision:audit.snapshot?.sourceRevision,
      requestedBlocks:audit.blocks,reason:'Readjust preview',now:new Date().toISOString()});
     if(!await readjustStore.hasNativePlanWriterFence(auditId)||!audit.claimIds?.length)
      return reply(409,{error:'READJUST_EXISTING_CLAIMS_UNVERIFIED'});
     const ecasReviewRequired=audit.snapshot.status==='Accepted';
     let ecasDeliveryVerified=false,ecasLegacyBaseline=false;
     if(ecasReviewRequired){
      try{const briefing=await readjustStore.readReadjustEcasBriefing(audit);
       ecasLegacyBaseline=briefing?.legacyReadjustBaseline===true;
       ecasDeliveryVerified=Boolean(briefing)&&!ecasLegacyBaseline;}
      catch(error){if(error.message!=='READJUST_ECAS_EVIDENCE_UNVERIFIED')throw error;}
     }
     const planning=JSON.parse(audit.snapshot.row[audit.snapshot.headers.indexOf('Planning JSON')]);
     const saved=Array.isArray(planning)?planning:planning.blocks;
     return reply(200,{auditId,auditorUid:audit.auditorId,status:audit.snapshot.status,assignedTo:audit.snapshot.assignedTo,
      assignedName:audit.snapshot.transferFollowup?.toName,planningJson:audit.snapshot.planningJson,
      revision:audit.revision,sourceRevision:audit.snapshot.sourceRevision,ecasReviewRequired,ecasDeliveryVerified,ecasLegacyBaseline,
      automaticEcas:prodNativeReadjustEnabled||runtime.isDev&&process.env.AMS_DEV_AUTOMATIC_READJUST_ECAS==='true',
      readyDateAdjustmentEnabled,
      blocks:saved.map(block=>({date:block.date,start:block.start,end:block.end,
       execLoc:readjustOnsite20(block)?readjustLocation20(block):null}))});
    }catch(error){
     if(error.writeOutcome==='NOT_COMMITTED')return reply(409,{error:error.message});
     throw error;
    }
   }
   if(req.headers.origin!=='https://'+req.headers.host)return reply(403,{error:'ORIGIN_REJECTED'});
   const body=await readBoundedJson(req,16384);
   try{
    const result=await operationalFirestoreBoundary.run('native-readjust',()=>body?.intent==='replan'?
     nativeReadjustReplan.commit({actor,body}):nativeReadjustTime({actor,body}));
    planningCache.invalidate();
    return reply(200,{success:true,...result});
   }catch(error){
    const critical=String(error.message).match(/^(PLANNING_CRITICAL_PERIOD_[A-Z_]+)(?:\s*·\s*([A-Za-z0-9 _-]{1,60}))?$/);
    if(critical)return reply(409,{error:critical[1],scope:critical[2]});
    if(/^(READJUST_|LIFECYCLE_NATIVE_CANCEL_|PLANNING_|AUDITOR_|ROTATION_|AVAILABILITY_|EXECUTION_|PROVISIONAL_|OFFSITE_|MODEL_C_|SCOPE_|CRITICAL_)[A-Z0-9_]+$/.test(error.message))
     return reply(409,{error:error.message});
    throw error;
   }
  }
  if(req.method==='GET'&&prodFirestoreOnly&&u.pathname==='/api/v1/manager/auditor-management/audit/transfer-candidates'){
   const reply=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
   const actor=await session(req);
   if(actor?.role!=='manager')return reply(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});
   const auditId=String(u.searchParams.get('auditId')??''),fromUid=String(u.searchParams.get('fromUid')??'');
   if(!isPlanningDocumentId20(auditId)||!isPlanningDocumentId20(fromUid))return reply(400,{ok:false,error:'TRANSFER_CANDIDATE_INPUT_REQUIRED'});
   try{return reply(200,await operationalFirestoreBoundary.run('native-transfer-candidates',()=>readProdTransferCandidates({actor,auditId,fromUid})));}
   catch(error){return reply(409,{ok:false,error:/^TRANSFER_SOURCE_[A-Z_]+$/.test(error.message)?error.message:'TRANSFER_CANDIDATES_FAILED'});}
  }
  if(req.method==='POST'&&planningAtomicTransfer&&u.pathname==='/api/v1/manager/auditor-management/audit/transfer'){
   if(prodFirestoreOnly&&req.headers.origin!==runtime.origin){res.writeHead(403,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end(JSON.stringify({success:false,error:'MANAGER_REQUIRED'}));return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)throw Error('TRANSFER_ATOMIC_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('TRANSFER_ATOMIC_BODY_INVALID');}
   let result;
   try{result=await operationalFirestoreBoundary.run('native-transfer',()=>planningAtomicTransfer.commit({actor:{...actor,cookie:String(req.headers.cookie||'')},body}));}
   catch(error){
    if(error.writeOutcome!=='NOT_COMMITTED')throw error;
    res.writeHead(409,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,success:false,error:error.message}));return;
   }
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(result));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-quarantine-orphan'){
   if(!planningAtomicEnabled){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('PLANNING_ORPHAN_BODY_TOO_LARGE');}
   let input;try{input=JSON.parse(raw||'{}');}catch{throw Error('PLANNING_ORPHAN_BODY_INVALID');}
   const operationId=String(input?.operationId||''),evidenceRef=String(input?.evidenceRef||'');
   const outbox=await planningAtomicStore.readOutbox(operationId);
   const holder=(await planningGlobalGate.read()).holder;
   if(!outbox||!['PENDING','UNCERTAIN','PROJECTED'].includes(outbox.state)||holder?.operationId!==operationId)
    throw Error('PLANNING_ORPHAN_OUTBOX_GATE_MISMATCH');
   const changed=await planningGlobalGate.quarantineOrphan({operationId,actorId:actor.auditorId,evidenceRef});
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,state:changed.state,operationId,
    quarantinedAt:changed.uncertainAt||changed.recoveryStartedAt,
    writerTerminationEvidenceRecorded:hasPlanningWriterTerminationEvidence(changed),
    recoveryWriterTerminationEvidenceRecorded:hasPlanningRecoveryWriterTerminationEvidence(changed),
    note:'No unlock performed. Independent termination evidence is recorded; controlled recovery and projection verification remain required.'}));return;
  }
  if(['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/planning/reject-phone-recovery'){
   if(!runtime.isDev||!planningRejectPhoneRecovery){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   let result;
   if(req.method==='GET')result=await (u.searchParams.get('diagnose')==='1'?
    planningRejectPhoneRecovery.diagnose({operationId:rejectPhoneOperation}):
    planningRejectPhoneRecovery.preview({operationId:rejectPhoneOperation}));
   else{
    const origin=String(req.headers.origin||'');
    if(!origin||new URL(origin).host!==String(req.headers.host||'')||
       new URL(origin).protocol!=='https:')throw Error('REJECT_PHONE_ORIGIN_DENIED');
    let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('REJECT_PHONE_BODY_TOO_LARGE');}
    const input=JSON.parse(raw||'{}');
    if(input.confirm!=='RECOVER_VERIFIED_REJECT_PHONE')throw Error('REJECT_PHONE_CONFIRMATION_REQUIRED');
    result=await planningRejectPhoneRecovery.commit({operationId:rejectPhoneOperation});
    planningCache.invalidate();
   }
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  // Explicit one-operation, DEV-only RAW repair of two Last_Updated cells.
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-partial-repair'){
   if(!runtime.isDev||!planningPartialTimestampRepair){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const origin=String(req.headers.origin||'');
   if(!origin||new URL(origin).host!==String(req.headers.host||'')||
      new URL(origin).protocol!=='https:')throw Error('PARTIAL_REPAIR_ORIGIN_DENIED');
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('PARTIAL_REPAIR_BODY_TOO_LARGE');}
   const input=String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded')?
    Object.fromEntries(new URLSearchParams(raw)):JSON.parse(raw||'{}');
   if(input.confirm!=='REPAIR_ONLY_TWO_LAST_UPDATED_CELLS')throw Error('PARTIAL_REPAIR_CONFIRMATION_REQUIRED');
   const result=await planningPartialTimestampRepair.commit({operationId:String(input.operationId||'')});
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  // Read-only Manager confirmation page for the one quarantined DEV Self planning operation.
  if(req.method==='GET'&&u.pathname==='/manager/atomic-self-planning-rescue'){
   if(!runtime.isDev||!planningSelfPlanningRescue){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const operationId='fa914e8c46ad1ded6d364868f7154059b48af2c36ba51609a6cae1838f35dec4';
   const gate=await planningGlobalGate.read();
   const entry=await planningAtomicStore.readOutbox(operationId);
   const state=gate.holder?.state;
   const since=Date.parse(state==='RECOVERING'?gate.holder?.recoveryStartedAt:gate.holder?.uncertainAt||'');
   const eligible=gate.holder?.operationId===operationId&&['UNCERTAIN','RECOVERING'].includes(state)&&
    entry?.state==='UNCERTAIN'&&entry.action==='SELF_PLANNING'&&
    Number.isFinite(since)&&Date.now()-since>=30*60*1000&&
    (state==='RECOVERING'?hasPlanningRecoveryWriterTerminationEvidence(gate.holder):
     hasPlanningWriterTerminationEvidence(gate.holder));
   const condition=eligible?(state==='RECOVERING'?'READY_TO_VERIFY_AD7_AND_SETTLE':'READY_FOR_AD7_RESCUE'):
    entry?.state==='PROJECTED'?'ALREADY_RECOVERED':
     state==='RECOVERING'?(hasPlanningRecoveryWriterTerminationEvidence(gate.holder)?
      'RECOVERY_QUARANTINE_ACTIVE':'RECOVERY_WRITER_TERMINATION_EVIDENCE_REQUIRED'):
     state==='UNCERTAIN'&&!hasPlanningWriterTerminationEvidence(gate.holder)?
      'WRITER_TERMINATION_EVIDENCE_REQUIRED':'NOT_ELIGIBLE';
   const form=eligible?`<form method="post" action="/api/v1/planning/atomic-self-planning-rescue">
    <input type="hidden" name="operationId" value="${operationId}">
    <input type="hidden" name="confirm" value="RECOVER_ONLY_SELF_PLANNING_AD7">
    <button type="submit">Recover Self planning AD7 and unlock DEV planning</button></form>`:'';
   const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AMS DEV Self planning recovery</title></head><body style="font:16px system-ui;max-width:760px;margin:30px auto;padding:0 15px"><h1>AMS DEV Self planning recovery</h1><p>Status: <strong>${condition}</strong></p><p>Only the existing Self planning operation and cell AD7 may be recovered. Other cells are verified unchanged.</p>${form}<p><a href="/api/v1/planning/atomic-write-health">Read-only planning health</a></p></body></html>`;
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(html);return;
  }
  // Manager-only explicit AD7 recovery, never a general repair endpoint.
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-self-planning-rescue'){
   if(!runtime.isDev||!planningSelfPlanningRescue){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const origin=String(req.headers.origin||'');
   if(!origin||new URL(origin).host!==String(req.headers.host||'')||
      new URL(origin).protocol!=='https:')throw Error('SELF_PLANNING_RESCUE_ORIGIN_DENIED');
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('SELF_PLANNING_RESCUE_BODY_TOO_LARGE');}
   const input=String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded')?
    Object.fromEntries(new URLSearchParams(raw)):JSON.parse(raw||'{}');
   if(input.confirm!=='RECOVER_ONLY_SELF_PLANNING_AD7')
    throw Error('SELF_PLANNING_RESCUE_CONFIRMATION_REQUIRED');
   const result=await planningSelfPlanningRescue.commit({operationId:String(input.operationId||'')});
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  // Manager-approved recovery of the already committed Separate composition.
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-composition-forward-recover'){
   if(!runtime.isDev||!visitCompositionForwardRecovery){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const origin=String(req.headers.origin||'');
   if(!origin||new URL(origin).host!==String(req.headers.host||'')||
      new URL(origin).protocol!=='https:')throw Error('COMPOSITION_RECOVERY_ORIGIN_DENIED');
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('COMPOSITION_RECOVERY_BODY_TOO_LARGE');}
   const input=String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded')?
    Object.fromEntries(new URLSearchParams(raw)):JSON.parse(raw||'{}');
   if(input.confirm!=='RECOVER_VERIFIED_COMPOSITION')throw Error('COMPOSITION_RECOVERY_CONFIRMATION_REQUIRED');
   const result=await visitCompositionForwardRecovery.commit({operationId:String(input.operationId||'')});
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  // Explicit manager-confirmed DEV rescue, only for a quarantined existing PLAN.
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-forward-recover'){
   if(!runtime.isDev||!planningAtomicForwardRecovery){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const origin=String(req.headers.origin||'');
   if(!origin||new URL(origin).host!==String(req.headers.host||'')||
      new URL(origin).protocol!=='https:')throw Error('ATOMIC_FORWARD_RECOVERY_ORIGIN_DENIED');
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('ATOMIC_FORWARD_RECOVERY_BODY_TOO_LARGE');}
   const input=String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded')?
    Object.fromEntries(new URLSearchParams(raw)):JSON.parse(raw||'{}');
   if(input.confirm!=='RECOVER_VERIFIED_OPERATION')throw Error('ATOMIC_FORWARD_RECOVERY_CONFIRMATION_REQUIRED');
   if(planningNoMailTest&&String(input.operationId||'')===planningNoMailTest.operationId&&
      actor.auditorId!==planningNoMailTest.managerUid)throw Error('PLANNING_NO_MAIL_TEST_AUTH_REQUIRED');
   if(input.recovery==='verified-settled'&&planningAtomicRecovery){
    const {holder}=await planningGlobalGate.read();
    if(holder?.state!=='UNCERTAIN'||holder.operationId!==input.operationId||
       !hasPlanningWriterTerminationEvidence(holder))throw Error('ATOMIC_RECOVERY_GATE_MOVED');
    const entry=await planningAtomicStore.readOutbox(holder.operationId);
    if(entry?.state!=='PROJECTED'||!['PLAN','CANCEL','EXT_APPLY','EXT_UNDO'].includes(entry.action))
     throw Error('ATOMIC_RECOVERY_ENTRY_INVALID');
    const recovered=await planningAtomicRecovery.recoverOne(entry);
    if(recovered.state!=='PROJECTED')throw Error(recovered.reason||'ATOMIC_RECOVERY_UNRESOLVED');
    planningCache.invalidate();
    res.writeHead(303,{location:'/api/v1/planning/atomic-write-health','cache-control':'no-store'});res.end();return;
   }
   if(input.recovery==='verified-cancel'&&planningAtomicRecovery){
    const {holder}=await planningGlobalGate.read();
    if(holder?.state!=='UNCERTAIN'||holder.operationId!==input.operationId)throw Error('ATOMIC_RECOVERY_GATE_MOVED');
    const entry=await planningAtomicStore.readOutbox(holder.operationId);
    if(entry?.action!=='CANCEL')throw Error('ATOMIC_RECOVERY_ENTRY_INVALID');
    const recovered=await planningAtomicRecovery.recoverOne(entry);
    if(recovered.state!=='PROJECTED')throw Error(recovered.reason||'ATOMIC_RECOVERY_UNRESOLVED');
    planningCache.invalidate();
    res.writeHead(303,{location:'/api/v1/planning/atomic-write-health','cache-control':'no-store'});res.end();return;
   }
   const result=await planningAtomicForwardRecovery.commit({operationId:String(input.operationId||'')});
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-recover'){
   if(!planningAtomicRecovery){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('ATOMIC_RECOVERY_REQUEST_TOO_LARGE');}
   let input={};try{input=JSON.parse(raw||'{}');}catch{throw Error('ATOMIC_RECOVERY_REQUEST_INVALID');}
   const result=await planningAtomicRecovery.scan({limit:input.limit??100});
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({success:true,...result}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-cutover-evidence'){
   if(!planningCutoverDataAudit){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   const result=await planningCutoverDataAudit.verify({maxPages:50});
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,...result}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-claims-parity'){
   if(!planningGlobalClaimsParity){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   const result=await planningGlobalClaimsParity.verify({maxPages:50});
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({success:true,...result}));return;
  }
  // Read-only Grid source parity: Sheets tab vs Firestore audit snapshots.
  // Reports counts, row numbers and reason codes only; never writes.
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/grid-firestore-parity'){
   if(!runtime.isDev||!planningAtomicStore){res.writeHead(404,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end();return;}
   const started=Date.now();
   const readRange=async range=>{const r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range),{headers:{authorization:'Bearer '+await getToken()}});if(!r.ok)throw Error('GRID_PARITY_SHEETS_READ_'+r.status);return (await r.json()).values||[];};
   const strictRequested=u.searchParams.get('strict')==='1';
   const [sheetValues,records,configScopes,companies,auditors,unformattedRows]=await Promise.all([readPlanningRows(),listAllPlanningAudits20(planningAtomicStore),readRange('Config_Scopes!A1:Z128'),readRange('Companies!A1:AZ1024'),readRange('Auditors!A1:Z256'),strictRequested?readPlanningRows({unformatted:true}):null]);
   const scopeDefaults=scopeDefaultHours20(configScopes);
   const report=comparePlanningGridSources20(sheetValues,records,{scopeDefaults});
   let projection='OK',grid={gridParity:'BUILDER_UNAVAILABLE'},fsValues=null,builder=null;
   try{
    fsValues=buildPlanningValuesFromAudits20(records,{skipUnsupportedShapes:true});builder=managerGridBuilder20();
    if(builder)grid={gridParity:'OK',...compareManagerGridOutputs20(builder(sheetValues,actor.email,configScopes,companies,auditors),builder(fsValues,actor.email,configScopes,companies,auditors))};
   }catch(error){projection=String(error?.message||'GRID_FIRESTORE_PROJECTION_FAILED');}
   let strictLifecycleParity,numericSnapshotWhatIf;
   if(strictRequested){
    strictLifecycleParity=diagnoseCanonicalPlanningParity20(unformattedRows,records,{formattedValues:sheetValues});
    const hypothetical=previewPlanningNumericRepresentation20(unformattedRows,sheetValues,records);
    const after=diagnoseCanonicalPlanningParity20(unformattedRows,hypothetical.projectedRecords);
    let managerGrid={status:'NOT_CHECKED'};
    if(builder&&fsValues&&projection==='OK'){
     const next=buildPlanningValuesFromAudits20(hypothetical.projectedRecords,{skipUnsupportedShapes:true});
     const compared=compareManagerGridOutputs20(builder(fsValues,actor.email,configScopes,companies,auditors),builder(next,actor.email,configScopes,companies,auditors));
     managerGrid={status:'CHECKED',ready:compared.ready,matched:compared.gridMatched,missing:compared.gridMissing,extra:compared.gridExtra};
    }
    numericSnapshotWhatIf={readOnly:true,writeAuthorized:false,cutoverAuthorized:false,consistentSnapshot:false,
     eligible:hypothetical.eligible,blocked:hypothetical.blocked,blockedFieldColumns:hypothetical.blockedFieldColumns,strictChecked:after.checked,strictMatched:after.matched,
     strictRowMismatch:after.rowMismatch,strictHeaderMismatch:after.headerMismatch,managerGrid};
   }
   const payload={success:true,readOnly:true,gridFirestoreReadEnabled,projection,...report,grid,
    ...(strictRequested?{strictLifecycleParity,numericSnapshotWhatIf}:{}),serverMs:Date.now()-started};
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(payload));return;
  }
  // DEV one-off: legacy Model C snapshots without Grid shape. Preview is read-only;
  // execute needs its own default-off flag, same-origin and the preview manifest.
  if(u.pathname==='/api/v1/planning/snapshot-shape-upgrade'&&(req.method==='GET'||req.method==='POST')){
   if(!runtime.isDev||process.env.K_SERVICE!=='ams-fase12-dev'||!planningAtomicStore){res.writeHead(404,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end();return;}
   const writeEnabled=process.env.AMS_DEV_SNAPSHOT_SHAPE_UPGRADE_WRITE_ENABLED==='true';
   const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(body));};
   let manifest=null;
   if(req.method==='POST'){
    let originOk=false;try{const origin=new URL(String(req.headers.origin||''));originOk=origin.protocol==='https:'&&origin.host===String(req.headers.host||'');}catch{}
    if(!originOk){send(403,{success:false,code:'ORIGIN_REJECTED'});return;}
    if(!writeEnabled){send(409,{success:false,code:'SHAPE_UPGRADE_WRITE_DISABLED'});return;}
    manifest=(await readBoundedJson(req,512)).manifest;
   }
   const [sheetValues,records]=await Promise.all([readPlanningRows(),listAllPlanningAudits20(planningAtomicStore)]);
   try{
    if(req.method==='GET'){const {candidates,...plan}=planSnapshotShapeUpgrades20(sheetValues,records);send(200,{success:true,readOnly:true,writeEnabled,...plan});return;}
    send(200,{success:true,readOnly:false,...await executeSnapshotShapeUpgrades20({store:planningAtomicStore,sheetValues,records,manifest})});
   }catch(error){send(409,{success:false,code:String(error?.message||'SHAPE_UPGRADE_FAILED').replace(/[^A-Z0-9_]/g,'').slice(0,80)});}
   return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-parity'){
   if(!planningAtomicParity){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('ATOMIC_PARITY_BODY_TOO_LARGE');}
   let options={};try{options=JSON.parse(raw||'{}');}catch{throw Error('ATOMIC_PARITY_BODY_INVALID');}
   const result=await planningAtomicParity.verify({startRow:options.startRow??2,limit:options.limit??200});
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({success:true,...result}));return;
  }
  // Canonical DEV-only migration console; cannot run from the tagged
  // read-only preflight, or without confirmed independent writer freeze.
  if(req.method==='GET'&&u.pathname==='/manager/dev-cutover-backfill'){
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager required');return;}
   const canonicalHost='ams-fase12-dev-zwtcar7xpa-ew.a.run.app';
   if(!runtime.isDev||String(req.headers.host||'').toLowerCase()!==canonicalHost||
      process.env.AMS_DEV_CUTOVER_HTTP_WRITE_FREEZE_ENABLED!=='true'||
      process.env.AMS_DEV_ATOMIC_PREFLIGHT_ENABLED!=='true'||
      process.env.AMS_DEV_ATOMIC_BACKFILL_WRITE_ENABLED!=='true'||
      process.env.AMS_DEV_LEGACY_WRITERS_FROZEN_VERIFIED!=='true'||
      planningAtomicEnabled){
    res.writeHead(409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'DEV_CUTOVER_OPERATOR_GATE_NOT_READY'}));return;
   }
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
    'x-content-type-options':'nosniff','x-frame-options':'DENY',
    'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
   res.end(devCutoverConsole20());return;
  }
  // Post-backfill verification is a pure read of canonical Sheets, Firestore
  // audit snapshots, slot claims and the outbox. Do not expose a mutation
  // endpoint or use readiness flags as a substitute for this evidence.
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/atomic-cutover-evidence-readonly'){
   if(!runtime.isDev){res.writeHead(404,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager required');return;}
   if(!planningAtomicPrepEnabled||planningAtomicEnabled||!planningCutoverDataAudit){
    res.writeHead(409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,code:'ATOMIC_CUTOVER_READONLY_EVIDENCE_UNAVAILABLE'}));return;
   }
   const report=await planningCutoverDataAudit.verify({maxPages:50});
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,...report}));return;
  }
  // Manager-only, genuinely read-only backfill preflight. The preflight tag
  // rejects all business POSTs; GET cannot trigger Firestore seed or cutover.
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/atomic-backfill-dry-run'){
   if(!runtime.isDev){res.writeHead(404,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager required');return;}
   if(!planningAtomicPrepEnabled||planningAtomicEnabled||!planningAtomicBackfill){
    res.writeHead(409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,code:'ATOMIC_PREFLIGHT_PREPARATION_NOT_READ_ONLY'}));return;
   }
   const rawLimit=u.searchParams.get('limit')||'200';
   const rawStart=u.searchParams.get('startRow')||'2';
   if(!/^\d{1,3}$/.test(rawLimit)||!/^\d{1,4}$/.test(rawStart)){
    res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({success:false,code:'BACKFILL_DRY_RUN_PARAMS_INVALID'}));return;
   }
   const limit=Number(rawLimit),startRow=Number(rawStart);
   if(limit<1||limit>200||startRow<2||startRow>2000){
    res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({success:false,code:'BACKFILL_DRY_RUN_PARAMS_OUT_OF_RANGE'}));return;
   }
   const report=await planningAtomicBackfill.run({dryRun:true,startRow,limit});
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,...report}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/atomic-backfill'){
   if(!planningAtomicBackfill){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('PLANNING_BACKFILL_REQUEST_TOO_LARGE');}
   let input={};try{input=JSON.parse(raw||'{}');}catch{throw Error('PLANNING_BACKFILL_REQUEST_INVALID');}
   const dryRun=input.dryRun!==false;
   if(!dryRun&&(planningAtomicEnabled||!planningAtomicPrepEnabled||process.env.AMS_DEV_CUTOVER_HTTP_WRITE_FREEZE_ENABLED!=='true'||process.env.AMS_DEV_ATOMIC_BACKFILL_WRITE_ENABLED!=='true'||process.env.AMS_DEV_LEGACY_WRITERS_FROZEN_VERIFIED!=='true'))throw Error('PLANNING_DEV_BACKFILL_WRITE_NOT_AUTHORIZED');
   const result=await planningAtomicBackfill.run({dryRun,startRow:input.startRow??2,limit:input.limit??100,sourceManifest:input.sourceManifest??null});
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({success:true,...result}));return;
  }
  if(req.method==='GET'&&u.pathname==='/visit-composition'){
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
    'x-content-type-options':'nosniff','x-frame-options':'DENY',
    'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
   res.end(managerVisitCompositionPage20());return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/visit-composition-readiness'){
   if(!runtime.isDev){res.writeHead(404,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager required');return;}
   const status=planningCutoverCompatibility20({
    environment:'DEV',atomicEnabled:planningAtomicEnabled,
    compositionEnabled:compositionWriteRequested,
    legacyRetired:process.env.AMS_GAS_LIFECYCLE_WRITER_RETIRED_VERIFIED==='true',
    managerOwnerShared:process.env.AMS_MANAGER_LIFECYCLE_OWNER_SHARED_VERIFIED==='true',
    backfillParity:process.env.AMS_DEV_ATOMIC_BACKFILL_PARITY_VERIFIED==='true',
    legacyWritersFrozen:process.env.AMS_DEV_LEGACY_WRITERS_FROZEN_VERIFIED==='true',
    liveWriterRouteParityVerified:process.env.AMS_DEV_ATOMIC_LIVE_WRITER_ROUTE_PARITY_VERIFIED==='true',
    migratedWriterPaths:classifiedPlanningCutoverPaths20(),
    deferredManagementRoutes:planningAtomicDeferredManagementRoutes20
    // Compiled route classification only; runtime flags still require independent verification.
   });
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(JSON.stringify({success:true,...status}));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/visit-composition-editor-context'){
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
   const roster=planningFirestoreReadEnabled?await getPlanningRoster():await rosterFor();
   const auditors=roster.filter(x=>x.role==='auditor'&&x.active!==false).map(x=>({
    auditorId:x.auditorId,email:x.email,name:x.displayName}));
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,auditors,writeEnabled:Boolean(planningAtomicComposition||standaloneVisitComposition),togetherWriteEnabled:Boolean(planningAtomicCommands),separateWriteEnabled:Boolean(planningAtomicComposition||separateScopeSave)}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/grouped-visit-save'){
   const save=groupedVisitSave??separateScopeSave;
   if(!save){res.writeHead(404,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req,{firestoreRoster:true});
   const origin=String(req.headers.origin||'');
   if(actor?.role!=='manager'||origin!=='https://'+req.headers.host){res.writeHead(403);res.end();return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536){res.writeHead(413);res.end();return;}}
   let body;try{body=JSON.parse(raw);}catch{res.writeHead(400);res.end();return;}
   try{
    const result=await operationalFirestoreBoundary.run('native-grouped-visit-save',()=>save({actor,body}));
    planningCache.invalidate();
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(result));
   }catch(error){
    const rejected=error.writeOutcome==='NOT_COMMITTED';
    res.writeHead(rejected?409:503,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:error.message,writeOutcome:rejected?'NOT_COMMITTED':'UNKNOWN',...(rejected?{}:{commitStatus:'UNKNOWN'})}));
   }
   return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/visit-composition-atomic'){
   if(!planningAtomicComposition&&!standaloneVisitComposition&&!separateScopeSave){res.writeHead(404,{'cache-control':'no-store'});res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'||runtime.firestoreOnly&&req.headers.origin!==runtime.origin){res.writeHead(actor?403:401);res.end('Manager required');return;}
   if(planningNoMailTest)throw Error('PLANNING_NO_MAIL_TEST_OPERATION_NOT_AUTHORIZED');
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536)throw Error('VISIT_COMPOSITION_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('VISIT_COMPOSITION_BODY_INVALID');}
   if(body?.composition!=='SEPARATELY')throw Error('VISIT_COMPOSITION_SPLIT_REQUIRED');
   if(separateScopeSave&&body.visits?.length===1&&body.visits[0]?.obligationId){
    const visit=body.visits[0];
    try{
     const result=await operationalFirestoreBoundary.run('native-selected-scope-save',
      ()=>separateScopeSave({actor,body:{...body,visits:[{...visit,obligationIds:[visit.obligationId]}]}}));
     planningCache.invalidate();
     res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
     res.end(JSON.stringify(result));
    }catch(error){
     const rejected=error.writeOutcome==='NOT_COMMITTED';
     res.writeHead(rejected?409:503,{'content-type':'application/json','cache-control':'no-store'});
     res.end(JSON.stringify({success:false,error:error.message,writeOutcome:rejected?'NOT_COMMITTED':'UNKNOWN',...(rejected?{}:{commitStatus:'UNKNOWN'})}));
    }
    return;
   }
   if(!standaloneVisitComposition&&!planningAtomicComposition){
    res.writeHead(400,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'SELECT_ONE_SCOPE_TO_SAVE'}));return;
   }
   if(!modelCLifecycleEnabled&&cloudLegacyPlanningBlocked(body)){rejectCloudLegacyPlanning(res);return;}
   const result=await (standaloneVisitComposition?standaloneVisitComposition({actor,body}):planningAtomicComposition.commit({actor,body}));
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  // The existing R5 Planner posts to commit-handoff. Once atomic mode
  // is enabled, keep its response contract but use the *same* Firestore
  // transaction/projector as direct-commit; never proxy to the Sheets writer.
  if(req.method==='POST'&&(planningAtomicAuditorIdentity||runtime.isDev&&runtime.firestoreOnly)&&u.pathname===atomicAuditorIdentityRoute20){
   const origin=String(req.headers.origin||'').trim();
   const testHost=runtime.isDev&&Boolean(process.env.AMS_DEV_AUDITOR_EMAIL_TEST_UID)&&
    req.headers.host==='auditor-email-test---'+new URL(runtime.origin).hostname;
   if(testHost?origin!=='https://'+req.headers.host:origin!==runtime.origin){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_AUDITOR_IDENTITY_ORIGIN_FORBIDDEN'}));return;
   }
   const actor=await session(req);
   if(actor?.role!=='manager'){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_AUDITOR_IDENTITY_MANAGER_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)throw Error('ATOMIC_AUDITOR_IDENTITY_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('ATOMIC_AUDITOR_IDENTITY_BODY_INVALID');}
   const nativeNameChange=modelCNativeCutover&&nativeReferenceProfiles&&
    typeof body?.email==='string'&&typeof body?.newEmail==='string'&&
    body.email.trim().toLowerCase()===body.newEmail.trim().toLowerCase();
   const input={actor,path:u.pathname,body,cookie:String(req.headers.cookie||''),origin:testHost?runtime.origin:origin};
   const nativeEmailChange=runtime.isDev&&(runtime.firestoreOnly||process.env.AMS_DEV_FIRESTORE_AUDITOR_EMAIL_WRITE_ENABLED==='true');
   if(testHost&&(!nativeEmailChange||typeof body?.email!=='string'||typeof body?.newEmail!=='string'||
     body.email.trim().toLowerCase()===body.newEmail.trim().toLowerCase())){
    res.writeHead(409,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'AUDITOR_EMAIL_TEST_WRITE_DISABLED'}));return;
   }
   const result=await (nativeNameChange||nativeEmailChange?writeNativeReferenceProfile20(input):planningAtomicAuditorIdentity.commit(input));
   res.writeHead(result.status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result.payload));return;
  }
  const nativeAuditorGovernance=modelCNativeCutover&&nativeReferenceProfiles&&atomicAuditorGovernanceRoutes20.includes(u.pathname);
  if(req.method==='POST'&&!nativeAuditorGovernance&&planningAtomicAuditorGovernance&&atomicAuditorGovernanceRoutes20.includes(u.pathname)){
   const origin=String(req.headers.origin||'').trim();
   if(origin!==runtime.origin){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_AUDITOR_GOVERNANCE_ORIGIN_FORBIDDEN'}));return;
   }
   const actor=await session(req);
   if(actor?.role!=='manager'){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_AUDITOR_GOVERNANCE_MANAGER_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>32768)throw Error('ATOMIC_AUDITOR_GOVERNANCE_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('ATOMIC_AUDITOR_GOVERNANCE_BODY_INVALID');}
   const result=await planningAtomicAuditorGovernance.commit({actor,path:u.pathname,body,
    cookie:String(req.headers.cookie||''),origin});
   res.writeHead(result.status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result.payload));return;
  }
  if(req.method==='POST'&&!companyScopeFirestore&&planningAtomicCompanyScopes&&atomicCompanyScopeRoutes20.includes(u.pathname)){
   const origin=String(req.headers.origin||'').trim();
   if(origin!==runtime.origin){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_COMPANY_SCOPES_ORIGIN_FORBIDDEN'}));return;
   }
   const actor=await session(req);
   if(actor?.role!=='manager'){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_COMPANY_SCOPES_MANAGER_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('ATOMIC_COMPANY_SCOPES_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('ATOMIC_COMPANY_SCOPES_BODY_INVALID');}
   const result=await planningAtomicCompanyScopes.commit({actor,path:u.pathname,body,
    cookie:String(req.headers.cookie||''),origin});
   res.writeHead(result.status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result.payload));return;
  }
  const nativeScopeProfile=(prodFirestoreOnly||modelCNativeCutover)&&/^\/api\/v1\/manager\/scopes\/(create|policy|cosmetic|scheme-version|hours-version|certification-body)$/.test(u.pathname);
  if(req.method==='POST'&&!nativeScopeProfile&&planningAtomicScopeAdmin&&atomicScopeAdminRoutes20.includes(u.pathname)){
   const origin=String(req.headers.origin||'').trim();
   if(origin!==runtime.origin){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_SCOPE_ORIGIN_FORBIDDEN'}));return;
   }
   const actor=await session(req);
   if(actor?.role!=='manager'){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_SCOPE_MANAGER_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('ATOMIC_SCOPE_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('ATOMIC_SCOPE_BODY_INVALID');}
   const result=await planningAtomicScopeAdmin.commit({actor,path:u.pathname,body,
    cookie:String(req.headers.cookie||''),origin});
   res.writeHead(result.status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result.payload));return;
  }
  if((prodFirestoreOnly||modelCNativeCutover)&&req.method==='GET'&&u.pathname==='/api/v1/manager/scopes/impact'){
   const actor=await session(req,{firestoreRoster:true});
   const scopeCode=String(u.searchParams.get('scopeCode')||'').trim();
   const field=String(u.searchParams.get('field')||'').trim();
   const fields=['Default_hours','Active','Archived','Max number audits','Rotation_Normal_Maximum','Rotation_Applies',
    'Rotation_Plus_One_Permitted','Min_Interval_Months','Planning from','Planning to','Extension','Recurring',
    'Obligation cycle','Complete by','Provisioning source','Trigger source','Source service','Max_Offsite_Hours'];
   const sendImpact=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   if(actor?.role!=='manager'){sendImpact(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});return;}
   if(!scopeCode||!fields.includes(field)){sendImpact(400,{ok:false,error:'IMPACT_FIELD_NOT_ALLOWED'});return;}
   try{
    const result=await operationalFirestoreBoundary.run('scope-impact',async()=>{
     const [config,obligations,audits]=await Promise.all([
      readToolkitReference20('config_scopes'),(prodObligationReadStore??extensionModelCContext).readScopeObligations(scopeCode),readVersionedPlanningAudits()
     ]);
     const [header,...rows]=referenceMatrix20(config);
     const matches=rows.filter(row=>String(row[header.indexOf('ScopeCode')]??'').trim()===scopeCode);
     if(matches.length!==1||!header.includes(field))throw Error('SCOPE_IDENTITY_OR_FIELD_UNVERIFIED');
     const linked=new Set(obligations.map(item=>item.auditId));
     const impacted=audits.filter(audit=>linked.has(audit.auditId));
     const open=impacted.filter(audit=>!audit.removed&&!/^(completed|cancelled|canceled|rejected)$/i.test(audit.snapshot?.status));
     return {ok:true,readOnly:true,scopeCode,field,current:String(matches[0][header.indexOf(field)]??''),
      linkedAudits:impacted.length,openAudits:open.length,accepted:open.filter(audit=>audit.snapshot.status==='Accepted').length,
      impacted:open.slice(0,100).map(audit=>({auditId:audit.auditId,status:audit.snapshot.status})),truncated:open.length>100};
    });
    sendImpact(200,result);
   }catch(error){sendImpact(409,{ok:false,error:'IMPACT_PREVIEW_UNAVAILABLE',detail:error.message});}
   return;
  }
  const companyScopeCommand=/^\/api\/v1\/manager\/company-management\/scopes\/(assign|hours|save|certification)$/.exec(u.pathname)?.[1];
  if(req.method==='POST'&&u.pathname==='/api/v1/manager/company-management/create'){
   const reply=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));};
   if(!companyCreateFirestoreEnabled)return reply(503,{ok:false,error:'Company creation is unavailable.'});
   if(req.headers.origin!==runtime.origin)return reply(403,{ok:false,error:'ORIGIN_REJECTED'});
   const actor=await session(req,{firestoreRoster:true});
   if(actor?.role!=='manager'||!actor.auditorId)return reply(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});
   try{
    const body=await readBoundedJson(req,8192);
    const fields={Company:body?.name,Number:body?.number,Region:body?.region,Country:body?.country};
    for(const key of Object.keys(fields)){
     const value=fields[key]??'';
     if(typeof value!=='string'||value.trim().length>200)return reply(400,{ok:false,error:'Check the company fields.'});
     fields[key]=value.trim();
    }
    if(!fields.Company)return reply(400,{ok:false,error:'Enter a company name.'});
    const companyUid='COMP_'+randomUUID();
    await operationalFirestoreBoundary.run('company-create',async()=>{
     const companyStore=prodCompanyManagement??rejectReferences;
     const table=await companyStore.readTable('companies');
     const {headers,rows,meta}=table;
     if(!meta?.updateTime||meta.stale)throw Error('Company records could not be verified.');
     const index=key=>headers.indexOf(key);
     const values={...fields,Company_UID:companyUid,Status:'Active','Active Audits':'No',
      Locations_JSON:JSON.stringify([{code:'HQ',name:'HQ',active:true,hq:true}])};
     if(Object.keys(values).some(key=>key!=='Active Audits'&&index(key)<0))throw Error('Company fields are unavailable.');
     const normalize=value=>String(value??'').trim().toLowerCase();
     if(rows.some(row=>fields.Number&&normalize(row.cells[index('Number')])===normalize(fields.Number)||
      normalize(row.cells[index('Company')])===normalize(fields.Company)&&normalize(row.cells[index('Country')])===normalize(fields.Country)))
      throw Error('A company with this name and country or company number already exists.');
     const row={key:companyUid,rowIndex:rows.reduce((last,item)=>Math.max(last,item.rowIndex),0)+1,cells:headers.map(key=>values[key]??'')};
     await companyStore.commitChanges([{table:'companies',meta,headers,rowCount:rows.length+1,writer:'COMPANY_CREATE',puts:[{row,create:true}]}],
      {auditEvent:{id:companyUid,entityUid:companyUid,actorUid:actor.auditorId,action:'COMPANY_CREATE',at:new Date().toISOString()}});
    });
    planningCache.invalidate();
    return reply(201,{ok:true,companyUid});
   }catch(error){return reply(409,{ok:false,error:String(error.message||'Company could not be created.')});}
  }
  const companyHoursRead=['/api/v1/manager/company-scope-hours','/api/v1/manager/company-scope-hours/resolve'].includes(u.pathname);
  const companyScopeNativeRoute=prodFirestoreOnly
   ?req.method==='POST'&&companyScopeCommand==='assign'
   :req.method==='POST'&&companyScopeCommand||req.method==='GET'&&companyHoursRead;
  if(companyScopeFirestore&&companyScopeNativeRoute){
   const actor=await session(req,{firestoreRoster:true});
   const sendCompanyScope=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   if(actor?.role!=='manager'){sendCompanyScope(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});return;}
   if(req.method==='POST'&&req.headers.origin!==runtime.origin){
    sendCompanyScope(403,{ok:false,error:'ATOMIC_CONFIG_ORIGIN_FORBIDDEN'});return;
   }
   try{
    const result=await operationalFirestoreBoundary.run('company-scopes',async()=>{
     if(req.method==='POST'){
      const body=await readBoundedJson(req);
      const outcome=await companyScopeFirestore.mutate({actor,command:companyScopeCommand,body});
      if(companyScopeCommand==='assign')planningCache.invalidate();
      return outcome;
     }
     if(!u.pathname.endsWith('/resolve'))return {ok:true,...await companyScopeFirestore.hours()};
     const companyId=u.searchParams.get('companyUid'),scopeCode=u.searchParams.get('scopeCode'),effectiveDate=u.searchParams.get('effectiveDate');
     if(!companyId||!scopeCode||!effectiveDate)throw Object.assign(Error('RESOLUTION_PARAMETERS_REQUIRED'),{status:400});
     return {ok:true,...await companyScopeFirestore.hours({companyId,scopeCode,effectiveDate}),readOnly:true,cutover:true};
    });
    sendCompanyScope(200,result);
   }catch(error){
    sendCompanyScope(error.status||409,{ok:false,error:error.message,
     ...(error.current!==undefined?{current:error.current}:{}),...(error.scopeCode?{scopeCode:error.scopeCode}:{})});
   }
   return;
  }
  const companyProfile=['/api/v1/manager/company-management/save','/api/v1/auditor/company-management/save'].includes(u.pathname);
  const productionStaffProfile=prodFirestoreOnly&&u.pathname==='/api/v1/manager/auditor-management/profile/save';
  const nativeProfile=nativeScopeProfile||nativeAuditorGovernance||productionStaffProfile||
   companyProfile&&Boolean(prodCompanyManagement||nativeReferenceProfiles)||nativeReferenceProfiles&&[
   '/api/v1/manager/auditor-management/profile/save','/api/v1/manager/auditor-management/role/save',
   '/api/v1/manager/auditor-management/active/save'
  ].includes(u.pathname);
  if(req.method==='POST'&&(nativeProfile||planningAtomicConfigBridge&&atomicConfigurationRoutes20.includes(u.pathname))){
   const origin=String(req.headers.origin||'').trim();
   if(origin!==runtime.origin){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_CONFIG_ORIGIN_FORBIDDEN'}));return;
   }
   const actor=await session(req);
   const requiredRole=u.pathname==='/api/v1/auditor/company-management/save'?'auditor':'manager';
   if(actor?.role!==requiredRole){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'ATOMIC_CONFIG_ROLE_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536)throw Error('ATOMIC_CONFIG_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('ATOMIC_CONFIG_BODY_INVALID');}
   const input={actor,path:u.pathname,body,cookie:String(req.headers.cookie||''),origin};
   const result=await (nativeProfile?writeNativeReferenceProfile20(input):planningAtomicConfigBridge.commit(input));
   if((companyProfile||nativeScopeProfile||productionStaffProfile)&&result.payload?.ok===true)planningCache.invalidate();
   res.writeHead(result.status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result.payload));return;
  }
  if(req.method==='GET'&&auditorHistoryFirestore&&u.pathname==='/api/v1/manager/auditor-management/history'){
   const actor=await session(req,{firestoreRoster:true});
   let status=actor?.role==='manager'?200:actor?403:401;
   let payload={ok:false,error:'MANAGER_REQUIRED'};
   if(status===200){
    const uid=String(u.searchParams.get('auditorUid')||'').trim();
    const rows=await operationalFirestoreBoundary.run('auditor-history',async()=>{
     if(!uid)return null;
     const directory=await readToolkitReference20('auditors');
     if(!directory.rows.some(person=>person.key===uid))return null;
     const displayName=directory.headers.indexOf('Name'),email=directory.headers.indexOf('E-mail');
     const roster=directory.rows.map(person=>({auditorId:person.key,displayName:person.cells[displayName],email:person.cells[email]}));
     return auditorHistoryFirestore.read(uid,roster);
    });
    if(rows!==null){
     payload={ok:true,rows};
    }else{
     status=404;payload={ok:false,error:'AUDITOR_UID_UNKNOWN'};
    }
   }
   res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(payload));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/manager/certificate-followup/summary'&&(prodFirestoreOnly||modelCNativeCutover)&&readVersionedPlanningAudits){
   const reply=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   const actor=await session(req,{firestoreRoster:true});
   if(actor?.role!=='manager'){reply(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});return;}
   try{
    const today=new Date().toISOString().slice(0,10);
    const summary=await operationalFirestoreBoundary.run('certificate-followup-summary',async()=>{
     const audits=await readVersionedPlanningAudits();
     const pending=audits.flatMap(audit=>{
      const state=audit.snapshot?.certificateFollowup;
      return audit.removed&&audit.snapshot.status==='Completed'&&state?.state==='PENDING'?[state]:[];
     });
     return {pending:pending.length,overdue:pending.filter(state=>state.alertFrom&&today>=state.alertFrom).length};
    });
    reply(200,{ok:true,...summary});
   }catch(error){reply(error.status||409,{ok:false,error:error.message});}
   return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/manager/certificate-followup'&&(prodFirestoreOnly||modelCNativeCutover)&&nativeComplete){
   const reply=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   const actor=await session(req,{firestoreRoster:true});
   if(actor?.role!=='manager'){reply(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});return;}
   if(req.headers.origin!==runtime.origin){reply(403,{ok:false,error:'ORIGIN_REJECTED'});return;}
   try{
    const body=await readBoundedJson(req);
    const result=await operationalFirestoreBoundary.run('certificate-followup',()=>nativeComplete.settle({actor,body}));
    planningCache.invalidate();
    reply(200,{ok:true,...result});
   }catch(error){reply(error.status||409,{ok:false,error:error.message});}
   return;
  }
  if(['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/manager/rejection-reasons'){
   const reply=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   if(!rejectionReasons){reply(404,{ok:false,error:'REJECT_REASON_CATALOG_UNAVAILABLE'});return;}
   const actor=await session(req,{firestoreRoster:true});
   if(actor?.role!=='manager'){reply(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});return;}
   if(req.method==='POST'&&req.headers.origin!==runtime.origin){reply(403,{ok:false,error:'ORIGIN_REJECTED'});return;}
   try{
    const data=await operationalFirestoreBoundary.run('rejection-reasons',async()=>req.method==='GET'
     ?rejectionReasons.list():rejectionReasons.save(await readBoundedJson(req),actor));
    reply(200,{ok:true,...data});
   }catch(error){reply(error.status||409,{ok:false,error:error.message});}
   return;
  }
  if(['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/manager/scope-constraints'&&scopeConstraintManagement){
   const reply=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   await operationalFirestoreBoundary.run('scope-constraint-management',async()=>{
    const actor=await session(req,{firestoreRoster:true});
    if(actor?.role!=='manager'||!actor.auditorId)return reply(actor?403:401,{ok:false,error:'MANAGER_REQUIRED'});
    const kind=u.searchParams.get('kind'),entity=u.searchParams.get('entity');
    try{
     if(req.method==='GET')return reply(200,{ok:true,...await scopeConstraintManagement.list(kind,entity)});
     if(req.headers.origin!==runtime.origin)return reply(403,{ok:false,error:'ORIGIN_FORBIDDEN'});
     let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)return reply(413,{ok:false,error:'INPUT_TOO_LARGE'});}
     let body;try{body=JSON.parse(raw);}catch{return reply(400,{ok:false,error:'INVALID_JSON'});}
     if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,{ok:false,error:'INVALID_INPUT'});
     return reply(200,{ok:true,...await scopeConstraintManagement.save(kind,entity,body,actor)});
    }catch(error){
     const code=String(error.message||'');
     return reply(error.status??(code==='REFERENCE_FIRESTORE_CONFLICT'?409:503),
      {ok:false,error:/^[A-Z_]+$/.test(code)?code:'SCOPE_CONSTRAINT_SAVE_FAILED'});
    }
   });
   return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/auditor/email-action-read'&&modelCNativeCutover){
   const sendRead=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   await operationalFirestoreBoundary.run('native-email-action-read',async()=>{
    const actor=await session(req,{firestoreRoster:true});
    if(!actor)return sendRead(401,{success:false,error:'SESSION_REQUIRED'});
    if(actor.role!=='auditor'||!actor.auditorId)
     return sendRead(403,{success:false,error:'AUDITOR_UID_REQUIRED'});
    const auditId=String(u.searchParams.get('auditId')??'').trim();
    if(!/^[\p{L}\p{N}_,.-]{1,120}$/u.test(auditId))
     return sendRead(400,{success:false,error:'INVALID_AUDIT_ID'});
    const audit=await planningAtomicStore.readAudit(auditId);
    if(!audit||audit.removed)return sendRead(404,{success:false,error:'AUDIT_NOT_FOUND'});
    if(audit.auditorId!==actor.auditorId)
     return sendRead(403,{success:false,error:'AUDITOR_ACTION_NOT_ASSIGNED'});
    const status=String(audit.snapshot?.status??'').trim().toUpperCase().replace(/\s+/g,'_');
    const allowedActions=audit.pendingOperationId?[]:status==='APPROVED'?['ACCEPT']:status==='PENDING_APPROVAL'?['CANCEL']:[];
    return sendRead(200,{success:true,rows:[{auditId,statusKey:status,allowedActions,sourceRevision:audit.snapshot.sourceRevision}]});
   });
   return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/internal/auditor/complete-direct'&&planningAtomicInternalComplete){
   const expected=Buffer.from(String(process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY||'')),
    supplied=Buffer.from(String(req.headers['x-ams-bridge-key']||''));
   if(expected.length<16||supplied.length!==expected.length||!timingSafeEqual(expected,supplied)){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'BRIDGE_FORBIDDEN'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('AUDITOR_COMPLETE_ATOMIC_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('AUDITOR_COMPLETE_ATOMIC_BODY_INVALID');}
   const email=String(body?.actorEmail||'').trim().toLowerCase();
   const requestedUid=String(body?.actorUid??'').trim();
   const complete=async()=>{
    const roster=await (nativeComplete?getPlanningRoster():getRoster());
    const matches=roster.filter(x=>x.role==='auditor'&&x.active!==false&&x.auditorId&&
     (requestedUid?x.auditorId===requestedUid&&(!email||x.email===email):x.email===email));
    if((!requestedUid&&!email)||matches.length!==1)throw Error('AUDITOR_COMPLETE_ATOMIC_IDENTITY_NOT_UNIQUE');
    const completeInput={actor:{role:'auditor',auditorId:matches[0].auditorId,email:matches[0].email},body,action:'COMPLETE'};
    return (nativeComplete??planningAtomicInternalComplete).commit(completeInput);
   };
   const result=await (nativeComplete?operationalFirestoreBoundary.run('native-model-c-internal-complete',complete):complete());
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/manager/company-management/extension-obligations'&&nativeExtension){
   const actor=await session(req,{firestoreRoster:true});
   const companyUid=String(u.searchParams.get('companyUid')||'').trim();
   const requestedAuditId=String(u.searchParams.get('auditId')||'').trim();
   if(actor?.role!=='manager'||!companyUid||companyUid.length>180||requestedAuditId.length>220){
    res.writeHead(actor?.role!=='manager'?(actor?403:401):400,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:actor?.role!=='manager'?'MANAGER_REQUIRED':'INVALID_EXTENSION_DOSSIER'}));return;
   }
   const records=await operationalFirestoreBoundary.run('native-model-c-extension-dossier',async()=>{
    const [companyObligations,dependencies]=await Promise.all([
     extensionContext.readCompanyObligations(companyUid),readFirestoreScopeDependencies20()
    ]);
    const candidates=companyObligations.filter(item=>item.linkState==='ACTIVE'&&
     (!requestedAuditId||item.auditId===requestedAuditId));
    const contexts=new Map();
    const getContext=auditId=>{
     if(!contexts.has(auditId))contexts.set(auditId,Promise.all([
      extensionPlanningStore.readAudit(auditId),extensionContext.readAuditContext({auditId,companyUid})
     ]));
     return contexts.get(auditId);
    };
    return Promise.all(candidates.map(async item=>{
     const {auditId,obligationId,scopeCode,revision,effectiveExpiry,windowFrom,windowTo,extensionApplied}=item;
     const command=extensionApplied?'undo':'apply';
     const record={auditId,auditIds:[auditId],obligationId,scopeCode,revision,effectiveExpiry,windowFrom,windowTo,
      extensionApplied,extensionTransactionId:extensionApplied?item.lastPlanningOperationId:undefined,
      canApply:false,canUndo:false};
     try{
      const [audit,context]=await getContext(auditId);
      record.auditStatuses=[{auditId,status:audit?.snapshot?.status||context.lifecycleStatus}];
      if(!record.effectiveExpiry&&audit?.snapshot){
       const {headers,row}=audit.snapshot;
       const auditExpiry=String(row[headers.indexOf('Extended Expiration Date')]||row[headers.indexOf('Date - Will Expire')]||'');
       if(/^\d{4}-\d{2}-\d{2}$/.test(auditExpiry))record.auditExpiry=auditExpiry;
      }
      record.extensionMonths=context.policyByScope[scopeCode]?.extensionMonths;
      if(audit?.snapshot?.status!=='Pending Planning'||audit.removed||audit.pendingOperationId||
         audit.blocks?.length||audit.claimIds?.length)throw Error('EXT_ATOMIC_BACKFILL_OR_PARITY_REQUIRED');
      const {writeSet}=await buildModelCExtensionWriteSet20({auditId,companyUid,obligationId,command,
       actorUid:actor.auditorId,operationId:'READ_ONLY_PREVIEW',readContext:async()=>context,
       readCompanyObligations:async()=>companyObligations,readDependencies:async()=>dependencies,
       readOutbox:extensionPlanningStore.readOutbox});
      record.affectedScopes=writeSet.changes.map(change=>change.scopeCode);
      record.canApply=command==='apply';
      record.canUndo=command==='undo';
     }catch(error){
      const reason=String(error?.message||'');
      if(!/^EXT_(ATOMIC_|CONTEXT_NOT_MIGRATED|SCOPE_|TARGET_|SNAPSHOT_|ALREADY_|UNDO_|AGGREGATE_|EXTENSION_|DATE_)/.test(reason))throw error;
      record.ineligibleReason=reason;
     }
     return record;
    }));
   });
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({ok:true,companyUid,mode:'FIRESTORE_VERIFIED',records}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/manager/extension-obligation-command'&&planningAtomicExtension){
   const origin=String(req.headers.origin||'').trim();
   if(origin!==runtime.origin){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'EXT_ORIGIN_FORBIDDEN'}));return;
   }
   const actor=await session(req,{firestoreRoster:nativeExtension});
   if(actor?.role!=='manager'){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'MANAGER_SESSION_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)throw Error('EXT_ATOMIC_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('EXT_ATOMIC_BODY_INVALID');}
   if(!nativeExtension&&cloudLegacyPlanningBlocked(body)){rejectCloudLegacyPlanning(res);return;}
   if(!nativeExtension&&await verifiedNativeSaveFor(body)){
    res.writeHead(409,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'MODEL_C_LEGACY_EXTENSION_FENCED',writeOutcome:'NOT_COMMITTED'}));return;
   }
   const commitExtension=()=>planningAtomicExtension.commit({actor:{...actor,cookie:String(req.headers.cookie||'')},body});
   let result;
   try{
    result=await (nativeExtension?operationalFirestoreBoundary.run('native-model-c-extension',commitExtension):commitExtension());
   }catch(error){
    if(error.message!=='EXT_SCOPE_NOT_EXTENDABLE')throw error;
    res.writeHead(409,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:error.message,writeOutcome:'NOT_COMMITTED'}));return;
   }
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/manager/realized-hours-direct'&&(planningAtomicRealizedHours||prodRealizedHours)){
   const actor=await session(req);
   if(actor?.role!=='manager'||req.headers.origin!==runtime.origin){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:runtime.isDev?'DEV_MANAGER_SAME_ORIGIN_REQUIRED':'PROD_MANAGER_SAME_ORIGIN_REQUIRED',writeOutcome:'NOT_COMMITTED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('REALIZED_HOURS_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('REALIZED_HOURS_BODY_INVALID');}
   await respondToAtomicGridLifecycle(req,res,{actor,body,action:'REALIZED_HOURS'});return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/manager/self-planning-direct'&&planningAtomicSelfPlanning){
   if(prodFirestoreOnly&&String(req.headers.origin||'')!==runtime.origin){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'ORIGIN_REJECTED',writeOutcome:'NOT_COMMITTED'}));return;
   }
   const actor=await session(req);
   if(actor?.role!=='manager'){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'MANAGER_SESSION_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('SELF_PLANNING_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('SELF_PLANNING_BODY_INVALID');}
   await respondToAtomicGridLifecycle(req,res,{actor:{...actor,cookie:String(req.headers.cookie||'')},
    body,action:'SELF_PLANNING'});return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/batch-commit'&&(runtime.isDev||prodFirestoreOnly)&&planningAtomicCommands){
   const actor=await session(req);
   if(actor?.role!=='manager'||req.headers.origin!==runtime.origin){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:'MANAGER_SAME_ORIGIN_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536)throw Error('PLANNING_BATCH_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw);}catch{throw Error('PLANNING_BATCH_BODY_INVALID');}
   const items=body?.items;
   if(!Array.isArray(items)||items.length<2||items.length>8||
      items.some(item=>typeof item?.auditId!=='string'||!item.auditId.trim()||
       item.auditId!==item.auditId.trim()||!(/^[a-f0-9]{24}$/.test(item.sourceRevision||''))||
       typeof item.auditorUid!=='string'||!item.auditorUid.trim()||
       !Array.isArray(item.blocks)||!item.blocks.length||
       item.visitAuditIds||item.visitMembers||item.composition)||
      new Set(items.map(item=>item.auditId)).size!==items.length)
    throw Error('PLANNING_BATCH_ITEMS_INVALID');
   const outcomes=[];
   let stopped=false;
   for(const item of items){
    if(stopped){outcomes.push({auditId:item.auditId,state:'NOT_ATTEMPTED'});continue;}
    try{
     const result=await planningAtomicCommands.commit({actor:{...actor,cookie:String(req.headers.cookie||'')},body:item});
     if(result.commitStatus==='COMMITTED'){
      dispatchAtomicOutbox(result.operationId);
      const state=result.projectionStatus==='PROJECTED'?'PROJECTED':
       result.projectionStatus==='RECOVERY_REQUIRED'?'RECOVERY_REQUIRED':'PROJECTION_PENDING';
      outcomes.push({auditId:item.auditId,state,operationId:result.operationId});
      if(state!=='PROJECTED')stopped=true;
     }else{
      outcomes.push({auditId:item.auditId,state:result.status||result.projection||'STOPPED',operationId:result.operationId});
      stopped=true;
     }
    }catch(error){
     console.error('[AMS_BATCH_COMMIT_ERROR]',String(error?.message||'UNKNOWN').slice(0,140));
     outcomes.push({auditId:item.auditId,state:'STOPPED'});
     stopped=true;
    }finally{planningCache.invalidate();}
   }
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({ok:!stopped,outcomes}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/commit-handoff'&&planningAtomicCommands){
   const actor=await session(req);
   if(!actor||!['manager','auditor'].includes(actor.role)||runtime.firestoreOnly&&req.headers.origin!==runtime.origin){
    res.writeHead(actor?403:401,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:false,error:actor?'ROLE_OR_ORIGIN_FORBIDDEN':'PLANNING_SESSION_REQUIRED'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536)throw Error('PLANNING_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('PLANNING_BODY_INVALID');}
   const members=Array.isArray(body.visitAuditIds)?body.visitAuditIds.map(String).filter(Boolean):[],
    extra=members.filter(id=>id!==String(body.auditId||''));
   if(extra.length||Array.isArray(body.visitMembers)&&body.visitMembers.some(x=>String(x?.auditId||'')!==String(body.auditId||''))){
    if(!combinedVisitSave)throw Error('PLANNING_MULTI_AUDIT_HANDOFF_ATOMIC_NOT_MIGRATED');
    let outcome;
    try{outcome=await operationalFirestoreBoundary.run('native-combined-visit-save',()=>combinedVisitSave({actor,body}));}
    catch(error){
     if(error.writeOutcome!=='NOT_COMMITTED')throw error;
     res.writeHead(409,{'content-type':'application/json','cache-control':'no-store'});
     res.end(JSON.stringify({ok:false,success:false,writeOutcome:'NOT_COMMITTED',error:error.message}));return;
    }
    planningCache.invalidate();
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({ok:true,result:outcome}));return;
   }
   const outcome=await planningAtomicCommands.commit({actor:{...actor,cookie:String(req.headers.cookie||'')},body});
   if(outcome.commitStatus==='COMMITTED')dispatchAtomicOutbox(outcome.operationId);
   planningCache.invalidate();
   const writeOwner=!runtime.isDev&&runtime.firestoreOnly?'CLOUD_RUN_PROD_FIRESTORE_ATOMIC_PLANNING':'CLOUD_RUN_DEV_FIRESTORE_ATOMIC_PLANNING';
   const result={...outcome,newStatus:actor.role==='manager'?'Approved':'Pending Approval',directCommit:true,writeOwner};
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({ok:true,result,writeOwner}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/direct-commit'&&planningAtomicCommands){
   const actor=await session(req);
   if(!actor||runtime.firestoreOnly&&req.headers.origin!==runtime.origin){res.writeHead(actor?403:401,{'content-type':'application/json'});res.end(JSON.stringify({success:false,error:actor?'ORIGIN_FORBIDDEN':'PLANNING_SESSION_REQUIRED'}));return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536)throw Error('PLANNING_BODY_TOO_LARGE');}
   let body;try{body=JSON.parse(raw||'{}');}catch{throw Error('PLANNING_BODY_INVALID');}
   const result=await planningAtomicCommands.commit({actor:{...actor,cookie:String(req.headers.cookie||'')},body});
   if(result.commitStatus==='COMMITTED')dispatchAtomicOutbox(result.operationId);
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({...result,directCommit:true}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/gas-commit'){
   if(runtime.firestoreOnly||!runtime.isDev||process.env.K_SERVICE!=='ams-fase12-dev'||
    process.env.AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED!=='true'||!planningAtomicEnabled||!planningAtomicCommands){
    res.writeHead(404,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'NOT_FOUND'}));return;
   }
   const expected=Buffer.from(String(process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY||'')),
    supplied=Buffer.from(String(req.headers['x-ams-bridge-key']||''));
   if(expected.length<16||supplied.length!==expected.length||!timingSafeEqual(expected,supplied)){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'PLANNING_GAS_BRIDGE_FORBIDDEN'}));return;
   }
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536){
    res.writeHead(413,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'REQUEST_TOO_LARGE'}));return;
   }}
   let request;
   try{request=JSON.parse(raw||'{}');}catch{
    res.writeHead(400,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'BAD_JSON'}));return;
   }
   let commitAttempted=false;
   try{
    const body=normalizeGasPlanningRequest20(request?.planning),
     roster=await getPlanningRoster(),
     actor={...resolveGasPlanningManager20(roster,request?.actorEmail),gasPlanningBridge:true};
    resolveGasPlanningTarget20(roster,body.auditorUid);
    commitAttempted=true;
    const outcome=await planningAtomicCommands.commit({actor,body});
    if(outcome.commitStatus==='COMMITTED')dispatchAtomicOutbox(outcome.operationId);
    const receipt=await planningAtomicStore.readOutbox(outcome.operationId),snapshot=receipt?.snapshot;
    if(!['PENDING','PROJECTED','UNCERTAIN'].includes(receipt?.state)||receipt.auditId!==body.auditId||
     receipt.actorId!==actor.auditorId||receipt.auditorId!==body.auditorUid||
     snapshot?.auditId!==body.auditId||snapshot.status!=='Approved'||!snapshot.assignedTo)
     throw Error('PLANNING_GAS_BRIDGE_COMMIT_RECEIPT_UNCONFIRMED');
    const allowedOutboxStates=outcome.projectionStatus==='PROJECTION_PENDING'?['PENDING','PROJECTED','UNCERTAIN']:
     outcome.projectionStatus==='PROJECTED'?['PROJECTED']:
     outcome.projectionStatus==='RECOVERY_REQUIRED'?['UNCERTAIN','PROJECTED']:[];
    if(!allowedOutboxStates.includes(receipt.state))
     throw Error('PLANNING_GAS_BRIDGE_COMMIT_RECEIPT_UNCONFIRMED');
    if(receipt.state==='PROJECTED'){
     outcome.status='PROJECTED';outcome.projection='PROJECTED';outcome.projectionStatus='PROJECTED';
    }else if(receipt.state==='UNCERTAIN'){
     outcome.status='RECOVERY_REQUIRED';outcome.projection='RECOVERY_REQUIRED';outcome.projectionStatus='RECOVERY_REQUIRED';
    }
    if(!Array.isArray(snapshot.blocks)||!snapshot.blocks.length||
     snapshot.blocks.some(block=>!Number.isFinite(block.hours)||block.hours<=0||
      !/^\d{4}-\d{2}-\d{2}$/.test(block.date)))
     throw Error('PLANNING_GAS_BRIDGE_COMMIT_RECEIPT_UNCONFIRMED');
    assertGasPlanningPreview20({success:true,authorityPreflight:true,auditId:body.auditId,
     expectedSourceRevision:body.sourceRevision,canonicalSnapshot:snapshot},body);
    planningCache.invalidate();
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({...outcome,newStatus:snapshot.status,assignedTo:snapshot.assignedTo,
     planningJson:snapshot.planningJson,
     plannedDates:[...new Set(snapshot.blocks.map(block=>block.date))].sort(),
     plannedHours:Math.round(snapshot.blocks.reduce((sum,block)=>sum+block.hours,0)*100)/100,
     directCommit:true,writeOwner:'CLOUD_RUN_DEV_FIRESTORE_ATOMIC_PLANNING'}));return;
   }catch(error){
    res.writeHead(409,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:String(error?.message||'PLANNING_GAS_BRIDGE_FAILED').slice(0,120),
     outcomeUnconfirmed:commitAttempted}));return;
   }
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/reconcile-outbox'){
   if(!planningOutboxReconciler){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   const result=await planningOutboxReconciler.scan();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,...result}));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/audit-planning-write-guard'){
   if(!auditPlanningGuard){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,readOnly:true,...auditPlanningGuard.stats()}));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/firestore-authority-status'){
   if(!planningAuthorityEnabled){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   const auditId=String(u.searchParams.get('auditId')||'').trim();
   if(!auditId)throw Error('PLANNING_AUDIT_ID_REQUIRED');
   const ledger=await planningAuthority.read(auditId);
   const latest=ledger.commits.at(-1)||null;
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,authority:'FIRESTORE',projection:'GOOGLE_SHEETS',auditId,version:ledger.version,latestCommit:latest?{id:latest.id,state:latest.state,createdAt:latest.createdAt,updatedAt:latest.updatedAt||null}:null}));return;
  }
  // DEV manager-only, strictly read-only: probe availability reads using the
  // actual Cloud Run service identity, not an operator's gcloud credentials.
  // Manager-only confirmation page for this one DEV recovery record.
  if(req.method==='GET'&&u.pathname==='/manager/atomic-partial-repair'){
   if(!runtime.isDev||!planningPartialTimestampRepair){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const state=(await planningGlobalGate.read()).holder;
   const targetOperation='b7e8afcd18ca5c98fdd8c494924c1b79db28daffcfb4afc7daffaf4d6977416e';
   const since=Date.parse(state?.recoveryStartedAt||'');
   const eligible=state?.operationId===targetOperation&&state?.state==='RECOVERING'&&
     Number.isFinite(since)&&Date.now()-since>=30*60*1000;
   const condition=eligible?'READY_FOR_TWO_CELL_REPAIR':state?.state==='RECOVERING'?
     'RECOVERY_QUARANTINE_NOT_COMPLETE':'RECOVERY_NOT_ELIGIBLE';
   const form=eligible?`<form method="post" action="/api/v1/planning/atomic-partial-repair">
    <input type="hidden" name="operationId" value="${targetOperation}">
    <input type="hidden" name="confirm" value="REPAIR_ONLY_TWO_LAST_UPDATED_CELLS">
    <button type="submit">Repair two DEV timestamp cells and complete recovery</button></form>`:'';
   const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AMS DEV precise recovery</title></head>
    <body style="font:16px system-ui;max-width:780px;margin:30px auto;padding:0 15px">
    <h1>AMS DEV precise recovery</h1><p>Status: <strong>${condition}</strong></p>
    <p>Operation: <code>${targetOperation}</code></p>
    <p>This action repairs only L1067 and L1068 after verifying the other cells,
    then projects the two existing notification intents and reconciles the Firestore outbox.
    No new audit or planning save is created.</p>${form}
    <p><a href="/api/v1/planning/atomic-write-health">Read-only write health</a></p></body></html>`;
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(html);return;
  }
  if(req.method==='GET'&&u.pathname==='/manager/atomic-composition-login'){
   if(!runtime.isDev||String(req.headers.host||'').toLowerCase()!=='r1-recovery---ams-fase12-dev-zwtcar7xpa-ew.a.run.app'){
    res.writeHead(404);res.end();return;
   }
   const actor=await session(req);
   if(actor?.role==='manager'){
    res.writeHead(303,{'location':'/manager/atomic-composition-recovery','cache-control':'no-store'});res.end();return;
   }
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'});
   res.end('<!doctype html><html><head><meta charset="utf-8"><title>AMS DEV R1 Manager login</title></head><body style="font:16px system-ui;max-width:600px;margin:50px auto"><h1>AMS DEV R1 Manager login</h1><form method="POST" action="/auth/dev-login"><input type="hidden" name="role" value="Manager"><button type="submit" style="font-size:18px;padding:12px">Login as Manager (DEV)</button></form><p>After login open <a href="/manager/atomic-composition-recovery">recovery check</a>.</p></body></html>');return;
  }
  // Read-only manager approval form for the single quarantined Separate operation.
  if(req.method==='GET'&&u.pathname==='/manager/atomic-composition-recovery'){
   if(!runtime.isDev||!visitCompositionForwardRecovery){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const gate=await planningGlobalGate.read(),operationId=gate.holder?.operationId||'';
   let eligible=false,condition='NO_QUARANTINED_COMPOSITION';
   if(gate.holder?.kind==='VISIT_COMPOSITION_SEPARATELY'&&
      /^[a-f0-9]{64}$/.test(operationId)){
    const entry=await planningAtomicStore.readOutbox(operationId);
    if(entry?.state==='PROJECTED'&&entry.action==='VISIT_COMPOSITION_SEPARATELY'&&
       gate.holder.state==='UNCERTAIN'){
     const age=Date.now()-Date.parse(gate.holder.uncertainAt||'');
     if(!Number.isFinite(age)||age<30*60*1000)condition='SETTLEMENT_QUARANTINE_ACTIVE';
     else{
      try{
       await planningAtomicProjector.normalizeCommittedTargetHours(entry.snapshot);
       const append=await planningAtomicAppendProjector.inspect(entry.snapshot.appendIntents);
       eligible=append.state==='MATCH';
       condition=eligible?'PROJECTED_LEASE_SETTLEMENT_VERIFIED':'SETTLEMENT_APPENDS_MISSING';
      }catch{condition='SETTLEMENT_ROWS_CONFLICT';}
     }
    }
    if(entry?.state==='UNCERTAIN'&&entry.action==='VISIT_COMPOSITION_SEPARATELY'){
     if(gate.holder.state==='RECOVERING'){
      const age=Date.now()-Date.parse(gate.holder.recoveryStartedAt||'');
      if(!Number.isFinite(age)||age<30*60*1000)condition='RECOVERY_QUARANTINE_ACTIVE';
      else{
       try{
        await planningAtomicProjector.normalizeCommittedTargetHours(entry.snapshot);
        const append=await planningAtomicAppendProjector.inspect(entry.snapshot.appendIntents);
        eligible=['MISSING','MATCH'].includes(append.state)&&
         entry.snapshot.appendIntents?.reduce((n,intent)=>n+(Array.isArray(intent.values)?intent.values.length:0),0)===6;
        condition=eligible?'COMMITTED_ROWS_VERIFIED_RESUME':'RECOVERY_RESUME_NOT_ELIGIBLE';
       }catch{condition='RECOVERY_RESUME_SOURCE_CONFLICT';}
      }
     }else if(gate.holder.state==='UNCERTAIN'){
      const age=Date.now()-Date.parse(gate.holder.uncertainAt||'');
      if(!Number.isFinite(age)||age<30*60*1000)condition='QUARANTINE_ACTIVE';
      else{
       const parity=await planningAtomicProjector.inspectRenderParity(entry.snapshot);
       const rows=await planningAtomicProjector.inspect(entry.snapshot);
       const append=await planningAtomicAppendProjector.inspect(entry.snapshot.appendIntents);
       eligible=parity.allFormattedBefore&&rows.state==='CONFLICT'&&append.state==='MISSING'&&
        entry.snapshot.projectionWrites?.length===5&&
        entry.snapshot.appendIntents?.reduce((n,intent)=>n+(Array.isArray(intent.values)?intent.values.length:0),0)===6;
       condition=eligible?'FORMATTED_SOURCE_VERIFIED':'SOURCE_NOT_ELIGIBLE';
      }
     }
    }
   }
   const form=eligible?`<form method="post" action="/api/v1/planning/atomic-composition-forward-recover">
    <input type="hidden" name="operationId" value="${operationId}">
    <input type="hidden" name="confirm" value="RECOVER_VERIFIED_COMPOSITION">
    <button type="submit">Complete existing Separate planning transaction</button></form>`:'';
   const html=`<!doctype html><html lang="en"><meta charset="utf-8"><title>DEV composition recovery</title>
    <body style="font:16px system-ui;max-width:760px;margin:30px auto;padding:0 15px">
    <h1>AMS DEV - Separate planning recovery</h1><p>Condition: <strong>${condition}</strong></p>
    <p>Operation: <code>${/^[a-f0-9]{64}$/.test(operationId)?operationId:'none'}</code></p>
    <p>Completes only the existing Firestore transaction after independent Sheets verification.
    Do not repeat the original planning save.</p>${form}
    <p><a href="/api/v1/planning/atomic-write-health">Read-only health</a></p></body></html>`;
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(html);return;
  }
  // Manual recovery approval page. GET remains read-only; only the explicit
  // same-origin Manager form POST can start the fenced forward recovery.
  if(req.method==='GET'&&u.pathname==='/manager/atomic-forward-recovery'){
   if(!runtime.isDev||!planningAtomicForwardRecovery){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end('Manager required');return;}
   const current=await planningGlobalGate.read(),holder=current.holder;
   let eligible=false,verifiedCancel=false,condition='NO_QUARANTINED_PLAN';
   const operationId=holder?.operationId||'';
   if(holder?.state==='RECOVERING')
    condition=hasPlanningRecoveryWriterTerminationEvidence(holder)?
     'RECOVERY_QUARANTINE_ACTIVE':'RECOVERY_WRITER_TERMINATION_EVIDENCE_REQUIRED';
   if(holder?.state==='UNCERTAIN'&&/^[a-f0-9]{64}$/.test(operationId)){
    const entry=await planningAtomicStore.readOutbox(operationId);
    if(!hasPlanningWriterTerminationEvidence(holder)){
     condition='WRITER_TERMINATION_EVIDENCE_REQUIRED';
    }else if(entry?.action==='CANCEL'&&entry.state==='UNCERTAIN'&&entry.snapshot&&planningAtomicRecovery){
     try{
      const rows=await planningAtomicProjector.inspect(entry.snapshot);
      const append=await planningAtomicAppendProjector.inspect(entry.snapshot.appendIntents);
      verifiedCancel=rows.state==='MATCH'&&append.state==='MATCH';
      const since=Date.parse(holder.uncertainAt||'');
      const quarantineComplete=Number.isFinite(since)&&Date.now()-since>=30*60*1000;
      eligible=quarantineComplete&&(verifiedCancel||(entry.multi!==true&&
       ['READY','MATCH'].includes(rows.state)&&['MISSING','MATCH'].includes(append.state)));
     }catch{eligible=false;}
     condition=eligible?'READY_FOR_EXPLICIT_RECOVERY':'SOURCE_CONFLICT';
    }else if(['PLAN','EXT_APPLY','EXT_UNDO'].includes(entry?.action)&&entry.state==='UNCERTAIN'&&entry.multi!==true&&entry.snapshot){
     const since=Date.parse(holder.uncertainAt||'');
     if(!Number.isFinite(since)||Date.now()-since<30*60*1000)condition='QUARANTINE_NOT_COMPLETE';
     else{
      let rows;
      try{
       const plan=entry.action==='PLAN'?entry.snapshot:await planningAtomicProjector.prepareExtensionDateRecovery(entry.snapshot);
       rows=await planningAtomicProjector.inspect(plan,{allowMissingAvailabilityRows:entry.action==='PLAN'});
      }catch{rows={state:'CONFLICT'};}
      const append=await planningAtomicAppendProjector.inspect(entry.snapshot.appendIntents);
      eligible=['READY','MATCH'].includes(rows.state)&&['MISSING','MATCH'].includes(append.state);
      condition=eligible?'READY_FOR_EXPLICIT_RECOVERY':'SOURCE_CONFLICT';
      if(eligible&&entry.auditorId){
       const doc=await service.read({role:'manager',id:'atomic-recovery'},entry.auditorId);
       const lease=doc?.planningLease;
       if(lease){
        const leaseSince=Date.parse(lease.uncertainAt||'');
        if(lease.auditId!==entry.auditId||lease.state!=='UNCERTAIN'||!lease.token||
           !Number.isFinite(leaseSince)||Date.now()-leaseSince<30*60*1000){
         eligible=false;condition='AUDITOR_LEASE_QUARANTINE_NOT_COMPLETE';
        }
       }
      }
     }
    }else if(['PLAN','CANCEL','EXT_APPLY','EXT_UNDO'].includes(entry?.action)&&entry.state==='PROJECTED'&&entry.multi!==true&&entry.snapshot){
     const since=Date.parse(holder.uncertainAt||'');
     if(!Number.isFinite(since)||Date.now()-since<30*60*1000)condition='QUARANTINE_NOT_COMPLETE';
     else{
      let rows;
      try{rows=await planningAtomicProjector.inspect(entry.snapshot,{allowMissingAvailabilityRows:entry.action==='PLAN'});}
      catch{rows={state:'CONFLICT'};}
      const append=await planningAtomicAppendProjector.inspect(entry.snapshot.appendIntents);
      eligible=rows.state==='MATCH'&&append.state==='MATCH';
      condition=eligible?'READY_TO_RELEASE_VERIFIED_PROJECTED_OPERATION':'SOURCE_CONFLICT';
      if(eligible&&entry.auditorId){
       const doc=await service.read({role:'manager',id:'atomic-recovery'},entry.auditorId);
       const lease=doc?.planningLease;
       if(lease){
        const leaseSince=Date.parse(lease.uncertainAt||'');
        if(lease.auditId!==entry.auditId||lease.state!=='UNCERTAIN'||!lease.token||
           !Number.isFinite(leaseSince)||Date.now()-leaseSince<30*60*1000){
         eligible=false;condition='AUDITOR_LEASE_QUARANTINE_NOT_COMPLETE';
        }
       }
      }
     }
    }
   }
   const safeId=/^[a-f0-9]{64}$/.test(operationId)?operationId:'';
   const form=eligible?`<form method="post" action="/api/v1/planning/atomic-forward-recover">
    <input type="hidden" name="operationId" value="${safeId}">
    ${verifiedCancel?'<input type="hidden" name="recovery" value="verified-cancel">':condition==='READY_TO_RELEASE_VERIFIED_PROJECTED_OPERATION'?'<input type="hidden" name="recovery" value="verified-settled">':''}
    <input type="hidden" name="confirm" value="RECOVER_VERIFIED_OPERATION">
    <button type="submit">Recover this verified DEV transaction</button></form>`:'';
   const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>AMS DEV - Atomic recovery</title></head><body style="font:16px system-ui;max-width:780px;margin:30px auto;padding:0 15px">
    <h1>AMS DEV - Atomic recovery</h1><p>State: <strong>${condition}</strong></p>
    <p>Operation: <code>${safeId||'none'}</code></p>
    <p>This will complete the existing Firestore transaction in Sheets and queue notifications.
    No new audit is created. Never retry Save while the gate is locked.</p>${form}
    <p><a href="/api/v1/planning/atomic-write-health">View read-only write health</a></p></body></html>`;
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(html);return;
  }
  // Manager-only DEV read-only status: never releases a fence or replays an outbox.
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/atomic-write-health'){
   if(!runtime.isDev||!planningAtomicEnabled){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager required');return;}
   const gate=await planningGlobalGate.read();
   let pageToken='',pages=0,unresolved=0,truncated=false,matchingGate=null;
   do{
    const page=await planningAtomicStore.listOutbox({pageSize:100,pageToken});
    pages++;
    for(const entry of page.entries){
     if(entry.state!=='PROJECTED')unresolved++;
     if(entry.operationId===gate.holder?.operationId)
      matchingGate={state:entry.state,action:entry.action||null,operationId:entry.operationId,snapshot:entry.snapshot};
    }
    pageToken=page.nextPageToken||'';
    if(pages>=50&&pageToken){truncated=true;break;}
   }while(pageToken);
   // Independently inspect the matching durable outbox without any writes,
   // recovery attempt, lock release or exposure of business cell values.
   if(matchingGate){
    const snapshot=matchingGate.snapshot;
    delete matchingGate.snapshot;
    try{
     if(!snapshot||!Array.isArray(snapshot.projectionWrites)||!Array.isArray(snapshot.projectionPreconditions)||!Array.isArray(snapshot.appendIntents))
      throw Error('ATOMIC_HEALTH_OUTBOX_PLAN_INCOMPLETE');
     const rows=await planningAtomicProjector.inspect(snapshot,{allowMissingAvailabilityRows:matchingGate.action==='PLAN'});
     const append=await planningAtomicAppendProjector.inspect(snapshot.appendIntents);
     matchingGate.projection={rows:rows.state,
      targets:rows.detail.map(x=>({range:x.range,target:x.target,before:x.before})),
      append:append.state,appendCount:append.count||0,
      missingAppendCount:append.missing?.length||0};
     if(rows.state==='CONFLICT'){
      matchingGate.projection.cellDiff=await planningAtomicProjector.inspectDiff(snapshot);
      matchingGate.projection.renderParity=await planningAtomicProjector.inspectRenderParity(snapshot);
     }
     matchingGate.recoveryEvidenceComplete=rows.state==='MATCH'&&append.state==='MATCH';
    }catch(error){
     matchingGate.projection={inspectionError:String(error?.message||'INSPECTION_FAILED').replace(/[^A-Za-z0-9_]/g,'_').slice(0,100)};
     matchingGate.recoveryEvidenceComplete=false;
    }
   }
   const safeToPlan=!gate.holder&&unresolved===0&&!truncated;
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(JSON.stringify({success:true,dev:true,readonly:true,safeToPlan,
    gate:{locked:!!gate.holder,state:gate.holder?.state||'NONE',kind:gate.holder?.kind||null,
     acquiredAt:gate.holder?.acquiredAt||null,recoveryStartedAt:gate.holder?.recoveryStartedAt||null,
     writerTerminationEvidenceVerified:hasPlanningWriterTerminationEvidence(gate.holder),
     recoveryWriterTerminationEvidenceVerified:hasPlanningRecoveryWriterTerminationEvidence(gate.holder),
     lastRecoveryFailure:gate.holder?.lastRecoveryFailure||null},outbox:{unresolved,pages,truncated},
    activeOperation:matchingGate}));return;
  }
  if(planningFirestoreReadEnabled&&req.method==='GET'&&u.pathname==='/api/v1/planning/toolkit-rotation'){
   const actor=await session(req,{firestoreRoster:true});
   if(!actor){res.writeHead(401);res.end('Session required');return;}
   const auditId=String(u.searchParams.get('auditId')||'').trim();
   const requestedUid=String(u.searchParams.get('auditorUid')||'').trim();
   if(actor.role==='auditor'&&requestedUid&&requestedUid!==actor.auditorId){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'AUDITOR_CANNOT_CHECK_OTHER_AUDITOR'}));return;
   }
   const auditorUid=actor.role==='auditor'?actor.auditorId:requestedUid;
   if(!auditId||auditId.length>180||!auditorUid||auditorUid.length>180){res.writeHead(400);res.end('Invalid rotation request');return;}
   const build=firestoreToolkitRotationBuilder20();
   if(!build)throw Error('ROTATION_FIRESTORE_SOURCE_UNAVAILABLE');
   const result=await operationalFirestoreBoundary.run('toolkit-rotation',async()=>{
    const roster=await getPlanningRoster();
    if(!roster.some(person=>person.role==='auditor'&&person.auditorId===auditorUid))
     throw Error('ROTATION_AUDITOR_UID_UNRESOLVED');
    return build(auditId,auditorUid);
   });
   res.writeHead(result.success?200:404,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(planningFirestoreReadEnabled&&req.method==='GET'&&u.pathname==='/api/v1/planning/toolkit-availability'){
   const actor=await session(req,{firestoreRoster:planningAtomicEnabled});
   if(!actor||!['manager','auditor'].includes(actor.role)){res.writeHead(actor?403:401);res.end();return;}
   const auditorId=actor.role==='auditor'?actor.auditorId:String(u.searchParams.get('auditorUid')||'').trim();
   const auditId=String(u.searchParams.get('auditId')||'').trim();
   if(!auditorId||!auditId||actor.role==='auditor'&&actor.auditorId!==auditorId){
    res.writeHead(403);res.end();return;
   }
   const roster=await getPlanningRoster();
   const selectedAuditor=roster.find(person=>person.role==='auditor'&&person.auditorId===auditorId);
   if(!selectedAuditor){
    res.writeHead(404);res.end();return;
   }
   const fromDate=u.searchParams.get('from'),toDate=u.searchParams.get('to');
   const period=await operationalFirestoreBoundary.run('toolkit-availability',()=>overlay.period({actor:{role:actor.role,id:actor.auditorId},auditorId,fromDate,toDate,canonicalAuditors:roster,useProfileWeekdays:true}));
   const days=toolkitCalendarDays20(period,auditId);
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({ok:true,source:'FIRESTORE',days}));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/availability-read-diagnostic'){
   if(!runtime.isDev){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager required');return;}
   const auditors=(await getRoster()).filter(x=>x.role==='auditor');
   const results=[];
   for(let index=0;index<auditors.length;index++){
    const item=auditors[index];
    try{
     const record=await service.read({role:'manager',id:actor.auditorId},item.auditorId);
     results.push({ordinal:index+1,ok:true,version:record.version,locked:!!record.planningLease});
    }catch(error){
     results.push({ordinal:index+1,ok:false,error:String(error?.message||'UNKNOWN').replace(/[^A-Za-z0-9_]/g,'_').slice(0,100)});
    }
   }
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(JSON.stringify({success:true,dev:true,readonly:true,checked:results.length,failed:results.filter(x=>!x.ok).length,results}));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/planning/lease-status'){
   if(!runtime.isDev){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   const auditorId=String(u.searchParams.get('auditorId')||'').trim();
   if(!auditorId)throw Error('PLANNING_LEASE_AUDITOR_REQUIRED');
   const doc=await service.read({role:'manager',id:actor.auditorId},auditorId),lease=doc.planningLease;
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,auditorId,version:doc.version,locked:!!lease,state:lease?.state|| (lease?'ACTIVE':'NONE'),auditId:lease?.auditId||null,acquiredAt:lease?.acquiredAt||null,uncertainAt:lease?.uncertainAt||null}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/planning/reconcile-uncertain-lease'){
   if(planningAtomicEnabled)throw Error('PLANNING_LEGACY_RECONCILIATION_DISABLED_UNDER_ATOMIC_AUTHORITY');
   if(!runtime.isDev){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end();return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('PLANNING_RECOVERY_REQUEST_TOO_LARGE');}
   const input=JSON.parse(raw),auditorId=String(input?.auditorId||'').trim(),auditId=String(input?.auditId||'').trim();
   if(!auditorId||!auditId)throw Error('PLANNING_RECOVERY_TARGET_REQUIRED');
   const verifiedActor={role:'manager',id:actor.auditorId},doc=await service.read(verifiedActor,auditorId),lease=doc.planningLease;
   if(!lease||lease.state!=='UNCERTAIN'||lease.auditId!==auditId||!Array.isArray(lease.plannedBlocks)||!lease.auditorEmail)throw Error('PLANNING_RECOVERY_EVIDENCE_MISSING');
   const recoverySince=lease.uncertainAt||lease.acquiredAt;
   if(!Number.isFinite(Date.parse(recoverySince))||Date.now()-Date.parse(recoverySince)<1800000)throw Error('PLANNING_RECOVERY_COOLDOWN');
   const rows=await readPlanningRows(),headers=(rows[0]||[]).map(x=>String(x||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,''));
   const column=(...names)=>names.map(n=>headers.indexOf(n.toLowerCase().replace(/[^a-z0-9]+/g,''))).find(i=>i>=0)??-1;
   const idCol=column('Audit ID','Audit_ID'),statusCol=column('Status'),assignedCol=column('Assigned to'),planningCol=column('Planning JSON');
   if([idCol,statusCol,assignedCol,planningCol].some(i=>i<0))throw Error('PLANNING_RECOVERY_SCHEMA_INVALID');
   const matches=rows.slice(1).filter(row=>String(row[idCol]||'').trim()===auditId);
   if(matches.length!==1)throw Error('PLANNING_RECOVERY_AUDIT_NOT_UNIQUE');
   const row=matches[0],status=String(row[statusCol]||'').trim().toUpperCase().replace(/[^A-Z0-9]+/g,'_');
   if(!['APPROVED','PENDING_APPROVAL'].includes(status)||String(row[assignedCol]||'').trim().toLowerCase()!==lease.auditorEmail)throw Error('PLANNING_RECOVERY_NOT_COMMITTED');
   let stored;try{stored=JSON.parse(String(row[planningCol]||''));}catch{throw Error('PLANNING_RECOVERY_PLANNING_INVALID');}
   const intervals=Array.isArray(stored)?stored:stored?.blocks;
   if(!Array.isArray(intervals))throw Error('PLANNING_RECOVERY_PLANNING_INVALID');
   const signature=blocks=>blocks.map(x=>[String(x.date||''),String(x.start||''),String(x.end||'')].join('|')).sort();
   if(JSON.stringify(signature(intervals))!==JSON.stringify(signature(lease.plannedBlocks)))throw Error('PLANNING_RECOVERY_INTERVAL_MISMATCH');
   if(!await verifyUncertainPlanningLeaseInSheets(lease))throw Error('PLANNING_RECOVERY_AVAILABILITY_NOT_VERIFIED');
   let recoveryCommit=null;
   if(planningAuthorityEnabled){
    const ledger=await planningAuthority.read(auditId);
    const unresolved=ledger.commits.filter(x=>x.auditorId===auditorId&&['PENDING','UNCERTAIN'].includes(x.state));
    const candidates=unresolved.length?unresolved:ledger.commits.filter(x=>x.auditorId===auditorId&&x.state==='PROJECTED').slice(-1);
    if(candidates.length!==1||JSON.stringify(candidates[0].blocks.map(x=>[x.date,x.start,x.end]).sort())!==JSON.stringify(lease.plannedBlocks.map(x=>[x.date,x.start,x.end]).sort()))throw Error('PLANNING_RECOVERY_LEDGER_MISMATCH');
    recoveryCommit=candidates[0];
    if(recoveryCommit.state!=='PROJECTED')await planningAuthority.transition({auditId,commitId:recoveryCommit.id,from:recoveryCommit.state,to:'PROJECTED',detail:'VERIFIED_SHEETS_PROJECTION'});
   }
   const result=await service.reconcilePlanningLease({actor:verifiedActor,auditorId,token:lease.token,verifiedAuditId:auditId});
   if(planningAuthorityEnabled){
    const gate=await planningGlobalGate.read();
    if(gate.holder){
     if(gate.holder.state!=='UNCERTAIN'||gate.holder.operationId!==recoveryCommit.requestId)throw Error('PLANNING_RECOVERY_GATE_MISMATCH');
     await planningGlobalGate.release({token:gate.holder.token,verified:true,proof:'VERIFIED_SHEETS_AND_FIRESTORE'});
    }
   }
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({success:true,reconciled:true,auditId,auditorId,version:result.version}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/internal/planning/extension-notifications'){
   if(modelCNativeCutover||!extensionNotificationDispatch||!planningSchedulerVerifier){
    res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;
   }
   if(!await planningSchedulerVerifier.verify(req.headers.authorization)){
    res.writeHead(403,{'cache-control':'no-store'});res.end('Forbidden');return;
   }
   const result=await extensionNotificationDispatch.scan({limit:3});
   console.info('[AMS_EXTENSION_NOTIFICATION_SCHEDULED]',JSON.stringify(result));
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,...result}));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/internal/planning/atomic-outbox-reconcile'){
   if(!runtime.isDev||!planningAtomicEnabled||!planningAtomicRecovery||!planningSchedulerVerifier){
    res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;
   }
   if(!await planningSchedulerVerifier.verify(req.headers.authorization)){
    res.writeHead(403,{'cache-control':'no-store'});res.end('Forbidden');return;
   }
   const dispatch=await planningAtomicRecovery.dispatchPending({limit:100});
   const recovery=await planningAtomicRecovery.scan({limit:100});
   const result={success:true,dispatch,recovery};
   console.info('[PLANNING_OUTBOX_SCHEDULED_RECONCILE]',JSON.stringify(result));
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/internal/swap20/reconcile'){
   if(!runtime.isDev||!swap20Scheduler){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}
   if(!await swap20Scheduler.verify(req.headers.authorization)){res.writeHead(403,{'cache-control':'no-store'});res.end('Forbidden');return;}
   const began=Date.now(),synced=await swap20Scheduler.reconcile();
   console.info('[SWAP20_INDEX_SCHEDULED_SYNC]',JSON.stringify({ok:true,records:synced.records,ms:Date.now()-began}));
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(synced));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/internal/swap20/stage-inactive-proposals'){
   if(!runtime.isDev||!swap20Scheduler){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}
   if(!await swap20Scheduler.verify(req.headers.authorization)){res.writeHead(403,{'cache-control':'no-store'});res.end('Forbidden');return;}
   // Isolated staging ONLY. Active read/write routes never expose staged records.
   const result=await swap20Scheduler.stageCanonicalProposals();
   console.info('[SWAP20_STAGE_INACTIVE_PROPOSALS]',JSON.stringify(result));
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/internal/swap20/proposal-migration-preflight'){
   if(!runtime.isDev||!swap20Scheduler){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}
   if(!await swap20Scheduler.verify(req.headers.authorization)){res.writeHead(403,{'cache-control':'no-store'});res.end('Forbidden');return;}
   const started=Date.now(),result=await swap20Scheduler.previewCanonicalMigration();
   console.info('[SWAP20_PROPOSAL_MIGRATION_PREFLIGHT]',JSON.stringify({...result,ms:Date.now()-started}));
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/manager/swap20/runtime-parity'){
   if(!runtime.isDev){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
   let result;
   try{
    const parity=await verifySwapDevRuntimeParity({getToken,project,spreadsheet});
    result={ok:true,revision:process.env.K_REVISION||'UNAVAILABLE',...parity};
   }catch(error){
    result={ok:false,revision:process.env.K_REVISION||'UNAVAILABLE',
     code:/^SWAP_[A-Z0-9_]+/.exec(String(error?.message||''))?.[0]||'SWAP_RUNTIME_PARITY_FAILED'};
    console.error('[SWAP_RUNTIME_PARITY_ERROR]',JSON.stringify({revision:result.revision,code:result.code}));
   }
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/manager/swap20/audit-reconciliation'){
   if(!runtime.isDev){res.writeHead(404);res.end();return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401);res.end();return;}
   let result;
   try{
    const inspection=await inspectSwapDevAuditSources({getToken,project,spreadsheet,auditIds:u.searchParams.getAll('auditId')});
    result={ok:true,revision:process.env.K_REVISION||'UNAVAILABLE',...inspection};
   }catch(error){
    result={ok:false,revision:process.env.K_REVISION||'UNAVAILABLE',
     code:/^SWAP_[A-Z0-9_]+/.exec(String(error?.message||''))?.[0]||'SWAP_RUNTIME_AUDIT_INSPECTION_FAILED'};
    console.error('[SWAP_RUNTIME_AUDIT_INSPECTION_ERROR]',JSON.stringify({revision:result.revision,code:result.code}));
   }
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/manager/runtime-readiness'){
   const identity=await session(req);
   if(!identity||identity.role!=='manager'){res.writeHead(identity?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(JSON.stringify({ok:true,entrypoint:'R15',environment:runtime.mode,revision:process.env.K_REVISION||'UNAVAILABLE',buildSha:process.env.AMS_BUILD_SHA||'UNAVAILABLE',bundleProof:await runtimeBundleProof20(new URL('./',import.meta.url)),firestoreOnly:runtime.firestoreOnly===true,ssotConfigured:Boolean(spreadsheet),gasWriterConfigured:Boolean(process.env.AMS_GAS_WRITE_URL||process.env.GAS_DEV_WRITE_URL),availabilityBackend:'FIRESTORE',productionReleaseEnabled:!runtime.isDev}));
   return;
  }
  if(req.method==='GET'&&['/company-map','/company-map.js','/api/v1/company-map'].includes(u.pathname)){
   const actor=await session(req,{firestoreRoster:true});
   res.setHeader('cache-control','no-store');
   res.setHeader('x-content-type-options','nosniff');
   if(!actor||!['manager','auditor'].includes(actor.role)){
    res.writeHead(actor?403:401);res.end('Staff session required');return;
   }
   if(!runtime.firestoreOnly){res.writeHead(404);res.end('Company map unavailable');return;}
   if(u.pathname==='/api/v1/company-map'){
    const data=await operationalFirestoreBoundary.run('company-map',async()=>{
     const [companies,audits]=await Promise.all([readToolkitReference20('companies'),readVersionedPlanningAudits()]);
     const result=companyMapLocations20(referenceMatrix20(companies));
     return {...result,workload:companyMapWorkload20(result.locations,audits,actor,new Date().toISOString().slice(0,10)),
      showOtherAudits:actor.role==='manager'};
    });
    res.writeHead(200,{'content-type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(data));return;
   }
   const {readFile}=await import('node:fs/promises');
   const script=u.pathname==='/company-map.js';
   res.setHeader('x-frame-options','DENY');
   const asset=await readFile(new URL(script?'./company-map.js':'./company-map.html',import.meta.url));
   res.writeHead(200,{'content-type':script?'text/javascript; charset=utf-8':'text/html; charset=utf-8'});
   res.end(asset);return;
  }
  if(req.method==='GET'&&['/rotation','/rotation-manager-20'].includes(u.pathname)){
   const actor=await session(req);
   if(!actor||!['manager','auditor'].includes(actor.role)){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
   const {readFile}=await import('node:fs/promises');
   const html=withCompanyMapNavigation20(await readFile(new URL('./rotation-manager-20.html',import.meta.url),'utf8'));
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
   res.end(html);return;
  }
  if(req.method==='GET'&&['/rotation.js','/rotation-manager-20.js'].includes(u.pathname)){
   const actor=await session(req);
   if(!actor||!['manager','auditor'].includes(actor.role)){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
   const {readFile}=await import('node:fs/promises');
   const script=await readFile(new URL('./rotation-manager-20.js',import.meta.url));
   res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});
   res.end(script);return;
  }
  if(u.pathname==='/api/v1/manager/audit-preassignment'&&['GET','POST'].includes(req.method)){
   const reply=(status,payload)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(payload));
   };
   const preassignmentStore=prodPlanningStore??(runtime.isDev&&gridFirestoreReadEnabled?planningAtomicStore:null);
   if(!preassignmentStore)return reply(404,{error:'PREASSIGNMENT_UNAVAILABLE'});
   const actor=await session(req,{firestoreRoster:true});
   if(actor?.role!=='manager')return reply(403,{error:'MANAGER_REQUIRED'});
   if(req.method==='POST'&&String(req.headers.origin||'')!==runtime.origin)
    return reply(403,{error:'ORIGIN_FORBIDDEN'});
   let input={};
   if(req.method==='POST'){
    let raw='';
    for await(const chunk of req){
     raw+=chunk;
     if(raw.length>4096)return reply(413,{error:'PREASSIGNMENT_BODY_TOO_LARGE'});
    }
    try{input=JSON.parse(raw);}catch{return reply(400,{error:'BAD_JSON'});}
   }
   const auditId=String((req.method==='GET'?u.searchParams.get('auditId'):input?.auditId)??'').trim();
   if(!auditId||auditId.length>256)return reply(400,{error:'AUDIT_ID_REQUIRED'});
   const [audit,roster]=await Promise.all([preassignmentStore.readAudit(auditId),getPlanningRoster()]);
   if(!audit||audit.removed)return reply(404,{error:'AUDIT_NOT_FOUND'});
   if(audit.snapshot?.status!=='Pending Planning'||audit.pendingOperationId)
    return reply(409,{error:'PREASSIGNMENT_AUDIT_STATE_CHANGED'});
   const options=roster.filter(x=>x.role==='auditor'&&x.active!==false).map(({auditorId,displayName})=>({auditorUid:auditorId,displayName}));
   if(req.method==='GET'){
    const snapshot=audit.snapshot;
    const index=snapshot.headers.findIndex(x=>String(x??'').trim().toLowerCase()==='preassigned auditor');
    const legacy=String(snapshot.row[index]??'').trim().toLowerCase();
    const previous=roster.find(x=>x.role==='auditor'&&x.email===legacy);
    return reply(200,{auditorUid:audit.preassignment?.auditorUid??previous?.auditorId??'',revision:audit.revision,options});
   }
   const {auditorUid,expectedRevision}=input;
   if(typeof auditorUid!=='string'||auditorUid!==''&&!options.some(x=>x.auditorUid===auditorUid)||!Number.isSafeInteger(expectedRevision))
    return reply(400,{error:'PREASSIGNMENT_INPUT_INVALID'});
   try{
    const revision=await preassignmentStore.setPreassignedAuditor({auditId,auditorUid,expectedRevision,actorUid:actor.auditorId});
    planningCache.invalidate();
    return reply(200,{auditorUid,revision,displayName:options.find(x=>x.auditorUid===auditorUid)?.displayName??''});
   }catch(error){
    if(['PREASSIGNMENT_AUDIT_STATE_CHANGED','PREASSIGNMENT_REVISION_CONFLICT'].includes(error.message))
     return reply(409,{error:error.message});
    throw error;
   }
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/manager/model-c-visit'){
   if(!modelCLifecycleEnabled){res.writeHead(404);res.end('Not found');return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end('Manager required');return;}
   if(String(req.headers.origin||'')!==runtime.origin){res.writeHead(403);res.end('Origin forbidden');return;}
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('MODEL_C_STANDALONE_BODY_TOO_LARGE');}
   const input=JSON.parse(raw),companyUid=String(input?.companyUid??'').trim(),
    obligationId=String(input?.obligationId??'').trim(),cycleKey=String(input?.cycleKey??'').trim(),
    scopeCode=String(input?.scopeCode??'').trim();
   const readBase=firestoreToolkitBaseSource20();
   if(!readBase)throw Error('MODEL_C_STANDALONE_REFERENCE_UNAVAILABLE');
   const [planning,,scopes,companies]=await readBase();
   const matchingRecord=(rows,idColumn,id,valueColumn)=>{
    const headers=rows[0]??[],idIndex=headers.indexOf(idColumn),valueIndex=headers.indexOf(valueColumn);
    if(idIndex<0||valueIndex<0||headers.lastIndexOf(idColumn)!==idIndex||headers.lastIndexOf(valueColumn)!==valueIndex)
     throw Error('MODEL_C_STANDALONE_REFERENCE_INVALID');
    const matches=rows.slice(1).filter(row=>String(row[idIndex]??'').trim()===id);
    if(matches.length!==1)throw Error('MODEL_C_STANDALONE_REFERENCE_UNVERIFIED');
    return String(matches[0][valueIndex]??'').trim();
   };
   const companyName=matchingRecord(companies,'Company_UID',companyUid,'Company');
   const scopeSlot=matchingRecord(scopes,'ScopeCode',scopeCode,'SlotKey');
   const result=await planningAtomicStore.createStandaloneModelCVisit({
    companyUid,obligationId,cycleKey,companyName,scopeCode,scopeSlot,headers:planning[0]
   });
   planningCache.invalidate();
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify({success:true,authority:'FIRESTORE',...result}));return;
  }
  if((runtime.isDev||prodFirestoreOnly)&&['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/manager/model-c-visit-preview'){
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(403);res.end('Manager required');return;}
   const auditId=String(u.searchParams.get('auditId')||'').trim();
   if(!auditId||auditId.length>256){res.writeHead(400);res.end('Audit ID required');return;}
   const confirming=req.method==='POST';
   if(confirming&&(!modelCNativeCutover||req.headers.origin!==runtime.origin)){
    res.writeHead(403);res.end('Confirmation unavailable');return;
   }
   const confirmation=confirming?await readBoundedJson(req):null;
   const [audit,scopeReference]=await Promise.all([
    (prodPlanningStore??planningAtomicStore).readAudit(auditId),readToolkitReference20('config_scopes')
   ]);
   if(!audit||audit.removed||audit.pendingOperationId||
      !Array.isArray(audit.snapshot?.headers)||!Array.isArray(audit.snapshot?.row))
    throw Error('MODEL_C_PREVIEW_CANONICAL_AUDIT_NOT_READY');
   const planningRows=[audit.snapshot.headers,audit.snapshot.row];
   const configScopes=referenceMatrix20(scopeReference);
   const groupedWriteEnabled=Boolean((groupedVisitSave||separateScopeSave)&&
    await (prodPlanningStore??planningAtomicStore).hasNativePlanWriterFence(auditId));
   const nativeCompositionPreview=prodFirestoreOnly||groupedWriteEnabled||modelCLifecycleEnabled;

   // Load the canonical dependency table on every preview. Never offer
   // Separately if an active Must_Audit_Together pair is present.
   let data,nativeContext;
   if(nativeCompositionPreview){
    const headers=audit.snapshot.headers,companyIndex=headers.indexOf('Company_UID');
    if(companyIndex<0||headers.lastIndexOf('Company_UID')!==companyIndex)
     throw Error('MODEL_C_PREVIEW_FIRESTORE_COMPANY_UNVERIFIED');
    const companyUid=String(audit.snapshot.row[companyIndex]??'').trim();
    const contextStore=prodObligationReadStore??createScopeExtensionFirestoreStore20({projectId:project,getToken,migrationVerified:true,writerFenceVerified:true});
    const context=await contextStore.readAuditContext({auditId,companyUid});
    nativeContext=context;
    const native=firestoreModelCVisitInputs20(context,{auditId,companyUid,status:audit.snapshot.status});
    data=[native.obligations,native.links];
   }else{
    const tables=[];
   for(const name of ['Audit_Obligations','Audit_Visit_Obligations']){
    const range="'"+name+"'!A1:AZ2000";
    const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
    const response=await fetch(endpoint,{headers:{authorization:'Bearer '+await getToken()}});
    if(!response.ok)throw Error('MODEL_C_PREVIEW_READ_'+response.status);
    const rows=(await response.json()).values||[];
    if(rows.length>=2000)throw Error('MODEL_C_PREVIEW_TRUNCATED');
    tables.push(rows);
   }
    data=tables;
   }
   let dependencyRows=await readFirestoreScopeDependencies20();
   const result=previewModelCVisitComposition20({auditId,obligations:data[0],links:data[1],planningRows,configScopes});
   if(nativeCompositionPreview&&validateAddOnVisit){
    const exceptions=[];
    const assessments=[];
    for(const obligation of result.obligations){
     if(!obligation.windowFrom||!obligation.windowTo)continue;
     exceptions.push(...await validateAddOnVisit({companyUid:result.companyUid,visitScopeCodes:[obligation.scopeCode],
      blocks:[{date:obligation.windowFrom},{date:obligation.windowTo}],preview:true,assessments,
      firstAddOnConfirmations:audit.snapshot.firstAddOnConfirmations}));
    }
    dependencyRows=withAddOnVisitExceptions20(dependencyRows,exceptions);
    result.addOnAssessments=assessments;
   }
   if(confirming){
    const scopeCode=confirmation?.scopeCode;
    const eligible=result.addOnAssessments?.some(item=>item.scopeCode===scopeCode&&item.decision==='HISTORY_UNVERIFIED');
    let updated=false;
    if(confirmation?.confirmed===true&&eligible&&confirmation.revision===audit.revision){
     await operationalFirestoreBoundary.run('confirm-first-add-on',()=>planningAtomicStore.confirmFirstAddOn({
      auditId,scopeCode,expectedRevision:audit.revision,actorUid:actor.auditorId
     }));
     updated=true;
    }
    res.writeHead(updated?200:409,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(updated?{ok:true}:{ok:false,error:'ADD_ON_CONFIRMATION_NO_LONGER_AVAILABLE'}));return;
   }
   result.firstAddOnConfirmationRevision=modelCNativeCutover?audit.revision:null;
   result.requiredTogetherPairs=requiredTogetherScopePairs20({dependencies:dependencyRows,scopeCodes:result.obligations.map(o=>o.scopeCode)});
   if(nativeCompositionPreview&&criticalPeriods20){
    result.criticalPeriods=await criticalPeriods20({companyUid:result.companyUid,scopes:result.obligations
     .filter(obligation=>obligation.windowFrom&&obligation.windowTo)
     .map(obligation=>({scopeCode:obligation.scopeCode,
      expirySource:nativeContext.obligations.find(item=>item.scopeCode===obligation.scopeCode)?.expirySource,
      window:{from:obligation.windowFrom,through:obligation.windowTo}}))});
   }
   result.groupedWriteEnabled=groupedWriteEnabled;
   if(nativeCompositionPreview){
    const scopeCodes=result.obligations.map(obligation=>obligation.scopeCode);
    const obligationsByScope=new Map(result.obligations.map(obligation=>[obligation.scopeCode,obligation.obligationId]));
    result.scopeGroups=requiredTogetherScopeGroups20({dependencies:dependencyRows,scopeCodes})
     .map(codes=>({scopeCodes:codes,obligationIds:codes.map(code=>obligationsByScope.get(code))}));
   }
   result.separateAllowed=!prodFirestoreOnly&&result.requiredTogetherPairs.length===0;
   if(!result.separateAllowed)result.compositionOptions=['TOGETHER'];
   const header=planningRows[0]||[],auditColumn=header.indexOf('Audit ID'),
    matches=planningRows.slice(1).filter(row=>String(row[auditColumn]||'').trim()===auditId);
   if(auditColumn<0||matches.length!==1)throw Error('VISIT_COMPOSITION_SOURCE_ROW_AMBIGUOUS');
   const row=matches[0],pick=name=>String(row[header.indexOf(name)]||'').trim(),
    fingerprint=[pick('Audit ID'),pick('Status'),pick('Assigned to'),pick('Planning JSON'),
      pick('Last decision timestamp'),pick('Status since')].join('|');
   const uid=pick('Auditor_UID');
   result.sourceRevisionAtomic=createHash('sha256').update(fingerprint+(uid?'|'+uid:''))
    .digest('hex').slice(0,24);
   const requestedAuditorUid=String(u.searchParams.get('auditorUid')||'').trim();
   result.qualification={checked:false,qualifiedForAllScopes:false,source:'NOT_REQUESTED'};
   if(requestedAuditorUid){
    if(requestedAuditorUid.length>180||/[\\/]/.test(requestedAuditorUid))
     throw Error('MODEL_C_PREVIEW_AUDITOR_UID_INVALID');
    const auditorRows=referenceMatrix20(await readToolkitReference20('auditors'));
    let qualificationRelations;
    const qualificationStore=prodQualificationReadStore??(groupedWriteEnabled?verifiedNativeSaveQualifications:scope20QualificationsStore);
    if(qualificationStore){
     const qualificationSnapshot=await qualificationStore.readSnapshot();
     assertAuditorQualificationFirestoreRoster20(auditorRows,qualificationSnapshot);
     qualificationRelations=qualificationSnapshot.relations;
    }else{
     if(nativeCompositionPreview)throw Error('MODEL_C_PREVIEW_FIRESTORE_QUALIFICATIONS_REQUIRED');
     const range="'Auditor_Scope_Qualifications'!A1:AZ5000";
     const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range);
     const response=await fetch(endpoint,{headers:{authorization:'Bearer '+await getToken()}});
     if(!response.ok)throw Error('MODEL_C_QUALIFICATION_READ_'+response.status);
     qualificationRelations=(await response.json()).values||[];
     if(!qualificationRelations.length||qualificationRelations.length>=5000)throw Error('MODEL_C_QUALIFICATION_SOURCE_INCOMPLETE');
    }
    const resolution=resolveAuditorScopeQualifications20({
    auditors:auditorRows,catalog:configScopes,relations:qualificationRelations,auditorUid:requestedAuditorUid
    });
    const h=auditorRows[0],uidIndex=h.indexOf('Auditor_UID'),
     activeIndex=h.indexOf('Active'),roleIndex=h.indexOf('Role');
    if(uidIndex<0||activeIndex<0||roleIndex<0)throw Error('MODEL_C_AUDITOR_STATUS_SCHEMA_INCOMPLETE');
    const matches=auditorRows.slice(1).filter(row=>String(row[uidIndex]||'').trim()===requestedAuditorUid);
    if(matches.length!==1)throw Error('MODEL_C_AUDITOR_IDENTITY_AMBIGUOUS');
    const active=['YES','TRUE','X','1'].includes(String(matches[0][activeIndex]||'').trim().toUpperCase());
    const role=String(matches[0][roleIndex]||'').trim().toUpperCase();
    const qualified=new Set(resolution.qualifiedScopeCodes.map(x=>String(x).toLowerCase()));
    const missingScopeCodes=result.obligations.map(x=>x.scopeCode)
     .filter(x=>!qualified.has(x.toLowerCase()));
    result.qualification={checked:true,auditorUid:requestedAuditorUid,
     qualifiedForAllScopes:active&&role==='AUDITOR'&&!missingScopeCodes.length,
     active,role,missingScopeCodes,source:resolution.source};
    const availabilityDoc=await service.read({role:'manager',id:actor.auditorId},requestedAuditorUid);
    result.availability={checked:true,auditorUid:requestedAuditorUid,
     version:availabilityDoc.version,historyComplete:availabilityDoc.metadata?.historyComplete===true,
     planningLeaseActive:Boolean(availabilityDoc.planningLease),
     readAt:new Date().toISOString(),source:prodFirestoreOnly?'PROD_FIRESTORE_AVAILABILITY_20':'DEV_FIRESTORE_AVAILABILITY_20',
     readOnly:true,capacityVerified:false};
   }
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(result));return;
  }
  if(['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/manager/rotation-history/migration'){
   if(!rotationHistoryMigrationEnabled){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}
   const actor=await session(req);
   if(actor?.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
   if(req.method==='POST'){
    let originOk=false;try{const origin=new URL(String(req.headers.origin||''));originOk=origin.protocol==='https:'&&origin.host===String(req.headers.host||'');}catch{}
    if(!originOk){res.writeHead(403,{'cache-control':'no-store'});res.end('ORIGIN_REJECTED');return;}
   }
   const source=await readRotationHistorySource();
   const plan=prepareRotationRealizedAuditMigration20(source);
   if(req.method==='GET'){
    const preview=await rotationHistoryStore.preview(plan);
    res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
    res.end(JSON.stringify({success:true,readOnly:true,writeAuthorized:false,sourceManifest:plan.sourceManifest,...plan.stats,...preview}));return;
   }
   if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json'){
    res.writeHead(415,{'cache-control':'no-store'});res.end('JSON required');return;
   }
   const body=await readBoundedJson(req);
   if(body.confirm!==true||body.sourceManifest!==plan.sourceManifest){
    res.writeHead(409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify({success:false,error:'ROTATION_HISTORY_CONFIRMATION_STALE'}));return;
   }
   const applied=await rotationHistoryStore.apply({...plan,confirm:true});
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(JSON.stringify({success:true,...applied}));return;
  }
  if(req.method==='GET'&&u.pathname==='/api/v1/manager/archived'&&(modelCNativeCutover||prodArchive||runtime.firestoreOnly)){
   const started=Date.now();
   const actor=await session(req,{firestoreRoster:!prodArchive});
   if(!actor){res.writeHead(401,{'cache-control':'no-store'});res.end('Session required');return;}
   if(!['manager','auditor'].includes(actor.role)){res.writeHead(403,{'cache-control':'no-store'});res.end('Role forbidden');return;}
   const historyStore=prodArchive?.history??rotationHistoryStore;
   const references=prodArchive?.references??readToolkitReference20;
   const rosterSource=prodArchive?()=>prodArchive.roster.list():getPlanningRoster;
   const auditSource=prodArchive?.audits??readVersionedPlanningAudits;
   const result=await operationalFirestoreBoundary.run('completed-grid',async()=>{
    const [history,scopes,companies,auditors,roster,audits,sourceDates,dependencies,companyScopes]=await Promise.all([
     historyStore.read({includeLiveOrigin:true}),references('config_scopes'),
     references('companies'),references('auditors'),rosterSource(),auditSource(),
     references('realized_audit_source_dates'),
     (runtime.firestoreOnly||!prodArchive)&&actor.role==='manager'?readFirestoreScopeDependencies20().catch(()=>null):null,
     (runtime.firestoreOnly||!prodArchive)&&actor.role==='manager'?references('company_scopes'):null
    ]);
    const records=actor.role==='auditor'?history.filter(record=>record.auditorUid===actor.auditorId):history;
    const snapshots=new Map(audits.filter(audit=>audit.removed&&audit.snapshot?.status==='Completed')
     .map(audit=>[audit.auditId,audit.snapshot]));
    const byUid=new Map(roster.map(auditor=>[auditor.auditorId,auditor]));
    if(sourceDates.headers.join('|')!=='Audit_ID|Company_UID|Date_Planned|Date_Completed|Date_Conflict')
     throw Error('REALIZED_AUDIT_DATE_IMPORT_SCHEMA_INVALID');
    const sourceByAudit=new Map(sourceDates.rows.map(({cells})=>[
     cells[0],{companyUid:cells[1],date:cells[2],completed:cells[3],conflict:cells[4]==='YES'}
    ]));
    const usedSourceDates=new Map();
    const scopeRows=referenceMatrix20(scopes);
    const [header,...legacyShape]=rotationRealizedAuditRows20(records,scopeRows);
    const completedDateColumn=header.indexOf('Date completed');
    const logRows=[[...header,'Audit ID','Auditor','Location','Date planned','Hours planned','Hours dedicated']];
    for(const [index,record] of records.entries()){
     const snapshot=snapshots.get(record.auditId);
     const cell=(...names)=>{
      for(const name of names){
       const value=snapshot?.row?.[snapshot.headers?.indexOf(name)];
       if(value!==undefined&&value!==null&&value!=='')return value;
      }
      return '';
     };
     const canonicalDate=snapshot?.auditEndDate||snapshot?.certificateFollowup?.executedThrough||cell('Date - Planned','Date planned');
     const imported=sourceByAudit.get(record.auditId);
     const usable=imported?.companyUid===record.companyUid&&imported.completed===record.completedAt?imported:null;
     if(usable&&(!canonicalDate||!snapshot?.certificateFollowup?.executedThrough&&canonicalDate===usable.date&&usable.conflict))
      usedSourceDates.set(record.auditId,usable);
     const realizedRow=[...legacyShape[index]];
     if(completedDateColumn>=0)realizedRow[completedDateColumn]=portalCompletedDate20(record,snapshot);
     logRows.push([...realizedRow,record.auditId,byUid.get(record.auditorUid)?.email??'',
      cell('Location'),canonicalDate||record.sheetImport?.executedOn||usable?.date||'',completedPlannedHours20(snapshot)??'',
      snapshot?.hoursDedicated??record.sheetImport?.hoursDedicated??'']);
    }
    const build=archivedGridBuilder20();
    if(!build)throw Error('ARCHIVED_GRID_BUILDER_UNAVAILABLE');
    const grid=await build({logRows,scopeRows,companyRows:referenceMatrix20(companies),
     auditorRows:referenceMatrix20(auditors),actor});
    if(Array.isArray(grid.rows))grid.rows=grid.rows.map(row=>{
     const imported=usedSourceDates.get(row.auditId);
     return imported?{...row,auditDateImported:true,auditDateNeedsReview:imported.conflict}:row;
    });
    if(companyScopes&&Array.isArray(grid.rows)){
     const today=new Date().toISOString().slice(0,10);
     const byAuditId=new Map(records.map(record=>[record.auditId,record]));
     const [companyIndex,scopeIndex,birthdayIndex]=['Company_UID','ScopeCode','Certificate_Birthday']
      .map(field=>companyScopes.headers.indexOf(field));
     const firstDates=new Map();
     if([companyIndex,scopeIndex,birthdayIndex].every(index=>index>=0))
      for(const {cells} of companyScopes.rows){
       const date=companyFirstCertificationDate20(cells[birthdayIndex]);
       if(!date)continue;
       const key=JSON.stringify([cells[companyIndex],cells[scopeIndex]]);
       const prior=firstDates.get(key);
       firstDates.set(key,prior===undefined||prior===date?date:null);
      }
     const firstDatesFor=(companyUid,scopeCodes)=>Object.fromEntries(scopeCodes.flatMap(code=>{
      const date=firstDates.get(JSON.stringify([companyUid,code]));
      return date?[[code,date]]:[];
     }));
     const [columns,...definitions]=scopeRows;
     const recurringBySlot=new Map(definitions.filter(row=>/^(yes|true|x|1)$/i.test(String(row[columns.indexOf('Recurring')]??'').trim()))
      .map(row=>[row[columns.indexOf('SlotKey')],row[columns.indexOf('ScopeCode')]]));
     const shareExpiryPairs=codes=>{
      const scopeCodes=[...new Set(codes)];
      return !dependencies||scopeCodes.length<2?[]:
       requiredTogetherScopePairs20({dependencies,scopeCodes}).filter(rule=>rule.shareExpiry)
        .map(({parentScopeCode,childScopeCode})=>({parentScopeCode,childScopeCode}));
     };
     grid.rows=grid.rows.map(row=>{
      const evidence=snapshots.get(row.auditId)?.certificateFollowup;
      if(!evidence){
       const realized=byAuditId.get(row.auditId);
       if(!realized?.companyUid)return row;
       const candidates=[...new Set(realized.scopeSlots.map(slot=>recurringBySlot.get(slot)).filter(Boolean))];
       return candidates.length?{...row,certificateCompanyUid:realized.companyUid,certificateFollowupCandidates:candidates,
        certificateFirstDates:firstDatesFor(realized.companyUid,candidates),certificateSharedExpiryPairs:shareExpiryPairs(candidates)}:row;
      }
      const pendingScopes=evidence.scopeCodes.filter(code=>!Object.hasOwn(evidence.validThrough??{},code)&&!Object.hasOwn(evidence.closedScopes??{},code));
      return {...row,certificateCompanyUid:evidence.companyUid,certificateFirstDates:firstDatesFor(evidence.companyUid,pendingScopes),
       certificateSharedExpiryPairs:shareExpiryPairs(pendingScopes),certificateFollowup:{state:evidence.state,scopeCodes:evidence.scopeCodes,pendingScopes,
       executedThrough:evidence.executedThrough,overdue:Boolean(evidence.alertFrom&&today>=evidence.alertFrom),
       validThrough:evidence.validThrough??null,closedScopes:evidence.closedScopes??null}};
     });
    }
    return grid;
   });
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify({...result,serverMs:Date.now()-started}));return;
  }
  if(req.method==='GET'&&['/api/v1/rotation','/api/v1/rotation-manager-20'].includes(u.pathname)){
   const nativeRotation=prodFirestoreOnly||modelCNativeCutover;
   const actor=await session(req,{firestoreRoster:nativeRotation});
   if(!actor||!['manager','auditor'].includes(actor.role)){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
   const firestoreHistory=nativeRotation||rotationHistoryFirestoreReadEnabled;
   let tables;
   if(nativeRotation){
    tables=await operationalFirestoreBoundary.run('rotation-history',async()=>{
     const [scopes,auditors,history]=await Promise.all([
      readToolkitReference20('config_scopes'),readToolkitReference20('auditors'),rotationHistoryStore.read()
     ]);
     const scopeRows=referenceMatrix20(scopes);
     return [scopeRows,referenceMatrix20(auditors),rotationRealizedAuditRows20(history,scopeRows)];
    });
   }else{
    const data=await readRotationHistorySource({includeCompleted:!firestoreHistory});
    tables=[data.scopeRows,data.auditorRows,firestoreHistory?
     rotationRealizedAuditRows20(await rotationHistoryStore.read(),data.scopeRows):data.completedRows];
   }
   const personal=actor.role==='auditor';
   const includeTestData=runtime.isDev&&!personal&&u.searchParams.get('includeTestData')==='1';
   const result=buildRotationManager20(...tables,{includeTestData,allowLegacyScopePolicy:prodFirestoreOnly});
   result.historySource=prodFirestoreOnly?'PROD_FIRESTORE':firestoreHistory?'DEV_FIRESTORE':'SHEETS';
   if(firestoreHistory)result.readOnly=true;
   if(personal){
    const uid=String(actor.auditorId||actor.uid||actor.id||'').trim();
    if(!uid)throw Error('ROTATION_AUDITOR_UID_REQUIRED');
    result.rows=result.rows.filter(row=>row.auditorUid===uid).map(row=>({...row,history:(row.history||[]).filter(event=>event.auditorUid===uid)}));
    result.issues=[];
   }
   if(!personal&&runtime.isDev){try{result.uidReconciliation=diagnoseRotationUid20(tables[1],tables[2]);}catch(e){result.uidReconciliation={readOnly:true,error:String(e?.message||'UID_DIAGNOSTIC_UNAVAILABLE').slice(0,100)};}}
   result.testDataAvailable=!personal&&runtime.isDev;
   result.includeTestData=includeTestData;
   result.role=personal?'auditor':'manager';
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
   res.end(JSON.stringify(result));return;
  }
  if(['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/availability/migrate-legacy-hard'){if(!runtime.isDev){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}await legacyHardMigration(req,res);return;}
  if(req.method==='GET'&&u.pathname==='/api/v1/availability/legacy-diagnostic'){await legacyAvailabilityDiagnostic(req,res);return;}
  if(req.method==='GET'&&(u.pathname==='/my-availability'||u.pathname==='/my-availability-20')){
   const identity=await session(req,{firestoreRoster:planningAtomicEnabled});
   if(identity?.role==='manager'){res.writeHead(302,{'location':'/availability-manager-20','cache-control':'no-store'});res.end();return;}if(!identity||identity.role!=='auditor'){res.writeHead(identity?403:401,{'cache-control':'no-store'});res.end('Not authorized');return;}
   const {readFile}=await import('node:fs/promises');
   const html=withCompanyMapNavigation20(await readFile(new URL('./availability-my-calendar-20.html',import.meta.url),'utf8'));
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(html);return;
  }
  if(req.method==='GET'&&u.pathname==='/availability-manager-20'){
   const identity=await session(req);
   if(!identity||identity.role!=='manager'){res.writeHead(identity?403:401);res.end('Not authorized');return;}
   const {readFile}=await import('node:fs/promises');
   const html=withCompanyMapNavigation20(await readFile(new URL('./availability-manager-calendar-20.html',import.meta.url),'utf8'));
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(html);return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/notifications-manager-20/preview'){await notificationPreviewOrSend(req,res,'preview');return;}
  if(req.method==='POST'&&u.pathname==='/api/v1/notifications-manager-20/send-test'){if(!runtime.isDev){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}await notificationPreviewOrSend(req,res,'sendTest');return;}
  if(req.method==='POST'&&u.pathname==='/api/v1/notifications-manager-20/dev-mode'){if(!runtime.isDev){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}await notificationDevModeMutation(req,res);return;}
  if(req.method==='POST'&&u.pathname==='/api/v1/notifications-manager-20/rules'){await notificationRuleMutation(req,res);return;}
  if(req.method==='POST'&&u.pathname==='/api/v1/notifications-manager-20/digest-buffer'){await notificationDigestBufferMutation(req,res);return;}
  if(req.method==='POST'&&u.pathname==='/api/v1/notifications-manager-20/events'){await notificationEventMutation(req,res);return;}
  if(req.method==='POST'&&u.pathname==='/api/v1/notifications-manager-20/cb-settings'){await notificationCbSettingMutation(req,res);return;}
  if(req.method==='GET'&&u.pathname==='/api/v1/notifications-manager-20/overview'){await notificationsManagerOverview(req,res);return;}
  if(['GET','POST'].includes(req.method)&&u.pathname==='/api/v1/notifications-manager-20/ecas-review'){await ecasTransferReview(req,res);return;}
  if(req.method==='GET'&&u.pathname==='/notifications-manager-20'){
   const actor=await session(req);
   if(!actor||actor.role!=='manager'){res.writeHead(actor?403:401,{'cache-control':'no-store'});res.end('Manager session required');return;}
   const {readFile}=await import('node:fs/promises');
   const html=withCompanyMapNavigation20(await readFile(new URL('./notification-manager-20.html',import.meta.url),'utf8'));
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(html);return;
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/auditor/swap20/canonical-grid-dates'){
   if(!runtime.isDev){res.writeHead(404);res.end('Not found');return;}
   const actor=await session(req);
   if(!actor||actor.role!=='auditor'){res.writeHead(actor?403:401);res.end('Auditor session required');return;}
   if(nativePlanningSwap){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({ok:true,rows:[]}));return;}
   if(!swap20GridReadEnabled){res.writeHead(409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify({ok:false,code:'SWAP_DIRECT_GRID_DISABLED'}));return;}
   let originOk=false;try{const origin=new URL(String(req.headers.origin||''));originOk=origin.protocol==='https:'&&origin.host===String(req.headers.host||'');}catch{}
   if(!originOk){res.writeHead(403);res.end('ORIGIN_REJECTED');return;}
   // Read through the same session-scoped grid source as the authenticated auditor.
   const permitted=await fetch('http://127.0.0.1:'+innerPort+'/api/v1/manager/open',{headers:{cookie:String(req.headers.cookie||'')},signal:AbortSignal.timeout(15000)});
   if(!permitted.ok)throw Error('SWAP_AUDITOR_GRID_SCOPE_UNAVAILABLE');
   const grid=await permitted.json();
   if(grid.success!==true||!Array.isArray(grid.rows))throw Error('SWAP_AUDITOR_GRID_SCOPE_INVALID');
   const allowed=new Set(grid.rows.map(row=>String(row.auditId||'')).filter(Boolean));
   const canonical=await swap20DirectTransport.canonicalGridDates({actor:{role:'manager',email:process.env.AMS_DEV_MANAGER_EMAIL||''}});
   const result=canonical.ok===true?{...canonical,rows:canonical.rows.filter(row=>allowed.has(String(row.auditId)))}:canonical;
   res.writeHead(result.ok===true?200:409,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(JSON.stringify(result));return;
  }
  if(req.method==='POST'&&u.pathname.startsWith('/api/v1/manager/swap20/')){
   const operation={
    '/api/v1/manager/swap20/list':'listPending',
    '/api/v1/manager/swap20/eligible':'eligibleAudits',
     '/api/v1/manager/swap20/diagnose':'diagnosePair',
     '/api/v1/manager/swap20/canonical-grid-dates':'canonicalGridDates',
    '/api/v1/manager/swap20/preview':'preview',
    '/api/v1/manager/swap20/propose':'propose',
    '/api/v1/manager/swap20/status':'getProposal',
    '/api/v1/manager/swap20/withdraw':'withdraw',
    '/api/v1/manager/swap20/commit':'commit'
   }[u.pathname];
   if(!operation){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}
   await swap20ManagerRequest(req,res,operation);return;
  }
  if(req.method==='POST'&&u.pathname.startsWith('/api/v1/auditor/swap20/')){
   const operation={
    '/api/v1/auditor/swap20/list':'listPending',
    '/api/v1/auditor/swap20/respond':'respond'
   }[u.pathname];
   if(!operation){res.writeHead(404,{'cache-control':'no-store'});res.end('Not found');return;}
   await swap20AuditorRequest(req,res,operation);return;
  }
  if(planningAtomicEnabled&&req.method==='GET'&&u.pathname==='/api/v1/availability/manager-overview'){
   await operationalFirestoreBoundary.run('manager-availability',()=>availability(req,res));return;
  }
  if(planningAtomicEnabled&&req.method==='POST'&&u.pathname==='/api/v1/availability/mutate'){
   await operationalFirestoreBoundary.run('availability-mutation',()=>availability(req,res));return;
  }
  if(await availability(req,res))return;
  await proxy(req,res);
 }catch(e){const path=String(req.url||'/').split('?')[0];const subsystem=path.includes('notification')?'NOTIFICATIONS':path.includes('rotation')?'ROTATION':path.includes('availability')?'AVAILABILITY':'PORTAL';const isSwap=runtime.isDev&&path.includes('/swap20/');const code=isSwap?'SWAP20_INTEGRATION_FAILED':subsystem+'_INTEGRATION_FAILED';console.error('[AMS_ROUTE_ERROR]',JSON.stringify({subsystem,path,errorCode:String(e?.message||'UNKNOWN').slice(0,160)}));if(!res.headersSent){const planningConflict=runtime.isDev&&path==='/api/v1/planning/direct-commit'&&['PLANNING_LEASE_ACTIVE','VERSION_CONFLICT','AVAILABILITY_HARD_BLOCK'].some(x=>String(e?.message||'').startsWith(x));res.writeHead(planningConflict?409:503,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify({success:false,error:planningConflict?String(e.message).slice(0,100):runtime.isDev&&path==='/api/v1/planning/direct-commit'&&String(e?.message||'').includes('PLANNING_COMMIT_OUTCOME_UNCERTAIN')?'PLANNING_COMMIT_OUTCOME_UNCERTAIN':isSwap?String(e?.message||'SWAP20_INTEGRATION_FAILED').replace(/[^A-Za-z0-9_]/g,'_').slice(0,100):runtime.isDev&&(/^\/api\/v1\/(?:planning\/|manager\/(?:self-planning-direct|action|cancel-direct|approve-direct|accept-direct|reject-direct|complete-direct))/.test(path))?String(e?.message||'UNKNOWN').replace(/[^A-Za-z0-9_]/g,'_').slice(0,140):code,diagnostic:subsystem==='NOTIFICATIONS'?String(e?.message||'UNKNOWN').slice(0,100):runtime.isDev&&path==='/api/v1/manager/model-c-visit-preview'?String(e?.message||'UNKNOWN').replace(/[^A-Za-z0-9_]/g,'_').slice(0,100):undefined}));}else res.destroy();}
}).listen(port,'0.0.0.0');
