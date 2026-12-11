import {createHash,randomUUID} from 'node:crypto';
import {companyScopeEffectiveDay20,resolveCompanyScopeHours20} from './company-scope-hours-resolver-20.js';
import {companyFirstCertificationDate20} from './company-management-readmodel-20.js';
import {companyScopeAuditReferenceHeaders20} from './company-scope-audit-destination-20.js';

const clean=value=>String(value??'').trim();
const yes=value=>['YES','TRUE','1'].includes(clean(value).toUpperCase());
const error=(code,status=409)=>Object.assign(Error(code),{status});
const id=prefix=>prefix+'_'+randomUUID().replace(/-/g,'');
const field=(table,row,name)=>row.cells[table.headers.indexOf(name)];
const records=table=>table.rows.map(row=>Object.fromEntries(table.headers.map((name,i)=>[name,row.cells[i]??''])));
const find=(table,fields)=>table.rows.filter(row=>Object.entries(fields)
 .every(([name,value])=>clean(field(table,row,name))===value));
const patched=(table,row,fields)=>({row:{...row,cells:table.headers.map((name,i)=>fields[name]??row.cells[i]??'')}});
const created=(table,key,fields)=>({create:true,row:{key,rowIndex:Math.max(1,...table.rows.map(row=>row.rowIndex))+1,
 cells:table.headers.map(name=>fields[name]??'')}});

