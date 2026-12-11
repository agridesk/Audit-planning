/** Canonical Model C scope dependency evaluator.
 * Source: Config_Scope_Dependencies. Read-only policy; fail closed if missing,
 * truncated, malformed or contradictory. Never infer a dependency by name.
 */
const clean=v=>String(v??'').trim();
const canonical=v=>clean(v).toUpperCase().replace(/[\s_-]+/g,'');
const yes=v=>['YES','TRUE','1','X'].includes(canonical(v));
const no=v=>['NO','FALSE','0',''].includes(canonical(v));

// Evaluate one configured add-on rule using server-loaded Firestore evidence.
// The parent scope codes refer to acceptable alternatives in the scope catalog.
export function evaluateAddOnVisit20({rule,companyUid,locationUid,visitScopeCodes,
 scheduledDates,realizedAudits,childScopeSlots,historyComplete,certificates}={}){
 const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&
  new Date(value).toISOString().slice(0,10)===value;
 const parents=new Set(rule?.parentScopeCodes?.map(canonical)),child=canonical(rule?.childScopeCode);
 if(!child||!parents.size||parents.has('')||parents.has(child)||!clean(companyUid)||
    typeof rule.allowInitialSeparate!=='boolean'||!Array.isArray(visitScopeCodes)||!Array.isArray(scheduledDates)||
    !scheduledDates.length||!scheduledDates.every(date))throw Error('ADD_ON_VISIT_RULE_INPUT_INVALID');
 const visit=new Set(visitScopeCodes.map(canonical));
 if(!visit.has(child))return {allowed:true,decision:'NOT_APPLICABLE'};
 if([...parents].some(parent=>visit.has(parent)))return {allowed:true,decision:'PARENT_IN_VISIT'};
 if(!rule.allowInitialSeparate)return {allowed:false,decision:'PARENT_REQUIRED'};
 const firstDay=scheduledDates.reduce((earliest,day)=>day<earliest?day:earliest);
 if(!Array.isArray(realizedAudits)||!Array.isArray(childScopeSlots)||!childScopeSlots.length)
  return {allowed:false,decision:'HISTORY_UNVERIFIED'};
 const priorScope=realizedAudits.filter(record=>record.companyUid===companyUid&&
  ['COMPLETED','REALIZED'].includes(canonical(record.status))&&
  record.scopeSlots?.some(slot=>childScopeSlots.includes(slot)));
 if(priorScope.some(record=>date(record.completedAt)&&record.completedAt<=firstDay))
  return {allowed:false,decision:'FOLLOW_UP_REQUIRES_PARENT'};
 if(historyComplete!==true||priorScope.some(record=>!date(record.completedAt)))
  return {allowed:false,decision:'HISTORY_UNVERIFIED'};
 const certificate=Array.isArray(certificates)&&certificates.find(item=>item.companyUid===companyUid&&
  parents.has(canonical(item.scopeCode))&&canonical(item.status)==='VALID'&&
  (item.companyWide===true||Boolean(locationUid)&&item.locationUids?.includes(locationUid))&&
  date(item.validFrom)&&date(item.validThrough)&&scheduledDates.every(day=>day>=item.validFrom&&day<=item.validThrough));
 if(!certificate)return {allowed:false,decision:'PARENT_CERTIFICATE_UNVERIFIED'};
 return {allowed:true,decision:'INITIAL_ADD_ON_WITH_VALID_PARENT'};
}

