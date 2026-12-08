import {randomUUID} from 'node:crypto';
import {planReferenceTable20} from './reference-tables-firestore-20.js';

const table='audit_rejection_reasons';
const headers=['Reason_Code','Label','Active'];
const clean=value=>String(value??'').trim();

export function createAuditRejectionReasons20(store){
 async function read(){
  const snapshot=await store.readTable(table);
  if(snapshot&&(snapshot.meta.stale||JSON.stringify(snapshot.headers)!==JSON.stringify(headers)))
   throw Error('REJECT_REASON_CATALOG_UNAVAILABLE');
  return snapshot;
 }
 async function list(){
  const snapshot=await read();
  return {revision:snapshot?.meta.revision??null,reasons:(snapshot?.rows??[]).map(({cells:[code,label,active]})=>({code,label,active:active==='YES'}))};
 }
 async function save({code,label,active,revision},actor){
  code=clean(code).toUpperCase();label=clean(label);
  if(actor?.role!=='manager'||!actor.auditorId||!/^[A-Z][A-Z0-9_]{1,39}$/.test(code)||!label||label.length>120||typeof active!=='boolean')
   throw Error('REJECT_REASON_INVALID');
  let snapshot=await read();
  if((snapshot?.meta.revision??null)!==revision)throw Error('REJECT_REASON_CATALOG_CHANGED');
  if(!snapshot){
   const plan=planReferenceTable20(table,[headers]);
   await store.backfillTable(plan,{expectedManifest:plan.manifest,source:'FIRESTORE_MANAGER_CONFIGURATION'});
   snapshot=await read();
   if(snapshot.rows.length||snapshot.meta.revision!==1)throw Error('REJECT_REASON_CATALOG_CHANGED');
  }
  const previous=snapshot.rows.find(row=>row.key===code);
  if(!previous&&snapshot.rows.length>=100)throw Error('REJECT_REASON_CATALOG_FULL');
  if(snapshot.rows.some(row=>row.key!==code&&clean(row.cells[1]).toLowerCase()===label.toLowerCase()))
   throw Error('REJECT_REASON_LABEL_EXISTS');
  const row={key:code,cells:[code,label,active?'YES':'NO'],
   rowIndex:previous?.rowIndex??Math.max(1,...snapshot.rows.map(row=>row.rowIndex))+1};
  await store.commitChanges([{table,headers,meta:snapshot.meta,puts:[{create:!previous,row}],
   rowCount:snapshot.rows.length+Number(!previous),writer:'CLOUD_RUN_REJECT_REASONS'}],{
   auditEvent:{id:randomUUID(),actorUid:actor.auditorId,entityUid:code,action:'AUDIT_REJECTION_REASON_SAVE',
    changedRows:[code],previous:previous?.cells??null,next:row.cells,at:new Date().toISOString()}
  });
  return list();
 }
 async function resolve(code){
  const reason=(await list()).reasons.find(item=>item.code===code&&item.active);
  if(!reason)throw Error('REJECT_REASON_UNAVAILABLE');
  return {code:reason.code,label:reason.label};
 }
 return {list,save,resolve};
}
