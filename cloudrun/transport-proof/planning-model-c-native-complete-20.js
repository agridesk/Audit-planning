import {auditDay20,lastBookedDay20,operationalDay20} from './audit-day-policy-20.mjs';
import {createHash} from 'node:crypto';
import {directLifecycleRowRevision20} from './auditor-accept-direct-sheets-20.mjs';
import {resolveCompanyScopeHours20} from './company-scope-hours-resolver-20.js';
import {requiredTogetherScopePairs20} from './scope-dependency-policy-20.mjs';
const clean=x=>String(x??'').trim();
const fail=code=>Error('MODEL_C_NATIVE_COMPLETE_'+code);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const tab=table=>table.rows.map(item=>Object.fromEntries(table.headers.map((key,i)=>[key,item.cells[i]??''])));
const yes=x=>['YES','TRUE','X','1'].includes(clean(x).toUpperCase());
const iso=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value+'T00:00:00Z').toJSON()?.slice(0,10)===value;
function addMonths(date,n){
 if(!iso(date)||!Number.isInteger(n))throw fail('CYCLE_WINDOW_INVALID');
 const [y,m,d]=date.split('-').map(Number),end=new Date(Date.UTC(y,m+n,0)).getUTCDate();
 return new Date(Date.UTC(y,m-1+n,Math.min(d,end))).toISOString().slice(0,10);
}
function effectiveDay(value,targetDay){
 const raw=clean(value);
 if(!raw||iso(raw))return raw;
 if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(raw)&&iso(raw.slice(0,10))&&
    (raw.slice(0,10)!==targetDay||/^00:00:00(?:\.0+)?Z$/.test(raw.slice(11))))return raw.slice(0,10);
 throw fail('HOURS_VERSION_DAY_AMBIGUOUS');
}
export function resolveRecurringAuditTerms20({companyUid,scopeCode,next,def,relations,versions,overrides}){
  const applicableVersions=versions.map(row=>({...row,Effective_From:effectiveDay(row.Effective_From,next),Effective_To:effectiveDay(row.Effective_To,next)}));
  const applicableOverrides=overrides.filter(row=>clean(row.Company_UID)===companyUid&&clean(row.ScopeCode)===scopeCode)
   .map(row=>({...row,EffectiveFrom:effectiveDay(row.EffectiveFrom,next),EffectiveTo:effectiveDay(row.EffectiveTo,next)}));
  const terms=resolveCompanyScopeHours20({companyId:companyUid,scopeCode:scopeCode,effectiveDate:next,
   companyScopes:relations,scopeVersions:applicableVersions,overrides:applicableOverrides});
  const from=addMonths(next,Number(def['Planning from']??def.Planning_from??0));
  const to=addMonths(next,Number(def['Planning to']??def.Planning_to??0));
  if(from>to)throw fail('SUCCESSOR_WINDOW_INVALID');
  const companyScopeId=clean(relations.find(row=>clean(row.Company_UID)===companyUid&&clean(row.ScopeCode)===scopeCode)?.Company_Scope_ID);
 return {...(companyScopeId?{companyScopeId}:{}),scopeCode:scopeCode,slot:clean(def.SlotKey),displayName:clean(def.DisplayName)||scopeCode,
   cycleKey:next,baseExpiry:next,effectiveExpiry:next,windowFrom:from,windowTo:to,formalHours:terms.formalHours,
   formalHoursSource:terms.source,scopeVersionId:terms.scopeVersionId,
   companyHoursOverrideId:terms.overrideId,companyHoursOverrideRevision:terms.overrideRevision};
}
export function nextRecurringAuditCycle20(baseExpiry){return addMonths(baseExpiry,12);}
const column=(headers,key)=>{
 const i=headers.indexOf(key);
 if(i<0||headers.lastIndexOf(key)!==i)throw fail('AUDIT_SCHEMA_INVALID');
 return i;
};
function groupSuccessors(items){
 const groups=[];
 for(const item of [...items].sort((a,b)=>a.windowFrom.localeCompare(b.windowFrom)||a.scopeCode.localeCompare(b.scopeCode))){
  const target=groups.find(group=>group.from<=item.windowTo&&item.windowFrom<=group.to);
  if(!target){groups.push({from:item.windowFrom,to:item.windowTo,items:[item]});continue;}
  target.from=[target.from,item.windowFrom].sort().at(-1);
  target.to=[target.to,item.windowTo].sort()[0];
  target.items.push(item);
 }
 return groups;
}
export async function planNativeModelCComplete20({
 previous,context,catalog,companyScopes,hourOverrides,scopeVersions,companyObligations,dependencies,
 qualifySuccessor,actor,operationId,hoursDedicated,now,certificateValidity,actualExecutionDate,closedCertificateScopes=[]
}){
 const snapshot=previous?.snapshot,headers=snapshot?.headers,auditId=previous?.auditId;
 if(!auditId||!snapshot||!Array.isArray(headers)||!Array.isArray(snapshot.row)||previous.removed||
    previous.pendingOperationId||snapshot.status!=='Accepted'||!previous.auditorId||
    !Number.isSafeInteger(previous.revision)||!Number.isInteger(hoursDedicated*4)||hoursDedicated<=0||
    !['manager','auditor'].includes(actor?.role)||actor.role==='auditor'&&actor.auditorId!==previous.auditorId)
  throw fail('AUDIT_NOT_ACTIONABLE');
 const dateColumn=headers.findIndex(name=>['date planned','date - planned','date_planned'].includes(clean(name).toLowerCase()));
 const lastBookedDay=lastBookedDay20(previous.blocks??[],snapshot.row[dateColumn]);
 const executionDay=auditDay20(actualExecutionDate)||lastBookedDay;
 if(actualExecutionDate&&!auditDay20(actualExecutionDate))throw fail('EXECUTION_DATE_INVALID');
 const today=operationalDay20(now);
 if(executionDay>today||lastBookedDay>today)
  throw Object.assign(fail('FUTURE_EXECUTION_DATE'),{writeOutcome:'NOT_COMMITTED'});
 const companyUid=clean(snapshot.row[column(headers,'Company_UID')]),company=clean(snapshot.row[column(headers,'Company')]);
 if(!company||!companyUid||clean(snapshot.row[column(headers,'Auditor_UID')])!==previous.auditorId||
    context?.auditId!==auditId||context.companyUid!==companyUid||context.pilotOnly||!context.obligations.length)
  throw fail('CONTEXT_UNVERIFIED');
 const definitions=tab(catalog),relations=tab(companyScopes),overrides=tab(hourOverrides),versions=tab(scopeVersions);
 const closed=[],recurring=[],reused=[],slots=new Set();
 const missingCertificateScopes=context.obligations.filter(ob=>
  definitions.some(def=>def.ScopeCode===ob.scopeCode&&yes(def.Recurring))&&
  (!iso(ob.baseExpiry)||ob.expirySource==='INITIAL_PLANNING_YEAR_END')).map(ob=>ob.scopeCode);
 const needsCertificate=certificateValidity===undefined&&missingCertificateScopes.length>0;
 for(const ob of context.obligations){
  if(ob.auditId!==auditId||ob.companyUid!==companyUid||ob.linkState!=='ACTIVE'||
     !Number.isFinite(ob.formalHours)||ob.formalHours<=0||ob.pendingProjectionId)throw fail('OBLIGATION_UNVERIFIED');
  const scope=definitions.filter(d=>clean(d.ScopeCode)===ob.scopeCode&&(!clean(d.Active)||yes(d.Active))&&!yes(d.Archived));
  if(scope.length!==1||!clean(scope[0].SlotKey)||!['YES','NO','TRUE','FALSE','X','0','1'].includes(clean(scope[0].Recurring).toUpperCase()))
   throw fail('SCOPE_POLICY_UNVERIFIED');
  const def=scope[0];
  slots.add(clean(def.SlotKey));
  closed.push({obligationId:ob.obligationId,companyUid,scopeCode:ob.scopeCode,closedAt:now});
  if(!yes(def.Recurring)||needsCertificate||closedCertificateScopes.includes(ob.scopeCode))continue;
  const next=missingCertificateScopes.includes(ob.scopeCode)?certificateValidity[ob.scopeCode]:nextRecurringAuditCycle20(ob.baseExpiry);
  if(!iso(next))throw fail('CERTIFICATE_VALIDITY_REQUIRED');
  const terms=resolveRecurringAuditTerms20({companyUid,scopeCode:ob.scopeCode,next,def,relations,versions,overrides});
  const matches=companyObligations.filter(item=>item.scopeCode===ob.scopeCode&&
   (item.cycleKey===next||item.occurrenceKind==='CERTIFICATE_CYCLE'&&item.occurrenceKey===next)&&
   !['REJECTED','CANCELLED','COMPLETED'].includes(item.obligationState));
  if(!matches.length){recurring.push(terms);continue;}
  const [match]=matches;
  if(matches.length!==1||!terms.companyScopeId||match.companyScopeId!==terms.companyScopeId||
     match.occurrenceKind!=='CERTIFICATE_CYCLE'||match.occurrenceKey!==next||!match.businessIdentity||
     match.linkState!=='ACTIVE'||match.pendingProjectionId||!Number.isSafeInteger(match.revision))
   throw fail('SUCCESSOR_ALREADY_EXISTS');
  reused.push({auditId:match.auditId,obligationId:match.obligationId,revision:match.revision,scopeCode:terms.scopeCode,
   companyScopeId:terms.companyScopeId,cycleKey:next});
 }
 const groups=groupSuccessors(recurring);
 const continuing=[...recurring,...reused];
 const pairs=continuing.length?requiredTogetherScopePairs20({dependencies,scopeCodes:[...continuing.map(item=>item.scopeCode),...closedCertificateScopes]}):[];
 for(const pair of pairs)if(closedCertificateScopes.includes(pair.parentScopeCode)&&continuing.some(item=>item.scopeCode===pair.childScopeCode))
  throw fail('CERTIFICATE_PARENT_SCOPE_CLOSED');
 const continuingPairs=pairs.filter(pair=>!closedCertificateScopes.includes(pair.parentScopeCode)&&!closedCertificateScopes.includes(pair.childScopeCode));
 const successorGroups=[...groups.map(group=>group.items),
  ...[...new Set(reused.map(item=>item.auditId))].map(id=>reused.filter(item=>item.auditId===id))];
 for(const pair of continuingPairs)if(!successorGroups.some(items=>items.some(item=>item.scopeCode===pair.parentScopeCode)&&
    items.some(item=>item.scopeCode===pair.childScopeCode)))throw fail('SUCCESSOR_REQUIRED_TOGETHER_WINDOW_CONFLICT');
 const created=[],links=[],successors=[];
 const at=name=>clean(snapshot.row[headers.indexOf(name)]);
 for(const group of groups){
  const childId='VIS-NEXT-'+digest([auditId,group.items.map(item=>[item.scopeCode,item.cycleKey])]).slice(0,24).toUpperCase();
  const row=Array(headers.length).fill('');
  const set=(key,value)=>{row[column(headers,key)]=value;};
  set('Audit ID',childId);set('Company_UID',companyUid);set('Company',company);set('Status','Pending Planning');set('Auditor_UID','');
  set('Planning window from',group.from);set('Planning window to',group.to);
  const scopeCodes=group.items.map(item=>item.scopeCode);
  set('Scopes_List',group.items.map(item=>item.displayName).join('; '));
  set('Date - Will Expire',group.items.map(item=>item.effectiveExpiry).sort()[0]);
  const total=group.items.reduce((sum,item)=>sum+item.formalHours,0);
  set('Total audit time in hours',total);set('Total audit time in days',total/8);
  const location=headers.indexOf('Location');if(location>=0)row[location]=snapshot.row[location];
  const preassignedUid=clean(snapshot.preassignedAuditorUid);
  const preassignmentLabel=at('Preassigned Auditor');
  const eligible=Boolean(preassignedUid)&&await qualifySuccessor(preassignedUid,scopeCodes);
  if(preassignmentLabel&&headers.includes('Preassigned Auditor'))
   set('Preassigned Auditor',eligible?preassignmentLabel:'');
  if(headers.includes('Allow Self Planning'))
   set('Allow Self Planning',eligible&&yes(at('Allow Self Planning'))?'Yes':'No');
  const childObligations=[];
  for(const item of group.items){
   const {slot,displayName,...terms}=item;
   set(slot,'Yes');set('Duration '+slot,terms.formalHours);
   const id='OBL_'+digest([childId,terms.scopeCode,terms.cycleKey]).slice(0,32);
   childObligations.push(id);
   created.push({...terms,obligationId:id,auditId:childId,companyUid,obligationState:'OPEN',triggerSource:'CERTIFICATE_LIFECYCLE'});
   links.push({auditId:childId,obligationId:id,linkState:'ACTIVE'});
  }
  successors.push({auditId:childId,expectedRevision:null,remove:false,blocks:[],auditorId:null,
   nextSnapshot:{auditId:childId,status:'Pending Planning',sourceAuditId:auditId,obligationIds:childObligations,
    headers,row,sourceRevision:directLifecycleRowRevision20(headers,row),...(eligible?{preassignedAuditorUid:preassignedUid}:{})}});
 }
 const row=snapshot.row.slice();
 row[column(headers,'Status')]='Completed';row[column(headers,'Assigned to')]='';row[column(headers,'Auditor_UID')]='';
 const {projectionWrites,projectionPreconditions,appendIntents,projectionEnsureRows,...base}=snapshot;
 const completedAt=now.slice(0,10),realizedAudit={auditId,auditorUid:previous.auditorId,company,companyUid,
  status:'Completed',completedAt,year:Number(completedAt.slice(0,4)),scopeSlots:[...slots].sort()};
 const executedThrough=executionDay||null;
 const certificateFollowup=needsCertificate?{state:'PENDING',companyUid,obligationIds:closed.map(item=>item.obligationId),
  scopeCodes:missingCertificateScopes,executedThrough,alertFrom:executedThrough?addMonths(executedThrough,3):null}:undefined;
 const projectionPlan={...base,row,status:'Completed',assignedTo:'',sourceRevision:directLifecycleRowRevision20(headers,row),
  hoursDedicated,completedPlannedHours:completedPlannedHours20(snapshot,previous.blocks),
  realizedAudit,portalCompletedAt:now,portalCompletedByUid:actor.auditorId,auditEndDate:executedThrough,
  ...(certificateFollowup?{certificateFollowup}:{})};
 const entities=[{auditId,expectedRevision:previous.revision,remove:true,blocks:[],auditorId:null,nextSnapshot:projectionPlan},...successors];
 const payload={auditId,companyUid,operationId,action:'COMPLETE',auditorUid:previous.auditorId,actorId:actor.auditorId,
  completedAt,hoursDedicated,successorAuditIds:[...new Set([...successors,...reused].map(item=>item.auditId))]};
 return {entities,projectionPlan,modelCLifecycle:{companyUid,closed,created,links,...(reused.length?{reused}:{})},
  nativeEvents:[{kind:'MODEL_C_AUDIT_TRAIL',payload}]};
}

