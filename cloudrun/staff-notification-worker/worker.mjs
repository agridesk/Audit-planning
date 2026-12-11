import assert from 'node:assert/strict';
import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
import {createReferenceTablesFirestoreStore20} from './reference-tables-firestore-20.js';
import {createPlanningFirestoreRoster20} from './planning-firestore-roster-20.js';
import {createNativeModelCEventDispatcher20} from './planning-model-c-native-event-dispatch-20.js';
import {createDevModelCResendDelivery20} from './planning-model-c-dev-resend-delivery-20.js';
import {createFirestoreEcasApprovalRenderer20} from './notification-ecas-approval-firestore-20.js';
import {isProductionEcasNotice,isProductionExtensionNotice,productionStaffNotificationPolicy,readProductionEcasExtension,readProductionEcasSwap,renderProductionEcasSwap,verifyProductionEcasNotice} from './production-staff-notification-policy.mjs';
import {renderProductionEcasExtension} from './production-ecas-extension-mail.mjs';

const projectId='audit-management-system-2-prod';
async function main(){
 const expectedJob='ams20-staff-notification-delivery';
 assert.equal(process.env.CLOUD_RUN_JOB,expectedJob);
 const metadata=async path=>{
  const response=await fetch('http://metadata.google.internal/computeMetadata/v1/'+path,
   {headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(6000)});
  assert(response.ok);
  return response;
 };
 const [project,identity]=await Promise.all([
  metadata('project/project-id').then(r=>r.text()),metadata('instance/service-accounts/default/email').then(r=>r.text())
 ]);
 assert.equal(project.trim(),projectId);
 assert.equal(identity.trim(),`ams20-staff-mail-runtime@${projectId}.iam.gserviceaccount.com`);
 const {access_token:token}=await metadata('instance/service-accounts/default/token').then(r=>r.json());
 const root=`/v1/projects/${projectId}/databases/(default)/documents`;
 const scopedFetch=(url,options)=>{
  const dest=new URL(url);
  assert(dest.origin==='https://firestore.googleapis.com'&&(dest.pathname.startsWith(root+'/')||dest.pathname.startsWith(root+':')));
  return fetch(url,{...options,signal:AbortSignal.timeout(20000)});
 };
 const opts={projectId,getToken:async()=>token,fetchImpl:scopedFetch};
 const references=createReferenceTablesFirestoreStore20({...opts,productionReadOnly:true});
 const [settings,configuration,roster]=await Promise.all([references.readTable('notification_delivery_settings'),
  references.readTable('notification_config'),createPlanningFirestoreRoster20(references.readTable).list()]);
 const ecasOwnerEnabled=process.env.AMS_PROD_ECAS_OWNER_MAIL_ENABLED==='true';
 const policy=productionStaffNotificationPolicy({settings,configuration,roster,ecasOwnerEnabled,
  liveStaffEnabled:process.env.AMS_PROD_STAFF_MAIL_RELEASED==='true'});
 if(!policy.running){console.log(JSON.stringify({mode:policy.mode,sent:0,queueChanged:false}));return;}
 const store=createPlanningAtomicFirestoreStore({...opts,prefix:'ams_planning_20_prod',productionNativeWorkflow:true,productionEventDelivery:true});
 const send=createDevModelCResendDelivery20({apiKey:process.env.AMS_PROD_NOTIFICATION_RESEND_KEY,
  allowedRecipients:policy.allowedRecipients,idempotencyNamespace:'ams-model-c-prod'});
 const render=createFirestoreEcasApprovalRenderer20(references);
 const extension=event=>ecasOwnerEnabled?readProductionEcasExtension(event,store):null;
 const verify=async event=>isProductionExtensionNotice(event)?Boolean(await extension(event)):
  ecasOwnerEnabled&&verifyProductionEcasNotice(event,store.readAudit);
 const worker=createNativeModelCEventDispatcher20({store,
  decide:async(event,context)=>policy.decide(event,{...context,verifiedEcas:await verify(event)}),
  async deliver(event,context){
   if(isProductionExtensionNotice(event)){
    const change=await extension(event);
    const rendered=change?await renderProductionEcasExtension(change,references):undefined;
    return send(policy.envelope(event,{verifiedEcas:Boolean(change),rendered}),context);
   }
   if(!isProductionEcasNotice(event))return send(policy.envelope(event),context);
   if(event.payload.ecasSwapBriefings){
    const briefings=ecasOwnerEnabled?await readProductionEcasSwap(event,store.readAudit):null;
    const rendered=briefings?renderProductionEcasSwap(briefings,event.payload.externalReason,roster):undefined;
    return send(policy.envelope(event,{verifiedEcas:Boolean(briefings),rendered}),context);
   }
   const verifiedEcas=await verify(event);
   const rendered=verifiedEcas?await render([event.payload.ecasBriefing]):undefined;
   return send(policy.envelope(event,{verifiedEcas,rendered}),context);
  }
 });
 const result=await worker.scan({limit:20});
 console.log(JSON.stringify({mode:policy.mode,...result}));
 if(result.counts.ERROR)process.exitCode=1;
}

if(process.env.CLOUD_RUN_JOB)await main();
