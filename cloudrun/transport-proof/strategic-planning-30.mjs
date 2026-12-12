import {previewAuditBusinessIdentityCoverage30} from './audit-business-identity-30.mjs';
import {buildAuditDemandReadModel30,resolveAuditDemandPeriod30} from './audit-demand-read-model-30.mjs';
import {buildAuditorCapacityReadModel30} from './auditor-capacity-commitment-30.mjs';
import {listAllPlanningAudits20} from './planning-firestore-grid-projection-20.js';
import {nextRecurringAuditCycle20,resolveRecurringAuditTerms20} from './planning-model-c-native-complete-20.js';

const key=(companyUid,scopeCode)=>JSON.stringify([companyUid,scopeCode]);
const flag=value=>String(value??'').trim().toUpperCase();
const yes=value=>['YES','TRUE','X','1','ACTIVE'].includes(flag(value));
const index=(rows,by)=>{
 const groups=new Map();
 for(const row of rows){
  const k=by(row);
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push(row);
 }
 return groups;
};
const tableRows=({headers,rows})=>rows.map(({cells})=>Object.fromEntries(headers.map((field,i)=>[field,cells[i]??''])));
const relationKey=row=>key(row.Company_UID,row.ScopeCode);
const obligationKey=row=>key(row.companyUid,row.scopeCode);
const countsAsDemand=row=>!['CLOSED','CANCELLED','REJECTED'].includes(row.obligationState);

function occurrence(row,relations){
 const candidates=relations.get(obligationKey(row))??[];
 const relationId=candidates.length===1?String(candidates[0].Company_Scope_ID??'').trim():'';
 const companyScopeId=row.companyScopeId||relationId;
 if(row.companyScopeId&&relationId&&row.companyScopeId!==relationId)return {...row,companyScopeId:''};
 if(row.occurrenceKind)return {...row,companyScopeId};
 if(row.triggerSource==='CERTIFICATE_LIFECYCLE')
  return {...row,companyScopeId,occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:row.cycleKey};
 return {...row,companyScopeId};
}

function forecast({obligations,relations,catalog,versions,overrides,period}){
 const byScope=index(obligations,obligationKey);
 const definitions=index(catalog,row=>row.ScopeCode);
 const relationIndex=index(relations,relationKey);
 const scopes=new Set([...relationIndex.keys(),...byScope.keys()]);
 const scenarios=[],issues=[];
 for(const scope of scopes){
  const rows=byScope.get(scope)??[];
  const [companyUid,scopeCode]=JSON.parse(scope);
  const defs=definitions.get(scopeCode)??[];
  const links=relationIndex.get(scope)??[];
  const issue=code=>issues.push({code,companyUid,scopeCode});
  if(defs.length!==1){issue('FORECAST_SCOPE_POLICY_UNKNOWN');continue;}
  const [def]=defs;
  if(yes(def.Archived)||flag(def.Active)&&!yes(def.Active)||!yes(def.Recurring))continue;
  if(links.length!==1){issue('FORECAST_COMPANY_SCOPE_UNKNOWN');continue;}
  if(!yes(links[0].Active??links[0].Status))continue;
  if(!links[0].Company_Scope_ID||yes(links[0].Hold)||yes(links[0].Planning_Hold)){
   issue('FORECAST_RELATION_REVIEW');continue;
  }
  const dated=rows.filter(row=>row.baseExpiry&&row.expirySource!=='INITIAL_PLANNING_YEAR_END'&&
   row.expirySource!=='CERTIFICATE_PENDING').sort((a,b)=>String(b.baseExpiry).localeCompare(String(a.baseExpiry)));
  const source=dated[0];
  if(!source){issue('FORECAST_CERTIFICATE_BASE_UNKNOWN');continue;}
  if(!countsAsDemand(source)||source.pendingProjectionId||
     !['OPEN','LINKED_TO_VISIT','COMPLETED'].includes(source.obligationState)||
     dated[1]?.baseExpiry===source.baseExpiry){
   issue('FORECAST_CERTIFICATE_BASE_REVIEW');continue;
  }
  try{
   const next=nextRecurringAuditCycle20(source.baseExpiry);
   const terms=resolveRecurringAuditTerms20({companyUid,scopeCode,next,def,relations:links,versions,overrides});
   if(terms.windowFrom>period.through)continue;
   scenarios.push({...terms,companyUid,occurrenceKind:'CERTIFICATE_CYCLE',occurrenceKey:next,
    kind:'POTENTIAL',eligible:true,policyEvidence:'CERTIFICATE_BASE_AND_SCOPE_TERMS',
    sourceObligationId:source.obligationId});
  }catch{issue('FORECAST_RECURRENCE_TERMS_UNVERIFIED');}
 }
 return {scenarios,issues};
}

