/** Read-only Grid projection from canonical Firestore audit snapshots.
 * Rebuilds the `Audit planning` value matrix ([headers, ...rows]) from
 * ams_planning_20_*_audits so the manager Grid can stop reading Sheets.
 * Never writes. Parity output contains only row numbers and reason codes.
 */
import {canonicalPlanningRowMatches20} from './planning-canonical-row-parity-20.js';

const clean=value=>String(value??'').trim();
const trimEnd=values=>{const out=(values||[]).map(v=>v==null?'':v);while(out.length&&clean(out.at(-1))==='')out.pop();return out;};
const num=value=>Number(clean(value).replace(',','.'))||0;
const cell=value=>{const s=clean(value),n=s.replace(',','.');return /^-?\d+(\.\d+)?$/.test(n)?String(Number(n)):s;};
const same=(a,b)=>JSON.stringify(trimEnd(a).map(cell))===JSON.stringify(trimEnd(b).map(cell));
const TOTAL_HOURS_HEADER='total audit time in hours';
const decimalKey=value=>{
 if(typeof value==='number'&&!Number.isFinite(value))return null;
 if(typeof value!=='number'&&typeof value!=='string')return null;
 const text=String(value);
 if(!/^-?\d+(?:[.,]\d+)?$/.test(text))return null;
 const negative=text.startsWith('-'),parts=(negative?text.slice(1):text).split(/[.,]/);
 const whole=parts[0].replace(/^0+(?=\d)/,''),fraction=(parts[1]||'').replace(/0+$/,'');
 return (negative&&(whole!=='0'||fraction)?'-':'')+whole+(fraction?'.'+fraction:'');
};

// Same rule as GAS AuditTimeV5: sum of marked SCOPE_n columns, using the
// row's "Duration SCOPE_n" override or Config_Scopes Default_hours.
export function scopeDefaultHours20(configScopeValues){
 const head=(configScopeValues?.[0]||[]).map(clean),slot=head.indexOf('SlotKey'),hours=head.indexOf('Default_hours');
 if(slot<0||hours<0)throw Error('GRID_CONFIG_SCOPES_SCHEMA_INVALID');
 const map=new Map();
 for(const row of configScopeValues.slice(1)){const key=clean(row[slot]);if(key)map.set(key,num(row[hours]));}
 return map;
}
export function deriveTotalAuditHours20(headers,row,defaults){
 const head=(headers||[]).map(clean),idx=head.map(h=>h.toLowerCase()).indexOf(TOTAL_HOURS_HEADER);
 if(idx<0||!(defaults instanceof Map))return row;
 let total=0;
 head.forEach((h,c)=>{
  if(!/^SCOPE_\d+$/.test(h)||clean(row[c]).toLowerCase()!=='x')return;
  const d=head.indexOf('Duration '+h),override=d>=0?num(row[d]):0;
  total+=override||defaults.get(h)||0;
 });
 const out=row.slice();while(out.length<=idx)out.push('');out[idx]=total;return out;
}

// Compares two manager Grid outputs (managerOpen) per audit; reports field names and counts only.
export function compareManagerGridOutputs20(sheetGrid,firestoreGrid){
 const index=grid=>new Map((grid?.rows||[]).map(row=>[clean(row.auditId),row]));
 const a=index(sheetGrid),b=index(firestoreGrid),diffFields={};let matched=0,missing=0,extra=0;
 for(const [id,row] of a){
  const other=b.get(id);if(!other){missing++;continue;}
  const fields=[...new Set([...Object.keys(row),...Object.keys(other)])].filter(k=>JSON.stringify(row[k])!==JSON.stringify(other[k]));
  if(!fields.length)matched++;
  for(const k of fields)diffFields[k]=(diffFields[k]||0)+1;
 }
 for(const id of b.keys())if(!a.has(id))extra++;
 return {ready:missing===0&&extra===0&&matched===a.size,gridRowsSheet:a.size,gridRowsFirestore:b.size,gridMatched:matched,gridMissing:missing,gridExtra:extra,gridDiffFields:diffFields};
}

