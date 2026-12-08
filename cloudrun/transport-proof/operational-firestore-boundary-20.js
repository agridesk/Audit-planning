import {AsyncLocalStorage} from 'node:async_hooks';

export function createOperationalFirestoreBoundary20(fetchImpl){
 const requestScope=new AsyncLocalStorage();
 const legacyHost=new Set(['sheets.googleapis.com','script.google.com','script.googleusercontent.com']);
 return {
  run(operation,action){
   return requestScope.run(operation,action);
  },
  fetch(input,init){
   if(requestScope.getStore()){
    const url=new URL(typeof input==='object'&&input?.url?input.url:input);
    const sheetPath=url.pathname.startsWith('/spreadsheets/');
    if(legacyHost.has(url.hostname)||sheetPath&&['docs.google.com','www.googleapis.com'].includes(url.hostname))
     throw Error('OPERATIONAL_SHEETS_OR_GAS_FORBIDDEN');
   }
   return fetchImpl(input,init);
  }
 };
}
