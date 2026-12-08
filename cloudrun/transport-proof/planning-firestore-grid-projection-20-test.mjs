import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {buildPlanningValuesFromAudits20,comparePlanningGridSources20,compareManagerGridOutputs20,diagnoseCanonicalPlanningParity20,previewPlanningNumericRepresentation20,createVersionedPlanningAuditSource20,deriveTotalAuditHours20,listAllPlanningAudits20,scopeDefaultHours20} from './planning-firestore-grid-projection-20.js';

const headers=['Audit ID','Company','Status','Planning JSON'];
const audit=(auditId,sourceRow,row,extra={})=>({auditId,revision:0,snapshot:{auditId,sourceRow,headers,row},...extra});
const records=[
 audit('B',3,['B','Co B','Accepted','{}','']),
 audit('A',2,['A','Co A','Pending Planning']),
 audit('X',4,['X','gone','Completed'],{removed:true})
];

// Rows ordered by original sheet row, removed audits excluded, trailing blanks trimmed.
assert.deepEqual(buildPlanningValuesFromAudits20(records),[headers,['A','Co A','Pending Planning'],['B','Co B','Accepted','{}']]);
assert.throws(()=>buildPlanningValuesFromAudits20([audit('A',2,['A']),audit('B',2,['B'])]),/GRID_FIRESTORE_SOURCE_ROW_DUPLICATE/);
assert.throws(()=>buildPlanningValuesFromAudits20([audit('A',2,['A']),{auditId:'B',snapshot:{auditId:'B',sourceRow:3,headers:['Other'],row:['B']}}]),/GRID_FIRESTORE_HEADERS_DIVERGENT/);
assert.throws(()=>buildPlanningValuesFromAudits20([{auditId:'C',snapshot:{auditId:'C',status:'Approved'}}]),/GRID_FIRESTORE_SNAPSHOT_SHAPE_UNSUPPORTED/);
// Parity reports may skip unsupported legacy snapshots; the default stays strict.
assert.deepEqual(buildPlanningValuesFromAudits20([...records,{auditId:'C',snapshot:{auditId:'C',status:'Approved'}}],{skipUnsupportedShapes:true}),[headers,['A','Co A','Pending Planning'],['B','Co B','Accepted','{}']]);
assert.throws(()=>buildPlanningValuesFromAudits20([]),/GRID_FIRESTORE_EMPTY/);
// Firestore-first audits without a Sheets row follow legacy rows, ordered by Audit ID.
assert.deepEqual(buildPlanningValuesFromAudits20([audit('Q',undefined,['Q']),audit('P',undefined,['P']),audit('A',2,['A'])]).slice(1),[['A'],['P'],['Q']]);
assert.deepEqual(buildPlanningValuesFromAudits20([audit('A',2,['A']),audit('D',5,['D'])]).slice(1),[['A'],[],[],['D']],'sheet row positions are preserved');
assert.equal(comparePlanningGridSources20([headers,['A','Co A','Pending Planning']],[audit('A',undefined,['A','Co A','Pending Planning'])]).ready,true);
const hoursDrift=comparePlanningGridSources20([['Audit ID','SCOPE_01','Total audit time in hours'],['A','x','3']],
 [{auditId:'A',revision:0,snapshot:{auditId:'A',sourceRow:2,headers:['Audit ID','SCOPE_01','Total audit time in hours'],row:['A','x','3']}}],
 {scopeDefaults:scopeDefaultHours20([['SlotKey','Default_hours'],['SCOPE_01','4']])});
// Stored hours are authoritative: a rule difference is reported, but parity stays ready.
assert.equal(hoursDrift.ready,true);
assert.deepEqual(hoursDrift.hoursRuleDiagnostics,{STORED_HOURS_DIFFER_FROM_RULE:1});
assert.deepEqual(comparePlanningGridSources20([headers],[...records,{auditId:'M',revision:0,lastOperationId:'o',snapshot:{auditId:'M',status:'Approved'}}]).shapeDiagnostics,{'auditId|status#op#rev0':1});

