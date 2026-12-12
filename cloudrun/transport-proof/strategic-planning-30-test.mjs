import assert from 'node:assert/strict';
import {readStrategicPlanning30} from './strategic-planning-30.mjs';
import {auditBusinessIdentity30} from './audit-business-identity-30.mjs';
import {verifyReusedModelCSuccessors30} from './planning-model-c-lifecycle-commit-20.js';

const companyUid='COMPANY-1', companyScopeId='REL-1', scopeCode='SCOPE-1';
const source={companyUid,scopeCode,obligationId:'OB-1',auditId:'AUD-1',cycleKey:'2026-02-28',
 baseExpiry:'2026-02-28',triggerSource:'CERTIFICATE_LIFECYCLE',obligationState:'OPEN',formalHours:4,
 windowFrom:'2026-01-01',windowTo:'2026-02-28'};
const tables={
 config_scopes:{headers:['ScopeCode','SlotKey','Recurring','Active','Planning from','Planning to'],
  rows:[{cells:[scopeCode,'SCOPE_01','YES','YES',-1,0]}]},
 company_scopes:{headers:['Company_UID','ScopeCode','Company_Scope_ID','Active'],
  rows:[{cells:[companyUid,scopeCode,companyScopeId,'YES']}]},
 scope_versions:{headers:['ScopeCode','Status','Hours_to_plan','VersionId'],
  rows:[{cells:[scopeCode,'CURRENT',6,'V1']}]},
 company_scope_hours:{headers:[],rows:[]}
};
let second=[{...source,obligationId:'UNKNOWN',auditId:null,baseExpiry:'',cycleKey:'2027',windowFrom:'',windowTo:''}];
const store={
 listAudits:async()=>({audits:[{auditId:'AUD-1',snapshot:{status:'Pending Planning',formalHours:4,
  importOrder:{clientCode:'CLIENT-1'}}}]}),
 listStrategicObligations30:async({pageToken})=>pageToken?{obligations:second}:
  {obligations:[source],nextPageToken:'next'},
 readCalendarClaims:async()=>[{auditorId:'A-1',minute:480,date:'2027-01-01'}]
};
const run=()=>readStrategicPlanning30({store,readReference:async name=>tables[name],
 roster:[{auditorId:'A-1',active:true,role:'auditor'}],period:{asOf:'2027-01-01',mode:'CALENDAR_YEAR',year:2027}});
let report=await run();
assert.equal(report.identity.ready,1);
assert.equal(report.identity.review,1);
assert.equal(report.risk.overdue.length,1);
assert.equal(report.capacity.auditors[0].assignedMinutes,15);
assert.equal(report.capacity.auditors[0].remainingConfirmedMinutes,null);
assert.equal(report.clientReport.clients.find(row=>row.clientCode==='CLIENT-1').knownFormalVisitHours,4);
const forecast=report.demand.obligations.find(row=>row.kind==='POTENTIAL');
assert.equal(forecast.formalHours,6);
assert.equal(forecast.windowTo,'2027-02-28');
second=[{...source,obligationId:'DUPLICATE',auditId:'AUD-2'}];
report=await run();
assert.equal(report.identity.review,2);
assert.equal(report.demand.review.length,2);
assert.equal(report.demand.totalsComplete,false);
assert.equal(report.demand.obligations.some(row=>row.kind==='POTENTIAL'),false);

const cycleKey='2027-02-28',auditId='AUD-IMPORT',obligationId='OB-IMPORT',revision=2;
const businessIdentity=auditBusinessIdentity30({companyScopeId,occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:cycleKey});
const evidence={auditId,obligationId,revision,scopeCode,companyScopeId,cycleKey};
const docs={
 audit:{snapshot:{importOrder:{clientCode:'CLIENT-1'}}},
 modelCAuditContext:{companyUid,obligationIds:[obligationId]},
 modelCObligation:{...evidence,companyUid,businessIdentity,linkState:'ACTIVE',obligationState:'LINKED_TO_VISIT'},
 auditBusinessIdentity:{auditId,obligationId,businessIdentity}
};
const tx={get:async kind=>({value:docs[kind]})};
await verifyReusedModelCSuccessors30(tx,companyUid,[evidence]);
docs.modelCObligation.revision++;
await assert.rejects(verifyReusedModelCSuccessors30(tx,companyUid,[evidence]),/REUSED_SUCCESSOR_CHANGED/);
console.log('PASS strategic Firestore adapter, forecast from references, unresolved demand, attribution and reused successor transaction evidence');
