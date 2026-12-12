import assert from 'node:assert/strict';
import {buildAuditDemandReadModel30,resolveAuditDemandPeriod30} from './audit-demand-read-model-30.mjs';

assert.deepEqual(resolveAuditDemandPeriod30({asOf:'2026-12-12'}),{
  mode:'ROLLING_12_MONTHS',asOf:'2026-12-12',from:'2026-12-01',through:'2027-11-30'
});
assert.equal(resolveAuditDemandPeriod30({asOf:'2023-03-05'}).through,'2024-02-29');
assert.equal(resolveAuditDemandPeriod30({asOf:'2027-02-28',mode:'CALENDAR_YEAR',year:2027}).through,'2027-12-31');
assert.throws(()=>resolveAuditDemandPeriod30({asOf:'2027-02-29'}),/AS_OF_REQUIRED/);
assert.throws(()=>resolveAuditDemandPeriod30({asOf:'2027-02-28',mode:'CUSTOM',from:'2027-03-02',through:'2027-03-01'}),/PERIOD_INVALID/);

const open=(obligationId, businessIdentity, auditId, fields={})=>({
  obligationId,businessIdentity,auditId,obligationState:'OPEN',windowFrom:'2027-04-01',windowTo:'2027-05-10',formalHours:5,...fields
});
const scenario=(businessIdentity,fields={})=>({
  businessIdentity,kind:'FORECAST',eligible:true,policyEvidence:'fixture-provisioning-policy-v1',
  windowFrom:'2027-04-01',windowTo:'2027-08-31',formalHours:7,...fields
});
const candidate={
  period:{asOf:'2027-01-03',mode:'CALENDAR_YEAR',year:2027},
  obligations:[
    open('O1','exact-cycle-1','V1'),
    open('O2','another-scope-cycle','V1'),
    open('O3','second-legit-order-in-same-year',null,{targetDate:'2027-05-01',formalHours:null}),
    open('O4','previous-year',null,{windowFrom:'2026-11-01',windowTo:'2026-12-20'}),
    open('O5','old-completed','V3',{obligationState:'COMPLETED'}),
    open('O6','moment-officially-rejected',null,{obligationState:'REJECTED'})
  ],
  visits:[
    {auditId:'V1',snapshot:{status:'Accepted',formalHours:8,conceptDate:'2027-05-05'},blocks:[
      {date:'2027-04-30',start:'09:00',end:'13:00'},{date:'2027-05-01',start:'10:00',end:'12:00'}
    ]},
    {auditId:'V3',removed:true,snapshot:{status:'Completed',formalHours:6,hoursDedicated:4,completedAt:'2027-01-02'}}
  ],
  scenarios:[
    scenario('exact-cycle-1'),
    scenario('old-completed'),
    scenario('moment-officially-rejected'),
    scenario('future-cycle',{formalHours:null}),
    scenario('alternative-project',{kind:'POTENTIAL',conceptDate:'2027-05-03'}),
    scenario('past-expiry-alone',{policyEvidence:''})
  ]
};
const prior=structuredClone(candidate);
const out=buildAuditDemandReadModel30(candidate);
assert.deepEqual(candidate,prior,'strategic read model must not mutate operational inputs');
assert.deepEqual(out.obligations.filter(row=>row.kind==='FORECAST').map(row=>row.id),['future-cycle']);
assert.equal(out.summary['2027-04'].CONFIRMED.obligations,2,'two obligations on one Visit');
assert.equal(out.summary['2027-04'].CONFIRMED.visits,1);
assert.equal(out.summary['2027-04'].CONFIRMED.knownVisitFormalHours,8,'combined Visit hours count once');
assert.equal(out.summary['2027-04'].CONFIRMED.knownPlannedBlockHours,6,'block duration kept separate');
assert.equal(out.summary['2027-05'].CONFIRMED.unknownFormalHours,1,'no invented hours');
assert.equal(out.summary['2027-05'].POTENTIAL.obligations,1);
assert.equal(out.summary.OVERDUE.CONFIRMED.obligations,1,'prior-year overdue stays visible');
assert.equal(out.summary['2027-01'].REALIZED.visits,1);
assert.equal(out.summary['2027-01'].REALIZED.knownRealizedDedicatedHours,4);
assert.equal(out.summary['2027-01'].CONFIRMED,undefined,'Completed is not open demand');
assert.equal(out.summary['2027-08'].FORECAST.unknownFormalHours,1);
assert.equal(Object.values(out.summary).filter(group=>group.FORECAST).length,1,'flexible window is counted once');
assert(out.issues.some(issue=>issue.code==='DEMAND_SCENARIO_POLICY_UNVERIFIED'));