// Parity: identical sources are ready; every drift class is reported by row number only.
const sheet=[headers,['A','Co A','Pending Planning'],['B','Co B','Accepted','{}']];
const same=comparePlanningGridSources20(sheet,records);
assert.equal(same.ready,true);assert.equal(same.matched,2);assert.deepEqual(same.problems,[]);
const drift=comparePlanningGridSources20([headers,['A','Co A','Approved'],['B','Co B','Accepted','{}'],['N','Co N','Pending Planning']],[...records,audit('Z',9,['Z','Co Z','Approved'])]);
assert.equal(drift.ready,false);
assert.deepEqual(drift.reasons,{ROW_CONTENT_MISMATCH:1,FIRESTORE_AUDIT_MISSING:1,FIRESTORE_AUDIT_NOT_IN_SHEET:1});
assert.deepEqual(drift.mismatchColumns,{Status:1});
assert.deepEqual(drift.missingStatuses,{'Pending Planning':1});
assert.ok(drift.problems.every(p=>Object.keys(p).sort().join()==='reason,sourceRow'));
assert.ok(!JSON.stringify(drift).includes('Co '),'parity report must not contain business data');

// The lifecycle guard is stricter than Grid parity: a numeric cell and its
// formatted string may compare equal in Grid while blocking the transaction.
const strictHeaders=['Audit ID','Company','Hours'];
const strictRows=[strictHeaders,['A','Example','4'],['B','Other','5']];
const strictRecords=[
 {auditId:'A',snapshot:{headers:strictHeaders,row:['A','Example',4]}},
 {auditId:'B',snapshot:{headers:strictHeaders,row:['B','Other','5','']}}
];
assert.equal(comparePlanningGridSources20(strictRows,strictRecords).ready,true);
const strict=diagnoseCanonicalPlanningParity20(strictRows,strictRecords);
assert.deepEqual(strict,{readOnly:true,writeAuthorized:false,consistentSnapshot:false,checked:2,matched:1,
 headerMismatch:0,rowMismatch:1,unsupported:0,duplicateSheetIds:0,duplicateFirestoreIds:0,
 missingFirestore:0,removedInFirestore:0,missingSheet:0,mismatchColumns:{3:1},typeMismatchColumns:{3:1}});
assert.doesNotMatch(JSON.stringify(strict),/Example|Other|"A"|"B"/);
const extra=diagnoseCanonicalPlanningParity20(
 [strictHeaders,['A','Example','4'],['A','duplicate','4'],['B','Other','5'],['C','Third','7'],['D','Fourth','8']],
 [...strictRecords,{auditId:'B',snapshot:{headers:strictHeaders,row:['B','Other','5']}},
  {auditId:'C',snapshot:{headers:['Other'],row:['C']}},{auditId:'D',snapshot:{status:'Approved'}}]);
assert.equal(extra.duplicateSheetIds,1);
assert.equal(extra.duplicateFirestoreIds,1);
assert.equal(extra.headerMismatch,1);
assert.equal(extra.unsupported,1);
assert.equal(extra.checked,1);
const missing=diagnoseCanonicalPlanningParity20(
 [strictHeaders,['A','Example','4'],['E','Removed','1'],['F','Absent','2']],
 [...strictRecords,{auditId:'E',removed:true}]);
assert.equal(missing.removedInFirestore,1);
assert.equal(missing.missingFirestore,1);
assert.equal(missing.missingSheet,1);
assert.throws(()=>diagnoseCanonicalPlanningParity20([],[]),/GRID_STRICT_PARITY_INPUT_INVALID/);

// Classification is diagnostic only: equal numeric text is not proof of unchanged history.
const threeWayHeaders=['Audit ID','Company','Hours','Extra'];
const formatted=[threeWayHeaders,['A','private-a','4',''],['B','private-b','4.0',''],
 ['C','private-c','7',''],['D','private-d','8',''],['D','duplicate','8',''],
 ['E','private-e','9',''],['F','private-f','10','keep']];
