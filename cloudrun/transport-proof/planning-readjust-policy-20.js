import {v211ActorCapabilities} from './actor-capabilities-v211.js';

const clean=value=>String(value??'').trim();
const asSet=values=>JSON.stringify([...new Set(values)].sort());
const bookingBlocks=blocks=>{
 if(!Array.isArray(blocks)||blocks.length===0||blocks.length>50)throw Error('READJUST_BOOKING_REQUIRED');
 return blocks.map(block=>{
  const date=clean(block?.date),start=clean(block?.start),end=clean(block?.end);
  const day=new Date(date+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+day)||day.toISOString().slice(0,10)!==date||
     !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end)||end<=start)
   throw Error('READJUST_BLOCK_INVALID');
  return {date,start,end};
 });
};

export function classifyPlanningReadjust20({actorRole,status,sourceRevision,expectedSourceRevision,before,after}={}){
 const actor=v211ActorCapabilities({actorRole,status});
 if(!actor.capabilities.canReAdjust)throw Error('READJUST_NOT_ALLOWED');
 if(!clean(sourceRevision)||sourceRevision!==expectedSourceRevision)throw Error('READJUST_REVISION_CONFLICT');
 for(const booking of [before,after]){
  if(!clean(booking?.auditorUid)||!Array.isArray(booking.scopeCodes)||!booking.scopeCodes.length||
     booking.scopeCodes.some(scope=>!clean(scope))||!Array.isArray(booking.locationCodes)||booking.locationCodes.some(location=>!clean(location)))
   throw Error('READJUST_BOOKING_INVALID');
 }
 const previousBlocks=bookingBlocks(before.blocks),requestedBlocks=bookingBlocks(after.blocks);
 const changed={
  days:asSet(previousBlocks.map(block=>block.date))!==asSet(requestedBlocks.map(block=>block.date)),
  times:JSON.stringify(previousBlocks.map(block=>JSON.stringify(block)).sort())!==JSON.stringify(requestedBlocks.map(block=>JSON.stringify(block)).sort()),
  location:asSet(before.locationCodes.map(clean))!==asSet(after.locationCodes.map(clean)),
  scopes:asSet(before.scopeCodes.map(clean))!==asSet(after.scopeCodes.map(clean)),
  auditor:clean(before.auditorUid)!==clean(after.auditorUid)
 };
 const outcome=changed.days||changed.scopes?'REPLAN':changed.auditor?'TRANSFER':
  changed.times||changed.location?'KEEP_STATUS':'UNCHANGED';
 const nextStatus=outcome==='REPLAN'?'PENDING_PLANNING':
  outcome==='TRANSFER'&&actor.status==='ACCEPTED'?'APPROVED':actor.status;
 return {outcome,changed,previousStatus:actor.status,nextStatus,
  requiresAuditorAcceptance:outcome==='TRANSFER'&&nextStatus==='APPROVED'};
}
