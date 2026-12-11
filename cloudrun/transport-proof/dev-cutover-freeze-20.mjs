/** DEV cutover safety fence. Freezes the entire Cloud Run HTTP write surface,
 * including proxied legacy handlers. External GAS/Sheets writers require an
 * independent operational freeze; this module does NOT claim to stop them.
 */
import {planningAtomicOwnedHttpRoutes20} from './planning-atomic-cutover-guard-20.js';

const swapDirectReadRoutes=new Set(["/api/v1/manager/swap20/canonical-grid-dates","/api/v1/auditor/swap20/canonical-grid-dates","/api/v1/manager/swap20/list","/api/v1/auditor/swap20/list"]);

const swapDirectWriteRoutes=new Set(['/api/v1/manager/swap20/withdraw','/api/v1/manager/swap20/commit','/api/v1/auditor/swap20/respond']);

const swapReadOnlyRoutes=new Set([
 '/api/v1/manager/swap20/preview',
 '/api/v1/manager/swap20/eligible',
 '/api/v1/manager/swap20/diagnose',

 '/api/v1/manager/swap20/status',

]);

export function devCutoverFreezeDecision20({isDev,freezeEnabled,method,path,backfillWriteEnabled,legacyWritersFrozen,atomicPlanningEnabled=false,groupedVisitSaveEnabled=false,conceptReservationBridgeEnabled=false,scopeConstraintManagementEnabled=false,companyScopeFirestoreEnabled=false,companyCreateFirestoreEnabled=false,addOnConfirmationEnabled=false,swapDirectRouteEnabled=false,swapProposalRouteEnabled=false,swapDirectWriteRoutesEnabled=false,nativeNotificationPreview=false,nativeNotificationTestMail=false,nativeReadjustTimeEnabled=false,nativeEcasReviewEnabled=false}={}){
 if(isDev!==true||freezeEnabled!==true)return {allow:true};
 const verb=String(method||'').toUpperCase();
 if(['GET','HEAD','OPTIONS'].includes(verb))return {allow:true};
 if(verb==='POST'&&nativeNotificationPreview&&path==='/api/v1/notifications-manager-20/preview')return {allow:true};
 if(verb==='POST'&&nativeNotificationTestMail&&path==='/api/v1/notifications-manager-20/send-test')return {allow:true};
 if(verb==='POST'&&new Set(['/auth/otp/request','/auth/otp/verify','/auth/dev-login','/auth/logout']).has(path))
  return {allow:true};
 if(atomicPlanningEnabled===true&&verb==='POST'&&path==='/api/v1/manager/open-enrichment')return {allow:true};
 if(atomicPlanningEnabled===true&&verb==='POST'&&swapDirectReadRoutes.has(path))return {allow:true};
 if(atomicPlanningEnabled===true&&swapProposalRouteEnabled===true&&verb==='POST'&&
    ['/api/v1/manager/swap20/propose','/api/v1/manager/swap20/status'].includes(path))return {allow:true};
 if(atomicPlanningEnabled===true&&swapDirectRouteEnabled===true&&swapDirectWriteRoutesEnabled===true&&verb==='POST'&&
    swapDirectWriteRoutes.has(path))return {allow:true};
 // These POSTs are reads through the direct Firestore transport.
 if(atomicPlanningEnabled===true&&swapDirectRouteEnabled===true&&verb==='POST'&&swapReadOnlyRoutes.has(path))
  return {allow:true};
 if(atomicPlanningEnabled===true&&conceptReservationBridgeEnabled===true&&verb==='POST'&&path==='/api/v1/internal/concept-reservations')return {allow:true,atomicOwned:true};
 if(atomicPlanningEnabled===true&&groupedVisitSaveEnabled===true&&verb==='POST'&&path==='/api/v1/planning/grouped-visit-save')return {allow:true,atomicOwned:true};
 if(atomicPlanningEnabled===true&&verb==='POST'&&(
    nativeReadjustTimeEnabled===true&&path==='/api/v1/manager/readjust-time'||
    nativeEcasReviewEnabled===true&&path==='/api/v1/notifications-manager-20/ecas-review'))return {allow:true,atomicOwned:true};
 if(atomicPlanningEnabled===true&&scopeConstraintManagementEnabled===true&&verb==='POST'&&
    path==='/api/v1/manager/scope-constraints')return {allow:true,atomicOwned:true};
 if(atomicPlanningEnabled===true&&companyCreateFirestoreEnabled===true&&verb==='POST'&&
    path==='/api/v1/manager/company-management/create')return {allow:true,atomicOwned:true};
 if(atomicPlanningEnabled===true&&companyScopeFirestoreEnabled===true&&verb==='POST'&&
    path==='/api/v1/manager/company-management/scopes/certification')return {allow:true,atomicOwned:true};
 if(atomicPlanningEnabled===true&&addOnConfirmationEnabled===true&&verb==='POST'&&
    path==='/api/v1/manager/model-c-visit-preview')return {allow:true,atomicOwned:true};
 if(atomicPlanningEnabled===true&&verb==='POST'&&['/api/v1/manager/rejection-reasons','/api/v1/manager/certificate-followup'].includes(path))
  return {allow:true,atomicOwned:true};
 // In atomic mode, only explicitly owned R15 POST routes can write.
 // Fail closed on the legacy proxy, unclassified operations and other verbs.
 if(atomicPlanningEnabled===true&&verb==='POST'&&
    (planningAtomicOwnedHttpRoutes20.includes(path)||
     ['/api/v1/planning/direct-commit','/api/v1/planning/visit-composition-atomic','/api/v1/planning/atomic-recover','/api/v1/planning/atomic-forward-recover','/api/v1/planning/atomic-partial-repair','/api/v1/planning/atomic-self-planning-rescue','/api/v1/planning/atomic-composition-forward-recover','/api/v1/planning/reject-phone-recovery'].includes(path)))
  return {allow:true,atomicOwned:true};
 if(verb==='POST'&&path==='/api/v1/planning/atomic-backfill'&&atomicPlanningEnabled!==true&&backfillWriteEnabled===true&&legacyWritersFrozen===true)
  return {allow:true,backfillOnly:true};
 return {allow:false,status:423,error:'DEV_CUTOVER_WRITES_FROZEN'};
}