export function parentCertificatesFromFollowup20(audits,companyUid){
 const latest=new Map();
 const day=value=>{
  const iso=String(value??'').slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso)&&Number.isFinite(Date.parse(iso))&&
   new Date(iso).toISOString().slice(0,10)===iso?iso:'';
 };
 for(const audit of audits){
  const snapshot=audit.snapshot,followup=snapshot?.certificateFollowup;
  if(audit.removed!==true||snapshot?.status!=='Completed'||followup?.companyUid!==companyUid)continue;
  const date=day(snapshot.auditEndDate)||day(followup.executedThrough)||day(followup.at);
  if(!date)continue;
  const closed=followup.closedScopes??{},valid=followup.validThrough??{};
  for(const scopeCode of new Set([...Object.keys(valid),...Object.keys(closed)])){
   const validThrough=day(valid[scopeCode]),status=Object.hasOwn(closed,scopeCode)?'REVOKED':'VALID';
   if(status==='VALID'&&(!validThrough||validThrough<date))continue;
   const key=canonical(scopeCode),prior=latest.get(key),record={companyUid,scopeCode,status,
    validFrom:date,validThrough,companyWide:true,locationUids:[]};
   if(!prior||date>prior.validFrom)latest.set(key,record);
   else if(date===prior.validFrom&&(status!==prior.status||validThrough!==prior.validThrough))
    latest.set(key,{...prior,status:'REVOKED'});
  }
 }
 return [...latest.values()].filter(item=>item.status==='VALID');
}

export function createFirestoreAddOnVisitValidator20({readTable,readRealizedAudits,readParentCertificates,clock=()=>new Date()}){
 const read=async(name,required)=>{
  const {headers,rows}=await readTable(name);
  if(required.some(column=>headers.filter(header=>header===column).length!==1))
   throw Error('ADD_ON_FIRESTORE_SCHEMA_INVALID');
  return rows.map(({cells})=>Object.fromEntries(headers.map((header,index)=>[header,cells[index]])));
 };
 const list=value=>{
  const items=JSON.parse(String(value??'[]'));
  if(!Array.isArray(items)||items.some(item=>typeof item!=='string'||!item.trim()))
   throw Error('ADD_ON_FIRESTORE_LIST_INVALID');
  return items;
 };
 return async ({companyUid,visitScopeCodes,blocks,preview=false,assessments,firstAddOnConfirmations={}})=>{
  const policies=await read('scope_add_on_policy',['Child_ScopeCode','Parent_ScopeCodes_JSON','Child_Scope_Slots_JSON',
   'Allow_Initial_Separate','Effective_From','Effective_Through','Active']);
  const used=new Set(visitScopeCodes.map(canonical));
  const dates=blocks.map(block=>block.date).sort();
  const relevant=policies.filter(row=>yes(row.Active)&&used.has(canonical(row.Child_ScopeCode))&&
   dates.at(-1)>=row.Effective_From&&(!row.Effective_Through||dates[0]<=row.Effective_Through));
  if(!relevant.length)return [];
  let separateEvidence;
  const seen=new Set();
  const exceptions=[];
  const historyAsOf=[dates[0],clock().toISOString().slice(0,10)].sort()[0];
  for(const row of relevant){
   const child=canonical(row.Child_ScopeCode);
   if(seen.has(child)||!preview&&dates.some(date=>date<row.Effective_From||row.Effective_Through&&date>row.Effective_Through))
    throw Error('ADD_ON_FIRESTORE_POLICY_AMBIGUOUS');
   seen.add(child);
   const rule={childScopeCode:row.Child_ScopeCode,parentScopeCodes:list(row.Parent_ScopeCodes_JSON),
    allowInitialSeparate:yes(row.Allow_Initial_Separate)};
   const childScopeSlots=list(row.Child_Scope_Slots_JSON);
   const decision=evaluateAddOnVisit20({rule,companyUid,visitScopeCodes,scheduledDates:dates}).decision;
   if(decision==='PARENT_IN_VISIT'||decision==='PARENT_REQUIRED'){
    if(preview)assessments?.push({scopeCode:row.Child_ScopeCode,decision});
    else if(decision==='PARENT_REQUIRED')throw Error('ADD_ON_PARENT_REQUIRED');
    continue;
   }
   separateEvidence??=Promise.all([
    read('realized_audit_history_coverage',['Company_UID','ScopeCode','Complete_Through','Verified']).catch(error=>{
     if(error.message==='REFERENCE_TABLE_NOT_MIGRATED')throw Error('ADD_ON_HISTORY_UNVERIFIED');
     throw error;
    }),
    readParentCertificates?readParentCertificates(companyUid):
     read('company_certificate_evidence',['Company_UID','ScopeCode','Status','Valid_From','Valid_Through','Company_Wide','Location_Codes_JSON']),
    readRealizedAudits()
   ]);
   const [coverage,certificates,realizedAudits]=await separateEvidence;
   const evidence=coverage.filter(item=>item.Company_UID===companyUid&&canonical(item.ScopeCode)===child&&
    yes(item.Verified)&&item.Complete_Through>=historyAsOf);
   const input={rule,companyUid,visitScopeCodes,childScopeSlots,realizedAudits,
    historyComplete:evidence.length===1||Object.hasOwn(firstAddOnConfirmations,row.Child_ScopeCode),
    certificates:readParentCertificates?certificates:certificates.filter(item=>item.Company_UID===companyUid).map(item=>({
     companyUid,scopeCode:item.ScopeCode,status:item.Status,validFrom:item.Valid_From,validThrough:item.Valid_Through,
     companyWide:yes(item.Company_Wide),locationUids:list(item.Location_Codes_JSON)
    }))};
   if(preview){
    const now=clock().toISOString().slice(0,10);
    const firstPossible=[dates[0],now,row.Effective_From].sort().at(-1);
    if(firstPossible>dates.at(-1)||row.Effective_Through&&firstPossible>row.Effective_Through)continue;
    const baseline=evaluateAddOnVisit20({...input,scheduledDates:[firstPossible],certificates:[]});
    const eligible=input.certificates.some(cert=>{
     const day=[dates[0],now,row.Effective_From,cert.validFrom].sort().at(-1);
     if(day>dates.at(-1)||row.Effective_Through&&day>row.Effective_Through)return false;
     return evaluateAddOnVisit20({...input,scheduledDates:[day],locationUid:cert.locationUids[0]
     }).decision==='INITIAL_ADD_ON_WITH_VALID_PARENT';
    });
    if(eligible)exceptions.push({childScopeCode:row.Child_ScopeCode,parentScopeCodes:input.rule.parentScopeCodes});
    assessments?.push({scopeCode:row.Child_ScopeCode,
     decision:eligible?'INITIAL_ADD_ON_WITH_VALID_PARENT':baseline.decision});
    continue;
   }
   // A visit may cover multiple locations. Each booked block must have certificate coverage.
   let initialSeparate=true;
   for(const block of blocks){
    const result=evaluateAddOnVisit20({...input,scheduledDates:dates,locationUid:block.locationUid});
    if(!result.allowed)throw Error('ADD_ON_'+result.decision);
    initialSeparate&&=result.decision==='INITIAL_ADD_ON_WITH_VALID_PARENT';
   }
   if(initialSeparate)exceptions.push({childScopeCode:row.Child_ScopeCode,parentScopeCodes:input.rule.parentScopeCodes});
  }
  return exceptions;
 };
}

