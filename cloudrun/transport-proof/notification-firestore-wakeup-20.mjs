import {createSchedulerOidcVerifier20} from './scheduler-oidc-auth-20.mjs';
import {notificationOwnerEnabled20} from './notification-firestore-runtime-20.js';

const limitPerState=5;
const allowedStates=new Set(['SENT','FAILED','UNCERTAIN','BUSY','BUFFERED','QUEUED','CLAIMED',
 'DISPATCHING','RECORDED','SUPPRESSED','SUPERSEDED','WAITING_FOR_PLANNING_PROJECTION']);
export function createNotificationWakeup20({env,isDev,atomicEnabled,projectId,worker,fetchImpl=fetch,now=Date.now}){
 return async function notificationWakeup20(req,res){
  const respond=(status,body)=>{
   res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
   res.end(JSON.stringify(body));
  };
  if(req.method!=='POST'){respond(405,{ok:false,error:'METHOD_NOT_ALLOWED'});return;}
  try{
   if(!notificationOwnerEnabled20(env,{isDev,atomicEnabled,projectId})){
    respond(404,{ok:false,error:'NOT_FOUND'});return;
   }
   const verify=createSchedulerOidcVerifier20({
    serviceEmail:env.AMS_DEV_NOTIFICATION_WAKEUP_SA_EMAIL,
    audience:env.AMS_DEV_NOTIFICATION_WAKEUP_AUDIENCE,fetchImpl,now
   });
   if(!await verify(req.headers.authorization)){respond(403,{ok:false,error:'FORBIDDEN'});return;}
   if(!worker||typeof worker.scan!=='function')throw Error('NOTIFICATION_WAKEUP_WORKER_REQUIRED');
   const sample=await worker.scan({limit:limitPerState});
   if(!Array.isArray(sample.results)||sample.results.length>3*limitPerState)
    throw Error('NOTIFICATION_WAKEUP_RESULT_INVALID');
   const states={};
   for(const item of sample.results){
    if(!allowedStates.has(item.state))throw Error('NOTIFICATION_WAKEUP_RESULT_INVALID');
    states[item.state]=(states[item.state]||0)+1;
   }
   respond(200,{ok:true,scope:'BOUNDED_DUE_SAMPLE',limitPerState,examined:sample.results.length,states});
  }catch{
   console.error('[AMS_NOTIFICATION_WAKEUP_FAILED]','NOTIFICATION_WAKEUP_UNAVAILABLE');
   respond(503,{ok:false,error:'NOTIFICATION_WAKEUP_UNAVAILABLE'});
  }
 };
}