export async function listAllPlanningAudits20(store,{maxPages=20,pageSize=200}={}){
 if(typeof store?.listAudits!=='function')throw Error('GRID_FIRESTORE_STORE_INVALID');
 const audits=[];let pageToken='';
 for(let page=0;page<maxPages;page++){
  const result=await store.listAudits({pageSize,pageToken});
  audits.push(...result.audits);
  if(!result.nextPageToken)return audits;
  pageToken=result.nextPageToken;
 }
 throw Error('GRID_FIRESTORE_SCAN_TRUNCATED');
}

const deepFreeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const v of Object.values(value))deepFreeze(v);}return value;};
/** Exact, change-validated audit source: every call lists current updateTimes
 * (field mask, small) and fetches only new/changed documents. No TTL staleness.
 */
export function createVersionedPlanningAuditSource20(store,{maxPages=10,pageSize=300}={}){
 if(typeof store?.listAuditVersions!=='function'||typeof store?.batchGetAudits!=='function')throw Error('GRID_FIRESTORE_STORE_INVALID');
 let cache=new Map();
 return async function readVersionedPlanningAudits20(){
  const versions=[];let pageToken='',complete=false;
  for(let page=0;page<maxPages;page++){
   const result=await store.listAuditVersions({pageSize,pageToken});
   versions.push(...result.versions);
   if(!result.nextPageToken){complete=true;break;}
   pageToken=result.nextPageToken;
  }
  if(!complete)throw Error('GRID_FIRESTORE_SCAN_TRUNCATED');
  const next=new Map(),stale=[];
  for(const v of versions){const hit=cache.get(v.auditId);if(hit&&hit.updateTime===v.updateTime)next.set(v.auditId,hit);else stale.push(v);}
  for(let i=0;i<stale.length;i+=100){
   const wanted=new Map(stale.slice(i,i+100).map(v=>[v.auditId,v.updateTime]));
   for(const doc of await store.batchGetAudits([...wanted.keys()])){
    // A document changed again after listing: keep the newer read; it is a valid later state.
    next.set(doc.auditId,{updateTime:doc.updateTime,value:deepFreeze(doc.value)});
   }
  }
  cache=next;
  return versions.filter(v=>next.has(v.auditId)).map(v=>next.get(v.auditId).value);
 };
}

