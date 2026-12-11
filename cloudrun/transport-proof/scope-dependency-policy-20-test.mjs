import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {requiredTogetherScopePairs20,assertScopeSplitAllowed20,evaluateAddOnVisit20,createFirestoreAddOnVisitValidator20,withAddOnVisitExceptions20} from './scope-dependency-policy-20.mjs';
import {parentCertificatesFromFollowup20} from './scope-dependency-policy-20.mjs';

const parentAudit=(auditEndDate,certificateFollowup)=>({removed:true,snapshot:{
 status:'Completed',auditEndDate,certificateFollowup:{companyUid:'company',...certificateFollowup}
}});
const recordedParent=parentAudit('2026-03-01',{validThrough:{'MPS-GAP':'2027-03-01'}});
const closedParent=parentAudit('2026-04-01',{closedScopes:{'MPS-GAP':'No certificate'}});
assert.equal(parentCertificatesFromFollowup20([recordedParent],'company')[0].validThrough,'2027-03-01');
assert.deepEqual(parentCertificatesFromFollowup20([closedParent,recordedParent],'company'),[]);
assert.deepEqual(parentCertificatesFromFollowup20([recordedParent],'other'),[]);

const initial={
 rule:{childScopeCode:'ADD-ON',parentScopeCodes:['PARENT-A','PARENT-B'],allowInitialSeparate:true},
 companyUid:'company-1',locationUid:'site-1',visitScopeCodes:['ADD-ON'],
 scheduledDates:['2027-04-04','2027-04-05'],childScopeSlots:['SCOPE_2'],historyComplete:true,
 realizedAudits:[{companyUid:'company-1',status:'Completed',completedAt:'2026-04-01',scopeSlots:['SCOPE_1']}],
 certificates:[{companyUid:'company-1',scopeCode:'PARENT-B',status:'Valid',
  validFrom:'2027-04-01',validThrough:'2027-04-05',locationUids:['site-1']}]
};
assert.equal(evaluateAddOnVisit20(initial).decision,'INITIAL_ADD_ON_WITH_VALID_PARENT');
assert.equal(evaluateAddOnVisit20({...initial,historyComplete:false}).decision,'HISTORY_UNVERIFIED');
assert.equal(evaluateAddOnVisit20({...initial,locationUid:'site-2'}).decision,'PARENT_CERTIFICATE_UNVERIFIED');
assert.equal(evaluateAddOnVisit20({...initial,scheduledDates:['2027-04-04','2027-04-06']}).allowed,false);
const followUp={...initial,realizedAudits:[...initial.realizedAudits,
 {companyUid:'company-1',status:'Completed',completedAt:'2026-04-05',scopeSlots:['SCOPE_2']}]};