// Relax only the grouping check for a child visit already verified by Firestore.
// The stored dependency and its shared-expiry flag remain intact.
export function withAddOnVisitExceptions20(dependencies,exceptions){
 if(!exceptions.length)return dependencies;
 const [headers,...rows]=dependencies;
 const names=headers.map(canonical);
 const child=names.indexOf('CHILDSCOPECODE'),parent=names.indexOf('PARENTSCOPECODE');
 const together=names.indexOf('MUSTAUDITTOGETHER'),relationship=names.indexOf('RELATIONSHIPTYPE');
 if([child,parent,together,relationship].some(index=>index<0))throw Error('SCOPE_DEPENDENCY_SCHEMA_INCOMPLETE');
 return [headers,...rows.map(row=>{
  if(canonical(row[relationship])!=='ADDON'||!exceptions.some(rule=>
   canonical(rule.childScopeCode)===canonical(row[child])&&
   rule.parentScopeCodes.some(code=>canonical(code)===canonical(row[parent]))))return row;
  const adjusted=[...row];
  adjusted[together]='NO';
  return adjusted;
 })];
}

export function requiredTogetherScopePairs20({dependencies,scopeCodes}={}){
 if(!Array.isArray(dependencies)||!Array.isArray(dependencies[0])||!dependencies[0].length)
  throw Error('SCOPE_DEPENDENCY_SOURCE_UNAVAILABLE');
 const h=dependencies[0].map(canonical);
 const names=['DEPENDENCY_ID','PARENT_SCOPECODE','CHILD_SCOPECODE','RELATIONSHIP_TYPE',
  'MUST_AUDIT_TOGETHER','SHARE_EXPIRY','ACTIVE'];
 const idx=names.map(n=>h.indexOf(canonical(n)));
 if(idx.some(n=>n<0)||new Set(idx).size!==idx.length)throw Error('SCOPE_DEPENDENCY_SCHEMA_INCOMPLETE');
 const codes=new Set((scopeCodes||[]).map(canonical).filter(Boolean));
 if(!codes.size||codes.size!==(scopeCodes||[]).length)throw Error('SCOPE_DEPENDENCY_SCOPE_SET_INVALID');
 const out=[],seen=new Set();
 for(const row of dependencies.slice(1)){
  if(!Array.isArray(row)||row.every(v=>!clean(v)))continue;
  const [id,parent,child,relation,must,shared,active]=idx.map(i=>clean(row[i]));
  if(!id||!parent||!child||!relation||(!yes(active)&&!no(active))||
     (!yes(must)&&!no(must))||(!yes(shared)&&!no(shared)))
   throw Error('SCOPE_DEPENDENCY_ROW_INVALID');
  if(!yes(active))continue;
  const p=canonical(parent),c=canonical(child);
  if(p===c||!p||!c||seen.has(id))throw Error('SCOPE_DEPENDENCY_ACTIVE_RULE_INVALID');
  seen.add(id);
  if(!yes(must)||!codes.has(p)||!codes.has(c))continue;
  out.push({dependencyId:id,parentScopeCode:parent,childScopeCode:child,
   relationshipType:relation,shareExpiry:yes(shared),mustAuditTogether:true});
 }
 return out;
}
export function assertScopeSplitAllowed20(options){
 const rules=requiredTogetherScopePairs20(options);
 if(rules.length)throw Error('COMPOSITION_SPLIT_MUST_AUDIT_TOGETHER:'+rules.map(r=>r.parentScopeCode+'+'+r.childScopeCode).join(','));
 return true;
}

