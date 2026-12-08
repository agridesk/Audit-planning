import {createPlanningAtomicFirestoreStore} from './planning-atomic-firestore-store-20.js';
import {prepareNativeEcasSwap20} from './planning-native-swap-20.js';
import {createNativeModelCEventDispatcher20} from './planning-model-c-native-event-dispatch-20.js';
import {createDevModelCTestDelivery20,readDevModelCNotificationPolicy20} from './planning-model-c-dev-resend-delivery-20.js';
import {createReferenceTablesFirestoreStore20} from './reference-tables-firestore-20.js';
import {createFirestoreEcasApprovalRenderer20,planFirestoreEcasApprovalBatch20} from './notification-ecas-approval-firestore-20.js';

const projectId='audit-management-system-dev';
const metadata='http://metadata.google.internal/computeMetadata/v1/';
const getMetadata=(field)=>fetch(metadata+field,{headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(5000)});
const project=await getMetadata('project/project-id');
if(!project.ok||await project.text()!==projectId)throw Error('MODEL_C_EVENT_JOB_DEV_REQUIRED');

const tokenResponse=await getMetadata('instance/service-accounts/default/token');
if(!tokenResponse.ok)throw Error('MODEL_C_EVENT_JOB_METADATA_TOKEN_'+tokenResponse.status);
const {access_token:accessToken}=await tokenResponse.json();
const store=createPlanningAtomicFirestoreStore({projectId,getToken:async()=>accessToken,
 fetchImpl:(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(10_000)})});
const testRecipient=process.env.AMS_DEV_MODEL_C_TEST_RECIPIENTS;
const references=createReferenceTablesFirestoreStore20({projectId,getToken:async()=>accessToken});
const renderEcasApproval=createFirestoreEcasApprovalRenderer20(references);
const deliver=createDevModelCTestDelivery20({apiKey:process.env.AMS_DEV_NOTIFICATION_RESEND_API_KEY,testRecipient,
 renderEcasApproval});
const decide=process.env.AMS_DEV_FIRESTORE_NOTIFICATION_CONFIG_ENABLED==='true'?
 await readDevModelCNotificationPolicy20({testRecipient,store:references}):null;
if(process.env.AMS_DEV_WEEKLY_NOTIFICATION_ENABLED==='true'){
 if(!decide)throw Error('WEEKLY_DIGEST_FIRESTORE_POLICY_REQUIRED');
 try{
  const {planDevWeeklyNotificationDelivery20}=await import('./notification-weekly-digest-20.js');
  const planned=await planDevWeeklyNotificationDelivery20({store,references,now:new Date(),testRecipient});
  for(const envelope of planned)await store.enqueueWeeklyDevNotification(envelope);
 }catch(error){
  console.error('[AMS_WEEKLY_NOTIFICATION_ENQUEUE_FAILED]',String(error.message).slice(0,120));
  process.exitCode=1;
 }
}
const batching=process.env.AMS_DEV_ECAS_APPROVAL_BATCH_ENABLED==='true';
let invalid=new Set();
if(batching){
 if(!decide)throw Error('ECAS_APPROVAL_FIRESTORE_POLICY_REQUIRED');
 try{
  const batch=await planFirestoreEcasApprovalBatch20({store,decide,render:renderEcasApproval});
  invalid=batch.invalid;
  console.log('[AMS_ECAS_APPROVAL_BATCH]',JSON.stringify({bundled:batch.bundled,invalid:invalid.size}));
 }catch(error){
  console.error('[AMS_ECAS_APPROVAL_BATCH_FAILED]',String(error.message).slice(0,120));
  process.exitCode=1;
 }
}
const worker=createNativeModelCEventDispatcher20({store,deliver,decide,
 prepareSwap:event=>prepareNativeEcasSwap20(event,{readEvent:store.readNativeModelCEvent,readAudit:store.readAudit}),
 holdForEcasBatch:batching?
 (event,job,index)=>event.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST'&&!!event.payload.ecasBriefing&&
  index===job.events.length-1&&!invalid.has(job.operationId)&&!job.providerAttemptStartedAt?.[index]:null});
console.log('[AMS_MODEL_C_EVENT_JOB]',JSON.stringify(await worker.scan({limit:5})));