const raw=[threeWayHeaders,['A','private-a',4],['B','private-b',4],['C','private-c',7],
 ['D','private-d',8],['E','private-e',9],['F','private-f',10,'changed']];
const snapshots=[
 {auditId:'A',snapshot:{headers:threeWayHeaders,row:['A','private-a','4']}},
 {auditId:'B',snapshot:{headers:threeWayHeaders,row:['B','private-b','4.0']}},
 {auditId:'C',snapshot:{headers:threeWayHeaders,row:['C','different','7']}},
 {auditId:'D',snapshot:{headers:threeWayHeaders,row:['D','private-d','8']}},
 {auditId:'E',snapshot:{headers:threeWayHeaders,row:['E','private-e','9']}},
 {auditId:'F',snapshot:{headers:threeWayHeaders,row:['F','private-f','10','keep']}}
];
const classified=diagnoseCanonicalPlanningParity20(raw,snapshots,{formattedValues:formatted});
assert.equal(classified.rowMismatch,6);
assert.deepEqual(classified.representationComparison,{exactNumericTextOnly:2,equalDecimalValueOnly:1,otherDifferences:1,
 formattedSnapshotMismatch:1,formattedRowUnavailable:1,typeTransitionsByColumn:{2:{other:1},3:{stringToNumber:6},4:{other:1}}});
assert.equal(classified.writeAuthorized,false);assert.equal(classified.consistentSnapshot,false);
assert.doesNotMatch(JSON.stringify(classified),/private|"duplicate"|"A"|"B"/);
const noFormatted=diagnoseCanonicalPlanningParity20(raw,snapshots,{formattedValues:[threeWayHeaders]});
assert.equal(noFormatted.representationComparison.formattedRowUnavailable,6);
assert.throws(()=>diagnoseCanonicalPlanningParity20(raw,snapshots,{formattedValues:[['Wrong']]}),/GRID_PARITY_SHEET_SCHEMA_INVALID/);
const decimalsHead=['Audit ID','Hours'];
const decimalsFormatted=[decimalsHead,['P','4,50'],['Q','0.10000000000000001'],['R','0.00000010']];
const decimalsRaw=[decimalsHead,['P',4.5],['Q',0.1],['R',1e-7]];
const decimalRecords=decimalsFormatted.slice(1).map(row=>({auditId:row[0],snapshot:{headers:decimalsHead,row}}));
const decimals=diagnoseCanonicalPlanningParity20(decimalsRaw,decimalRecords,{formattedValues:decimalsFormatted});
assert.equal(decimals.representationComparison.equalDecimalValueOnly,1,'comma decimals and trailing zeros are classified without rounding');
assert.equal(decimals.representationComparison.otherDifferences,2,'rounding and exponent notation remain unresolved');