export function completedPlannedHours20(snapshot,committedBlocks){
 const stored=snapshot?.completedPlannedHours;
 if(Number.isFinite(stored)&&stored>0)return stored;
 let blocks=committedBlocks;
 if(!Array.isArray(blocks)||blocks.length===0){
  const index=snapshot?.headers?.findIndex(name=>['planning json','planning_json','planningjson','planning'].includes(String(name).trim().toLowerCase()));
  const raw=snapshot?.row?.[index];
  try{
   const planning=typeof raw==='string'?JSON.parse(raw):raw;
   blocks=Array.isArray(planning)?planning:planning?.blocks;
  }catch{return null;}
 }
 if(!Array.isArray(blocks)||!blocks.length)return null;
 const time=value=>{
  if(value==='24:00')return 1440;
  const match=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(value??'');
  return match?Number(match[1])*60+Number(match[2]):NaN;
 };
 let minutes=0;
 for(const block of blocks){
  const duration=time(block?.end)-time(block?.start);
  if(!(duration>0))return null;
  minutes+=duration;
 }
 return minutes/60;
}

export function createNativeModelCComplete20({store,gate,readContext,readCompanyObligations,readReference,readDependencies,qualifySuccessor,notifyCompletion=false}){
 const readTerms=async()=>Object.fromEntries(await Promise.all(
  Object.entries({catalog:'config_scopes',companyScopes:'company_scopes',hourOverrides:'company_scope_hours',scopeVersions:'scope_versions'})
   .map(async([key,table])=>[key,await readReference(table)])));
 async function settle({actor,body}){
  const auditId=clean(body?.auditId),actorId=clean(actor?.auditorId),command=clean(body?.command);
  if(actor?.role!=='manager'||!auditId||!actorId||!['confirm','start'].includes(command))throw fail('CERTIFICATE_FOLLOWUP_INPUT_INVALID');
  const normalizeDecisions=()=>{
   const dates=body.validThrough??{},closed=body.closedScopes??{};
   if(!dates||typeof dates!=='object'||Array.isArray(dates)||!closed||typeof closed!=='object'||Array.isArray(closed)||
      Object.entries(dates).some(([scope,date])=>!iso(date)||Object.hasOwn(closed,scope))||
      Object.values(closed).some(reason=>typeof reason!=='string'||!reason.trim()||reason.length>1000))
    throw fail('CERTIFICATE_DECISION_INVALID');
   return {dates,closed};
  };
  const {dates,closed}=normalizeDecisions();
  const firstDates=body.firstCertificationDates??{};
  if(!firstDates||typeof firstDates!=='object'||Array.isArray(firstDates)||Object.entries(firstDates).some(([code,date])=>
   Object.hasOwn(closed,code)||!iso(date)||(Object.hasOwn(dates,code)&&date>dates[code])||date>new Date().toISOString().slice(0,10)))
   throw fail('FIRST_CERTIFICATION_DATE_INVALID');
  const firstEntries=Object.entries(firstDates).sort();
  for(const [code,date] of firstEntries){
   if(!Object.hasOwn(dates,code))Object.defineProperty(dates,code,{value:addMonths(date,12),enumerable:true});
  }
  async function firstCertificationChanges(companyUid){
   if(!firstEntries.length)return [];
   if(!companyUid)throw fail('FIRST_CERTIFICATION_SCOPE_NOT_FOUND');
   const relation=await readReference('company_scopes');
   const records=tab(relation);
   return firstEntries.map(([scopeCode,date])=>{
    const matches=records.map((item,index)=>({item,id:relation.rows[index].key})).filter(({item})=>
     item.Company_UID===companyUid&&item.ScopeCode===scopeCode);
    if(matches.length!==1||!matches[0].id)throw fail('FIRST_CERTIFICATION_SCOPE_NOT_FOUND');
    return {id:matches[0].id,scopeCode,date};
   });
  }
  if(command==='start'){
   const scopeCodes=Array.isArray(body.scopeCodes)?[...new Set(body.scopeCodes.map(clean))].sort():[];
   const executedThrough=clean(body.executedThrough);
   const decided=[...Object.keys(dates),...Object.keys(closed)];
   if(!scopeCodes.length||scopeCodes.length>20||decided.some(code=>!scopeCodes.includes(code)))
    throw fail('CERTIFICATE_SCOPE_REQUIRED');
   if(executedThrough&&(!iso(executedThrough)||executedThrough>new Date().toISOString().slice(0,10))||
      !executedThrough&&decided.length!==scopeCodes.length)
    throw fail('CERTIFICATE_EXECUTION_DATE_REQUIRED');
   if(executedThrough&&Object.values(dates).some(date=>date<executedThrough))throw fail('CERTIFICATE_VALIDITY_INVALID');
   const catalog=tab(await readReference('config_scopes'));
   const scopes=scopeCodes.map(code=>{
    const matches=catalog.filter(item=>item.ScopeCode===code&&yes(item.Recurring));
    if(matches.length!==1||!clean(matches[0].SlotKey))throw fail('CERTIFICATE_SCOPE_NOT_ELIGIBLE');
    return {code,slot:clean(matches[0].SlotKey)};
   });
   const operationId=digest(['CERTIFICATE_FOLLOWUP_START',auditId,actorId,scopeCodes,executedThrough,Object.entries(dates).sort(),Object.entries(closed).sort(),...(firstEntries.length?[firstEntries]:[])]);
   const firstCertifications=firstEntries.length?await firstCertificationChanges(await store.readCertificateFollowupCompany(auditId)):[];
   return store.startHistoricalCertificateFollowup({auditId,actorId,operationId,scopes,
    executedThrough:executedThrough||null,alertFrom:executedThrough?addMonths(executedThrough,3):null,validThrough:dates,closedScopes:closed,firstCertifications});
  }
  const operationId=digest(['CERTIFICATE_FOLLOWUP',auditId,actorId,command,Object.entries(dates).sort(),...(Object.keys(closed).length?[Object.entries(closed).sort()]:[]),...(firstEntries.length?[{firstEntries}]:[])]);
  const replay=await store.readOutbox(operationId);
  if(replay)return {auditId,state:replay.followupState,replayed:true};
  const lock=await gate.acquire({operationId,actorId,kind:'CERTIFICATE_FOLLOWUP'});
  let attempted=false,confirmed=false;
  try{
   const audit=await store.readAudit(auditId),snapshot=audit?.snapshot,followup=snapshot?.certificateFollowup;
   if(!audit?.removed||snapshot.status!=='Completed'||followup?.state!=='PENDING')throw fail('CERTIFICATE_FOLLOWUP_NOT_PENDING');
   const common={auditId,actorId,operationId,expectedRevision:audit.revision,
    firstCertifications:await firstCertificationChanges(followup.companyUid)};
    const pending=followup.scopeCodes.filter(scope=>!Object.hasOwn(followup.validThrough??{},scope)&&!Object.hasOwn(followup.closedScopes??{},scope));
    const decisions=[...Object.keys(dates),...Object.keys(closed)];
    if(!decisions.length||decisions.some(scope=>!pending.includes(scope))||
       Object.values(dates).some(date=>followup.executedThrough&&date<followup.executedThrough))
     throw fail('CERTIFICATE_VALIDITY_INVALID');
    const validThrough={...followup.validThrough,...dates},closedScopes={...followup.closedScopes,...closed};
    const allDecided=decisions.length===pending.length;
    if(followup.mode==='HISTORICAL_RECORD_ONLY'||!allDecided){
     attempted=true;
     const result=await store.settleCertificateFollowup({...common,validThrough,closedScopes}).catch(error=>{
      if(error.writeOutcome==='NOT_COMMITTED')attempted=false;
      throw error
     });
     confirmed=true;
     return result;
    }
    const companyUid=followup.companyUid;
    const [companyObligations,dependencies,terms]=await Promise.all([readCompanyObligations(companyUid),readDependencies(),readTerms()]);
    const obligations=followup.obligationIds.map(id=>companyObligations.find(ob=>ob.obligationId===id&&ob.obligationState==='COMPLETED'));
    if(obligations.some(ob=>!ob))throw fail('CERTIFICATE_FOLLOWUP_OBLIGATION_MISSING');
    const auditorId=snapshot.realizedAudit.auditorUid,row=snapshot.row.slice();
    row[column(snapshot.headers,'Auditor_UID')]=auditorId;
    const plan=await planNativeModelCComplete20({...terms,actor,operationId,now:new Date().toISOString(),
     previous:{...audit,removed:false,auditorId,snapshot:{...snapshot,row,status:'Accepted'}},
     context:{auditId,companyUid,obligations:obligations.map(ob=>({...ob,linkState:'ACTIVE'}))},
     certificateValidity:validThrough,closedCertificateScopes:Object.keys(closedScopes),companyObligations,dependencies,qualifySuccessor,hoursDedicated:snapshot.hoursDedicated});
   const change={...common,validThrough,closedScopes,successors:plan.entities.slice(1),created:plan.modelCLifecycle.created,links:plan.modelCLifecycle.links,reused:plan.modelCLifecycle.reused};
   attempted=true;
   const result=await store.settleCertificateFollowup(change).catch(error=>{
    if(error.writeOutcome==='NOT_COMMITTED')attempted=false;
    throw error
   });
   confirmed=true;
   return result;
  }finally{
   if(confirmed||!attempted)await gate.release({token:lock.token,verified:true,proof:'CERTIFICATE_FOLLOWUP_OUTCOME'});
   else await gate.uncertain({token:lock.token,reason:'CERTIFICATE_FOLLOWUP_OUTCOME_UNKNOWN'});
  }
 }
 async function commit({actor,body,onCommitted}){
  const auditId=clean(body?.auditId),actorId=clean(actor?.auditorId),hoursDedicated=Number(body?.options?.hoursDedicated);
  const actualExecutionDate=clean(body?.options?.executedThrough);
  if(actualExecutionDate&&!iso(actualExecutionDate))throw fail('EXECUTION_DATE_INVALID');
  if(!['manager','auditor'].includes(actor?.role)||!auditId||!actorId||
     !Number.isInteger(hoursDedicated*4)||hoursDedicated<=0)throw fail('INPUT_INVALID');
  const expectedRevision=clean(body.options?.expectedRevision??body.expectedRevision);
  const operationId=digest(['MODEL_C_COMPLETE',auditId,actorId,hoursDedicated,expectedRevision,...(actualExecutionDate?[actualExecutionDate]:[])]);
  const prior=await store.readOutbox(operationId);
  if(prior){
   if(prior.action!=='COMPLETE'||prior.auditId!==auditId||prior.actorId!==actorId||
      prior.publication!=='FIRESTORE_ONLY'||prior.state!=='PROJECTED')throw fail('REPLAY_CONFLICT');
   return {success:true,action:'COMPLETE',auditId,operationId,replayed:true,authority:'FIRESTORE',
    projection:'PROJECTED',successorAuditIds:prior.auditIds.filter(id=>id!==auditId)};
  }
  let lock,attempted=false,committed=false,definitelyRejected=false;
  try{
   lock=await gate.acquire({operationId,actorId,kind:'ATOMIC_MODEL_C_NATIVE_COMPLETE'});
   const previous=await store.readAudit(auditId),snap=previous?.snapshot;
   if(!previous||previous.removed||previous.pendingOperationId||snap?.status!=='Accepted'||
      expectedRevision&&expectedRevision!==snap.sourceRevision)throw fail('AUDIT_NOT_ACTIONABLE');
   const companyUid=clean(snap.row[column(snap.headers,'Company_UID')]);
   if(!companyUid)throw fail('COMPANY_UID_REQUIRED');
   const [context,companyObligations,dependencies,catalog,companyScopes,hourOverrides,scopeVersions]=await Promise.all([
    readContext({auditId,companyUid}),readCompanyObligations(companyUid),readDependencies(),
    readReference('config_scopes'),readReference('company_scopes'),readReference('company_scope_hours'),readReference('scope_versions')
   ]);
   const plan=await planNativeModelCComplete20({previous,context,companyObligations,dependencies,catalog,
    companyScopes,hourOverrides,scopeVersions,qualifySuccessor,actor,operationId,hoursDedicated,actualExecutionDate,now:new Date().toISOString()});
   if(notifyCompletion){
    const {company}=plan.projectionPlan.realizedAudit;
    plan.nativeEvents.push({kind:'MODEL_C_LIFECYCLE_NOTIFICATION',payload:{
     eventType:'AUDIT_COMPLETED',auditId,
     subject:`Audit completed – ${company}`,
     body:`The audit for ${company} is complete.\nDedicated hours: ${hoursDedicated}\nAudit ID: ${auditId}`
    }});
   }
   attempted=true;
   const receipt=await store.commitMulti({operationId,actorId,action:'COMPLETE',...plan}).catch(error=>{
    definitelyRejected=error?.writeOutcome==='NOT_COMMITTED';throw error;
   });
   if(receipt.state!=='PROJECTED')throw fail('NATIVE_RECEIPT_REQUIRED');
   committed=true;
   try{onCommitted?.({auditId,operationId,action:'COMPLETE',status:'COMPLETED'});}catch{}
   await gate.release({token:lock.token,verified:true,proof:'MODEL_C_NATIVE_COMPLETE_COMMITTED'});lock=null;
   return {success:true,action:'COMPLETE',auditId,operationId,replayed:receipt.replayed===true,
    authority:'FIRESTORE',projection:'PROJECTED',successorAuditIds:plan.entities.slice(1).map(item=>item.auditId)};
  }finally{
   if(lock){
    if(committed||!attempted||definitelyRejected)await gate.release({token:lock.token,verified:true,proof:committed?'MODEL_C_NATIVE_COMPLETE_COMMITTED':'MODEL_C_NATIVE_COMPLETE_NOT_COMMITTED'});
    else await gate.uncertain({token:lock.token,reason:'MODEL_C_NATIVE_COMPLETE_OUTCOME_UNKNOWN'});
   }
  }
 }
 return Object.freeze({commit,settle});
}
