const clean=value=>String(value??'').trim();
const validDate=value=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T00:00:00.000Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
};

export function resolveGasPlanningManager20(roster,actorEmail){
 const email=clean(actorEmail).toLowerCase();
 if(!Array.isArray(roster)||!email||email.length>254||!email.includes('@'))
  throw Error('PLANNING_GAS_BRIDGE_MANAGER_IDENTITY_INVALID');
 const matches=roster.filter(user=>user?.role==='manager'&&user.active!==false&&
  clean(user.email).toLowerCase()===email&&clean(user.auditorId));
 if(matches.length!==1)throw Error('PLANNING_GAS_BRIDGE_MANAGER_UNRESOLVED');
 return {role:'manager',email,auditorId:clean(matches[0].auditorId)};
}

export function normalizeGasPlanningRequest20(input){
 const body=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const auditId=clean(body.auditId),auditorUid=clean(body.auditorUid),
  sourceRevision=clean(body.sourceRevision);
 if(!auditId||auditId.length>128||/[\u0000-\u001f\u007f]/.test(auditId)||
  !auditorUid||auditorUid.length>128||/[\u0000-\u001f\u007f]/.test(auditorUid))
  throw Error('PLANNING_GAS_BRIDGE_UID_INPUT_INVALID');
 if(!/^[a-f0-9]{24}$/.test(sourceRevision))
  throw Error('PLANNING_GAS_BRIDGE_SOURCE_REVISION_REQUIRED');
 if(body.composition!==undefined&&clean(body.composition).toUpperCase()!=='SINGLE')
  throw Error('PLANNING_GAS_BRIDGE_COMPOSITION_UNSUPPORTED');
 if(['visitAuditIds','visitMembers','scopeAllocations'].some(key=>body[key]!==undefined))
  throw Error('PLANNING_GAS_BRIDGE_COMPOSITION_UNSUPPORTED');
 if(!Array.isArray(body.blocks)||body.blocks.length<1||body.blocks.length>10)
  throw Error('PLANNING_GAS_BRIDGE_BLOCKS_INVALID');
 const blocks=body.blocks.map(block=>{
  if(!block||typeof block!=='object'||Array.isArray(block))
   throw Error('PLANNING_GAS_BRIDGE_BLOCKS_INVALID');
  return {
   date:clean(block.date),start:clean(block.start),end:clean(block.end),
   executionType:clean(block.executionType||block.workType||'ONSITE').toUpperCase(),
   execLoc:clean(block.execLoc||block.executionLocation||block.location),
   slotComment:clean(block.slotComment||block.comment)
  };
 });
 if(new Set(blocks.map(block=>block.date)).size>5||blocks.some(block=>!validDate(block.date)||
  !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(block.start)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(block.end)||
  block.start>=block.end||!['ONSITE','OFFSITE'].includes(block.executionType)))
  throw Error('PLANNING_GAS_BRIDGE_BLOCKS_INVALID');
 return {auditId,auditorUid,sourceRevision,blocks,composition:'SINGLE'};
}

export function assertGasPlanningPreview20(preview,body){
 const headers=preview?.canonicalSnapshot?.headers,row=preview?.canonicalSnapshot?.row;
 if(preview?.success!==true||preview.authorityPreflight!==true||preview.auditId!==body.auditId||
  preview.expectedSourceRevision!==body.sourceRevision||!Array.isArray(headers)||!Array.isArray(row))
  throw Error('PLANNING_GAS_BRIDGE_PREFLIGHT_INVALID');
 const column=headers.findIndex(header=>clean(header).toLowerCase().replace(/[\s_-]+/g,'')==='auditoruid');
 if(column<0||clean(row[column])!==body.auditorUid)
  throw Error('PLANNING_GAS_BRIDGE_PROJECTION_UID_CONFLICT');
}

export function resolveGasPlanningTarget20(roster,auditorUid){
 const uid=clean(auditorUid);
 if(!Array.isArray(roster)||!uid)throw Error('PLANNING_GAS_BRIDGE_AUDITOR_UID_UNRESOLVED');
 const matches=roster.filter(user=>user?.role==='auditor'&&user.active!==false&&
  clean(user.auditorId)===uid&&clean(user.email));
 if(matches.length!==1)throw Error('PLANNING_GAS_BRIDGE_AUDITOR_UID_UNRESOLVED');
 return {auditorId:uid,email:clean(matches[0].email).toLowerCase(),
  displayName:clean(matches[0].displayName||matches[0].email)};
}