// In-memory what-if converts only explicit hours fields; non-hours and any
// uncertain row are blocked. Input snapshots and source rows remain untouched.
const whatHead=['Audit ID','Company','Duration SCOPE_01','Total audit time in hours'];
const whatFormatted=[whatHead,['A','private-a','4,50','4,50'],['B','123','2,00','2,00'],['C','private-c','8,00','8,00']];
const whatRaw=[whatHead,['A','private-a',4.5,4.5],['B',123,2,2],['C','changed',8,8]];
const whatRecords=whatFormatted.slice(1).map(row=>({auditId:row[0],snapshot:{headers:whatHead,row:row.slice()}}));
const oldRecords=structuredClone(whatRecords),oldRaw=structuredClone(whatRaw);
const what=previewPlanningNumericRepresentation20(whatRaw,whatFormatted,whatRecords);
assert.equal(what.eligible,1);assert.equal(what.blocked,2);assert.deepEqual(what.blockedFieldColumns,{2:2});
assert.deepEqual(what.projectedRecords[0].snapshot.row,['A','private-a',4.5,4.5]);
assert.deepEqual(what.projectedRecords[1],whatRecords[1]);
assert.deepEqual(what.projectedRecords[2],whatRecords[2]);
assert.deepEqual(whatRecords,oldRecords);assert.deepEqual(whatRaw,oldRaw);
assert.equal(diagnoseCanonicalPlanningParity20(whatRaw,what.projectedRecords).matched,1);
const duplicateWhat=previewPlanningNumericRepresentation20([whatHead,whatRaw[1],whatRaw[1]],whatFormatted,[whatRecords[0]]);
assert.equal(duplicateWhat.eligible,0);assert.equal(duplicateWhat.blocked,1);
const unsafeWhatCases=[
 {raw:[whatHead,whatRaw[1]],formatted:[whatHead],records:[whatRecords[0]]},
 {raw:[['Audit ID','Company','Different','Total audit time in hours'],whatRaw[1]],formatted:whatFormatted,records:[whatRecords[0]]},
 {raw:[whatHead,whatRaw[1]],formatted:[whatHead,['A','changed','4,50','4,50']],records:[whatRecords[0]]},
 {raw:[whatHead,whatRaw[1]],formatted:whatFormatted,records:[whatRecords[0],whatRecords[0]]},
 {raw:[whatHead,['A','private-a',4.5000000001,4.5]],formatted:whatFormatted,records:[whatRecords[0]]}
];
for(const testCase of unsafeWhatCases){
 const result=previewPlanningNumericRepresentation20(testCase.raw,testCase.formatted,testCase.records);
 assert.equal(result.eligible,0);assert.ok(result.blocked>0);
 assert.deepEqual(result.projectedRecords,testCase.records);
}
const tombstone={...whatRecords[0],removed:true};
const removedWhat=previewPlanningNumericRepresentation20(whatRaw,whatFormatted,[tombstone]);
assert.equal(removedWhat.eligible,0);assert.deepEqual(removedWhat.projectedRecords,[tombstone]);

// Execute the actual DEV route with fake read-only dependencies.
const server=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
const readerStart=server.indexOf('async function readPlanningRows(');
const readerEnd=server.indexOf('async function verifyUncertainPlanningLeaseInSheets(',readerStart);
assert.ok(readerStart>=0&&readerEnd>readerStart);
const requests=[];
const reader=vm.runInNewContext('('+server.slice(readerStart,readerEnd).trim()+')',{
 URL,spreadsheet:'synthetic',getToken:async()=> 'synthetic',fetch:async(url,options)=>{
  requests.push({url:new URL(url),method:options.method||'GET'});
  return {ok:true,json:async()=>({values:strictRows})};
 }
});
await reader();await reader({unformatted:true});
assert.equal(requests[0].method,'GET');
assert.equal(requests[0].url.searchParams.has('valueRenderOption'),false);
assert.equal(requests[1].method,'GET');
assert.equal(requests[1].url.searchParams.get('valueRenderOption'),'UNFORMATTED_VALUE');
assert.equal(requests[1].url.searchParams.get('dateTimeRenderOption'),'FORMATTED_STRING');
const routeStart=server.indexOf("if(req.method==='GET'&&u.pathname==='/api/v1/planning/grid-firestore-parity')");
const routeEnd=server.indexOf("// DEV one-off: legacy Model C snapshots",routeStart);
assert.ok(routeStart>=0&&routeEnd>routeStart);
let reads=[];
const routeContext={
 runtime:{isDev:true},planningAtomicStore:{},session:async req=>req.actor,spreadsheet:'synthetic',
 getToken:async()=> 'synthetic',fetch:async(url,options)=>{
  assert.equal(options.method,undefined);return {ok:true,json:async()=>({values:[[]]})};
 },
 readPlanningRows:async options=>{reads.push(options?.unformatted===true?'unformatted':'formatted');return strictRows;},
 listAllPlanningAudits20:async()=>strictRecords,scopeDefaultHours20:()=>new Map(),
 comparePlanningGridSources20,diagnoseCanonicalPlanningParity20,previewPlanningNumericRepresentation20,buildPlanningValuesFromAudits20,
 managerGridBuilder20:()=>null,compareManagerGridOutputs20,gridFirestoreReadEnabled:false
};
const route=vm.runInNewContext('(async (req,res,u)=>{'+server.slice(routeStart,routeEnd)+'})',routeContext);
const invoke=async(actor,query='')=>{
 const res={writeHead(status){this.status=status;},end(body){this.body=body?JSON.parse(body):null;}};
 await route({method:'GET',actor},res,new URL('https://example.test/api/v1/planning/grid-firestore-parity'+query));
 return res;
};
assert.equal((await invoke(null,'?strict=1')).status,401);
assert.equal((await invoke({role:'auditor'},'?strict=1')).status,403);
assert.equal(reads.length,0);
const regular=await invoke({role:'manager'});
assert.equal(regular.status,200);assert.equal(regular.body.strictLifecycleParity,undefined);
assert.deepEqual(reads,['formatted']);
reads=[];
const detailed=await invoke({role:'manager'},'?strict=1');
assert.equal(detailed.status,200);
assert.deepEqual(reads,['formatted','unformatted']);
assert.deepEqual(detailed.body.strictLifecycleParity,diagnoseCanonicalPlanningParity20(strictRows,strictRecords,{formattedValues:strictRows}));
assert.deepEqual(detailed.body.numericSnapshotWhatIf,{readOnly:true,writeAuthorized:false,cutoverAuthorized:false,consistentSnapshot:false,
 eligible:0,blocked:1,blockedFieldColumns:{},strictChecked:2,strictMatched:1,strictRowMismatch:1,strictHeaderMismatch:0,managerGrid:{status:'NOT_CHECKED'}});