// skipUnsupportedShapes is for parity reports only; the live Grid read must stay strict.
// The stored "Total audit time in hours" is authoritative (Firestore is the source of truth);
// it is never re-derived at read time, so later Config_Scopes default changes do not
// silently change required hours of existing audits.
export function buildPlanningValuesFromAudits20(records,{skipUnsupportedShapes=false,includePreassignment=false}={}){
 if(!Array.isArray(records))throw Error('GRID_FIRESTORE_RECORDS_INVALID');
 let headers=null;const rows=[],seenRows=new Set();
 for(const record of records){
  if(!record||record.removed===true)continue;
  const s=record.snapshot;
  const hasRow=s?.sourceRow!==undefined&&s?.sourceRow!==null;
  if(!Array.isArray(s?.headers)||!Array.isArray(s?.row)||hasRow&&(!Number.isSafeInteger(s.sourceRow)||s.sourceRow<2)){
   if(skipUnsupportedShapes)continue;
   throw Error('GRID_FIRESTORE_SNAPSHOT_SHAPE_UNSUPPORTED');
  }
  if(headers===null)headers=s.headers.slice();
  else if(!same(headers,s.headers))throw Error('GRID_FIRESTORE_HEADERS_DIVERGENT');
  if(hasRow&&seenRows.has(s.sourceRow))throw Error('GRID_FIRESTORE_SOURCE_ROW_DUPLICATE');
  if(hasRow)seenRows.add(s.sourceRow);
  const proposal=s.readyAdjustment;
  const adjustment=s.status==='Accepted'&&proposal&&proposal.state!=='ECAS_SENT'&&proposal.baseRevision===s.sourceRevision&&proposal.bookingRevision===record.revision
   ?{proposalId:proposal.proposalId,state:proposal.state,currentDates:proposal.currentDates||[...new Set((record.blocks||[]).map(block=>block.date))],
    proposedDates:[...new Set(proposal.blocks.map(block=>block.date))],proposedScopes:proposal.scopes}:null;
  rows.push({sourceRow:hasRow?s.sourceRow:Infinity,auditId:clean(record.auditId),row:trimEnd(s.row),preassignment:record.preassignment,adjustment});
 }
 if(headers===null)throw Error('GRID_FIRESTORE_EMPTY');
 // Firestore-first writers have no Sheets row; they follow legacy rows, ordered by Audit ID.
 rows.sort((a,b)=>a.sourceRow-b.sourceRow||(a.auditId<b.auditId?-1:a.auditId>b.auditId?1:0));
 // Keep legacy rows at their sheet position so Grid sourceRow stays stable.
 const preassignmentIndex=includePreassignment&&rows.some(x=>x.preassignment)?headers.length:-1;
 if(preassignmentIndex>=0)headers.push('Firestore Preassignment UID');
 const adjustmentIndex=includePreassignment&&rows.some(x=>x.adjustment)?headers.length:-1;
 if(adjustmentIndex>=0)headers.push('Firestore Ready Adjustment');
 const out=[headers];
 for(const x of rows){
  if(Number.isFinite(x.sourceRow))while(out.length<x.sourceRow-1)out.push([]);
  if(preassignmentIndex>=0&&x.preassignment)x.row[preassignmentIndex]=x.preassignment.auditorUid;
  if(adjustmentIndex>=0&&x.adjustment)x.row[adjustmentIndex]=JSON.stringify(x.adjustment);
  out.push(x.row);
 }
 return out;
}

// Compares the live Sheets tab with Firestore by Audit ID and full row content.
// scopeDefaults only feeds hoursRuleDiagnostics: stored hours that differ from the
// AuditTimeV5 rule are a data-quality signal, not a parity mismatch.
export function comparePlanningGridSources20(sheetValues,records,{scopeDefaults=null}={}){
 const head=(sheetValues?.[0]||[]).map(clean),idCol=head.indexOf('Audit ID');
 if(idCol<0)throw Error('GRID_PARITY_SHEET_SCHEMA_INVALID');
 const problems=[],sheetById=new Map(),mismatchColumns={},missingStatuses={},hoursRuleDiagnostics={STORED_HOURS_DIFFER_FROM_RULE:0},shapeDiagnostics={},statusCol=head.indexOf('Status');let matched=0;
 sheetValues.slice(1).forEach((row,i)=>{
  const id=clean(row[idCol]);if(!id)return;
  if(sheetById.has(id))problems.push({sourceRow:i+2,reason:'SHEET_AUDIT_ID_DUPLICATE'});
  sheetById.set(id,{sourceRow:i+2,row});
 });
 const fsById=new Map(),removedIds=new Set();
 for(const record of records||[]){
  if(record?.removed===true){removedIds.add(clean(record.auditId));continue;}
  if(!record)continue;
  const s=record.snapshot;
  if(!Array.isArray(s?.headers)||!Array.isArray(s?.row)){
   problems.push({sourceRow:null,reason:'FIRESTORE_SNAPSHOT_SHAPE_UNSUPPORTED'});
   const k=Object.keys(s||{}).sort().join('|')+(record.lastOperationId?'#op':'#noop')+'#rev'+record.revision;
   shapeDiagnostics[k]=(shapeDiagnostics[k]||0)+1;continue;
  }
  fsById.set(clean(record.auditId),record);
 }
 for(const [id,sheet] of sheetById){
  const record=fsById.get(id);
  if(!record){problems.push({sourceRow:sheet.sourceRow,reason:'FIRESTORE_AUDIT_MISSING'});const st=statusCol<0?'':clean(sheet.row[statusCol])||'(empty)',key=removedIds.has(id)?st+' (removed in Firestore)':st;missingStatuses[key]=(missingStatuses[key]||0)+1;continue;}
  if(!same(record.snapshot.headers,sheetValues[0]))problems.push({sourceRow:sheet.sourceRow,reason:'HEADERS_MISMATCH'});
  else if(record.snapshot.sourceRow!=null&&record.snapshot.sourceRow!==sheet.sourceRow)problems.push({sourceRow:sheet.sourceRow,reason:'SOURCE_ROW_MOVED'});
  else if(!same(record.snapshot.row,sheet.row)){
   problems.push({sourceRow:sheet.sourceRow,reason:'ROW_CONTENT_MISMATCH'});
   const fsRow=record.snapshot.row;
   const width=Math.max(head.length,fsRow.length,sheet.row.length);
   for(let c=0;c<width;c++)if(cell(fsRow[c])!==cell(sheet.row[c])){const name=head[c]||'#'+c;mismatchColumns[name]=(mismatchColumns[name]||0)+1;}
  }
  else matched++;
  if(scopeDefaults&&same(record.snapshot.headers,sheetValues[0])){
   const h=head.map(x=>x.toLowerCase()).indexOf(TOTAL_HOURS_HEADER);
   if(h>=0&&cell(deriveTotalAuditHours20(record.snapshot.headers,record.snapshot.row,scopeDefaults)[h])!==cell(record.snapshot.row[h]))hoursRuleDiagnostics.STORED_HOURS_DIFFER_FROM_RULE++;
  }
 }
 for(const [id,record] of fsById)if(!sheetById.has(id))problems.push({sourceRow:record.snapshot?.sourceRow??null,reason:'FIRESTORE_AUDIT_NOT_IN_SHEET'});
 const reasons={};for(const p of problems)reasons[p.reason]=(reasons[p.reason]||0)+1;
 return {ready:problems.length===0&&matched===sheetById.size,sheetAudits:sheetById.size,firestoreAudits:fsById.size,matched,reasons,mismatchColumns,missingStatuses,...(scopeDefaults?{hoursRuleDiagnostics}:{}),shapeDiagnostics,problems:problems.slice(0,200)};
}