export function requiredTogetherScopeGroups20({dependencies,scopeCodes}={}){
 const pairs=requiredTogetherScopePairs20({dependencies,scopeCodes});
 const groups=scopeCodes.map(scopeCode=>[scopeCode]);
 for(const {parentScopeCode,childScopeCode} of pairs){
  const containing=code=>groups.find(group=>group.some(scope=>canonical(scope)===canonical(code)));
  const parent=containing(parentScopeCode),child=containing(childScopeCode);
  if(parent===child)continue;
  parent.push(...child);
  groups.splice(groups.indexOf(child),1);
 }
 const order=new Map(scopeCodes.map((code,index)=>[code,index]));
 for(const group of groups)group.sort((a,b)=>order.get(a)-order.get(b));
 return groups.sort((a,b)=>order.get(a[0])-order.get(b[0]));
}

export function assertScopeGroupPartition20({dependencies,scopeCodes,visits}={}){
 const groups=requiredTogetherScopeGroups20({dependencies,scopeCodes});
 if(!Array.isArray(visits)||!visits.length||visits.some(visit=>!Array.isArray(visit)||!visit.length))
  throw Error('COMPOSITION_GROUP_VISITS_INVALID');
 const positions=new Map();
 for(const [index,visit] of visits.entries()){
  for(const scope of visit){
   const code=canonical(scope);
   if(!code||positions.has(code))throw Error('COMPOSITION_GROUP_SCOPE_DUPLICATE_OR_EMPTY');
   positions.set(code,index);
  }
 }
 if(positions.size!==scopeCodes.length||scopeCodes.some(code=>!positions.has(canonical(code))))
  throw Error('COMPOSITION_GROUP_SCOPE_COVERAGE_INVALID');
 for(const group of groups){
  if(new Set(group.map(code=>positions.get(canonical(code)))).size!==1)
   throw Error('COMPOSITION_SPLIT_MUST_AUDIT_TOGETHER:'+group.join('+'));
 }
 return groups;
}
