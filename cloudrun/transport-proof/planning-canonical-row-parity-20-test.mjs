import assert from 'node:assert/strict';
import {canonicalPlanningRowMatches20 as matches} from './planning-canonical-row-parity-20.js';

const headers=['Audit ID','Auditor_UID','Duration SCOPE_02','Total audit time in hours','Planning window to'];
const row=['AUDIT-1','007','11','23.00','2027-01-31'];
const snapshot={headers,row};
const preview=(sourceRowBefore,otherHeaders=headers)=>({canonicalSnapshot:{headers:otherHeaders},sourceRowBefore});
assert.equal(matches(snapshot,preview(['AUDIT-1','007',11,23,'2027-01-31'])),true);
assert.equal(matches(snapshot,preview(['AUDIT-1','007',11,24,'2027-01-31'])),false);
assert.equal(matches(snapshot,preview(['AUDIT-1',7,11,23,'2027-01-31'])),false);
assert.equal(matches(snapshot,preview(['AUDIT-1','007',11,23,'2027-02-01'])),false);
assert.equal(matches(snapshot,preview(['AUDIT-1','007',11,23,'2027-01-31'],headers.toReversed())),false);
assert.equal(matches({headers,row:['AUDIT-1','007',0,'8,50','2027-01-31']},
 preview(['AUDIT-1','007',0,8.5,'2027-01-31'])),true);
assert.equal(matches({headers,row:['AUDIT-1','007',0,'','2027-01-31']},
 preview(['AUDIT-1','007',0,0,'2027-01-31'])),false);
