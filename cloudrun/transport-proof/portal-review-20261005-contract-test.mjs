import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {v211ActorCapabilities} from './actor-capabilities-v211.js';

const r4=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
const r5=readFileSync(new URL('./server-r5.js',import.meta.url),'utf8');
const r10=readFileSync(new URL('./server-r10.js',import.meta.url),'utf8');
const ui=readFileSync(new URL('./manager-portal.js',import.meta.url),'utf8');
const html=readFileSync(new URL('./manager-portal.html',import.meta.url),'utf8');

let tests=0;

const preassignedNoSelf=v211ActorCapabilities({
  actorRole:'Auditor',
  actorEmail:'paco@example.com',
  status:'Pending Planning',
  preassignedToEmail:'paco@example.com',
  allowSelfPlanning:false,
  hardEligible:true
});
assert.equal(preassignedNoSelf.visible,true);tests++;
assert.equal(preassignedNoSelf.capabilities.canPlan,false);tests++;

const preassignedSelf=v211ActorCapabilities({
  actorRole:'Auditor',
  actorEmail:'paco@example.com',
  status:'Pending Planning',
  preassignedToEmail:'paco@example.com',
  allowSelfPlanning:true,
  hardEligible:true
});
assert.equal(preassignedSelf.capabilities.canPlan,true);tests++;

const stalePreassignment=v211ActorCapabilities({
  actorRole:'Auditor',
  actorEmail:'paco@example.com',
  status:'Accepted',
  assignedToEmail:'isalia@example.com',
  preassignedToEmail:'paco@example.com',
  allowSelfPlanning:true,
  hardEligible:true
});
assert.equal(stalePreassignment.visible,false);tests++;

for(const needle of [
  "!audit.allowSelfPlanning||(!owned&&!freeSelfPlan)",
  "actorDisplayName:directAuditorDisplayName(aud,actorEmail)",
  "extensionLinkedAuditIds",
  "out.fastFirstPaint=true"
]){assert.ok(r4.includes(needle),needle);tests++;}
assert.ok(r10.includes("r.canExtend=r.statusKey==='PENDING_PLANNING'&&extMonths>0&&extensionLinked.has(clean(r.auditId))"),'Extension capability must be resolved in async enrichment');tests++;

assert.ok(ui.includes("r.statusKey!=='PENDING_PLANNING'")&&ui.includes("(multi?'ext-manage':'ext-single')")&&ui.includes('ams:open-company-scopes'), 'Manager-only Pending Planning routes: multi-scope dossier; single-scope direct');tests++;
assert.ok(ui.includes('displayName+" · "+actorRole'), 'Portal identity must prefer display name');tests++;
assert.ok(ui.includes('Planning window expired · ended '),'Expired planning window must be user-facing');tests++;
assert.ok(ui.includes('No valid execution date in this planning window · minimum interval'),'Minimum interval conflict must be user-facing');tests++;
assert.ok(ui.includes('region-head')&&ui.includes('region-cell'),'Open grid must expose responsive Region column hooks');tests++;
assert.ok(ui.includes('expiry-head')&&ui.includes('expiry-cell'),'Open grid must expose responsive Expiry column hooks');tests++;
assert.ok(ui.includes('required-head')&&ui.includes('required-cell'),'Open grid must expose responsive required-hours hooks');tests++;
assert.ok(html.includes('@media (max-width:1500px)')&&html.includes('@media (max-width:1200px)'),'Audit Grid must define laptop responsive breakpoints');tests++;
assert.ok(!html.includes('.region-head,.region-cell,.locations-head,.locations-cell,.self-head,.self-cell{display:none}'),'Laptop view must retain Region, Locations and Self');tests++;
assert.ok(!html.includes('.expiry-head,.expiry-cell,.required-head,.required-cell{display:none}'),'Small laptop view must retain Required hours');tests++;
assert.ok(ui.includes('document.body.classList.toggle("actor-auditor",isAud)'),'Shared grid must expose actor-specific responsive mode');tests++;
assert.ok(ui.includes('auditor-head')&&ui.includes('auditor-cell'),'Auditor column must have role-specific hooks');tests++;
assert.ok(html.includes('body.actor-auditor .auditor-head,body.actor-auditor .auditor-cell{display:none}'),'Auditor Grid must hide redundant Auditor column');tests++;
assert.ok(!html.includes('.region-head,.region-cell,.map-head,.map-cell,.self-head,.self-cell{display:none}'),'Auditor Grid must retain the Map column at laptop breakpoint');tests++;
assert.ok(!html.includes('.region-head,.region-cell,.map-head,.map-cell,.self-head,.self-cell{display:none}'),'Laptop breakpoint must not hide Google Maps pin');tests++;
assert.ok(html.includes('body.actor-auditor .expiry-head,body.actor-auditor .expiry-cell,body.actor-auditor .expiry-filter{display:none}')&&!html.includes('body.actor-auditor .required-head,body.actor-auditor .required-cell{display:none}'),'Auditor Grid must retain Required hours on laptop');tests++;
assert.ok(html.includes('body.actor-auditor .table-wrap{overflow-x:clip;overflow-y:visible;width:100%;max-width:100%}')&&html.includes('body.actor-auditor table{min-width:0;width:100%;max-width:100%;table-layout:fixed}'),'Auditor Grid must not create a nested horizontal scroll container');tests++;
assert.ok(html.includes('body.actor-auditor{overflow-x:clip}')&&html.includes('body.actor-auditor main{min-width:0;max-width:100%;overflow-x:clip}')&&html.includes('body.actor-auditor main>*{min-width:0;max-width:100%}'),'Auditor Grid must not create page-level horizontal overflow');tests++;
assert.ok(html.includes('.selection-bar{display:none;align-items:center;gap:7px;flex-wrap:wrap;min-width:0;max-width:100%;')&&html.includes('class="grid-toolbar"'),'Auditor Grid controls must wrap inside the viewport');tests++;
assert.ok(html.includes('body.actor-auditor .actions-cell{width:15%;min-width:0;white-space:normal;overflow:visible}')&&html.includes('body.actor-auditor .actions-cell .act{max-width:100%;white-space:normal'),'Auditor action controls must wrap instead of forcing or clipping overflow');tests++;
assert.ok(html.includes('.table-wrap{overflow-x:auto;overflow-y:visible')&&html.includes('max-height:none'),'Grid must use page vertical scrolling instead of a nested vertical table scrollbar');tests++;

