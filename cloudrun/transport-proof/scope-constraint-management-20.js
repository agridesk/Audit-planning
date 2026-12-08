import {randomUUID} from 'node:crypto';
import {planReferenceTable20} from './reference-tables-firestore-20.js';

const schemas={
 policy:['scope_add_on_policy','Rule_ID','Child_ScopeCode','Parent_ScopeCodes_JSON','Child_Scope_Slots_JSON',
  'Allow_Initial_Separate','Effective_From','Effective_Through','Active','Source_Reference'],
 certificate:['company_certificate_evidence','Evidence_ID','Company_UID','ScopeCode','Status','Valid_From',
  'Valid_Through','Company_Wide','Location_Codes_JSON','Source_Reference'],
 history:['realized_audit_history_coverage','Coverage_ID','Company_UID','ScopeCode','Complete_Through','Verified',
  'Source_Reference'],
 criticalPolicy:['scope_critical_period_policy','Rule_ID','ScopeCode','Audit_Stage','Active','Period_Name'],
 criticalPeriod:['company_critical_periods','Period_ID','Company_UID','ScopeCode','Period_From','Period_Through'],
 criticalMonths:['company_critical_months','Period_ID','Company_UID','ScopeCode','Months']
};
const scopeTarget=kind=>kind==='policy'||kind==='criticalPolicy';
const compatibleHeaders=(actual,expected)=>JSON.stringify(actual)===JSON.stringify(expected)||
 expected.at(-1)==='Period_Name'&&JSON.stringify(actual)===JSON.stringify(expected.slice(0,-1));
const clean=value=>String(value??'').trim();
const fail=code=>Object.assign(Error(code),{status:400});
const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&
 new Date(value).toISOString().slice(0,10)===value;
const ordered=(from,to,optionalEnd=false)=>date(from)&&(optionalEnd&&!to||date(to)&&from<=to);
const codes=value=>[...new Set(clean(value).split(',').map(clean).filter(Boolean))];
const records=table=>table.rows.map(row=>Object.fromEntries(table.headers.map((header,index)=>[header,row.cells[index]??''])));

export async function initializeScopeConstraintTables20(store){
 return Promise.all(Object.values(schemas).map(async ([table,...headers])=>{
  if(!await store.readMeta(table)){
   const plan=planReferenceTable20(table,[headers]);
   try{await store.backfillTable(plan,{expectedManifest:plan.manifest,source:'FIRESTORE_MANAGER_CONFIGURATION'});}
   catch(error){if(!await store.readMeta(table))throw error;}
  }
  const snapshot=await store.readTable(table);
  if(!snapshot||snapshot.meta.stale||!compatibleHeaders(snapshot.headers,headers))
   throw fail('SCOPE_CONSTRAINT_SCHEMA_INVALID');
  return {table,revision:snapshot.meta.revision,rows:snapshot.rows.length};
 }));
}

