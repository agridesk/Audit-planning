export async function listWeeklyAuditorSwapReminders20({store,auditorUids}){
 const assignments=new Map([...new Set(auditorUids)].map(uid=>[uid,[]]));
 const proposals=await store.listPlanningSwaps({role:'manager'});
 for(const proposal of proposals){
  if(proposal.status!=='AWAITING_ACKNOWLEDGEMENT')continue;
  const acknowledged=new Set(proposal.acknowledgedAuditorUids);
  for(const uid of new Set(proposal.requiredAuditorUids)){
   if(acknowledged.has(uid)||!assignments.has(uid))continue;
   assignments.get(uid).push({operationId:proposal.operationId,auditA:proposal.auditA,auditB:proposal.auditB,
    afterA:proposal.blocksA,afterB:proposal.blocksB,createdAt:proposal.createdAt});
  }
 }
 for(const reminders of assignments.values()){
  reminders.sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
 }
 return assignments;
}