for(const forbidden of ["'FULLY UNAVAILABLE'","'PARTLY OCCUPIED'","'SOFT WARNING'","'YES')+'</div>'"]){
  assert.equal(r5.includes(forbidden),false,'Legacy calendar label remains: '+forbidden);tests++;
}
for(const required of ["'Unavailable'","'Partly unavailable'","'Auditor less available'","'Company less available'","'Auditor + company less available'","s.start+'–'+s.end","row('Earliest execution','Hard · '+minimum+' (minimum interval)')","'No planning days available: the planning window ended on '+selectedWindow.to"]){
  assert.ok(r5.includes(required),'Missing calendar UX token: '+required);tests++;
}

assert.ok(ui.includes('selectionExcelSafeCell(v)'),'Excel export must sanitize spreadsheet cell values');tests++;
assert.ok(ui.includes('"GPS / Map","Scopes","Status","Valid until"'),'Export must include full Grid 2.0 columns including auditor-hidden expiration date');tests++;
assert.ok(ui.includes('"Hours planned","Auditor","Alert"'),'Export must include hours, auditor and alert columns');tests++;
assert.ok(!ui.slice(ui.indexOf('function selectionExportHeaders()'),ui.indexOf('function selectionExcelSafeCell(')).includes('"Audit ID"'),'Export must exclude internal Audit ID');tests++;
assert.ok(ui.includes('gpsValue(r)'),'Export GPS links must use canonical grid GPS source');tests++;
assert.ok(ui.includes('r.preassignmentConflict?eligibilityConflictText(r)'),'Export alerts must reflect grid conflicts');tests++;
assert.ok(ui.includes('var wanted=currentView==="completed"'),'PDF must use dedicated auditor-oriented columns');tests++;
assert.ok(ui.includes('AgriQA - Audit Management System'),'Export must contain AgriQA footer');tests++;
const pdfExport=ui.slice(ui.indexOf('function selectionPdf(){'),ui.indexOf('function ',ui.indexOf('function selectionPdf(){')+1));
assert.ok(pdfExport.includes('"GPS / Map"'),'Auditor PDF must include GPS / Map column');tests++;
assert.ok(ui.includes('var g=gpsValue(r)'),'Export must resolve GPS from canonical grid source');tests++;
assert.ok(pdfExport.includes('headers[i]==="GPS / Map"&&v')&&pdfExport.includes('>Open map</a>'),'PDF GPS values must render as clickable map links');tests++;
assert.ok(ui.includes('headers[i]==="GPS / Map"&&/^https:')&&ui.includes('>Open map</a>'),'Excel export must provide compact HTTPS GPS hyperlinks');tests++;
assert.ok(r4.includes('row.extensionMonths=months;row.extMonths=months;row.eligibleExtensionScopes=')&&r4.includes('row.canExtend=null;'),'Fast first paint must distinguish unknown extension eligibility from canonical denial');tests++;
assert.ok(ui.includes('var multi=Array.isArray(r.scopes)&&r.scopes.length>1')&&ui.includes("var label=multi?'Extensions':applied?'↶':'+'")&&ui.slice(ui.indexOf('async function runSingleScopeExtension20('),ui.indexOf('function grid4ScopeBadges(')).includes("['FIRESTORE_VERIFIED','DEV_MODEL_C_DIRECT'].includes(data.mode)")&&ui.slice(ui.indexOf('function showExtObligations('),ui.indexOf('async function loadExtObligations(')).includes("['FIRESTORE_VERIFIED','DEV_MODEL_C_DIRECT'].includes(data.mode)")&&ui.includes("extPost('/api/v1/manager/extension-obligation-command'"),'Single-scope direct and multi-scope dossier both require verified Model C command authority');tests++;
console.log(JSON.stringify({ok:true,build:'2026-10-10_PORTAL_REVIEW_HARDENING_CONTRACT_R8',tests,writesPerformed:false}));