assert.equal(evaluateAddOnVisit20(followUp).decision,'FOLLOW_UP_REQUIRES_PARENT');
assert.equal(evaluateAddOnVisit20({...followUp,visitScopeCodes:['ADD-ON','PARENT-A']}).allowed,true);
{
 const serialize=row=>({headers:Object.keys(row),rows:[{cells:Object.values(row)}]});
 const tables={
  scope_add_on_policy:serialize({Child_ScopeCode:'ADD-ON',Parent_ScopeCodes_JSON:'["PARENT-A","PARENT-B"]',
   Child_Scope_Slots_JSON:'["SCOPE_2"]',Allow_Initial_Separate:'YES',Effective_From:'2027-01-01',Effective_Through:'',Active:'YES'}),
  realized_audit_history_coverage:serialize({Company_UID:'company-1',ScopeCode:'ADD-ON',Complete_Through:'2027-01-01',Verified:'YES'}),
  company_certificate_evidence:serialize({Company_UID:'company-1',ScopeCode:'PARENT-B',Status:'Valid',
   Valid_From:'2027-04-01',Valid_Through:'2027-04-05',Company_Wide:'NO',Location_Codes_JSON:'["site-1"]'})
 };
 let history=initial.realizedAudits;
 const validate=createFirestoreAddOnVisitValidator20({readTable:async name=>tables[name],
  readRealizedAudits:async()=>history,clock:()=>new Date('2027-01-01T00:00:00Z')});
 const visit={companyUid:'company-1',visitScopeCodes:['ADD-ON'],
  blocks:[{date:'2027-04-04',locationUid:'site-1'},{date:'2027-04-05',locationUid:'site-1'}]};
 const exceptions=await validate(visit);
 assert.deepEqual(exceptions,[{childScopeCode:'ADD-ON',parentScopeCodes:['PARENT-A','PARENT-B']}]);
 const window=[{date:'2027-03-01'},{date:'2027-05-01'}];
 const assessments=[];
 assert.deepEqual(await validate({...visit,blocks:window,preview:true,assessments}),exceptions);
 assert.equal(assessments.pop().decision,'INITIAL_ADD_ON_WITH_VALID_PARENT');
 const headers=['Dependency_ID','Parent_ScopeCode','Child_ScopeCode','Relationship_Type','Must_Audit_Together','Share_Expiry','Active'];
 const dependencies=[headers,['ab','PARENT-A','ADD-ON','ADD_ON','YES','YES','YES'],
  ['other','PARENT-A','ANOTHER','ADD_ON','YES','YES','YES']];
 const visitRules=withAddOnVisitExceptions20(dependencies,exceptions);
 assert.equal(assertScopeSplitAllowed20({dependencies:visitRules,scopeCodes:['PARENT-A','ADD-ON']}),true);
 assert.throws(()=>assertScopeSplitAllowed20({dependencies:visitRules,scopeCodes:['PARENT-A','ANOTHER']}),/MUST_AUDIT_TOGETHER/);
 assert.equal(visitRules[1][5],'YES');
 assert.equal(dependencies[1][4],'YES');
 await assert.rejects(validate({...visit,blocks:[{date:'2027-04-06',locationUid:'site-1'}]}),/PARENT_CERTIFICATE_UNVERIFIED/);
 tables.realized_audit_history_coverage.rows=[];
 await assert.rejects(validate(visit),/HISTORY_UNVERIFIED/);
 const confirmed={...visit,firstAddOnConfirmations:{'ADD-ON':{actorUid:'manager'}}};
 assert.deepEqual(await validate(confirmed),exceptions);
 await assert.rejects(validate({...confirmed,blocks:[{date:'2027-04-06',locationUid:'site-1'}]}),/PARENT_CERTIFICATE_UNVERIFIED/);
 history=followUp.realizedAudits;
 await assert.rejects(validate(visit),/FOLLOW_UP_REQUIRES_PARENT/);
 await assert.rejects(validate(confirmed),/FOLLOW_UP_REQUIRES_PARENT/);
 assert.deepEqual(await validate({...visit,blocks:window,preview:true,assessments}),[]);
 assert.equal(assessments.pop().decision,'FOLLOW_UP_REQUIRES_PARENT');
 await validate({...visit,visitScopeCodes:['ADD-ON','PARENT-A']});
}

const headers=['Dependency_ID','Parent_ScopeCode','Child_ScopeCode','Relationship_Type',
 'Must_Audit_Together','Share_Expiry','Active'];
// Exact canonical DEV dependency record, read 2026-11-14.
const rows=[headers,['DEP_MPSGAP_GRASP','MPS-GAP','GRASP','ADD_ON','YES','YES','YES']];
const actual=requiredTogetherScopePairs20({dependencies:rows,scopeCodes:['GRASP','MPS-GAP']});
assert.deepEqual(actual,[{dependencyId:'DEP_MPSGAP_GRASP',parentScopeCode:'MPS-GAP',
 childScopeCode:'GRASP',relationshipType:'ADD_ON',shareExpiry:true,mustAuditTogether:true}]);
assert.throws(()=>assertScopeSplitAllowed20({dependencies:rows,scopeCodes:['MPS-GAP','GRASP']}),/COMPOSITION_SPLIT_MUST_AUDIT_TOGETHER:MPS-GAP\+GRASP/);
for(const codes of [['MPS-GAP'],['GRASP'],['MPS-ABC','MPS-GAP']])
 assert.equal(assertScopeSplitAllowed20({dependencies:rows,scopeCodes:codes}),true);
