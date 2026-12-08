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
