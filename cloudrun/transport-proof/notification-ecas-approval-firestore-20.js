import {renderEcasApprovalDigest20} from './notification-template-preview-20.js';
import {createHash} from 'node:crypto';

const clean=value=>String(value??'').replace(/[\u200b-\u200d\ufeff]/g,'').trim();
const minutes=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):NaN;
const missing=()=>Object.assign(Error('ECAS_APPROVAL_FIRESTORE_BRIEFING_INCOMPLETE'),{permanent:true});

export function ecasAwaitingManagerRelease20(event){
 const payload=event?.payload;
 if(payload?.requiresManagerRelease!==true)return false;
 const release=payload.managerRelease;
 return !clean(release?.actorUid)||!Number.isFinite(Date.parse(release?.releasedAt))||
  !clean(release?.recipientEmail)||clean(release.recipientEmail).toLowerCase()!==clean(payload.recipientEmail).toLowerCase();
}

export function createFirestoreEcasApprovalRenderer20(references){
 let companies;
 return async function render(briefings){
  if(briefings.length===1&&briefings[0].legacyReadjustBaseline){
   const {company,auditId,previousBlocks,blocks,ecasComment,locationChanges}=briefings[0];
   const schedule=entries=>entries.map(block=>`${block.date} · ${block.start}–${block.end}`).join('\n');
   const body=[`Auditwijziging · ${company}`,`Audit ID ${auditId}`,
    'Eerdere afspraak volgens de planning',schedule(previousBlocks),
    'Bijgewerkte afspraak',schedule(blocks),
    ...(locationChanges||[]).map(change=>`${change.date} · locatie ${change.from} → ${change.to}`),
    `Reden · ${ecasComment}`].join('\n');
   const htmlBody='<pre>'+body.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</pre>';
   return {subject:`Auditwijziging · ${company}`,body,htmlBody};
  }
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
   if(briefing.eventType==='ECAS_AUDIT_REJECTED_DIGEST'&&(briefing.ecasOrderReference||briefing.unplannedEcasReject===true)){
    if(!mpsNumber||!briefing.company||!briefing.auditId||!briefing.scopes?.length||!clean(briefing.ecasComment))throw missing();
    return {...briefing,mpsNumber};
   }
   const blocks=briefing.blocks?.map(block=>({...block,hours:(minutes(block.end)-minutes(block.start))/60}));
   if(!mpsNumber||/^(YES|NO|TRUE|FALSE|X|Y|N|NA|N\/A|-|—|0+)$/i.test(mpsNumber)||
      !briefing.company||!briefing.auditId||!briefing.auditorUid||!briefing.auditorName||!briefing.scopes?.length||
      !blocks?.length||blocks.some(block=>!/^\d{4}-\d{2}-\d{2}$/.test(block.date)||!(block.hours>0)))throw missing();
   return {...briefing,mpsNumber,blocks,plannedHours:blocks.reduce((sum,block)=>sum+block.hours,0)};
  });
  return renderEcasApprovalDigest20(inputs);
 };
}

export async function planFirestoreEcasApprovalBatch20({store,decide,render,now=Date.now()}){
 const groups=new Map(),invalid=new Set();
 const notes=await store.listDueEcasApprovalSources();
 const releaseDate=note=>{
  const payload=note.events[note.nextEvent]?.payload;
  return payload?.requiresManagerRelease===true?payload.managerRelease.releasedAt:note.ecasReadyAt??note.createdAt;
 };
 const ordered=notes.filter(note=>!ecasAwaitingManagerRelease20(note.events[note.nextEvent]))
  .sort((a,b)=>Date.parse(releaseDate(a))-Date.parse(releaseDate(b))||a.operationId.localeCompare(b.operationId));
 for(const note of ordered){
  const event=note.events[note.nextEvent];
  const releasedAt=Date.parse(releaseDate(note));
  const decision=decide(event,{createdAt:releaseDate(note)});
  if(!decision||releasedAt>now)continue;
  if(!Number.isFinite(releasedAt)||!Number.isFinite(decision.notBefore)||decision.notBefore<releasedAt)
   throw Error('ECAS_APPROVAL_BATCH_WINDOW_INVALID');
  try{await render([event.payload.ecasBriefing]);}
  catch(error){
   if(error.permanent){invalid.add(note.operationId);continue;}
   throw error;
  }
  const {recipientEmail,ecasBriefing}=event.payload;
  const groupKey=JSON.stringify([clean(recipientEmail).toLowerCase(),clean(ecasBriefing.certificationBodyUid),clean(ecasBriefing.clientUid),
   ecasBriefing.legacyReadjustBaseline?note.operationId:'']);
  const windows=groups.get(groupKey)??[];
  let window=windows.at(-1);
  if(!window||releasedAt>=window.closesAt){
   window={closesAt:decision.notBefore,sources:[]};
   windows.push(window);
   groups.set(groupKey,windows);
  }
  window.sources.push(note);
 }
 let bundled=0;
 for(const windows of groups.values())for(const {closesAt,sources} of windows){
  if(closesAt>now)continue;
  const operationId='ECAS_BATCH_'+createHash('sha256').update(JSON.stringify(sources.map(note=>note.operationId))).digest('hex');
  const rendered=await render(sources.map(note=>note.events[note.nextEvent].payload.ecasBriefing));
  await store.bundleEcasApprovalSources({sources,operationId,rendered,closesAt});
  bundled+=sources.length;
 }
 return {invalid,bundled};
}
