import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runCandidateCapture20} from './ams-dev-availability-capture-probe.mjs';

function fakeModules(){
 return {
  createAvailabilityWorkbookVersionReader20:()=>async()=>'1',
  createAvailabilityFirestoreSnapshot20:()=>async()=>({planning:{items:[{
   auditId:'audit-1',auditorId:'auditor-1',snapshot:{status:'Accepted'},
   blocks:[{date:'2026-01-01',start:'09:00',end:'10:00'}],secret:'audit'
  }]},targets:{items:[{secret:'target'}]}}),
  captureVersionedAvailabilitySheets20:async({readVersion,readAvailability,readRoster,readFirestoreSnapshot})=>{
   const before=await readVersion();
   const [availability,roster,firestore]=await Promise.all([readAvailability(),readRoster(),readFirestoreSnapshot()]);
   assert.equal(await readVersion(),before);
   return {availability:{items:availability},roster:{items:roster},firestore};
  },
  normalizeAvailabilityDefaultsCapture20:()=>({
   roster:[{auditorId:'auditor-1'}],
   availability:[
    {Auditor_UID:'',Date:'2026-01-01',Audit_ID_1:'audit-1',First_Audit_Start_Time:'09:00',First_Audit_End_Time:'10:00'},
    {Auditor_UID:'',Date:'2026-01-01'},
    {Auditor_UID:'auditor-1',Date:'2026-01-02',Available:'YES'},{Auditor_UID:'auditor-1',Date:'2026-01-02',Available:'NO'},
    {Auditor_UID:'unknown',Date:'2026-01-03'}
   ],
   issues:[{source:'planning',code:'AUDIT_DEFAULTS_PROTECTION_UNPROVEN',count:1}]
  })
 };
}
test('reports only counts and aggregate issues, never captured records',async()=>{
 const fetchImpl=async()=>new Response(JSON.stringify({values:[['secret']]}));
 const result=await runCandidateCapture20({spreadsheetId:'sheet-id',getToken:async()=>'token',modules:fakeModules(),fetchImpl});
 assert.equal(result.writerFenceVerified,false);
 assert.deepEqual(result.documents,[]);
 assert.equal(result.rowCounts.planning,1);
 assert.deepEqual(result.availabilityDiagnostics,{uidIssues:{blank:2,invalid:0,unknown:1},duplicateRows:{known:1,unresolved:1},
  blankUidAuditRefs:{withAudit:1,withoutAudit:1},knownDuplicates:{same:0,conflicting:1},
  auditIdentityCandidates:{exact:1,unproven:0}});
 assert.equal(JSON.stringify(result).includes('secret'),false);
});
test('rejects Sheets responses beyond the capture bounds',async()=>{
 const fetchImpl=async()=>new Response(JSON.stringify({values:Array.from({length:500},()=>['row'])}));
 await assert.rejects(runCandidateCapture20({spreadsheetId:'sheet-id',getToken:async()=>'token',modules:fakeModules(),fetchImpl}),/CAPTURE_SHEETS_INVALID_OR_LIMIT/);
});
test('never treats an unverified canonical audit as identity evidence',async()=>{
 const modules=fakeModules();
 const snapshot=modules.createAvailabilityFirestoreSnapshot20();
 modules.createAvailabilityFirestoreSnapshot20=()=>async()=>{
  const result=await snapshot();
  result.planning.items[0].snapshot.legacyUnverified=true;
  return result;
 };
 const fetchImpl=async()=>new Response(JSON.stringify({values:[['header']]}));
 const result=await runCandidateCapture20({spreadsheetId:'sheet-id',getToken:async()=>'token',modules,fetchImpl});
 assert.deepEqual(result.availabilityDiagnostics.auditIdentityCandidates,{exact:0,unproven:1});
});
