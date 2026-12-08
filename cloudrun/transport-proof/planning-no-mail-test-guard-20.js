const trim=x=>String(x??'').trim();

export function createPlanningNoMailTestConfig({
 enabledValue,operationId,managerUid,isDev,serviceName,planningAtomicEnabled
}={}){
 const hasConfiguration=enabledValue!==undefined||operationId!==undefined||managerUid!==undefined;
 if(!hasConfiguration||enabledValue==='false'&&operationId===undefined&&managerUid===undefined)return null;
 if(enabledValue!=='true'||isDev!==true||serviceName!=='ams-fase12-dev'||planningAtomicEnabled!==true||
    typeof operationId!=='string'||!/^[a-f0-9]{64}$/.test(operationId)||
    typeof managerUid!=='string'||!managerUid||trim(managerUid)!==managerUid)
  throw Error('PLANNING_NO_MAIL_TEST_CONFIG_INVALID');
 return {operationId,managerUid};
}

export function filterPlanningNoMailTestIntents(intents){
 const retained=[];
 let auditTrailCount=0;
 for(const row of intents){
  if(!Array.isArray(row)||row.length<3)throw Error('PLANNING_NO_MAIL_TEST_INTENT_UNSUPPORTED');
  const state=trim(row[1]).toUpperCase(),event=trim(row[2]).toUpperCase();
  if(state==='AUDIT_TRAIL'&&event==='LIFECYCLE_STATUS_CHANGED'){
   retained.push(row);auditTrailCount++;continue;
  }
  if(state==='PENDING'&&['AUDIT_PLANNED_BY_MANAGER','AUDIT_PLANNED_BY_AUDITOR'].includes(event))continue;
  throw Error('PLANNING_NO_MAIL_TEST_INTENT_UNSUPPORTED');
 }
 if(auditTrailCount!==1)throw Error('PLANNING_NO_MAIL_TEST_AUDIT_TRAIL_REQUIRED');
 return retained;
}

export function assertPlanningNoMailTestSnapshot(snapshot){
 const appendIntents=snapshot?.appendIntents;
 if(!Array.isArray(appendIntents)||appendIntents.length!==1||
    appendIntents[0]?.range!=='Notification Queue!A:M'||!Array.isArray(appendIntents[0].values))
  throw Error('PLANNING_NO_MAIL_TEST_REPLAY_UNSAFE');
 let safe;
 try{safe=filterPlanningNoMailTestIntents(appendIntents[0].values);}
 catch{throw Error('PLANNING_NO_MAIL_TEST_REPLAY_UNSAFE');}
 if(JSON.stringify(safe)!==JSON.stringify(appendIntents[0].values))
  throw Error('PLANNING_NO_MAIL_TEST_REPLAY_UNSAFE');
}