// Matches the lifecycle guard, not the normalized Grid comparison. Counts only:
// never return audit identifiers, row numbers, headers, or cell contents.
export function diagnoseCanonicalPlanningParity20(sheetValues,records,{formattedValues}={}){
 if(!Array.isArray(sheetValues)||!Array.isArray(sheetValues[0])||!Array.isArray(records))throw Error('GRID_STRICT_PARITY_INPUT_INVALID');
 const headers=sheetValues[0],idCol=headers.map(clean).indexOf('Audit ID');
 if(idCol<0)throw Error('GRID_PARITY_SHEET_SCHEMA_INVALID');
 const byId=new Map(),duplicateIds=new Set(),fsById=new Map(),duplicateFsIds=new Set(),removedIds=new Set();
 let formattedById,formattedDuplicates,formattedHeaders;
 if(formattedValues!==undefined){
  if(!Array.isArray(formattedValues)||!Array.isArray(formattedValues[0]))throw Error('GRID_STRICT_PARITY_INPUT_INVALID');
  formattedHeaders=formattedValues[0];
  const formattedIdCol=formattedHeaders.map(clean).indexOf('Audit ID');
  if(formattedIdCol<0)throw Error('GRID_PARITY_SHEET_SCHEMA_INVALID');
  formattedById=new Map();formattedDuplicates=new Set();
  for(const row of formattedValues.slice(1)){
   if(!Array.isArray(row))throw Error('GRID_STRICT_PARITY_INPUT_INVALID');
   const id=clean(row[formattedIdCol]);if(!id)continue;
   if(formattedById.has(id))formattedDuplicates.add(id);else formattedById.set(id,row);
  }
 }
 for(const row of sheetValues.slice(1)){
  if(!Array.isArray(row))throw Error('GRID_STRICT_PARITY_INPUT_INVALID');
  const id=clean(row[idCol]);if(!id)continue;
  if(byId.has(id))duplicateIds.add(id);else byId.set(id,row);
 }
 for(const record of records){
  if(!record)continue;
  if(record.removed===true){removedIds.add(clean(record.auditId));continue;}
  const id=clean(record.auditId);if(!id)continue;
  if(fsById.has(id))duplicateFsIds.add(id);else fsById.set(id,record);
 }
 const result={readOnly:true,writeAuthorized:false,consistentSnapshot:false,checked:0,matched:0,
  headerMismatch:0,rowMismatch:0,unsupported:0,duplicateSheetIds:duplicateIds.size,duplicateFirestoreIds:duplicateFsIds.size,
  missingFirestore:0,removedInFirestore:0,missingSheet:0,mismatchColumns:{},typeMismatchColumns:{}};
 if(formattedById)result.representationComparison={exactNumericTextOnly:0,equalDecimalValueOnly:0,otherDifferences:0,formattedSnapshotMismatch:0,formattedRowUnavailable:0,typeTransitionsByColumn:{}};
 for(const [id,row] of byId){
  if(duplicateIds.has(id)||duplicateFsIds.has(id))continue;
  if(!fsById.has(id)){if(removedIds.has(id))result.removedInFirestore++;else result.missingFirestore++;continue;}
  const snapshot=fsById.get(id).snapshot;
  if(!Array.isArray(snapshot?.headers)||!Array.isArray(snapshot?.row)){result.unsupported++;continue;}
  result.checked++;
  const preview={canonicalSnapshot:{headers},sourceRowBefore:row};
  if(canonicalPlanningRowMatches20(snapshot,preview)){result.matched++;continue;}
  if(!canonicalPlanningRowMatches20(snapshot,{...preview,sourceRowBefore:snapshot.row})){
   result.headerMismatch++;continue;
  }
  result.rowMismatch++;
  const before=snapshot.row.slice(),current=row.slice();
  while(before.length&&before.at(-1)==='')before.pop();
  while(current.length&&current.at(-1)==='')current.pop();
  let numericTextOnly=true,decimalValueOnly=true;
  for(let i=0;i<Math.max(before.length,current.length);i++){
   if(JSON.stringify(before[i])===JSON.stringify(current[i]))continue;
   const col=String(i+1);
   result.mismatchColumns[col]=(result.mismatchColumns[col]||0)+1;
   if(typeof before[i]!==typeof current[i])result.typeMismatchColumns[col]=(result.typeMismatchColumns[col]||0)+1;
   const a=before[i],b=current[i];
   const exactNumericText=typeof a==='number'&&Number.isFinite(a)&&typeof b==='string'&&String(a)===b||
    typeof b==='number'&&Number.isFinite(b)&&typeof a==='string'&&String(b)===a;
   if(!exactNumericText)numericTextOnly=false;
   const decimalA=decimalKey(a),decimalB=decimalKey(b);
   if(typeof a===typeof b||decimalA===null||decimalA!==decimalB)decimalValueOnly=false;
   if(formattedById){
    const transition=(typeof a==='string'&&typeof b==='number')?'stringToNumber':
     (typeof a==='number'&&typeof b==='string')?'numberToString':
     (typeof a==='string'&&typeof b==='boolean')?'stringToBoolean':
     (typeof a==='boolean'&&typeof b==='string')?'booleanToString':'other';
    const columns=result.representationComparison.typeTransitionsByColumn;
    if(!columns[col])columns[col]={};
    columns[col][transition]=(columns[col][transition]||0)+1;
   }
  }
  if(formattedById){
   const comparison=result.representationComparison,formattedRow=formattedById.get(id);
   if(!formattedRow||formattedDuplicates.has(id))comparison.formattedRowUnavailable++;
   else if(!canonicalPlanningRowMatches20(snapshot,{canonicalSnapshot:{headers:formattedHeaders},sourceRowBefore:formattedRow}))comparison.formattedSnapshotMismatch++;
   else if(numericTextOnly)comparison.exactNumericTextOnly++;
   else if(decimalValueOnly)comparison.equalDecimalValueOnly++;
   else comparison.otherDifferences++;
  }
 }
 for(const id of fsById.keys())if(!duplicateFsIds.has(id)&&!duplicateIds.has(id)&&!byId.has(id))result.missingSheet++;
 return result;
}

