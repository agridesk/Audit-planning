import assert from 'node:assert/strict';
import {firestoreModelCVisitInputs20,previewModelCVisitComposition20} from './model-c-scope-visit-preview-20.mjs';
const request={auditId:'vis',companyUid:'company',status:'Pending Planning'};
const context={...request,lifecycleStatus:'PENDING_PLANNING',pilotOnly:false,obligations:[
 {auditId:'vis',companyUid:'company',obligationId:'gap',scopeCode:'MPS-GAP',linkState:'ACTIVE',
  obligationState:'OPEN',formalHours:8,revision:2,effectiveExpiry:'2027-12-01',
  windowFrom:'2027-08-01',windowTo:'2027-11-01'},
 {auditId:'vis',companyUid:'company',obligationId:'grasp',scopeCode:'GRASP',linkState:'ACTIVE',
  obligationState:'LINKED_TO_VISIT',formalHours:4,revision:2,effectiveExpiry:'2027-12-01',
  windowFrom:'2027-08-01',windowTo:'2027-11-01'}
]};
const data=firestoreModelCVisitInputs20(context,request);
const result=previewModelCVisitComposition20({auditId:'vis',...data});
assert.deepEqual(result.obligations.map(item=>Number(item.requiredHours)),[8,4]);
assert.throws(()=>firestoreModelCVisitInputs20({...context,lifecycleStatus:'APPROVED'},request),/FIRESTORE_CONTEXT_UNVERIFIED/);
assert.throws(()=>firestoreModelCVisitInputs20({...context,obligations:[{...context.obligations[0],formalHours:0}]},request),/FIRESTORE_CONTEXT_UNVERIFIED/);
assert.throws(()=>firestoreModelCVisitInputs20({...context,obligations:[{...context.obligations[0],auditId:'elsewhere'}]},request),/FIRESTORE_CONTEXT_UNVERIFIED/);
console.log('Native Model C preview: authoritative hours, lineage and lifecycle verified');
