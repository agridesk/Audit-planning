import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const [r15,r4,gas,ui,eligibility]=await Promise.all([
 readFile(new URL('./server-r15.js',import.meta.url),'utf8'),
 readFile(new URL('./server-r4.js',import.meta.url),'utf8'),
 readFile(new URL('../../ManagerPlanningBackend_CORE_SPLIT.js',import.meta.url),'utf8'),
 readFile(new URL('../../ManagerPlanningUI_boot.html',import.meta.url),'utf8'),
 readFile(new URL('../../Toolkit_Eligibility.js',import.meta.url),'utf8')
]);
assert.match(r15,/u\.pathname==='\/api\/v1\/planning\/gas-commit'/);
assert.match(r15,/runtime\.isDev[\s\S]{0,180}AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED!=='true'[\s\S]{0,100}!planningAtomicEnabled/);
assert.match(r15,/resolveGasPlanningManager20\(roster,request\?\.actorEmail\)/);
assert.match(r15,/resolveGasPlanningTarget20\(roster,body\.auditorUid\)/);
assert.match(r15,/assertGasPlanningPreview20\(result,body,\{requireProjectionWrites:true\}\)/);
assert.match(r15,/planningAtomicCommands\.commit\(\{actor,body\}\)/);
assert.match(r15,/planningAtomicStore\.readOutbox\(outcome\.operationId\)/);
assert.match(r4,/\/api\/v1\/internal\/planning\/direct-preflight/);
assert.match(r4,/AMS_DEV_GAS_PLANNING_BRIDGE_ENABLED!=='true'/);
assert.match(r4,/body\.authorityPreflight!==true/);
assert.match(r4,/await directPlanningCommit\(identity,body,true\)/);
const directPlanningStart=r4.indexOf('function directPlanningCommit(identity,body,gasBridgePreflight=false){');
const preflightReturn=r4.indexOf('if(authorityPreflight){',directPlanningStart);
const directSheetsWrite=r4.indexOf('await sheetsValuesBatchUpdate(writes)',directPlanningStart);
assert.ok(directPlanningStart>=0&&preflightReturn>directPlanningStart&&directSheetsWrite>preflightReturn,
 'the internal R4 handler must return its preflight plan before the direct Sheets writer');
assert.match(gas,/AMS_DEV_FIRESTORE_PLANNING_GAS_BRIDGE_ENABLED/);
assert.match(gas,/if \(__firestoreBridgeEnabled\) return V5_saveManagerPlanningFirestoreBridge_\(auditId, payload\);/);
assert.ok(gas.indexOf('if (__firestoreBridgeEnabled) return V5_saveManagerPlanningFirestoreBridge_')<
 gas.indexOf("SYS_ENFORCE_WRITE_ALLOWED('STATUS_PLAN', auditId)"),
 'enabled bridge must return before the legacy GAS writer; disabled remains on legacy path');
assert.match(gas,/actorEmail:callerEmail/);
assert.match(ui,/dataset\.auditorUid=String\(x\.auditorUid\|\|x\.auditorId\|\|""\)\.trim\(\)/);
assert.match(ui,/auditorUid: String\(auditorSel\.options\[auditorSel\.selectedIndex\]\.dataset\.auditorUid/);
assert.match(ui,/sourceRevision: String\(ctx\.audit\.sourceRevision\|\|''\)/);
assert.match(eligibility,/auditorUid: \(idxUid >= 0\) \? String\(row\[idxUid\] \|\| ''\)\.trim\(\)/);
console.log('Planning GAS bridge contracts: two DEV gates, Firestore UID authorization, read-only R4 preflight, and legacy-writer default passed');
