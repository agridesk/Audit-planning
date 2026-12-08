import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
const start=source.indexOf('async function managerGridSources20(loaded){');
const end=source.indexOf('async function managerOpenRead(',start);
assert.ok(start>=0&&end>start,'manager Firestore source helper must exist');
const helper=source.slice(start,end);

{
 const sheetRanges=[];
 const managerGridSources20=new Function('firestoreGridAuditSource20','firestoreGridReferenceSource20',
  'buildPlanningValuesFromAudits20','sheetsBatchGet','clean','console',
  helper+';return managerGridSources20;')(
   ()=>async()=>[{auditId:'canonical-audit'}],()=>null,
   records=>[['Audit ID'],...records.map(x=>[x.auditId])],
   async ranges=>{sheetRanges.push(...ranges);return ranges.map(range=>({values:[[range]]}));},
   value=>String(value||''),{error(){throw Error('unexpected fallback')}}
  );
 const result=await managerGridSources20(null);
 assert.equal(result.gridSource,'FIRESTORE');
 assert.deepEqual(result.vr[0].values,[['Audit ID'],['canonical-audit']]);
 assert.equal(sheetRanges.some(range=>range.indexOf('Audit planning!')===0),false);
}

{
 const sheetRanges=[];
 const managerGridSources20=new Function('firestoreGridAuditSource20','firestoreGridReferenceSource20',
  'buildPlanningValuesFromAudits20','sheetsBatchGet','clean','console',
  helper+';return managerGridSources20;')(
   ()=>async()=>{throw Error('synthetic Firestore outage');},()=>null,()=>[],
   async ranges=>{sheetRanges.push(...ranges);return ranges.map(range=>({values:[[range]]}));},
   value=>String(value||''),{error(){}}
  );
 await assert.rejects(()=>managerGridSources20(null),/GRID_FIRESTORE_SOURCE_UNAVAILABLE/);
 assert.equal(sheetRanges.some(range=>range.indexOf('Audit planning!')===0),false,
  'an active Firestore read failure cannot request stale Sheets planning rows');
}

assert.match(source,/const combined=firestoreSource\?\[\{values:buildPlanningValuesFromAudits20\(await firestoreSource\(\)\)\},\.\.\.result\]:result;/,
 'manager enrichment must replace its planning snapshot with the active Firestore source');
assert.match(source,/const firestoreSource=firestoreGridAuditSource20\(\);[\s\S]{0,350}ranges=firestoreSource\s*\?/,
 'auditor Grid must omit the Sheets planning range while Firestore is active');
assert.match(source,/const vr=firestoreSource\s*\?\[\{values:buildPlanningValuesFromAudits20\(await firestoreSource\(\)\)\},\.\.\.sheetValues\]/,
 'auditor Grid must compose its planning rows from Firestore');
console.log('Planning Grid authority: active Firestore never falls back to stale Sheets planning rows');