async function listObligations(store){
 const rows=[],tokens=new Set();
 let pageToken='';
 for(let page=0;page<20;page++){
  const result=await store.listStrategicObligations30({pageSize:200,pageToken});
  rows.push(...result.obligations);
  pageToken=result.nextPageToken;
  if(!pageToken)return rows;
  if(tokens.has(pageToken))break;
  tokens.add(pageToken);
 }
 throw Error('STRATEGIC_OBLIGATION_SCAN_INCOMPLETE');
}

function clientDemand(visitRows,obligationRows,visits){
 const clientByAudit=new Map();
 for(const {auditId,snapshot} of visits){
  const imported=snapshot?.importOrder?.clientCode;
  const attributed=snapshot?.clientAttribution?.clientCode;
  if(imported&&attributed&&imported!==attributed)continue;
  if(imported||attributed)clientByAudit.set(auditId,imported||attributed);
 }
 const clients=new Map();
 const reportFor=auditId=>{
  const clientCode=clientByAudit.get(auditId)??null;
  if(!clients.has(clientCode))clients.set(clientCode,{clientCode,visits:0,obligations:0,
   knownFormalVisitHours:0,unknownFormalVisits:0,eligibleCapacityHours:null,shortfallHours:null});
  return clients.get(clientCode);
 };
 for(const row of visitRows)if(row.kind==='CONFIRMED'&&row.bucket!=='OUTSIDE_PERIOD'){
  const report=reportFor(row.id);
  report.visits++;
  if(row.formalHours===null)report.unknownFormalVisits++;
  else report.knownFormalVisitHours+=row.formalHours;
 }
 for(const row of obligationRows)if(row.kind==='CONFIRMED'&&row.bucket!=='OUTSIDE_PERIOD')
  reportFor(row.visitId).obligations++;
 return [...clients.values()];
}

export async function readStrategicPlanning30({store,readReference,roster,period}){
 const range=resolveAuditDemandPeriod30(period);
 if((Date.parse(range.through)-Date.parse(range.from))/86400000>366)
  throw Error('STRATEGIC_PERIOD_TOO_LONG');
 const [visits,rawObligations,claims,catalog,relations,versions,overrides]=await Promise.all([
  listAllPlanningAudits20(store),listObligations(store),store.readCalendarClaims({fromDate:range.from,toDate:range.through}),
  ...['config_scopes','company_scopes','scope_versions','company_scope_hours'].map(async name=>tableRows(await readReference(name)))
 ]);
 const relationIndex=index(relations,relationKey);
 const obligations=rawObligations.map(row=>occurrence(row,relationIndex));
 const coverage=previewAuditBusinessIdentityCoverage30(obligations);
 const {scenarios,issues:forecastIssues}=forecast({obligations,relations,catalog,versions,overrides,period:range});
 const demand=buildAuditDemandReadModel30({period,obligations,visits,scenarios});
 const knownAuditIds=new Set(obligations.filter(countsAsDemand).map(row=>row.auditId));
 const sourceIssues=visits.filter(row=>!row.removed&&!knownAuditIds.has(row.auditId))
  .map(row=>({code:'ACTIVE_VISIT_OBLIGATION_MISSING',id:row.auditId}));
 const issues=[...demand.issues,...sourceIssues,...forecastIssues];
 const assigned=index(claims,row=>row.auditorId);
 const capacity=buildAuditorCapacityReadModel30({fromDate:range.from,toDate:range.through,
  auditors:roster.filter(row=>row.active===true&&row.role==='auditor').map(row=>({
   auditorId:row.auditorId,commitments:[],assignedMinutes:(assigned.get(row.auditorId)?.length??0)*15
  }))});
 return {period:range,demand:{...demand,issues,totalsComplete:issues.length===0,requiresReview:issues.length>0},
  identity:{...coverage,guardReady:false},
  capacity:{...capacity,sourceCoverage:'BOOKED_TIME_ONLY'},
  clientReport:{coverage:'ATTRIBUTED_CONFIRMED_DEMAND_ONLY',clients:clientDemand(demand.visits,demand.obligations,visits)},
  risk:{overdue:demand.obligations.filter(row=>row.bucket==='OVERDUE'),issues}};
}