for(const flag of ['NO','FALSE','0']){
 const changed=[headers,['DEP_MPSGAP_GRASP','MPS-GAP','GRASP','ADD_ON',flag,'YES','YES']];
 assert.equal(requiredTogetherScopePairs20({dependencies:changed,scopeCodes:['MPS-GAP','GRASP']}).length,0);
}
assert.equal(requiredTogetherScopePairs20({dependencies:[headers,
 ['DEP_MPSGAP_GRASP','MPS-GAP','GRASP','ADD_ON','YES','YES','NO']],
 scopeCodes:['MPS-GAP','GRASP']}).length,0);
assert.throws(()=>requiredTogetherScopePairs20({dependencies:[],scopeCodes:['MPS-GAP','GRASP']}),/SOURCE_UNAVAILABLE/);
assert.throws(()=>requiredTogetherScopePairs20({dependencies:[['Wrong']],scopeCodes:['MPS-GAP','GRASP']}),/SCHEMA_INCOMPLETE/);
assert.throws(()=>requiredTogetherScopePairs20({dependencies:[headers,['BROKEN','MPS-GAP','GRASP','ADD_ON','MAYBE','YES','YES']],scopeCodes:['MPS-GAP','GRASP']}),/ROW_INVALID/);
// R2: reject malformed/contradictory active rules and preserve scope-specific permission.
assert.throws(()=>requiredTogetherScopePairs20({dependencies:[headers,
 ['DEP_DUP','MPS-GAP','GRASP','ADD_ON','YES','YES','YES'],
 ['DEP_DUP','MPS-GAP','GRASP','ADD_ON','YES','YES','YES']],
 scopeCodes:['MPS-GAP','GRASP']}),/ACTIVE_RULE_INVALID/);
assert.throws(()=>requiredTogetherScopePairs20({dependencies:[headers,
 ['DEP_SELF','MPS-GAP','MPS-GAP','ADD_ON','YES','YES','YES']],
 scopeCodes:['MPS-GAP']}),/ACTIVE_RULE_INVALID/);
assert.throws(()=>requiredTogetherScopePairs20({dependencies:[headers,
 ['DEP_BAD','MPS-GAP','GRASP','ADD_ON','YES','YES','UNKNOWN']],
 scopeCodes:['MPS-GAP','GRASP']}),/ROW_INVALID/);
assert.equal(assertScopeSplitAllowed20({dependencies:rows,scopeCodes:['MPS-ABC','MPS-GAP']}),true);
const r15=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
assert.match(r15,/result\.requiredTogetherPairs=requiredTogetherScopePairs20\(/);
assert.match(r15,/assertScopeSplitAllowed20\(\{dependencies:await readFirestoreScopeDependencies20\(\),scopeCodes:selectedCodes\}\)/);
assert.doesNotMatch(r15,/Config_Scope_Dependencies/);
const r4=readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
assert.match(r4,/dependencies:dependencyRows,scopeCodes/);
assert.doesNotMatch(r4,/Config_Scope_Dependencies!A1/);
const r5=readFileSync(new URL('./server-r5.js',import.meta.url),'utf8');
assert.match(r5,/composition20\.requiredTogetherPairs\?\.length\?' disabled title=/);
assert.match(r5,/composition20\.requiredTogetherPairs\?\.length>0\|\|mode==='TOGETHER'/);
assert.match(r5,/if\(!Array\.isArray\(preview\.requiredTogetherPairs\)/);
const editor=readFileSync(new URL('./visit-composition-manager-page-20.mjs',import.meta.url),'utf8');
assert.match(editor,/el\('modeSeparate'\)\.disabled=!source\.separateAllowed\|\|!!source\.requiredTogetherPairs\?\.length/);
console.log('Scope dependency policy: canonical GAP/GRASP mandatory Together, UI and atomic preflight gates PASS');
