import {previewModelCVisitComposition20} from './model-c-scope-visit-preview-20.mjs';
import {assertScopeGroupPartition20} from './scope-dependency-policy-20.mjs';

const key=value=>String(value??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
function column(headers,name){
 const index=headers.findIndex(value=>key(value)===key(name));
 if(index<0||headers.findIndex((value,i)=>i>index&&key(value)===key(name))!==-1)
  throw Error('GROUPED_PLANNING_SOURCE_SCHEMA_INVALID');
 return index;
}

export function prepareGroupedVisitSources20({source,auditId,visits,scopeDependencies}){
 const [obHead,...obRows]=source.obligations;
 const [linkHead,...linkRows]=source.links;
 const [planningHead,...planningRows]=source.planning;
 const oi=column(obHead,'Obligation_ID'),sc=column(obHead,'ScopeCode'),li=column(linkHead,'Obligation_ID');
 const ai=column(planningHead,'Audit ID');
 const sourceRows=planningRows.filter(row=>String(row[ai])===auditId);
 if(sourceRows.length!==1)throw Error('GROUPED_PLANNING_AUDIT_SOURCE_INVALID');
 const [scopeHead,...scopeRows]=source.scopes;
 const slotColumn=scopeHead.findIndex(header=>['SLOTKEY','SLOT'].includes(key(header)));
 if(slotColumn<0)throw Error('GROUPED_PLANNING_SCOPE_SLOT_MISSING');
 const catalogCode=column(scopeHead,'ScopeCode');
 const scopeSlots=new Map(scopeRows.filter(row=>row[slotColumn]).map(row=>[key(row[catalogCode]),String(row[slotColumn])]));
 const rows=new Map(obRows.map(row=>[String(row[oi]),row]));
 if(rows.size!==obRows.length||visits.some(visit=>!Array.isArray(visit.obligationIds)||visit.obligationIds.some(id=>!rows.has(id))))
  throw Error('GROUPED_PLANNING_OBLIGATIONS_INVALID');
 const code=id=>String(rows.get(id)[sc]);
 const windowPreview=previewModelCVisitComposition20({auditId,obligations:source.obligations,
  links:source.links,planningRows:source.planning,configScopes:source.scopes});
 const windows=new Map(windowPreview.obligations.map(obligation=>[obligation.obligationId,obligation]));

 assertScopeGroupPartition20({dependencies:scopeDependencies,scopeCodes:[...rows.keys()].map(code),
  visits:visits.map(visit=>visit.obligationIds.map(code))});
 return visits.map(visit=>{
  const selected=new Set(visit.obligationIds);
  const scopeCodes=visit.obligationIds.map(code);
  const revisions=source.modelCPlan.obligationRevisions;
  const idHours=source.formalHoursByObligation;
  const hours=visit.obligationIds.map(id=>idHours?.[id]);
  if(hours.some(value=>!Number.isFinite(value)||value<=0))
   throw Error('GROUPED_PLANNING_FORMAL_HOURS_INVALID');
  const slots=new Set(scopeCodes.map(scope=>scopeSlots.get(key(scope))));
  if(slots.has(undefined))throw Error('GROUPED_PLANNING_SCOPE_SLOT_MISSING');
  const planningRow=[...sourceRows[0]];
  for(const slot of scopeSlots.values()){
   if(slots.has(slot))continue;
   planningRow[column(planningHead,slot)]='';
   planningRow[column(planningHead,'Duration '+slot)]='';
  }
  planningRow[column(planningHead,'Total audit time in hours')]=hours.reduce((sum,value)=>sum+value,0);
  const from=column(obHead,'Planning_Window_From'),to=column(obHead,'Planning_Window_To');
  const starts=visit.obligationIds.map(id=>String(windows.get(id)?.windowFrom||'')).sort();
  const ends=visit.obligationIds.map(id=>String(windows.get(id)?.windowTo||'')).sort();
  const fallbackWindowObligationIds=visit.obligationIds.filter(id=>
   windows.get(id)?.windowSource==='SOURCE_AUDIT_PLANNING_NONRECURRING_FALLBACK');
  if([...starts,...ends].some(date=>!/^\d{4}-\d{2}-\d{2}$/.test(date))||starts.at(-1)>ends[0])
   throw Error('GROUPED_PLANNING_WINDOW_INVALID');
  planningRow[column(planningHead,'Planning window from')]=starts.at(-1);
  planningRow[column(planningHead,'Planning window to')]=ends[0];

  const planning=[planningHead,...planningRows.map(row=>row===sourceRows[0]?planningRow:row)];
  return {visit,scopeCodes,fallbackWindowObligationIds,source:{...source,planning,
   obligations:[obHead,...obRows.filter(row=>selected.has(String(row[oi]))).map(row=>{
    if(!fallbackWindowObligationIds.includes(String(row[oi])))return row;
    const copy=[...row],window=windows.get(String(row[oi]));
    copy[from]=window.windowFrom;copy[to]=window.windowTo;
    return copy;
   })],
   links:[linkHead,...linkRows.filter(row=>selected.has(String(row[li])))],
   modelCPlan:{...source.modelCPlan,formalHours:hours.reduce((sum,value)=>sum+value,0),
    obligationRevisions:Object.fromEntries(visit.obligationIds.map(id=>[id,revisions[id]]))}
  }};
 });
}
