const normalize=x=>String(x??'').trim().toLowerCase().replace(/[\s_-]+/g,'');
const activeValue=x=>['yes','true','1','active','x'].includes(String(x??'').trim().toLowerCase());
function column(headers,...names){
 const normalized=headers.map(normalize);
 for(const name of names){
  const index=normalized.indexOf(normalize(name));
  if(index>=0)return index;
 }
 return -1;
}

/** Read the Firestore-backed Auditors reference table as the planning UID roster. */
export function createPlanningFirestoreRoster20(readReferenceTable){
 if(typeof readReferenceTable!=='function')throw Error('PLANNING_FIRESTORE_ROSTER_READER_INVALID');
 async function readRoster(authTargetUid){
   const table=await readReferenceTable('auditors');
   if(!Array.isArray(table?.headers)||!Array.isArray(table?.rows))
    throw Error('PLANNING_FIRESTORE_ROSTER_SNAPSHOT_INVALID');
   const uidColumn=column(table.headers,'Auditor UID','Auditor_UID','AuditorUID','UID','Auditor ID','AuditorID'),
    emailColumn=column(table.headers,'E-mail','Email','E-mail address'),
    nameColumn=column(table.headers,'Name','Auditor Name','Full Name','Display Name'),
    roleColumn=column(table.headers,'Role','Function'),
    activeColumn=column(table.headers,'Active','Is active');
   if(uidColumn<0||emailColumn<0||roleColumn<0)
    throw Error('PLANNING_FIRESTORE_ROSTER_SCHEMA_INVALID');
   const all=table.rows.map(({key,cells})=>{
    if(!Array.isArray(cells))throw Error('PLANNING_FIRESTORE_ROSTER_ROW_INVALID');
    const auditorId=String(cells[uidColumn]??'').trim(),
     email=String(cells[emailColumn]??'').trim().toLowerCase(),
     role=String(cells[roleColumn]??'').trim().toLowerCase();
    const allowedMissingEmail=!email&&authTargetUid===auditorId&&role==='auditor';
    if(!auditorId||!role||String(key??'').trim()!==auditorId||
     (!allowedMissingEmail&&!/^[^\s@]+@[^\s@]+$/.test(email)))
     throw Error('PLANNING_FIRESTORE_ROSTER_IDENTITY_INVALID');
    return {auditorId,email,displayName:String((nameColumn>=0?cells[nameColumn]:null)||cells[emailColumn]||'').trim(),
     role,active:activeColumn<0||activeValue(cells[activeColumn])};
   });
   const emails=all.map(x=>x.email).filter(Boolean);
   if(new Set(all.map(x=>x.auditorId)).size!==all.length||new Set(emails).size!==emails.length)
    throw Error('PLANNING_FIRESTORE_ROSTER_DUPLICATE_IDENTITY');
   return all.filter(x=>x.active);
 }
 return Object.freeze({
  list(){return readRoster(null);},
  listForManagerAuth(targetUid){
   const uid=String(targetUid??'').trim();
   if(!uid)throw Error('PLANNING_FIRESTORE_ROSTER_TARGET_UID_REQUIRED');
   return readRoster(uid);
  }
 });
}