const reconciled=buildAuditDemandReadModel30({...candidate,
  obligations:[...candidate.obligations,open('O7','future-cycle',null,{windowTo:'2027-08-31'})]
});
assert.equal(reconciled.summary['2027-08'].FORECAST,undefined);
assert.equal(reconciled.summary['2027-08'].CONFIRMED.obligations,1);
const dup=buildAuditDemandReadModel30({...candidate,
  obligations:[...candidate.obligations,open('O7','exact-cycle-1','V2')],
  visits:[...candidate.visits,{auditId:'V2',snapshot:{status:'Pending Planning',formalHours:5}}]
});
assert(!dup.visits.some(row=>row.id==='V1'||row.id==='V2'),'conflicting canonical visits are explicitly quarantined from totals');
assert(dup.issues.some(issue=>issue.code==='DEMAND_BUSINESS_IDENTITY_CONFLICT'));

const custom=buildAuditDemandReadModel30({...candidate,period:{asOf:'2027-01-03',mode:'CUSTOM',from:'2027-05-01',through:'2027-05-31'}});
assert.equal(custom.summary['2027-04'],undefined);
assert.equal(custom.summary['2027-05'].CONFIRMED.obligations,1);
assert.equal(custom.summary.OVERDUE.CONFIRMED.obligations,1);
console.log('PASS WP02 period bounds, canonical demand, overdue, exact forecast reconciliation, combined Visits and realized workload');

const explicitIdentity={companyScopeId:'CS-GAP',occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:'2027-09-10'};
const native=buildAuditDemandReadModel30({
  period:candidate.period,
  obligations:[open('N1',null,'N-A',{...explicitIdentity,scopeCode:'GAP'}),
    open('N2','completed-native-occurrence','N-D',{obligationState:'COMPLETED'})],
  visits:[
    {auditId:'N-A',snapshot:{status:'Pending Planning',headers:[
      'Planning window from','Planning window to','Total audit time in hours'
    ],row:['2027-05-01','2027-06-01',6]}},
    {auditId:'N-D',removed:true,snapshot:{status:'Completed',completedPlannedHours:2,hoursDedicated:1,
      auditEndDate:'2027-01-31',realizedAudit:{completedAt:'2027-02-01'}}}
  ],
  scenarios:[
    scenario(null,explicitIdentity),
    scenario(null,{...explicitIdentity,occurrenceKey:'2027-11-07'}),
    scenario(null,{...explicitIdentity,occurrenceKey:'2027'})
  ]
});
assert.equal(native.obligations.filter(row=>row.kind==='FORECAST').length,1,'same-year different exact occurrences remain distinct');
assert.equal(native.obligations.find(row=>row.id==='N1').scopeCode,'GAP');
assert.equal(native.summary['2027-06'].CONFIRMED.knownVisitFormalHours,6,'native Firestore snapshot reader preserves formal hours');
assert.equal(native.summary['2027-01'].REALIZED.knownPlannedBlockHours,2);
assert.equal(native.summary['2027-01'].REALIZED.knownRealizedDedicatedHours,1,'workload is bucketed by execution day');
assert(native.issues.some(issue=>issue.code==='DEMAND_SCENARIO_IDENTITY_UNKNOWN'),'year-only cycle must not be deduplicated as an occurrence');
console.log('PASS WP02 native Firestore snapshot fields, execution month, and shared WP01 occurrence keys');
