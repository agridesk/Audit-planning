import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const r4=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
const r5=readFileSync(new URL('./server-r5.js',import.meta.url),'utf8');
const ui=readFileSync(new URL('./manager-portal.js',import.meta.url),'utf8');
const html=readFileSync(new URL('./manager-portal.html',import.meta.url),'utf8');
const entry=readFileSync(new URL('../../EntryV5.js',import.meta.url),'utf8');
const login=readFileSync(new URL('../../LoginV5.html',import.meta.url),'utf8');
const handoff=readFileSync(new URL('../../zzz_ExternalAuditorPlanningSessionHandoff.js',import.meta.url),'utf8');

const checks=[
  [entry,"auditorgrid2"],
  [handoff,"action==='auditorgrid2'"],
  [handoff,"AUDITOR_PORTAL_SESSION"],
  [login,'"auditorgrid2"'],
  [r5,"AUDITOR_PORTAL_SESSION"],
  [r5,"location:'/'"],
  [r4,"async function auditorOpenRead"],
  [r4,"async function auditorArchivedRead"],
  [r4,"v211ActorCapabilities"],
  [r4,"rotationReadFromLoaded"],
  [r4,"role==='auditor'?await auditorOpenRead"],
  [html,'id="portalTitle">Audit Grid 2.0'],
  [ui,'var actorRole="Manager"'],
  [ui,'Auditor · Audit Grid 2.0'],
  [ui,"msg.type==='PLANNING_SAVED_V5'"],
  [ui,'if(String(actorRole).toLowerCase()==="auditor")return Promise.resolve()']
];

for(const [source,needle] of checks)assert.ok(source.includes(needle),needle);
const auditorGrid=r4.slice(r4.indexOf('async function auditorOpenRead'),r4.indexOf('function managerArchived('));
const nativeStart=auditorGrid.indexOf("if(firestoreSource&&(process.env.AMS_RUNTIME_ENV==='DEV'||prodFirestoreOnly))");
const fallbackStart=auditorGrid.indexOf('}else{',nativeStart);
assert.ok(nativeStart>=0&&fallbackStart>nativeStart);
const nativeRead=auditorGrid.slice(nativeStart,fallbackStart);
assert.match(nativeRead,/readBase\(\{includePreassignment:true,auditorGrid:prodFirestoreOnly,includeIdentityVersions:versioned\}\)/);
assert.match(nativeRead,/if\(prodFirestoreOnly\)nativeQualificationRelations=workspace\?\.qualificationRelations/);
assert.match(nativeRead,/referenceProfileStore20\(\),'auditor_identity_versions'/);
assert.match(nativeRead,/assertAuditorQualificationFirestoreRoster20\(auditors,qualifications\)/);
assert.doesNotMatch(nativeRead,/sheetsBatchGet|scope20QualificationRelations20/);
const handlerStart=ui.indexOf("window.addEventListener('message',function(ev){");
const handlerEnd=ui.indexOf("if(String(msg.nonce||'')",handlerStart);
assert.ok(handlerStart>=0&&handlerEnd>handlerStart);
const origin='https://portal.example.test';
let reloads=0;
const onPlanningMessage=runInNewContext(
  ui.slice(handlerStart,handlerEnd)+"});",
  {window:{addEventListener:(_name,callback)=>callback},location:{origin},loadOpen:()=>reloads++}
);
for(const type of ['PLANNING_SAVED_V5','AMS_PLANNING_SAVED']){
  const data={type,reloadGrid:true,commitStatus:'COMMITTED',projectionStatus:'PROJECTED'};
  const before=reloads;
  onPlanningMessage({origin:'https://other.example.test',data});
  onPlanningMessage({origin,data:{...data,projectionStatus:'PENDING'}});
  assert.equal(reloads,before);
  onPlanningMessage({origin,data});
  assert.equal(reloads,before+1);
}
console.log(JSON.stringify({ok:true,build:'2026-10-04_SHARED_GRID2_AUDITOR_PLANNING_SLICE_R1',tests:checks.length,writesPerformed:false}));
