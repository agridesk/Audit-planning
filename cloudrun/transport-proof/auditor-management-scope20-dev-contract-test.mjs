import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {qualificationOpenAuditImpact20} from './auditor-scope-qualifications-20.js';
const server=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
const ui=readFileSync(new URL('./manager-portal.js',import.meta.url),'utf8');
const html=readFileSync(new URL('./manager-portal.html',import.meta.url),'utf8');
const saveStart=server.indexOf("  if(u.pathname==='/api/v1/manager/auditor-management/qualification/save'");
const saveEnd=server.indexOf("  if(u.pathname==='/api/v1/manager/auditor-management/audit/transfer-candidates'",saveStart);
assert.ok(saveStart>=0&&saveEnd>saveStart);
const executeSave=new (Object.getPrototypeOf(async function(){}).constructor)('env',
 `with(env){${server.slice(saveStart,saveEnd)}}`);
async function exerciseSave(planningRow,role='manager'){
 const av=[['E-mail','Name','Auditor_UID','SCOPE_01'],['a@example.test','A','UID-1','x'],['b@example.test','B','UID-2','x']];
 const sc=[['ScopeCode','DisplayName','SlotKey','Active','Archived'],['S1','Scope 1','SCOPE_01','Yes','No']];
 const ap=[['Audit ID','Status','Assigned to','Auditor_UID','Preassigned Auditor','SCOPE_01'],planningRow];
 const body={email:'a@example.test',scopeCode:'S1',expected:true,qualified:false};
 const req=Readable.from([JSON.stringify(body)]);req.method='POST';
 const calls=[];
 const clean=x=>String(x??'').trim(),key=x=>clean(x).toLowerCase().replace(/\s+/g,'_');
 const col=(h,names)=>{for(const name of names){const i=h.findIndex(x=>key(x)===key(name));if(i>=0)return i;}return -1;};
 const env={u:{pathname:'/api/v1/manager/auditor-management/qualification/save'},req,res:{},
  process:{env:{AMS_RUNTIME_ENV:'DEV'}},sessionFromRequestValidated:async()=>({role,email:'manager@example.test'}),
  nativeReferenceProfileWrites20:false,scope20CanonicalQualificationReadEnabled:()=>false,clean,col,val:(row,i)=>i>=0?clean(row[i]):'',
  yes:x=>['x','yes','true','1','ja'].includes(clean(x).toLowerCase()),qualificationOpenAuditImpact20,createHash,
  directResolveAuditorEmail:(_aud,value)=>clean(value).toLowerCase(),
  sheetsBatchGet:async ranges=>{
   if(ranges.length===1)return [{values:[['']]}];
   assert.deepEqual(ranges,["'Auditors'","'Config_Scopes'","'Audit planning'"]);
   return [av,sc,ap].map(values=>({values}));
  },
  sheetsValuesAppend:async()=>calls.push('append'),sheetsValuesBatchUpdateRaw:async()=>calls.push('write'),
  send:(_res,status,payload)=>({status,payload})};
 return {result:await executeSave(env),calls};
}
const renamed=await exerciseSave(['A1','Approved','old@example.test','UID-1','','x']);
assert.equal(renamed.result.status,409);
assert.equal(renamed.result.payload.error,'QUALIFICATION_WITH_OPEN_AUDITS_REQUIRES_SCHEDULED_WITHDRAWAL');
assert.deepEqual(renamed.calls,[]);
const unresolved=await exerciseSave(['A2','Approved','unknown@example.test','','','x']);
assert.equal(unresolved.result.status,503);
assert.equal(unresolved.result.payload.detail,'QUALIFICATION_IMPACT_OWNER_UNRESOLVED');
assert.deepEqual(unresolved.calls,[]);
const other=await exerciseSave(['A3','Approved','b@example.test','UID-2','','x']);
assert.equal(other.result.status,200);
assert.deepEqual(other.calls,['append','write','append']);
const denied=await exerciseSave(['A3','Approved','b@example.test','UID-2','','x'],'auditor');
assert.equal(denied.result.status,403);
assert.deepEqual(denied.calls,[]);
assert.ok(server.includes("'/api/v1/manager/auditor-management'"),'Manager-only Auditor read route');
assert.ok(server.includes("'/api/v1/manager/auditor-management/qualifications/migration-preview'"),'Scope20 migration preview must be manager-only route');
assert.ok(server.includes("'/api/v1/manager/auditor-management/qualifications/parity-preview'"),'Scope20 parity preview route must exist');
assert.ok(server.includes("'/api/v1/manager/auditor-management/qualifications/migration-plan'"),'Scope20 manager-only migration plan route');
for(const endpoint of ['migration-plan','parity-preview','migration-preview']){
 const route="if(u.pathname==='/api/v1/manager/auditor-management/qualifications/"+endpoint+"'&&req.method==='GET')";
 const start=server.indexOf(route);
 assert.ok(start>=0,'Missing read-only qualification endpoint: '+endpoint);
 const block=server.slice(start,server.indexOf('\n  }',start)+4);
 assert.match(block,/sessionFromRequestValidated\(req\)/,'Authentication required for '+endpoint);
 assert.match(block,/MANAGER_REQUIRED/,'Manager role required for '+endpoint);
 assert.doesNotMatch(block,/sheetsValuesAppend|sheetsValuesBatchUpdateRaw|appendRows\(/,'No writes permitted in '+endpoint);
}

assert.ok(server.includes("'/api/v1/manager/auditor-management/qualifications/migration-apply'&&req.method==='POST'"),'Scope20 DEV migration requires POST');
assert.ok(server.includes("'/api/v1/manager/auditor-management/qualifications/migration-lock-probe'&&req.method==='POST'"),'DEV lock probe requires manager POST');
assert.ok(server.includes("writeToSheets:false"),'Lock probe confirms it does not write Sheets');
assert.ok(server.includes("process.env.AMS_SCOPE20_QUALIFICATION_FIRESTORE_MIGRATION_WRITE_ENABLED!=='true'"),'Scope20 Firestore migration is disabled by default');
assert.ok(server.includes("withQualificationMigrationFirestoreLock20({"),'Scope20 migration requires dedicated Firestore lock');
assert.ok(server.includes('store.applySnapshot(prepared,{verifySource})'),'Scope20 migration writes the guarded Firestore snapshot after source recheck');
assert.ok(server.includes("body?.confirmation!=='MIGRATE_DEV_AUDITOR_QUALIFICATIONS_TO_FIRESTORE'"),'Scope20 Firestore migration requires explicit confirmation');
assert.ok(server.includes('prepareAuditorQualificationFirestoreMigration20({'),'Scope20 migration plan uses the Firestore document planner');
assert.equal((server.match(/Auditor_Scope_Qualifications!A1:Z5000/g)||[]).length,1,'Legacy parity preview reads all canonical relation columns');
assert.equal((server.match(/Auditor_Scope_Qualifications!A1:Z'/g)||[]).length,3,'Firestore migration preview, apply and recheck must read complete relation columns');
assert.ok(server.includes('process.env.K_SERVICE!==\'ams-fase12-dev\''),'Scope20 migration and previews are bound to the DEV service');
assert.ok(server.includes('compareAuditorQualificationParity20({auditors:'),'Scope20 parity must use canonical read-only check');
assert.ok(server.includes('previewAuditorQualificationMigration20({auditors:'),'Scope20 migration preview must invoke the read-only canonical preview');

assert.ok(server.includes('QUALIFICATION_WRITE_UNCONFIRMED_RECONCILE'),'Qualification Save must verify canonical write before reporting success');
assert.ok(server.includes("sheetsBatchGet(['Auditors!'+letter+record.line],true)"),'Qualification verification must read only the changed cell');
assert.ok(server.includes("const verifiedValue=clean(verification[0]?.[0]??'')"),'Qualification withdrawal must accept empty Sheets cell responses');

assert.ok(server.includes('Qualification updated and verified'),'Qualification audit trail must follow the verified persisted state');

assert.ok(server.includes('auditorUid:clean(identity.auditorUid)'),'Session cookies bind immutable auditor UID');
assert.ok(server.includes("if(process.env.AMS_AUDITOR_EMAIL_CHANGE_WRITE_ENABLED!=='true')throw Error('AUDITOR_EMAIL_WRITE_DISABLED')"),'Email ledger cutover is gated off by default');
assert.ok(server.includes("throw Error('AUDITOR_EMAIL_CHANGE_REQUIRES_UID_LOGIN')"),'Email write flag cannot bypass UID login enforcement');
assert.ok(server.includes('session.auditorUid!==check.uid')&&server.includes("return null;}return session;"),'UID login rejects legacy sessions and mismatched identities');
assert.ok(server.includes("const session=await sessionFromRequestValidated(req);if(!session)return send(res,401,{ok:false,error:'SESSION_REQUIRED'});if(!['manager','auditor'].includes"),'Planning workspace validates current auditor email and immutable UID');
assert.ok(server.includes("auditorUid:valid.uid||''"),'Validated legacy token exchange issues UID-bound auditor sessions');
assert.ok(server.includes("if(!readiness.ready)return send(res,409,{ok:false,error:'AUDITOR_UID_IDENTITY_NOT_READY',identityReady:false})"),'Email rotation fails closed when live UID readiness is incomplete');
assert.ok(server.includes("error:'MANAGER_REQUIRED'"),'Server Manager role guard');
assert.ok(server.includes("Auditors!A1:AZ1000"),'Auditors canonical read');
assert.ok(server.includes("Config_Scopes!A1:Z200"),'Live canonical qualifications');
assert.ok(server.includes("Audit planning!A1:BW2500"),'Future audits drawn from canonical planning');
assert.ok(html.includes('id="auditorManagement20Panel"'),'Auditor internal panel');
assert.ok(html.includes('id="auditorManagement20Rows"'),'Auditor list');
assert.ok(ui.includes("'Profile','Qualifications','Availability Defaults','History'"),'Handoff dossier tabs');
assert.ok(ui.includes("'/api/v1/manager/auditor-management/qualification/save'"),'Qualification changes use protected manager endpoint');
assert.ok(ui.includes("trigger.onclick=function(){if(String(actorRole).toLowerCase()!=='manager')return"),'Manager-only UI');
assert.ok(ui.includes("auditorManagement20").valueOf(),'Auditor Management visible to Manager');
assert.ok(server.includes("'/api/v1/manager/auditor-management/profile/save'"),'Manager profile mutation endpoint');
assert.ok(server.includes("const allowed=new Set(['Area','Default time zone','Blocked weekdays','Default departure from','Mobile telephone'])"),'Profile mutation explicit allowlist');
assert.ok(server.includes("error:'STALE_AUDITOR_FIELD'"),'Optimistic concurrency');
assert.ok(server.includes("sheetsValuesBatchUpdateRaw(updates)"),'Canonical RAW write for phone values');
assert.ok(server.includes("'CHANGE_INTENT'")&&server.includes("'CHANGE_APPLIED'"),'Auditor profile trail before and after write');
assert.ok(ui.includes("Discard changes"),'Discard unsaved profile edits');
assert.ok(ui.includes("hasUnsavedAuditorChanges=()=>Object.keys(pending).length>0||saving"),'Unsaved auditor edits tracked');
assert.ok(ui.includes("Discard unsaved auditor profile changes and open Add auditor?"),'Add auditor cannot silently discard pending edits');
assert.ok(ui.includes("close.onclick=function(){if(hasUnsavedAuditorChanges()"),'Closing auditor management protects pending edits');
assert.ok(ui.includes("el('button','Save identity')"),'Manager-governed identity editor present');
assert.ok(ui.includes("'/api/v1/manager/auditor-management/profile/save'"),'Profile editor canonical API');
assert.ok(ui.includes("['Mo','Tu','We','Th','Fr']"),'Only weekdays available for soft defaults');
assert.ok(server.includes("'/api/v1/manager/auditor-management/qualification-impact'"),'Manager-only qualification preview');
assert.ok(server.includes("scope.displayName,scope.slotKey"),'Canonical qualification aliases used in impact');
assert.ok(server.includes("acceptedCount:impacted.filter"),'Accepted risk surfaced');
assert.ok(ui.includes("const preview=el('button','Impact')"),'Impact preview available without write');
assert.ok(ui.includes("data.impactedCount+' open assigned/preassigned audits affected"),'Impacted audit count rendered');
assert.ok(server.includes("'/api/v1/manager/auditor-management/history'"),'Manager history endpoint');
assert.ok(server.includes("Diagnostics_Log!A1:K5000"),'History based on audit trail');
assert.ok(ui.includes("'/api/v1/manager/auditor-management/history?email='"),'History tab uses governed source');
assert.ok(ui.includes("out.classList.contains('auditor-impact-result')"),'Repeated Impact clicks reuse one result');
assert.ok(server.includes("'/api/v1/manager/auditor-management/qualification/save'"),'Qualification update endpoint exists');
assert.ok(server.includes("QUALIFICATION_WITH_OPEN_AUDITS_REQUIRES_SCHEDULED_WITHDRAWAL"),'Referenced qualification changes fail closed');
assert.ok(ui.includes("out.classList.contains('auditor-impact-result')"),'Impact click results are not duplicated');
assert.ok(server.includes("'/api/v1/manager/auditor-management/qualification/withdraw'"),'Future dated withdrawal save route');
assert.ok(server.includes("IMPACT_CHANGED_REVIEW_AGAIN"),'Grandfathered audit IDs must match current assignments');
assert.ok(server.includes("Qualification_Withdrawals_JSON"),'Canonical per-auditor withdrawal source');
assert.ok(ui.includes("Preserve listed audits & schedule withdrawal"),'Manager must explicitly approve exceptions');
assert.ok(ui.includes("grandfatheredAuditIds:(impact.impacted||[]).map(x=>x.auditId)"),'Only reviewed audit IDs may be exempted');
assert.ok(ui.includes("withdrawal '+scheduled.effectiveDate"),'Display qualification withdrawal effective date');
assert.ok(server.includes('WITHDRAWAL_WRITE_DISABLED_PENDING_DUAL_RUNTIME_GUARDS'),'Withdrawal fail-closed until both runtimes guarded');
assert.ok(server.includes("process.env.AMS_QUALIFICATION_WITHDRAWAL_WRITE_ENABLED!=='true'"),'Withdrawal write is disabled by default');
assert.ok(server.includes("error:'IMPACT_CHANGED_REVIEW_AGAIN'"),'Withdrawal requires exact current affected audit IDs');
assert.ok(server.includes("error:'WITHDRAWAL_ALREADY_DEFINED'"),'Withdrawal cannot overwrite existing effective-date policy');
assert.ok(server.includes("error:'WITHDRAWAL_POLICY_CORRUPT'"),'Malformed withdrawal policy fails closed');
assert.ok(server.includes("error:'QUALIFICATION_NOT_CURRENT'"),'Withdrawal requires currently qualified auditor');
assert.ok(server.includes("error:'AMBIGUOUS_IMPACT_AUDITS'"),'Ambiguous impacted audit IDs block withdrawal');
assert.ok(server.includes("'CHANGE_INTENT'")&&server.includes("'CHANGE_APPLIED'"),'Withdrawal write has audit trail');
assert.ok(ui.includes("action.disabled=!data.withdrawalWriteEnabled"),'Date-picker scheduling action is locked until runtime guard is enabled');
assert.ok(ui.includes('proceed.disabled=!impact.withdrawalWriteEnabled'),'Withdrawal controls unavailable until activated');
assert.ok(server.includes("'/api/v1/manager/auditor-management/create'"),'New auditor route');
assert.ok(server.includes("AUDITOR_EMAIL_EXISTS"),'Duplicate auditor email denied');
assert.ok(server.includes("put('Active','No')"),'New auditors inactive by default');
assert.ok(server.includes("'/api/v1/manager/auditor-management/identity/save'"),'Identity editor route');
assert.ok(server.includes("AUDITOR_EMAIL_CHANGE_WRITE_DISABLED"),'Email cutover remains blocked until explicitly enabled');
assert.ok(server.includes("AUDITOR_EMAIL_PLANNING_UID_CONFLICT"),'Email cutover rejects mismatched planning UID projections');
assert.ok(server.includes("'/api/v1/manager/auditor-management/active/save'"),'Active management route');
assert.ok(server.includes("AUDITOR_INACTIVATION_REQUIRES_CONFIRMATION"),'Linked inactivation must be blocked');
assert.ok(html.includes('id="auditorManagement20Add"'),'Add Auditor toolbar');
assert.ok(html.includes('<option value="active">Active auditors</option>')&&html.includes('<option value="inactive">Inactive auditors</option>'),'Active and inactive list filter');
assert.ok(ui.includes("el('button','Create inactive auditor')"),'Create dialog');
assert.ok(ui.indexOf("document.getElementById('auditorManagement20Add').onclick=function(){")>ui.indexOf("const trigger=document.getElementById('auditorManagement20')"),'Add Auditor handler must be inside Auditor Management closure');
assert.ok(ui.includes("const created=auditors.find(x=>x.email===createdEmail)"),'Created auditor is selected from auditor directory after refresh');
assert.ok(ui.includes("Creation not confirmed: ")&&ui.includes("Created, but directory refresh failed: "),'Create workflow distinguishes uncertain write from confirmed write and failed refresh');
assert.ok(ui.includes("Auditor name or e-mail already exists"),'Add Auditor prevents known duplicate identity before submitting');
assert.ok(ui.includes("el('button','Save identity')"),'Identity editor shown');
assert.ok(server.includes("AUDITOR_NAME_REKEY_REQUIRES_REFERENCE_MIGRATION"),'Legacy name-based assignment protection');
assert.ok(ui.includes("confirmedAuditIds"),'Manager reviews and confirms inactivation impact');

assert.ok(ui.includes("'/api/v1/manager/auditor-management/qualification-impact?email='"),'Qualification impact preview available');
assert.ok(server.includes("QUALIFICATION_WITH_OPEN_AUDITS_REQUIRES_SCHEDULED_WITHDRAWAL"),'Linked assignment changes fail closed');
assert.ok(server.includes('if(!qualified&&impactIds.length)return send(res,409'),'Only qualification removal with linked audits is rejected; use scheduled withdrawal');
assert.ok(server.includes("if(!qualified&&scopeColumns.length===0)"),'Addition does not depend on impact projection scope columns');
assert.ok(ui.includes("if(desired&&!original){if(!window.confirm('Add qualification '"),'Addition uses direct confirmation without impact preview');
assert.ok(ui.includes("feedback.textContent='Qualification added'"),'Addition save success feedback');
assert.ok(server.includes('if(!qualified&&impactIds.length)return send(res,409'),'Immediate removal cannot override scheduled withdrawal');
assert.ok(ui.includes('confirmedAuditIds:impactedIds'),'Reviewed audit IDs submitted');
assert.ok(server.includes('qualificationConflicts=linkedAudits.filter'),'Linked audit qualification conflicts calculated');
assert.ok(server.includes('def?.slotKey'),'Qualification conflict matching includes canonical slot key');
assert.ok(ui.includes('use Transfer for each audit below'),'Removal guides immediate transfer');

assert.ok(ui.includes('a.qualificationConflictCount'),'Conflicts surfaced in Manager UI');
assert.ok(server.includes("'/api/v1/manager/auditor-management/audit/transfer'"),'Manager transfer endpoint');
assert.ok(server.includes("error:'TRANSFER_TARGET_NOT_QUALIFIED'"),'Transfer qualification hard guard');
assert.ok(server.includes("error:'TRANSFER_STALE_STATUS'"),'Transfer stale status guard');
assert.ok(server.includes("'AUDIT_TRANSFER'"),'Transfer audit trail');
assert.ok(ui.includes('Transfer → Pending Planning'),'Transfer action visible in conflict dossier');
assert.ok(ui.includes('The new auditor is unavailable for one or more booked slots.')&&ui.includes("body.bookingMode='REPLAN'"),'Transfer states a booking conflict and offers explicit replanning');
assert.ok(server.includes('col(h,[scope.code,scope.name,def?.slotKey].filter(Boolean))'),'Qualification read model matches write column aliases');
assert.ok(server.includes("'/api/v1/manager/auditor-management/audit/transfer-candidates'"),'Transfer candidates endpoint');
assert.ok(server.includes('rotationReadFromLoaded(auditId,email,ap,av,sc,log,versions,null,candidateUid)'),'Rotation checked by canonical auditor UID for each candidate');
assert.ok(server.includes('v211AssignmentHardCheck({auditorEmail:email'),'Assignment eligibility checked for candidates');
assert.ok(server.includes('TRANSFER_ROTATION_BLOCKED'),'Transfer commit hard-blocks rotation');
assert.ok(server.includes('TRANSFER_ELIGIBILITY_BLOCKED'),'Transfer commit hard-blocks ineligible auditors');
assert.ok(ui.includes("data.company+' · '+data.scopes.join(', ')"),'Transfer displays company and scope');
assert.ok(ui.includes('data.eligible.forEach'),'Transfer selector only offers eligible colleagues');
assert.ok(server.includes("hard.reasons.filter(x=>x.startsWith('MIN_INTERVAL_HARD_BLOCK_'))"),'Minimum interval separated from auditor eligibility');
assert.ok(ui.includes('Transfer allowed after explicit confirmation; audit date must be corrected before approval.'),'Date restriction shown without presenting auditor as ineligible');
assert.ok(server.includes('TRANSFER_DATE_RESTRICTION_ACK_REQUIRED'),'Transfer date warning must be acknowledged');
assert.ok(server.includes("['Planning JSON','PlanningJSON','Planning'],['Hours planned','Planned hours']"),'Transfer clears the previous plan and planned hours');
assert.ok(ui.includes('acknowledgeDateRestriction:true'),'Transfer confirms date restriction explicitly');
assert.ok(ui.includes("transferSection.hidden=page!=='Qualifications'"),'Transfer panel only on Qualifications tab');
assert.ok(ui.includes("const transfers=el('details')"),'Transfer panel collapsed by default');
assert.ok(server.includes("setTransferCell(managerCommentIndex,transferComment)"),'Transfer writes canonical manager comment');
assert.ok(server.includes("latestComment:val(row,ccomment)"),'Manager grid shows transfer comment alert');
assert.ok(server.includes("clean(row[2])==='AUDIT_TRANSFER'"),'History includes audit transfer events');
assert.ok(ui.includes("event.action==='AUDIT_TRANSFER'"),'History renders transfer details');
assert.ok(ui.includes("event.summary||'No details recorded'"),'History explains incomplete historical events');
assert.ok(ui.includes("Intl.supportedValuesOf('timeZone')"),'Manager timezone picker uses IANA time zone identifiers');
assert.ok(ui.includes('timezonePicker.value=timezoneCurrent'),'Timezone picker preserves stored canonical value');
assert.ok(ui.includes("stage('Default time zone',timezoneCurrent,timezonePicker.value)"),'Timezone picker saves canonical IANA identifier');
assert.ok(ui.includes("editable('Departure from','Default departure from',a.homeBase)"),'Manager can edit default departure');
assert.ok(ui.includes("card.textContent=date+' · '+action+' · '+description"),'History renders one compact line per event');
assert.ok(server.includes('await sheetsAtomicAuditorCreate(row,versionRow)'),'New auditor atomically writes profile and UID version ledger');
assert.ok(server.includes('const newUid=randomUUID(),versionId=randomUUID()'),'New auditor receives immutable UUID and independent version ID');
assert.ok(server.includes('if(newEmail!==email){')&&server.includes('const readiness=await auditorIdentityReadinessRead();')&&server.includes('planAuditorEmailTransition(auditors,versions')&&server.includes('sheetsAtomicAuditorEmailTransition({auditorRow:target.line'),'Email change uses UID version planning and atomic ledger cutover');
assert.ok(server.includes("append('Diagnostics_Log',log('CHANGE_INTENT'))")&&server.includes("append('Diagnostics_Log',log('CHANGE_APPLIED'))"),'Identity change audit trail is included in the Sheets transaction');
assert.ok(server.includes("requests.push(update('Auditor_Tokens',i+1,tr,'TRUE'))"),'Existing auditor tokens revoked during identity cutover');
assert.ok(server.includes("const identity={email,name:val(r,n),uid:uid||''}"),'Rotation identity reads stable UID when available');
assert.ok(server.includes("return a?(a.uid||a.email):v;"),'Rotation uses UID with legacy email fallback');
assert.ok(server.includes("ROTATION_DUPLICATE_AUDITOR_UID"),'Duplicate UID is rejected in rotation');
assert.ok(server.includes('targetAud=audMap.byUid.get(target)'),'Rotation UID grouping preserves current auditor profile and email');
assert.ok(server.includes("auditorUidCol=col(h,['Auditor_UID','Auditor UID'])"),'Historical rotation reads explicit auditor UID');
assert.ok(server.includes("ROTATION_UNKNOWN_AUDITOR_UID"),'Historical rotation rejects unknown UID');
assert.ok(server.includes("ROTATION_AUDITOR_UID_EMAIL_CONFLICT"),'Historical rotation rejects conflicting UID and email');
assert.ok(server.includes("process.env.AMS_AUDITOR_UID_ROTATION_READ_ENABLED==='true'"),'Versioned UID rotation defaults off');
assert.ok(server.includes("Auditor_Identity_Versions!A1:P2000"),'Rotation identity history has explicit source');
assert.ok(server.includes("ROTATION_UNRESOLVED_HISTORICAL_EMAIL"),'Unknown historical email fails closed when enabled');
assert.ok(server.includes("import {buildAuditorIdentityIndex,resolveAuditorUid,auditAuditorIdentityReadiness,currentAuditorLoginUid,planAuditorEmailTransition} from './auditor-identity-versions.js'"),'Rotation uses shared versioned identity resolver');
assert.ok(server.includes('rotationIdentityVersions(vr[4]?.values||[])'),'Rotation loads identity version rows only when feature is enabled');
assert.ok(server.includes('ROTATION_AUDITOR_UID_EMAIL_CONFLICT'),'Rotation prevents UID and historical email mismatch');
assert.ok(server.includes('async function validateVersionedAuditorLogin(email)'),'Auditor login has versioned UID check');
assert.ok(server.includes("process.env.AMS_AUDITOR_UID_LOGIN_ENABLED!=='true'"),'UID login feature defaults off');
assert.ok(server.includes('async function sessionFromRequestValidated(req)'),'Auditor session checked per request');
assert.ok(server.includes('const actor=await sessionFromRequestValidated(req)'),'API actor checks enforce session cutover');
assert.ok(server.includes('const actorUid=identityMap?rotationResolveAuditor(identityMap,actorEmail):null'),'Archived auditor history uses UID');
assert.ok(server.includes('rotationResolveAuditor(identityMap,r.auditor)===actorUid'),'Archived auditor filters historical email aliases');
assert.ok(server.includes('AUDITOR_ASSIGNMENT_IDENTITY_UNRESOLVED'),'Open assignments fail closed on unresolved auditor identity');
assert.ok(server.includes('rotationReadFromLoaded(row.auditId,actorEmail,ap,aud,scv,log,versions)'),'Auditor open rotation uses identity versions');
assert.ok(server.includes("'/api/v1/manager/auditor-identity/readiness'"),'Read-only manager UID readiness endpoint exists');
assert.ok(server.includes('async function auditorIdentityReadinessRead()'),'UID readiness endpoint has canonical read implementation');
assert.ok(server.includes("import {previewSheet} from './auditor-uid-backfill-preview.js'"),'UID backfill preflight uses shared read-only preview');
assert.ok(server.includes('AUDITOR_UID_BACKFILL_REQUIRED'),'Readiness reports incomplete UID migration');
assert.ok(server.includes('ROTATION_HISTORICAL_AUDITOR_IDENTITY_MISSING'),'Versioned rotation rejects ownerless historical audits');
assert.ok(server.includes('rotationReadFromLoaded(auditId,email,ap,av,sc,log,versions,null,candidateUid)'),'Transfer candidate rotation uses historical UID versions');
assert.ok(server.includes('IDENTITY_HISTORICAL_AUDIT_SCHEMA_MISSING'),'UID readiness requires historical audit log');
assert.ok(server.includes('historicalUnresolved'),'UID readiness checks historical unresolved aliases');
assert.ok(server.includes('historicalConflicts'),'UID readiness checks conflicting historical UID ownership');
const docker=readFileSync(new URL('./Dockerfile',import.meta.url),'utf8');
assert.ok(docker.includes('COPY auditor-identity-versions.js ./'),'UID resolver packaged in Cloud Run');
assert.ok(docker.includes('COPY auditor-uid-backfill-preview.js ./'),'UID migration preview packaged in Cloud Run');
assert.ok(server.includes("if(uidColumn>=0){const auditorRows=vr[1]?.values||[]")||server.includes("if(uidColumn<0)throw Error('PLANNING_AUDITOR_UID_COLUMN_MISSING');{const auditorRows=vr[1]?.values||[]"),'Direct planning writes assigned UID or fails closed when UID column missing');
assert.ok(server.includes("setTransferCell(transferUidIndex,'')"),'Transfer clears stale assigned UID');
assert.ok(server.includes("appendCells:{sheetId:byName.get('Auditors')"),'Auditor create uses atomic appendCells');
assert.ok(server.includes("appendCells:{sheetId:byName.get('Auditor_Identity_Versions')"),'UID ledger is in same atomic transaction');
assert.ok(server.includes('PLANNING_AUDITOR_UID_UNRESOLVED'),'Planning fails closed when UID cannot resolve');
console.log('Auditor Management 2.0 profile edit contract PASS');

assert.ok(server.includes('withAuditorIdentityFirestoreLock(async()=>'),'Email transition holds cross-instance lock across Sheets write');
assert.ok(server.includes('if(create.status===409)throw Error(\'AUDITOR_EMAIL_LOCK_BUSY\')'),'Concurrent cutovers reject occupied lock');
assert.ok(server.includes('currentDocument.updateTime'),'Lock release checks original document version');
assert.ok(server.includes('AUDITOR_EMAIL_PLANNING_CHANGED'),'Cutover rejects changed planning projection');

assert.ok(server.includes("AUDITOR_EMAIL_LOCK_DEV_ONLY"),'Identity cutover lock is DEV-only');
assert.ok(server.includes("AUDITOR_EMAIL_LOCK_DOCUMENT_MISMATCH"),'Firestore lock verifies acquired document');
assert.ok(server.includes("AUDITOR_EMAIL_LOCK_RELEASE_UNCERTAIN"),'Uncertain lock release fails closed');

assert.ok(server.includes('AUDITOR_EMAIL_LOCK_ALREADY_PRESENT_RECONCILIATION_REQUIRED'),'Stale lock cannot be silently cleared');
assert.ok(server.includes('AUDITOR_EMAIL_LOCK_PROBE_FAILED_'),'Lock probe access failures block changes');
assert.ok(server.includes('AUDITOR_EMAIL_LOCK_NOT_READY'),'Identity cutover checks Firestore lock readiness');

assert.ok(server.includes('AUDITOR_EMAIL_POST_WRITE_TOKEN_MISMATCH'),'Cutover verifies old token revocation');
assert.ok(server.includes('AUDITOR_EMAIL_POST_WRITE_PLANNING_MISMATCH'),'Cutover verifies planning projection');
assert.ok(server.includes('AUDITOR_EMAIL_RECONCILIATION_REQUIRED'),'Uncertain cutover retains Firestore lock');

assert.ok(server.includes("'/api/v1/manager/auditor-identity/lock-readiness'"),'Manager has read-only lock diagnostic');
assert.ok(server.includes('FIRESTORE_DATABASE_ACCESS_'),'Lock diagnostic checks Firestore database accessibility');
assert.ok(server.includes('WRITE_UNVERIFIED'),'Lock diagnostic does not imply write permissions');

assert.ok(server.includes('AUDITOR_EMAIL_ATOMIC_UPDATE_FAILED_NETWORK_UNCERTAIN'),'Network uncertainty retains distributed lock');
assert.ok(server.includes('AUDITOR_EMAIL_READ_RANGE_LIMIT_REACHED'),'Truncated Sheets reads cannot authorize email cutover');
assert.ok(server.includes('AUDITOR_EMAIL_PLANNING_PROJECTION_CONFLICT'),'Mismatched UID planning projection blocks cutover');
assert.ok(server.includes('AUDITOR_EMAIL_ACTIVE_VERSION_NOT_UNIQUE'),'Ambiguous active versions block cutover');
assert.ok(server.includes('AUDITOR_EMAIL_ALREADY_ASSIGNED'),'Existing auditor aliases block cutover');

assert.ok(server.includes('AUDITOR_EMAIL_DEV_SPREADSHEET_MISMATCH'),'Email changes are pinned to DEV SSOT');
assert.ok(server.includes('AUDITOR_EMAIL_LOCK_PROJECT_NOT_DEV'),'Firestore locks are pinned to DEV GCP project');
assert.ok(server.includes('DEV_SPREADSHEET_MISMATCH'),'Lock diagnostic rejects non-DEV spreadsheet');
assert.ok(server.includes('LOCK_PROJECT_NOT_DEV'),'Lock diagnostic rejects non-DEV project');

assert.ok(server.includes('AUDITOR_EMAIL_LOCK_ACQUIRE_UNCERTAIN_RECONCILIATION_REQUIRED'),'Ambiguous Firestore lock acquisition fails closed');
assert.ok(server.includes('AUDITOR_EMAIL_LOCK_ACQUIRE_RESPONSE_UNCERTAIN_RECONCILIATION_REQUIRED'),'Unreadable lock acquisition response fails closed');
assert.ok(server.includes('AUDITOR_EMAIL_POST_WRITE_MULTIPLE_ACTIVE_IDENTITIES'),'Multiple active identities fail post-write verification');
assert.ok(server.includes('versionCells.Version_ID'),'Post-write verification checks exact created identity version');

assert.ok(server.includes('AUDITOR_EMAIL_POST_WRITE_STALE_EMAIL_PROJECTION'),'Stale planning projection is rejected');

assert.ok(server.includes('LOCK_DISABLED_FIRESTORE_READ_OK_WRITE_UNVERIFIED'),'Firestore access is probed without enabling writes');
assert.ok(server.includes('identityReady:identity.ready===true'),'Readiness endpoint includes UID migration status');

assert.ok(ui.includes('Check identity readiness'),'Auditor manager offers read-only diagnostic');
assert.ok(ui.includes('Firestore write permission: NOT VERIFIED'),'Diagnostic never implies Firestore write permission');

assert.ok(server.includes('async function verifiedAuditorLockDevProject()'),'Cloud Run project verification exists');
assert.ok(server.includes('metadata.google.internal/computeMetadata/v1/project/project-id'),'Cloud Run project resolved from metadata');
assert.ok(server.includes("actual==='audit-management-system-dev'?actual:''"),'Metadata project pinned to DEV');
assert.ok((server.match(/await verifiedAuditorLockDevProject\(\)/g)||[]).length>=8,'Auditor and guarded Model C scope routes verify DEV runtime identity');

assert.ok(server.includes("'/api/v1/manager/auditor-identity/firestore-write-probe'"),'DEV manager write probe route');
assert.ok(server.includes('ams_identity_cutover_probes'),'Write probe isolated from audit records and real locks');
assert.ok(server.includes('currentDocument.updateTime'),'Write probe uses version-preconditioned cleanup');
assert.ok(ui.includes('Verify Firestore write/delete'),'Manager can trigger write probe');