assert.equal(detailed.body.ready,true,'strict diagnostics do not redefine existing parity');
routeContext.readPlanningRows=async options=>options?.unformatted?whatRaw:whatFormatted;
routeContext.listAllPlanningAudits20=async()=>whatRecords;
routeContext.managerGridBuilder20=()=>values=>({rows:values.slice(1).map(row=>({auditId:row[0],hours:String(row[2])}))});
const outputChange=await invoke({role:'manager'},'?strict=1');
assert.equal(outputChange.body.numericSnapshotWhatIf.eligible,1);
assert.deepEqual(outputChange.body.numericSnapshotWhatIf.blockedFieldColumns,{2:2});
assert.equal(outputChange.body.numericSnapshotWhatIf.managerGrid.status,'CHECKED');
assert.equal(outputChange.body.numericSnapshotWhatIf.managerGrid.ready,false,'what-if must surface changed manager output');
assert.doesNotMatch(JSON.stringify(outputChange.body.numericSnapshotWhatIf),/private|"A"|"B"/);
routeContext.runtime.isDev=false;
assert.equal((await invoke({role:'manager'},'?strict=1')).status,404);

// Pagination is bounded and fails closed when truncated.
const pages={'':{audits:[records[0]],nextPageToken:'p2'},p2:{audits:[records[1]],nextPageToken:null}};
const calls=[];
const store={async listAudits({pageSize,pageToken}){calls.push([pageSize,pageToken]);return pages[pageToken];}};
assert.equal((await listAllPlanningAudits20(store)).length,2);
assert.deepEqual(calls,[[200,''],[200,'p2']]);
await assert.rejects(()=>listAllPlanningAudits20({async listAudits(){return {audits:[],nextPageToken:'again'};}},{maxPages:3}),/GRID_FIRESTORE_SCAN_TRUNCATED/);

