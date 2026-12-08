import {renderEcasApprovalDigest20} from './notification-template-preview-20.js';
import {createHash} from 'node:crypto';

const clean=value=>String(value??'').replace(/[\u200b-\u200d\ufeff]/g,'').trim();
const minutes=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):NaN;
const missing=()=>Object.assign(Error('ECAS_APPROVAL_FIRESTORE_BRIEFING_INCOMPLETE'),{permanent:true});

export function createFirestoreEcasApprovalRenderer20(references){
 let companies;
 return async function render(briefings){
  let byUid;
  if(briefings.some(briefing=>!Object.hasOwn(briefing,'mpsNumber'))){
   companies??=references.readTable('companies');
   const {headers,rows}=await companies;
   const numberColumn=headers.indexOf('Number');
   if(numberColumn<0)throw Error('ECAS_COMPANY_NUMBER_SCHEMA_INVALID');
   byUid=new Map(rows.map(row=>[row.key,clean(row.cells[numberColumn])]));
  }
  const inputs=briefings.map(briefing=>{
   const mpsNumber=clean(Object.hasOwn(briefing,'mpsNumber')?briefing.mpsNumber:byUid.get(briefing.companyUid));
   const blocks=briefing.blocks?.map(block=>({...block,hours:(minutes(block.end)-minutes(block.start))/60}));
   if(!mpsNumber||/^(YES|NO|TRUE|FALSE|X|Y|N|NA|N\/A|-|—|0+)$/i.test(mpsNumber)||
      !briefing.company||!briefing.auditId||!briefing.auditorUid||!briefing.auditorName||!briefing.scopes?.length||
      !blocks?.length||blocks.some(block=>!/^\d{4}-\d{2}-\d{2}$/.test(block.date)||!(block.hours>0)))throw missing();
   return {...briefing,mpsNumber,blocks,plannedHours:blocks.reduce((sum,block)=>sum+block.hours,0)};
  });
  return renderEcasApprovalDigest20(inputs);
 };
}

export async function planFirestoreEcasApprovalBatch20({store,decide,render}){
 const ready=[],invalid=new Set(),now=Date.now();
 const notes=await store.listDueEcasApprovalSources();
 for(const note of notes){
  const event=note.events[note.nextEvent];
  const decision=decide(event,{createdAt:note.createdAt});
  if(!decision||decision.notBefore>now)continue;
  try{await render([event.payload.ecasBriefing]);}
  catch(error){
   if(error.permanent){invalid.add(note.operationId);continue;}
   throw error;
  }
  ready.push(note);
 }
 if(!ready.length)return {invalid,bundled:0};
 ready.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.operationId.localeCompare(b.operationId));
 const operationId='ECAS_BATCH_'+createHash('sha256').update(JSON.stringify(ready.map(note=>note.operationId))).digest('hex');
 const rendered=await render(ready.map(note=>note.events[note.nextEvent].payload.ecasBriefing));
 await store.bundleEcasApprovalSources({sources:ready,operationId,rendered});
 return {invalid,bundled:ready.length};
}
