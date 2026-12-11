function isDate(value) {
 const parsed = new Date(value + 'T00:00:00Z');
 return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function assertWindow(window) {
 if (!isDate(window?.from) || !isDate(window?.through) || window.from > window.through)
  throw new Error('PLANNING_CRITICAL_PERIOD_WINDOW_INVALID');
}

export function intersectCriticalPeriodWindows20(base, periods) {
 assertWindow(base);
 return periods.flatMap(period => {
  assertWindow(period);
  const from = period.from > base.from ? period.from : base.from;
  const through = period.through < base.through ? period.through : base.through;
  return from <= through ? [{from, through}] : [];
 }).sort((a, b) => a.from.localeCompare(b.from));
}

export function evaluateCriticalPeriod20({scopeCode, window, auditStage, appliesTo, periods}) {
 assertWindow(window);
 if (appliesTo == null) return {scopeCode, windows: [window]};
 if (!['INITIAL', 'FOLLOW_UP', 'ALL'].includes(appliesTo))
  throw new Error('PLANNING_CRITICAL_PERIOD_POLICY_INVALID');
 if (appliesTo !== 'ALL') {
  if (!['INITIAL', 'FOLLOW_UP'].includes(auditStage))
   return {scopeCode, windows: [], reason: 'PLANNING_CRITICAL_PERIOD_STAGE_UNVERIFIED'};
  if (auditStage !== appliesTo) return {scopeCode, windows: [window]};
 }
 if (!Array.isArray(periods) || !periods.length)
  return {scopeCode, windows: [], reason: 'PLANNING_CRITICAL_PERIOD_MISSING'};
 const windows = intersectCriticalPeriodWindows20(window, periods);
 return windows.length ? {scopeCode, windows} :
  {scopeCode, windows, reason: 'PLANNING_CRITICAL_PERIOD_NO_OVERLAP'};
}

export function assertCriticalPeriodDates20(result, dates) {
 if (result.reason) throw new Error(result.reason + ' · ' + result.scopeCode);
 if (dates.some(date => !isDate(date) || !result.windows.some(window => date >= window.from && date <= window.through)))
  throw new Error('PLANNING_OUTSIDE_CRITICAL_PERIOD · ' + result.scopeCode);
}

export function createFirestoreCriticalPeriods20({store, readRealizedAudits, clock=()=>new Date()}){
 const read=async(name,required)=>{
  const table=await store.readTable(name);
  if(!table)return [];
  if(table.meta.stale||required.some(key=>table.headers.filter(header=>header===key).length!==1))
   throw Error('PLANNING_CRITICAL_PERIOD_REFERENCE_INVALID');
  return table.rows.map(({cells})=>Object.fromEntries(table.headers.map((header,index)=>[header,cells[index]])));
 };
 return async ({companyUid, scopes, dates, realizedAudits})=>{
  const policies=(await read('scope_critical_period_policy',['ScopeCode','Audit_Stage','Active']))
   .filter(policy=>policy.Active==='YES'&&scopes.some(scope=>scope.scopeCode===policy.ScopeCode));
  if(!policies.length)return [];
  const needsHistory=policies.some(policy=>policy.Audit_Stage!=='ALL');
  const [periods,annual,history,coverage,catalog]=await Promise.all([
   read('company_critical_periods',['Company_UID','ScopeCode','Period_From','Period_Through']),
   read('company_critical_months',['Company_UID','ScopeCode','Months']),
   needsHistory?(realizedAudits??readRealizedAudits()):[],
   needsHistory?read('realized_audit_history_coverage',['Company_UID','ScopeCode','Verified','Complete_Through']):[],
   needsHistory?read('config_scopes',['ScopeCode','SlotKey']):[]
  ]);
  const today=clock().toISOString().slice(0,10);
  return scopes.flatMap(scope=>{
   const matching=policies.filter(policy=>policy.ScopeCode===scope.scopeCode);
   if(!matching.length)return [];
   if(matching.length!==1)throw Error('PLANNING_CRITICAL_PERIOD_POLICY_INVALID');
   const appliesTo=matching[0].Audit_Stage;
   const slot=catalog.find(row=>row.ScopeCode===scope.scopeCode)?.SlotKey;
   const prior=history.filter(row=>row.companyUid===companyUid&&row.scopeSlots?.includes(slot)&&
    String(row.status??'').toUpperCase()==='COMPLETED');
   const complete=coverage.some(row=>row.Company_UID===companyUid&&row.ScopeCode===scope.scopeCode&&
    row.Verified==='YES'&&row.Complete_Through>=today);
   const auditStage=prior.some(row=>isDate(row.completedAt)&&row.completedAt<=today)?'FOLLOW_UP':
    slot&&(complete||scope.expirySource==='INITIAL_PLANNING_YEAR_END')&&
     prior.every(row=>isDate(row.completedAt))?'INITIAL':undefined;
   const matches=row=>row.Company_UID===companyUid&&row.ScopeCode===scope.scopeCode;
   const exact=periods.filter(matches).map(row=>({from:row.Period_From,through:row.Period_Through}));
   const recurring=annual.filter(matches);
   if(recurring.length>1)throw Error('PLANNING_CRITICAL_PERIOD_REFERENCE_INVALID');
   const result=evaluateCriticalPeriod20({scopeCode:scope.scopeCode,window:scope.window,auditStage,appliesTo,
    periods:[...exact,...expandCriticalMonths20(scope.window,recurring[0]?.Months)]});
   if(dates)assertCriticalPeriodDates20(result,dates);
   return [{...result,...(scope.auditId?{auditId:scope.auditId}:{}),
    periodName:String(matching[0].Period_Name??'').trim(),appliesTo,auditStage,
    required:appliesTo==='ALL'||!auditStage||auditStage===appliesTo,
    annualMonths:recurring[0]?.Months||'',exactPeriods:exact}];
  });
 };
}

export function expandCriticalMonths20(window, selection){
 if(!selection)return [];
 assertWindow(window);
 const months=String(selection).split(',').map(Number);
 if(months.some(month=>!Number.isInteger(month)||month<1||month>12))
  throw Error('PLANNING_CRITICAL_PERIOD_REFERENCE_INVALID');
 const periods=[];
 for(let year=Number(window.from.slice(0,4));year<=Number(window.through.slice(0,4));year++){
  for(const month of months){
   const prefix=String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0');
   const end=new Date(0);
   end.setUTCFullYear(year,month,0);
   periods.push({from:prefix+'-01',through:prefix+'-'+end.getUTCDate()});
  }
 }
 return periods;
}
