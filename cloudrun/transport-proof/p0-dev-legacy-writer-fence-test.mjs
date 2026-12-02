import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const root=new URL('../../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const source=read('SystemWriteGuard.js');
const files=['CoreStatusMachine.js','AuditPlanningEngine.js','RejectedAuditsV5.js'];
let checks=0;
function check(name,fn){fn();checks++;console.log('PASS',name);}
const cfg={ALLOW_DEV_WRITES:'TRUE',DEV_WRITE_MODE:'ALLOW_ALL'};
let env='DEV',owner='';
const ctx=vm.createContext({
  SYS_getConfig_:()=>cfg,SYS_getEnv_:()=>env,
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>owner})},
  Logger:{log:()=>{}}
});
vm.runInContext(source,ctx,{filename:'SystemWriteGuard.js'});
for(const action of ['STATUS_PLAN','STATUS_APPROVE','STATUS_ACCEPT','STATUS_COMPLETE','STATUS_CANCEL','STATUS_DENY','STATUS_REJECT','STATUS_REOPEN','PLANNING_WRITE','REJECT_ARCHIVE']){
  check(action+' allowed pre-cutover',()=>{owner='';env='DEV';assert.equal(ctx.SYS_WRITE_GUARD_DECIDE_(action,'A1').allowed,true);});
  check(action+' blocked after owner cutover',()=>{owner='CLOUD_RUN';env='DEV';assert.equal(ctx.SYS_WRITE_GUARD_DECIDE_(action,'A1').code,'DEV_LEGACY_PLANNING_WRITER_RETIRED');});
}
check('unrelated DEV write unaffected by planning fence',()=>{owner='CLOUD_RUN';env='DEV';assert.equal(ctx.SYS_WRITE_GUARD_DECIDE_('COMPANY_MANAGEMENT','A1').allowed,true);});
check('PROD unchanged',()=>{owner='CLOUD_RUN';env='PROD';assert.equal(ctx.SYS_WRITE_GUARD_DECIDE_('STATUS_PLAN','A1').allowed,true);});
check('property lookup failure blocks DEV',()=>{env='DEV';ctx.PropertiesService.getScriptProperties=()=>{throw Error('UNAVAILABLE')};assert.equal(ctx.SYS_WRITE_GUARD_DECIDE_('STATUS_PLAN','A1').code,'DEV_CANONICAL_OWNER_FENCE_UNAVAILABLE');});
check('status caller hint cannot bypass guard',()=>{const s=read('CoreStatusMachine.js');assert(!s.includes("payload.writeGuardAlreadyPassed === true"));assert(s.includes('var writeGuard = Status_checkDevWriteGuard_(action, auditId)'));});
check('planning writer guarded before availability sync',()=>{const s=read('AuditPlanningEngine.js'),start=s.indexOf('function Planning_executeWrite_('),guard=s.indexOf("SYS_ENFORCE_WRITE_ALLOWED('PLANNING_WRITE'",start),sync=s.indexOf('Planning_syncAvailability_(',start);assert(start>=0&&guard>start&&sync>guard);});
check('reject archive guarded before Sheets mutation',()=>{const s=read('RejectedAuditsV5.js'),start=s.indexOf('function MoveAuditToRejected('),guard=s.indexOf("SYS_ENFORCE_WRITE_ALLOWED('REJECT_ARCHIVE'",start),write=s.indexOf('raSheet.appendRow(',start);assert(start>=0&&guard>start&&write>guard);});
check('realized-audit append and hours update protected by status fence',()=>{const s=read('LogRealizedAuditService.js');for(const name of ['LogRealizedAuditService_AppendFromAuditPlanning','LogRealizedAuditService_UpdateCompletedHours']){const start=s.indexOf('function '+name+'(');const guard=s.indexOf("SYS_ENFORCE_WRITE_ALLOWED('STATUS_COMPLETE",start);assert(start>=0&&guard>start&&guard<start+1100);}});
check('legacy availability release protected by planning fence',()=>{const s=read('AuditManagerAvailabilityBridge.js'),start=s.indexOf('function managerV5_releaseAvailability_('),guard=s.indexOf("SYS_ENFORCE_WRITE_ALLOWED('PLANNING_AVAILABILITY_RELEASE'",start),write=s.indexOf('shAv.getRange(writeRows[w].rowNumber',start);assert(start>=0&&guard>start&&write>guard);});
check('toolkit defaults writer is fenced before availability I/O',()=>{
 const headers=['Date','Auditor_UID','Auditor_Email','Available'];
 let io=0,writes=0,mode='DEV',planningOwner='CLOUD_RUN',allow='TRUE';
 const sheet={getLastColumn(){io++;return headers.length;},getLastRow(){io++;return 2;},
  getRange(){io++;return {getValues:()=>[headers],setValues:()=>{writes++;},setValue:()=>{writes++;},setNumberFormat:()=>{writes++;}};},
  getDataRange(){io++;return {getValues:()=>[headers,[]]};}};
 const directory={getDataRange(){io++;return {getValues:()=>[['Email','Auditor_UID'],['auditor@example.invalid','uid-1']]};}};
 const ss={getSpreadsheetTimeZone:()=> 'UTC',getSheetByName:name=>name==='Auditors'?directory:sheet};
 const vmctx=vm.createContext({
  SYS_getConfig_:()=>({ALLOW_DEV_WRITES:allow,DEV_WRITE_MODE:'ALLOW_ALL'}),SYS_getEnv_:()=>mode,
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>planningOwner})},
  SpreadsheetApp:{getActive(){io++;return ss;},getActiveSpreadsheet(){io++;return ss;}},
  Utilities:{formatDate(date,tz,format){
   if(format==='u')return String(date.getUTCDay()||7);
   const iso=date.toISOString();return format==='yyyy-MM-dd'?iso.slice(0,10):iso.slice(0,16).replace('T',' ');
  },parseDate(value){return new Date(value.replace(' ','T')+':00Z');}},
  Logger:{log:()=>{}}
 });
 vm.runInContext(source,vmctx);
 vm.runInContext(read('AvailabilityService.js'),vmctx);
 const manager=read('ManagerPlanningBackend_CORE_SPLIT.js');
 const alias=manager.match(/function V5_ensureAuditorAvailabilityDefaultsForToolkitOpen_\([^)]*\) \{[\s\S]*?\n\}/);
 assert(alias);vm.runInContext(alias[0],vmctx);
 for(const name of ['AS_ensureDefaultsForToolkitOpen_','V5_ensureAuditorAvailabilityDefaultsForToolkitOpen_']){
  io=0;writes=0;assert.throws(()=>vmctx[name]([],'auditor@example.invalid'),/retired|canonical/i);assert.equal(io,0,name);assert.equal(writes,0);
 }
 io=0;planningOwner='';allow='FALSE';
 assert.throws(()=>vmctx.AvailabilityService.ensureDefaultsForToolkitOpen([],''),/ALLOW_DEV_WRITES/);assert.equal(io,0);
 io=0;allow='TRUE';
 assert.equal(vmctx.AS_ensureDefaultsForToolkitOpen_([], 'auditor@example.invalid').success,true);assert(io>0);assert(writes>0);
 io=0;writes=0;mode='PROD';planningOwner='CLOUD_RUN';
 assert.equal(vmctx.V5_ensureAuditorAvailabilityDefaultsForToolkitOpen_([], 'auditor@example.invalid').success,true);assert(io>0);assert(writes>0);
 io=0;vmctx.SYS_ENFORCE_WRITE_ALLOWED=undefined;
 assert.throws(()=>vmctx.AS_ensureDefaultsForToolkitOpen_([], ''),/SYSTEM_WRITE_GUARD_MISSING/);assert.equal(io,0);
});
check('legacy AvailabilityService mutation entrypoints require central planning guard',()=>{const src=read('AvailabilityService.js');for(const name of ['writeBack','clearAuditId','fixDuplicateAvailabilityRows_','repairDefaultTimeCells','toggleManualSoftDay','applyRangeManualSoftDays','applyDefaultWeekdaysAndRebuild12m','sortAuditorAvailability','ensureDefaults12m','regenerateDefaults12m','runDefaultsAuto','ensureDefaultsForToolkitOpen']){const re=new RegExp('function '+name+'\\([^\\n]*\\) \\{');const m=re.exec(src);assert(m,'missing '+name);assert(src.slice(m.index,m.index+450).includes("SYS_ENFORCE_WRITE_ALLOWED('PLANNING_AVAILABILITY_LEGACY'"),'missing guard '+name);}});
check('direct AuditorV5 action and completed append are centrally fenced',()=>{const src=read('AuditorV5Backend.js');for(const [name,action] of [['AuditorV5_Action_U20260410',"SYS_ENFORCE_WRITE_ALLOWED('STATUS_'"],['auditorV5_appendLogRealizedFromPlanningRow_',"SYS_ENFORCE_WRITE_ALLOWED('STATUS_COMPLETE'"]]){const i=src.indexOf('function '+name+'(');assert(i>=0&&src.slice(i,i+500).includes(action),name);}});
check('manager reconciliation and snapshot restore are centrally fenced',()=>{const src=read('ManagerPlanningBackend_CORE_SPLIT.js');for(const name of ['V5_restoreAuditPlanningRowSnapshot_','V5_reconcileAuditPlanningAfterSave_']){const i=src.indexOf('function '+name+'(');assert(i>=0&&src.slice(i,i+500).includes('SYS_ENFORCE_WRITE_ALLOWED('),name);}});
check('direct planner availability helpers independently fenced',()=>{const src=read('AuditPlanningEngine.js');for(const [name,action] of [['Planning_directReserveAvailability_','PLANNING_DIRECT_RESERVE'],['Planning_directClearAuditId_','PLANNING_DIRECT_CLEAR']]){const i=src.indexOf('function '+name+'(');assert(i>=0&&src.slice(i,i+500).includes("SYS_ENFORCE_WRITE_ALLOWED('"+action+"'"),name);}});
console.log('PASS '+checks+' P0 DEV legacy-writer fence checks');
