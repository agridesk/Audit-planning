import assert from 'node:assert/strict';
import {assertCriticalPeriodDates20, createFirestoreCriticalPeriods20, evaluateCriticalPeriod20, expandCriticalMonths20} from './planning-critical-period-20.js';

const window = {from:'2027-01-01',through:'2027-03-31'};
const policy = {scopeCode:'MPS-GAP',window,appliesTo:'INITIAL',periods:[
 {from:'2026-12-28',through:'2027-01-06'},
 {from:'2027-03-25',through:'2027-04-04'}
]};
const initial = evaluateCriticalPeriod20({...policy,auditStage:'INITIAL'});
assert.deepEqual(initial.windows,[
 {from:'2027-01-01',through:'2027-01-06'},
 {from:'2027-03-25',through:'2027-03-31'}
]);
assert.doesNotThrow(() => assertCriticalPeriodDates20(initial,['2027-01-06','2027-03-25']));
assert.throws(() => assertCriticalPeriodDates20(initial,['2027-02-01']),/OUTSIDE_CRITICAL_PERIOD/);
assert.deepEqual(evaluateCriticalPeriod20({...policy,auditStage:'FOLLOW_UP'}).windows,[window]);
assert.equal(evaluateCriticalPeriod20(policy).reason,'PLANNING_CRITICAL_PERIOD_STAGE_UNVERIFIED');
assert.equal(evaluateCriticalPeriod20({...policy,appliesTo:'ALL',periods:[]}).reason,'PLANNING_CRITICAL_PERIOD_MISSING');
assert.equal(evaluateCriticalPeriod20({...policy,appliesTo:'ALL',periods:[
 {from:'2027-04-01',through:'2027-04-30'}
]}).reason,'PLANNING_CRITICAL_PERIOD_NO_OVERLAP');
assert.throws(() => evaluateCriticalPeriod20({...policy,appliesTo:'ALL',periods:[
 {from:'2027-02-29',through:'2027-03-31'}
]}),/WINDOW_INVALID/);

const table=(headers,rows)=>({headers,rows:rows.map(cells=>({cells})),meta:{}});
const tables={
 scope_critical_period_policy:table(['ScopeCode','Audit_Stage','Active','Period_Name'],[['MPS-GAP','INITIAL','YES','Harvest period']]),
 company_critical_periods:table(['Company_UID','ScopeCode','Period_From','Period_Through'],[
  ['company','MPS-GAP','2027-02-01','2027-02-15'],
  ['other','MPS-GAP','2027-03-01','2027-03-10']
 ]),
 config_scopes:table(['ScopeCode','SlotKey'],[['MPS-GAP','GAP']])
};
const assess=createFirestoreCriticalPeriods20({store:{readTable:async name=>tables[name]},
 clock:()=>new Date('2026-12-07'),readRealizedAudits:async()=>[]});
const visit={companyUid:'company',scopes:[{scopeCode:'MPS-GAP',window,expirySource:'INITIAL_PLANNING_YEAR_END'}]};
assert.deepEqual((await assess(visit))[0].windows,[{from:'2027-02-01',through:'2027-02-15'}]);
assert.equal((await assess(visit))[0].periodName,'Harvest period');
const withoutPeriod={...visit,companyUid:'company-without-period'};
assert.equal((await assess(withoutPeriod))[0].reason,'PLANNING_CRITICAL_PERIOD_MISSING');
await assert.rejects(assess({...withoutPeriod,dates:['2027-02-05']}),/PLANNING_CRITICAL_PERIOD_MISSING/);
await assert.rejects(assess({...visit,dates:['2027-03-02']}),/OUTSIDE_CRITICAL_PERIOD/);
assert.deepEqual((await assess({...visit,realizedAudits:[
 {companyUid:'company',status:'Completed',scopeSlots:['GAP'],completedAt:'2026-04-04'}
]}))[0].windows,[window]);
assert.deepEqual(await assess({...visit,scopes:[{scopeCode:'MPS-ABC',window}]}),[]);
const years={from:'2027-12-15',through:'2028-03-15'};
const annual=evaluateCriticalPeriod20({...policy,appliesTo:'ALL',window:years,
 periods:expandCriticalMonths20(years,'2,12')});
assert.deepEqual(annual.windows,[{from:'2027-12-15',through:'2027-12-31'},
 {from:'2028-02-01',through:'2028-02-29'}]);
assert.throws(()=>assertCriticalPeriodDates20(annual,['2028-01-10']),/OUTSIDE_CRITICAL_PERIOD/);
