import {createOperationalFirestoreBoundary20} from './operational-firestore-boundary-20.js';

if(process.env.AMS_RUNTIME_ENV!=='DEV')throw Error('FIRESTORE_ONLY_ACCEPTANCE_REQUIRES_DEV');
const boundary=createOperationalFirestoreBoundary20(globalThis.fetch);
globalThis.fetch=(input,init)=>boundary.run('firestore-only-acceptance',()=>boundary.fetch(input,init));
console.info('[AMS_FIRESTORE_ONLY_ACCEPTANCE] Sheets and Apps Script requests are blocked.');