// Derived "Total audit time in hours" follows GAS AuditTimeV5: overrides win, else Config_Scopes defaults.
const scopeHead=['Audit ID','SCOPE_01','SCOPE_02','Duration SCOPE_02','Total audit time in hours'];
const defaults=scopeDefaultHours20([['SlotKey','Default_hours'],['SCOPE_01','4'],['SCOPE_02','2,5']]);
assert.equal(defaults.get('SCOPE_02'),2.5);
const defaultsDot=scopeDefaultHours20([['SlotKey','Default_hours'],['SCOPE_01','4'],['SCOPE_02','2.5']]);
assert.deepEqual(deriveTotalAuditHours20(scopeHead,['A','x','x','','1'],defaultsDot),['A','x','x','',6.5]);
assert.deepEqual(deriveTotalAuditHours20(scopeHead,['A','x','X','3','1'],defaultsDot),['A','x','X','3',7]);
assert.throws(()=>scopeDefaultHours20([['Other']]),/GRID_CONFIG_SCOPES_SCHEMA_INVALID/);
const stale=[{auditId:'A',revision:0,snapshot:{auditId:'A',sourceRow:2,headers:scopeHead,row:['A','x','','','4']}}];
const changedSheet=[scopeHead,['A','x','','','5,5']];
assert.deepEqual(comparePlanningGridSources20(changedSheet,stale).mismatchColumns,{'Total audit time in hours':1});
const rederived=comparePlanningGridSources20(changedSheet,stale,{scopeDefaults:scopeDefaultHours20([['SlotKey','Default_hours'],['SCOPE_01','5.5']])});
assert.equal(rederived.ready,false,'a stale snapshot is never hidden by read-time derivation');
assert.deepEqual(buildPlanningValuesFromAudits20(stale)[1],['A','x','','','4']);
const gridCmp=compareManagerGridOutputs20({rows:[{auditId:'A',company:'Co',requiredHours:4},{auditId:'B',company:'Co'}]},{rows:[{auditId:'A',company:'Co',requiredHours:5},{auditId:'C'}]});
assert.deepEqual(gridCmp,{ready:false,gridRowsSheet:2,gridRowsFirestore:2,gridMatched:0,gridMissing:1,gridExtra:1,gridDiffFields:{requiredHours:1}});
assert.equal(compareManagerGridOutputs20({rows:[{auditId:'A',x:1}]},{rows:[{auditId:'A',x:1}]}).ready,true);
{
 // Versioned source: exact per call, refetches only changed/new docs, drops deleted ones.
 const db=new Map([['A',{t:'1',v:{auditId:'A',revision:0}}],['B',{t:'1',v:{auditId:'B',revision:0}}]]);let fetched=[];
 const fake={async listAuditVersions({pageToken}){const all=[...db].map(([auditId,d])=>({auditId,updateTime:d.t}));return pageToken?{versions:all.slice(1),nextPageToken:null}:{versions:all.slice(0,1),nextPageToken:all.length>1?'p':null};},
  async batchGetAudits(ids){fetched.push(...ids);return ids.filter(id=>db.has(id)).map(id=>({auditId:id,updateTime:db.get(id).t,value:structuredClone(db.get(id).v)}));}};
 const read=createVersionedPlanningAuditSource20(fake);
 assert.deepEqual((await read()).map(r=>r.auditId),['A','B']);assert.deepEqual(fetched,['A','B']);
 fetched=[];assert.equal((await read()).length,2);assert.deepEqual(fetched,[],'unchanged docs are served from cache');
 db.set('B',{t:'2',v:{auditId:'B',revision:1}});db.delete('A');db.set('C',{t:'1',v:{auditId:'C',revision:0}});
 const third=await read();assert.deepEqual(fetched.sort(),['B','C']);
 assert.deepEqual(third.map(r=>[r.auditId,r.revision]),[['B',1],['C',0]]);
 assert.throws(()=>{third[0].revision=9;},TypeError,'cached values are immutable');
 const truncated=createVersionedPlanningAuditSource20({async listAuditVersions(){return {versions:[],nextPageToken:'x'};},async batchGetAudits(){return [];}},{maxPages:2});
 await assert.rejects(truncated,/GRID_FIRESTORE_SCAN_TRUNCATED/);
}console.log('planning-firestore-grid-projection-20-test: ok');
