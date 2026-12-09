import assert from 'node:assert/strict';
import {previewWeeklyFirestoreDigests20} from './notification-weekly-digest-20.js';
import {renderEcasApprovalDigest20} from './notification-template-preview-20.js';

const headers=['Status','Company','Company_UID'];
const audit=(id,date,acceptanceOperationId)=>({auditId:id,snapshot:{headers,
 row:[acceptanceOperationId?'Accepted':'Approved',id,id],
 transferFollowup:{fromUid:'from',toUid:'to',plannedDate:date,acceptanceOperationId}}});
const ecasEvent={payload:{eventType:'ECAS_AUDIT_APPROVAL_DIGEST'}};
const events=new Map([
 ['blocked',{events:[ecasEvent],state:'BLOCKED'}],
 ['pending',{events:[ecasEvent],state:'PENDING'}],
 ['bundled',{events:[ecasEvent],state:'BUNDLED',batchOperationId:'batch'}],
 ['batch',{state:'PROVIDER_ACCEPTED'}],
 ['direct',{events:[ecasEvent],state:'PROVIDER_ACCEPTED',deliveryReceipts:{0:'message'}}]
]);
const store={
 listAudits:async()=>({audits:[audit('Awaiting Company','2027-01-03'),audit('Blocked Company','2027-01-01','blocked'),
  audit('Pending Company','2027-01-02','pending'),audit('Bundled Delivered','2027-01-04','bundled'),
  audit('Direct Delivered','2027-01-05','direct')]}),
 listPlanningSwaps:async()=>[],readNativeModelCEvent:async id=>events.get(id)
};
const references={readTable:async table=>table==='auditors'?{headers:['Active','Name'],rows:[
 {key:'from',cells:['YES','Previous auditor']},{key:'to',cells:['YES','New auditor']}
]}:{headers:[],rows:[]}};
const preview=await previewWeeklyFirestoreDigests20({store,references,today:'2026-12-29'});
const issues=preview.manager.htmlBody.split('<h3>Pending issues</h3>')[1];
assert.match(issues,/Blocked Company.+Check ECAS delivery.+Pending Company.+ECAS update pending.+Awaiting Company.+Awaiting auditor acceptance/);
assert.match(issues,/Previous auditor → New auditor/);
assert.doesNotMatch(issues,/Bundled Delivered|Direct Delivered/);
assert.ok([...preview.auditors.values()].every(mail=>!mail.htmlBody.includes('Pending issues')));

const blocks=[{date:'2027-01-02',start:'09:00',end:'14:00',hours:5}];
const firstReason='Eerder toegewezen aan Paco Pelota. De audit is overgedragen aan Isália Cruz.';
const secondReason='Eerder toegewezen aan Leen Klaassen. De audit is overgedragen aan Isália Cruz.';
const firstBriefing={auditId:'changed',company:'Changed Company',companyUid:'changed',
 auditorUid:'to',auditorName:'Isália Cruz',auditorReassigned:true,ecasComment:firstReason,
 mpsNumber:'12345',blocks,previousBlocks:blocks,plannedHours:5,scopes:['GRASP']};
const rendered=renderEcasApprovalDigest20([firstBriefing,{...firstBriefing,auditId:'other',companyUid:'other',
 company:'Other Company',mpsNumber:'12346',ecasComment:secondReason+'\nToelichting voor ECAS: A & B.'}]);
assert.match(rendered.htmlBody,/Gewijzigd/);
const digestTable=rendered.htmlBody.replace(/<td\b[^>]*><table\b[^>]*>.*?<\/table><\/td>/gs,'<td></td>');
const rows=[...digestTable.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)].map(match=>match[1]);
assert.ok(rows.some(row=>row.includes('12345')&&row.includes(firstReason)&&!row.includes(secondReason)));
assert.ok(rows.some(row=>row.includes('12346')&&row.includes(secondReason)&&!row.includes(firstReason)));
assert.ok(rows.some(row=>row.includes('12346')&&row.includes('<br>Toelichting voor ECAS: A &amp; B.')));
const adjusted=renderEcasApprovalDigest20([{...firstBriefing,auditorReassigned:false,scheduleReadjusted:true,
 ecasComment:'Requested by the client',locationChanges:[{date:'2027-01-21',from:'HQ',to:'SITE-2'}]}]);
assert.match(adjusted.htmlBody,/Gewijzigd/);
assert.match(adjusted.htmlBody,/Requested by the client/);
assert.match(adjusted.htmlBody,/locatie HQ → SITE-2/);