// Builds an in-memory what-if only. Matching current displays cannot prove
// historical cell types or authorize a Firestore change.
export function previewPlanningNumericRepresentation20(rawValues,formattedValues,records){
 if(!Array.isArray(rawValues)||!Array.isArray(rawValues[0])||!Array.isArray(formattedValues)||
    !Array.isArray(formattedValues[0])||!Array.isArray(records))throw Error('GRID_STRICT_PARITY_INPUT_INVALID');
 const rawHeaders=rawValues[0],formattedHeaders=formattedValues[0];
 const rawIdCol=rawHeaders.map(clean).indexOf('Audit ID'),formattedIdCol=formattedHeaders.map(clean).indexOf('Audit ID');
 if(rawIdCol<0||formattedIdCol<0)throw Error('GRID_PARITY_SHEET_SCHEMA_INVALID');
 const index=(values,idCol)=>{
  const rows=new Map(),duplicates=new Set();
  for(const row of values.slice(1)){
   if(!Array.isArray(row))throw Error('GRID_STRICT_PARITY_INPUT_INVALID');
   const id=clean(row[idCol]);if(!id)continue;
   if(rows.has(id))duplicates.add(id);else rows.set(id,row);
  }
  return {rows,duplicates};
 };
 const raw=index(rawValues,rawIdCol),formatted=index(formattedValues,formattedIdCol),seen=new Set(),duplicates=new Set();
 for(const record of records){
  const id=clean(record?.auditId);if(!id)continue;
  if(seen.has(id))duplicates.add(id);else seen.add(id);
 }
 let eligible=0,blocked=0;const blockedFieldColumns={};
 const projectedRecords=records.map(record=>{
  if(!record||record.removed===true)return record;
  const id=clean(record.auditId),snapshot=record.snapshot,r=raw.rows.get(id),f=formatted.rows.get(id);
  if(!id||duplicates.has(id)||raw.duplicates.has(id)||formatted.duplicates.has(id)||!r||!f||
     !Array.isArray(snapshot?.headers)||!Array.isArray(snapshot?.row)){blocked++;return record;}
  const preview=sourceRowBefore=>({canonicalSnapshot:{headers:rawHeaders},sourceRowBefore});
  if(!canonicalPlanningRowMatches20(snapshot,{canonicalSnapshot:{headers:formattedHeaders},sourceRowBefore:f})||
     !canonicalPlanningRowMatches20(snapshot,preview(snapshot.row))){blocked++;return record;}
  if(JSON.stringify(trimEnd(snapshot.row))===JSON.stringify(trimEnd(r)))return record;
  const before=snapshot.row.slice(),current=r.slice();
  while(before.length&&before.at(-1)==='')before.pop();
  while(current.length&&current.at(-1)==='')current.pop();
  const row=snapshot.row.slice();let rejected=false;
  for(let i=0;i<Math.max(before.length,current.length);i++){
   const a=before[i],b=current[i];if(JSON.stringify(a)===JSON.stringify(b))continue;
   const field=clean(snapshot.headers[i]);
   const allowed=/^Duration SCOPE_\d+$/i.test(field)||field.toLowerCase()===TOTAL_HOURS_HEADER;
   const oldDecimal=decimalKey(a),newDecimal=decimalKey(b);
   if(!allowed||typeof a!=='string'||typeof b!=='number'||oldDecimal===null||oldDecimal!==newDecimal){
    const column=String(i+1);blockedFieldColumns[column]=(blockedFieldColumns[column]||0)+1;rejected=true;continue;
   }
   row[i]=b;
  }
  if(rejected){blocked++;return record;}
  eligible++;
  return {...record,snapshot:{...snapshot,row}};
 });
 return {eligible,blocked,blockedFieldColumns,projectedRecords};
}
