import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runCandidateCapture20} from './ams-dev-availability-capture-probe.mjs';

function fakeModules(){
 return {
  createAvailabilityWorkbookVersionReader20:()=>async()=>'1',
  createAvailabilityFirestoreSnapshot20:()=>async()=>({planning:{items:[{secret:'audit'}]},targets:{items:[{secret:'target'}]}}),
  captureVersionedAvailabilitySheets20:async({readVersion,readAvailability,readRoster,readFirestoreSnapshot})=>{
   const before=await readVersion();
   const [availability,roster,firestore]=await Promise.all([readAvailability(),readRoster(),readFirestoreSnapshot()]);
   assert.equal(await readVersion(),before);
   return {availability:{items:availability},roster:{items:roster},firestore};
  },
  normalizeAvailabilityDefaultsCapture20:()=>({
   roster:[{auditorId:'auditor-1'}],
   availability:[
    {Auditor_UID:'',Date:'2026-01-01'},{Auditor_UID:'',Date:'2026-01-01'},
    {Auditor_UID:'auditor-1',Date:'2026-01-02'},{Auditor_UID:'auditor-1',Date:'2026-01-02'},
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
 assert.deepEqual(result.availabilityDiagnostics,{uidIssues:{blank:2,invalid:0,unknown:1},duplicateRows:{known:1,unresolved:1}});
 assert.equal(JSON.stringify(result).includes('secret'),false);
});
test('rejects Sheets responses beyond the capture bounds',async()=>{
 const fetchImpl=async()=>new Response(JSON.stringify({values:Array.from({length:500},()=>['row'])}));
 await assert.rejects(runCandidateCapture20({spreadsheetId:'sheet-id',getToken:async()=>'token',modules:fakeModules(),fetchImpl}),/CAPTURE_SHEETS_INVALID_OR_LIMIT/);
});
