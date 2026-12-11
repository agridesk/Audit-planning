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

{
 const start=source.indexOf('async function managerEnrichmentSource20(email){');
 const end=source.indexOf('\n}',start)+2;
 const references=['scope','company','auditor'].map(name=>({values:[[name]]}));
 const obligations=['obligation','link'].map(name=>({values:[[name]]}));
 let fail=false;
 const enrich=new Function('firestoreGridAuditSource20','firestoreGridReferenceSource20',
  'firestoreGridObligationSource20','buildPlanningValuesFromAudits20','sheetsBatchGet','managerOpenRead',
  source.slice(start,end)+';return managerEnrichmentSource20;')(
   ()=>async()=>[{auditId:'canonical-audit'},{auditId:'removed-audit',removed:true}],
   ()=>async()=>references,
   ()=>async ids=>{
    assert.deepEqual(ids,['canonical-audit']);
    if(fail)throw Error('obligation read failed');
    return obligations;
   },
   ()=>[['planning']],
   async()=>assert.fail('native manager enrichment attempted a Sheets read'),
   async(_email,loaded)=>{assert.deepEqual(loaded,[{values:[['planning']]},...references]);return {};}
  );
 const result=await enrich('manager@example.test');
 assert.equal(result.base.gridSource,'FIRESTORE');
 assert.equal(result.base.gridTimings.referenceSource,'FIRESTORE');
 assert.deepEqual(result.datasets,['planning','scope','auditor','obligation','link'].map(name=>[[name]]));
 fail=true;
 await assert.rejects(enrich('manager@example.test'),/obligation read failed/);
}
assert.match(source,/const firestoreSource=firestoreGridAuditSource20\(\);[\s\S]{0,350}ranges=firestoreSource\s*\?/,
 'auditor Grid must omit the Sheets planning range while Firestore is active');
assert.match(source,/if\(firestoreSource&&process\.env\.AMS_RUNTIME_ENV==='DEV'\)\{[\s\S]*?readBase\(\{includePreassignment:true\}\)[\s\S]*?vr=\[planning,scopes,companies,auditors,history,/,
 'DEV auditor Grid must read planning and history from the Firestore toolkit source');
console.log('Planning Grid authority: active Firestore never falls back to stale Sheets planning rows');
