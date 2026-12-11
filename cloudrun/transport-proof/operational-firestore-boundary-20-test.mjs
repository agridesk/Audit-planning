import assert from 'node:assert/strict';
import {createOperationalFirestoreBoundary20} from './operational-firestore-boundary-20.js';
const boundary=createOperationalFirestoreBoundary20(async input=>String(input));
const firestore='https://firestore.googleapis.com/v1/projects/dev';
const sheets='https://sheets.googleapis.com/v4/spreadsheets/dev';
await boundary.run('manager-availability',async()=>{
 await Promise.resolve();
 assert.equal(await boundary.fetch(firestore),firestore);
 assert.throws(()=>boundary.fetch(sheets),/OPERATIONAL_SHEETS_OR_GAS_FORBIDDEN/);
 assert.throws(()=>boundary.fetch(new Request('https://script.google.com/macros/s/test/exec')),/OPERATIONAL_SHEETS_OR_GAS_FORBIDDEN/);
});
assert.equal(await boundary.fetch(sheets),sheets);
const productionCheck=createOperationalFirestoreBoundary20(async input=>String(input),{always:true});
for(const endpoint of [
 sheets,
 'https://www.googleapis.com/v4/spreadsheets/fixture',
 'https://docs.google.com/spreadsheets/d/fixture',
 'https://script.googleapis.com/v1/scripts/fixture:run',
 'https://script.googleusercontent.com/macros/echo'
])assert.throws(()=>productionCheck.fetch(new URL(endpoint)),/OPERATIONAL_SHEETS_OR_GAS_FORBIDDEN/);
assert.equal(await productionCheck.fetch(firestore),firestore);
assert.equal(await productionCheck.fetch('http://127.0.0.1:8081/health'),'http://127.0.0.1:8081/health');