export function createScopeConstraintManagement20(store){
 async function read(kind,entity){
  if(!Object.hasOwn(schemas,kind)||!clean(entity))throw fail('SCOPE_CONSTRAINT_TARGET_REQUIRED');
  const [table,...headers]=schemas[kind];
  const [snapshot,catalog,companies]=await Promise.all([store.readTable(table),store.readTable('config_scopes'),
   scopeTarget(kind)?null:store.readTable('companies')]);
  if(!catalog||catalog.meta.stale||snapshot?.meta.stale||companies?.meta.stale)
   throw fail('SCOPE_CONSTRAINT_REFERENCE_UNAVAILABLE');
  const scopes=records(catalog).filter(row=>['YES','TRUE','1','X'].includes(clean(row.Active).toUpperCase())&&
   !['YES','TRUE','1','X'].includes(clean(row.Archived).toUpperCase()));
  const company=companies&&records(companies).find(row=>row.Company_UID===entity);
  if(scopeTarget(kind)?!scopes.some(scope=>scope.ScopeCode===entity):!company)
   throw fail('SCOPE_CONSTRAINT_TARGET_UNKNOWN');
  const targetField=kind==='policy'?'Child_ScopeCode':kind==='criticalPolicy'?'ScopeCode':'Company_UID';
  const rows=snapshot?records(snapshot).filter(row=>row[targetField]===entity):[];
  return {table,headers,snapshot,catalog,companies,scopes,company,rows};
 }
 async function list(kind,entity){
  const {scopes,rows,snapshot}=await read(kind,entity);
  const policy=['criticalMonths','criticalPeriod'].includes(kind)?await store.readTable('scope_critical_period_policy'):null;
  if(policy&&(policy.meta.stale||!compatibleHeaders(policy.headers,schemas.criticalPolicy.slice(1))))
   throw fail('SCOPE_CONSTRAINT_REFERENCE_UNAVAILABLE');
  const labels=new Map(policy?records(policy).filter(row=>row.Active==='YES')
   .map(row=>[row.ScopeCode,clean(row.Period_Name)]):[]);
  return {scopes:scopes.map(({ScopeCode,DisplayName})=>({code:ScopeCode,name:DisplayName,
   ...(labels.has(ScopeCode)?{periodName:labels.get(ScopeCode)}:{})})),rows,
   revision:snapshot?.meta.revision??null};
 }
 async function save(kind,entity,input,actor){
  const state=await read(kind,entity);
  const {table,headers,catalog,companies,scopes,company,rows}=state;
  let snapshot=state.snapshot;
  if((snapshot?.meta.revision??null)!==input.revision)throw fail('SCOPE_CONSTRAINT_STALE_REVISION');
  const previous=input.id?rows.find(row=>row[headers[0]]===input.id):null;
  if(input.id&&!previous)throw fail('SCOPE_CONSTRAINT_RECORD_UNKNOWN');
  const reference=kind==='certificate'?'CONFIRMED_BY_MANAGER':clean(input.reference);
  if(['policy','certificate','history'].includes(kind)&&(!reference||reference.length>500))
   throw fail('SCOPE_CONSTRAINT_SOURCE_REQUIRED');
  const key=previous?.[headers[0]]??randomUUID();
  const scope=scopeTarget(kind)?entity:clean(input.scope);
  const definition=scopes.find(row=>row.ScopeCode===scope);
  if(!definition)throw fail('SCOPE_CONSTRAINT_SCOPE_UNKNOWN');
  let values;
  if(kind==='policy'){
   const parents=codes(input.parents),from=clean(input.from),through=clean(input.through);
   if(!parents.length||parents.includes(scope)||parents.some(code=>!scopes.some(row=>row.ScopeCode===code))||
      !ordered(from,through,true)||!clean(definition.SlotKey))throw fail('ADD_ON_POLICY_INVALID');
   const others=rows.filter(row=>row.Rule_ID!==key&&row.Active==='YES');
   if(input.active&&others.some(row=>from<=(row.Effective_Through||'9999-12-31')&&row.Effective_From<=(through||'9999-12-31')))
    throw fail('ADD_ON_POLICY_DATES_OVERLAP');
   values=[key,scope,JSON.stringify(parents),JSON.stringify([definition.SlotKey]),input.allowSeparate===true?'YES':'NO',
    from,through,input.active===true?'YES':'NO',reference];
  }else if(kind==='criticalPolicy'){
   const stage=clean(input.stage),periodName=clean(input.periodName);
   if(!['INITIAL','FOLLOW_UP','ALL'].includes(stage)||typeof input.active!=='boolean'||
      periodName.length>80||/[\r\n]/.test(periodName)||
      rows.some(row=>row.Rule_ID!==key&&row.Active==='YES'&&input.active))
    throw fail('CRITICAL_PERIOD_POLICY_INVALID');
   values=[key,scope,stage,input.active?'YES':'NO',periodName];
  }else if(kind==='criticalMonths'){
   const months=Array.isArray(input.months)?[...new Set(input.months)].sort((a,b)=>a-b):[];
   if(months.some(month=>!Number.isInteger(month)||month<1||month>12)||
      rows.some(row=>row.Period_ID!==key&&row.ScopeCode===scope))throw fail('CRITICAL_MONTHS_INVALID');
   values=[key,entity,scope,months.join(',')];
  }else if(kind==='criticalPeriod'){
   const from=clean(input.from),through=clean(input.through);
   if(!ordered(from,through))throw fail('CRITICAL_PERIOD_DATES_INVALID');
   values=[key,entity,scope,from,through];
  }else if(kind==='certificate'){
   const from=clean(input.from)||previous?.Valid_From||new Date().toISOString().slice(0,10);
   const through=clean(input.through),locations=codes(input.locations);
   const companyWide=input.companyWide===true;
   const raw=JSON.parse(clean(company.Locations_JSON)||'[]');
   const sites=Array.isArray(raw)?raw:raw.locations??raw.Locations??[];
   const known=new Set(sites.filter(site=>site.active!==false).map(site=>clean(site.code??site.Code??site.locationCode)));
   if(!known.size)known.add('HQ');
   if(!ordered(from,through)||!companyWide&&(!locations.length||locations.some(code=>!known.has(code)))||
      !['VALID','REVOKED'].includes(input.status))throw fail('CERTIFICATE_EVIDENCE_INVALID');
   values=[key,entity,scope,input.status,from,through,companyWide?'YES':'NO',JSON.stringify(locations),reference];
  }else{
   const through=clean(input.through);
   if(!date(through)||through>new Date().toISOString().slice(0,10)||
      rows.some(row=>row.ScopeCode===scope&&row.Coverage_ID!==key))throw fail('HISTORY_COVERAGE_INVALID');
   values=[key,entity,scope,through,input.verified===true?'YES':'NO',reference];
  }
  if(!snapshot){
   const plan=planReferenceTable20(table,[headers]);
   try{await store.backfillTable(plan,{expectedManifest:plan.manifest,source:'FIRESTORE_MANAGER_CONFIGURATION'});}
   catch(error){if(!await store.readMeta(table))throw error;}
   snapshot=await store.readTable(table);
   if(snapshot.meta.revision!==1||snapshot.rows.length)throw fail('SCOPE_CONSTRAINT_STALE_REVISION');
  }
  if(!compatibleHeaders(snapshot.headers,headers))throw fail('SCOPE_CONSTRAINT_SCHEMA_INVALID');
  const existing=snapshot.rows.find(row=>row.key===key);
  await store.commitChanges([{table,meta:snapshot.meta,headers,writer:'CLOUD_RUN_SCOPE_CONSTRAINTS',
   rowCount:snapshot.rows.length+(existing?0:1),puts:[{create:!existing,row:{key,cells:values,
    rowIndex:existing?.rowIndex??Math.max(0,...snapshot.rows.map(row=>row.rowIndex))+1}}]}],
   {readPreconditions:[{table:'config_scopes',meta:catalog.meta},...(companies?[{table:'companies',meta:companies.meta}]:[])],
    auditEvent:{id:randomUUID(),actorUid:actor.auditorId,entityUid:entity,action:'SCOPE_CONSTRAINT_'+kind.toUpperCase(),
     changedRows:[key],previous:previous??null,next:Object.fromEntries(headers.map((field,index)=>[field,values[index]])),
     at:new Date().toISOString()}});
  return list(kind,entity);
 }
 return {list,save};
}