export function createCompanyScopeFirestore20(store,{planning,validateDestination,readAuditHeaders}={}){
 async function read(table){
  const result=await store.readTable(table);
  if(!result||result.meta.stale)throw error('COMPANY_REFERENCE_UNAVAILABLE');
  return {...result,table};
 }
 async function save(table,puts,dependencies,actor,companyUid,action){
  if(!puts.length)return;
  await store.commitChanges([{table:table.table,meta:table.meta,headers:table.headers,
   rowCount:table.meta.rowCount+puts.filter(row=>row.create).length,puts,writer:'CLOUD_RUN_COMPANY_SCOPES'}],{
   readPreconditions:dependencies,
   auditEvent:{id:id('CS_EVENT'),entityUid:companyUid,actorUid:actor.auditorId,action,
    changedRows:puts.map(({row})=>row.key),at:new Date().toISOString()}
  });
 }
 function checkScope(table,scopeCode){
  const [scope,...duplicates]=find(table,{ScopeCode:scopeCode});
  if(!scope||duplicates.length||!yes(field(table,scope,'Active'))||yes(field(table,scope,'Archived')))
   throw error('SCOPE_NOT_AVAILABLE');
  return scope;
 }
 async function mutate({actor,command,body}){
  const companyUid=clean(body?.companyUid),scopeCode=clean(body?.scopeCode);
  if(actor?.role!=='manager'||!actor.auditorId)throw error('MANAGER_REQUIRED',403);
  if(!companyUid||companyUid.length>180||(!scopeCode&&command!=='save'))throw error('REQUIRED_FIELDS_MISSING',400);
  const [companies,relations]=await Promise.all([read('companies'),read('company_scopes')]);
  if(find(companies,{Company_UID:companyUid}).length!==1)throw error('COMPANY_NOT_UNIQUE');
  const relationFor=code=>find(relations,{Company_UID:companyUid,ScopeCode:code});
  if(command==='certification'){
   const {date,expected}=body;
   const parsed=new Date(date+'T00:00:00Z');
   if(typeof expected!=='string'||typeof date!=='string'||date&&
      (!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||
       parsed.toISOString().slice(0,10)!==date||date>new Date().toISOString().slice(0,10)))
    throw error('FIRST_CERTIFICATION_DATE_INVALID',400);
   if(!relations.headers.includes('Certificate_Birthday'))throw error('COMPANY_REFERENCE_UNAVAILABLE');
   const [relation,...duplicates]=relationFor(scopeCode);
   if(!relation||duplicates.length)throw error('SCOPE_RELATION_REQUIRED');
   const current=companyFirstCertificationDate20(field(relations,relation,'Certificate_Birthday'))||'';
   if(current===date)return {ok:true,updated:0};
   if(current!==expected)throw error('STALE_FIRST_CERTIFICATION_DATE');
   await save(relations,[patched(relations,relation,{Certificate_Birthday:date})],[companies],actor,companyUid,'COMPANY_SCOPE_FIRST_CERTIFICATION_DATE');
   return {ok:true,updated:1};
  }
  if(command==='hours'){
   const value=clean(body.hours),expected=clean(body.expected);
   if(!Object.hasOwn(body,'expected')||value&&(!/^\d+(?:\.\d{1,2})?$/.test(value)||
      Number(value)<0.25||Number(value)>200||!Number.isInteger(Number(value)*4)))
    throw error('INVALID_COMPANY_HOURS',400);
   const [relation,...duplicates]=relationFor(scopeCode);
   if(!relation||duplicates.length)throw error('SCOPE_RELATION_REQUIRED');
   if(!yes(field(relations,relation,'Active')))throw error('COMPANY_SCOPE_INACTIVE');
   const hours=await read('company_scope_hours');
   const [active,...other]=find(hours,{Company_UID:companyUid,ScopeCode:scopeCode,Status:'ACTIVE'});
   if(other.length)throw error('MULTIPLE_ACTIVE_HOURS_OVERRIDES');
   const legacy=clean(field(relations,relation,'Company_Formal_Hours_Override'));
   const old=active?clean(field(hours,active,'Hours')):legacy;
   const same=(a,b)=>a===b||Boolean(a&&b&&Number(a)===Number(b));
   if(!same(old,value)&&!same(old,expected))throw Object.assign(error('STALE_COMPANY_HOURS'),{current:old});
   if(!value&&legacy)throw error('LEGACY_OVERRIDE_CUTOVER_REQUIRED');
   if(same(old,value))return {ok:true,updated:0};
   const now=new Date().toISOString(),puts=[];
   if(active)puts.push(patched(hours,active,{Status:'ENDED',EffectiveTo:now}));
   if(value){
    const key=id('OV');
    puts.push(created(hours,key,{OverrideId:key,Company_UID:companyUid,ScopeCode:scopeCode,Hours:value,
     EffectiveFrom:now,Status:'ACTIVE',Revision:active?Number(field(hours,active,'Revision')||1)+1:1,
     CreatedAt:now,CreatedBy:actor.email,ChangeReason:'Company Management 2.0 manager update',
     SupersedesOverrideId:active?.key??'',ScopeVersionPolicy:'CURRENT_AT_OBLIGATION_CREATION'}));
   }
   await save(hours,puts,[companies,relations],actor,companyUid,'COMPANY_SCOPE_HOURS');
   return {ok:true,updated:1,scopeCode};
  }
  const scopes=await read('config_scopes');
  if(command==='assign'){
   const destination=clean(body.destination),sourceAuditId=clean(body.sourceAuditId);
   const windowFrom=clean(body.windowFrom),windowThrough=clean(body.windowThrough);
   if(!planning||!validateDestination)throw error('SCOPE_AUDIT_ROUTE_UNAVAILABLE');
   if(!['NEW','EXISTING'].includes(destination)||destination==='EXISTING'&&!sourceAuditId||
      !/^\d{4}-\d{2}-\d{2}$/.test(windowFrom)||!/^\d{4}-\d{2}-\d{2}$/.test(windowThrough)||windowFrom>windowThrough)
    throw error('SCOPE_AUDIT_DESTINATION_REQUIRED',400);
   const customHours=clean(body.customHours).replace(',','.');
   const requestedBodyId=clean(body.certificationBodyId);
   if(customHours&&(!/^\d+(?:\.\d{1,2})?$/.test(customHours)||Number(customHours)<0.25||
      Number(customHours)>200||!Number.isInteger(Number(customHours)*4)))
    throw error('INVALID_COMPANY_HOURS',400);
   const operationId=createHash('sha256').update(JSON.stringify([
    'COMPANY_SCOPE_AUDIT',actor.auditorId,companyUid,scopeCode,destination,sourceAuditId,windowFrom,windowThrough,
    ...(customHours?[Number(customHours)]:[]),...(requestedBodyId?[requestedBodyId]:[])
   ])).digest('hex');
   const auditId=destination==='EXISTING'?sourceAuditId:'VIS-CS-'+operationId.slice(0,24);
   const prior=await planning.readOutbox(operationId);
   if(prior?.action==='COMPANY_SCOPE_AUDIT'&&prior.actorId===actor.auditorId&&prior.auditId===auditId)
    return {ok:true,auditId,replayed:true};
   const scope=checkScope(scopes,scopeCode);
   const company=find(companies,{Company_UID:companyUid})[0];
   const [bodies,versions,overrides,source]=await Promise.all([
    read('certification_bodies'),read('scope_versions'),read('company_scope_hours'),sourceAuditId?planning.readAudit(sourceAuditId):null
   ]);
   if(sourceAuditId&&!source)throw error('SCOPE_AUDIT_POLICY_UNVERIFIED');
   const [existing,...duplicates]=relationFor(scopeCode);
   if(duplicates.length||existing&&!yes(field(relations,existing,'Active')))throw error('COMPANY_SCOPE_RELATION_UNVERIFIED');
   const registeredBodyId=existing?clean(field(relations,existing,'Certification_Body_ID')):'';
   const configuredBodyId=registeredBodyId||clean(field(scopes,scope,'Certification_Body_ID'));
   if(configuredBodyId&&requestedBodyId&&configuredBodyId!==requestedBodyId)
    throw error('Choose the certification body registered for this company scope.');
   const bodyId=configuredBodyId||requestedBodyId;
   if(!bodyId)throw error('Select a certification body for this audit.',400);
   if(find(bodies,{Certification_Body_ID:bodyId}).filter(row=>yes(field(bodies,row,'Active'))).length!==1)
    throw error('The selected certification body is unavailable.');
   const key='CS_'+createHash('sha256').update(JSON.stringify([companyUid,scopeCode])).digest('hex').slice(0,32);
   const relationHeaders=companyScopeAuditReferenceHeaders20(relations.headers);
   const widenRelation=relationHeaders!==relations.headers;
   if(widenRelation&&relations.rows.length)throw error('COMPANY_SCOPE_RELATION_SCHEMA_UNVERIFIED');
   const relationTable={...relations,headers:relationHeaders};
   const newRelation=created(relationTable,key,{Company_Scope_ID:key,Company_UID:companyUid,ScopeCode:scopeCode,
    Certification_Body_ID:bodyId,Active:'YES',Lifecycle_Type:'CERTIFICATE_RECURRING',
    Created_At:windowFrom,Updated_At:windowFrom});
   const relation=existing?{create:false,row:existing}:newRelation;
   const effectiveDay=value=>companyScopeEffectiveDay20(value,windowFrom);
   const scopeVersions=records(versions).filter(item=>clean(item.ScopeCode)===scopeCode)
    .map(item=>({...item,Effective_From:effectiveDay(item.Effective_From),Effective_To:effectiveDay(item.Effective_To)}));
   const companyOverrides=records(overrides).filter(item=>clean(item.Company_UID)===companyUid&&clean(item.ScopeCode)===scopeCode)
    .map(item=>({...item,EffectiveFrom:effectiveDay(item.EffectiveFrom),EffectiveTo:effectiveDay(item.EffectiveTo)}));
   let hoursOverride;
   if(customHours){
    if(existing||companyOverrides.length)throw error('SCOPE_AUDIT_CUSTOM_HOURS_ALREADY_CONFIGURED');
    const overrideId='OV_'+operationId.slice(0,32);
    const now=new Date().toISOString();
    const effectiveFrom=windowFrom<now.slice(0,10)?windowFrom:now.slice(0,10);
    const entry={OverrideId:overrideId,Company_UID:companyUid,ScopeCode:scopeCode,Hours:Number(customHours),
     EffectiveFrom:effectiveFrom,Status:'ACTIVE',Revision:1,CreatedAt:now,CreatedBy:actor.email??actor.auditorId,
     ChangeReason:'Company Management 2.0 scope assignment',ScopeVersionPolicy:'CURRENT_AT_OBLIGATION_CREATION'};
    if(Object.keys(entry).some(name=>!overrides.headers.includes(name)))throw error('COMPANY_HOURS_SCHEMA_UNAVAILABLE');
    hoursOverride=created(overrides,overrideId,entry).row;
    companyOverrides.push(entry);
   }
   const resolved=resolveCompanyScopeHours20({companyId:companyUid,scopeCode,effectiveDate:windowFrom,
    companyScopes:records({...relationTable,rows:[relation.row]}),overrides:companyOverrides,scopeVersions});
   const policy=await validateDestination({companyUid,scopeCode,destination,source,windowFrom,windowThrough});
   if(!policy)throw error('SCOPE_AUDIT_POLICY_UNVERIFIED');
   const recurring=yes(field(scopes,scope,'Recurring'));
   const cycleKey=windowThrough.slice(0,4);
   const obligationId='OB-CS-'+key.slice(3);
   const formalHours=resolved.formalHours;
   const result=await planning.commitCompanyScopeAudit({
    operationId,actorId:actor.auditorId,companyUid,companyName:clean(field(companies,company,'Company')),
    scopeCode,scopeSlot:clean(field(scopes,scope,'SlotKey')),destination,sourceAuditId,auditId,obligationId,relation,
    headers:source?.snapshot?.headers??await readAuditHeaders(),expectedRevision:source?.revision??null,
    ...(hoursOverride?{hoursOverride}:{}),
    windowFrom,windowThrough,formalHours,
    referenceVersions:[companies,relations,scopes,bodies,versions,overrides].map(({table,meta})=>({table,updateTime:meta.updateTime})),
    obligation:{...policy,companyUid,scopeCode,formalHours,scopeVersionId:resolved.scopeVersionId,
     companyScopeId:clean(field(relationTable,relation.row,'Company_Scope_ID')),certificationBodyId:bodyId,
     cycleKey,baseExpiry:'',effectiveExpiry:'',expirySource:recurring?'CERTIFICATE_PENDING':'',
     formalHoursSource:resolved.source,...(resolved.overrideId?{hoursOverrideId:resolved.overrideId}:{}),windowFrom,windowTo:windowThrough,triggerSource:'COMPANY_SCOPE'}
   });
   return {ok:true,...result};
  }
  if(command!=='save'||!Array.isArray(body.changes)||!body.changes.length||body.changes.length>20)
   throw error('INVALID_SCOPE_CHANGES',400);
  const seen=new Set(),puts=[];
  for(const item of body.changes){
   const code=clean(item?.scopeCode),active=clean(item?.active).toUpperCase(),expected=clean(item?.expected).toUpperCase();
   if(!code||seen.has(code)||!['YES','NO'].includes(active)||!['YES','NO'].includes(expected))
    throw error('INVALID_SCOPE_CHANGE',400);
   seen.add(code);checkScope(scopes,code);
   const [row,...duplicates]=relationFor(code);
   if(!row||duplicates.length)throw error('SCOPE_RELATION_REQUIRES_GOVERNED_CREATION');
   const current=yes(field(relations,row,'Active'))?'YES':'NO';
   if(current===active)continue;
   if(current!==expected)throw Object.assign(error('STALE_COMPANY_SCOPE'),{scopeCode:code,current});
   puts.push(patched(relations,row,{Active:active}));
  }
  await save(relations,puts,[companies,scopes],actor,companyUid,'COMPANY_SCOPE_STATUS');
  return {ok:true,updated:puts.length};
 }
 async function hours({companyId,scopeCode,effectiveDate}={}){
  const overrides=records(await read('company_scope_hours'));
  if(companyId===undefined)return {rows:overrides,readOnly:true,cutover:true};
  const [relations,versions]=await Promise.all([read('company_scopes'),read('scope_versions')]);
  return resolveCompanyScopeHours20({companyId,scopeCode,effectiveDate,companyScopes:records(relations),
   overrides,scopeVersions:records(versions)});
 }
 return {mutate,hours};
}
