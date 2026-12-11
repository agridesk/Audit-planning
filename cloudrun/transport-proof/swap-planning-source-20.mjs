import {createVersionedPlanningAuditSource20} from './planning-firestore-grid-projection-20.js';

function ineligibleReason(audit, today) {
 if (!audit || audit.removed || audit.snapshot?.identityRetired) return 'AUDIT_MISSING';
 if (audit.pendingOperationId) return 'AUDIT_PENDING_WRITE';
 if (audit.snapshot?.status !== 'Accepted') return 'AUDIT_NOT_ACCEPTED';
 if (['AWAITING_ACCEPTANCE','ECAS_PENDING'].includes(audit.snapshot.readyAdjustment?.state)) return 'SWAP_DATE_ADJUSTMENT_ALREADY_PENDING';
 if (!audit.auditorId || !audit.blocks?.length) return 'AUDIT_SCHEDULE_MISSING';
 if (audit.blocks.some(block => block.date < today)) return 'AUDIT_SCHEDULE_IN_PAST';
 if (!audit.claimIds?.length) return 'AUDIT_RESERVATIONS_MISSING';
 return null;
}

export function createSwapPlanningSource20(store, {clock = () => new Date()} = {}) {
 const listAudits = createVersionedPlanningAuditSource20(store);
 const today = () => clock().toISOString().slice(0, 10);

 async function listCandidates() {
  const date = today();
  return (await listAudits()).filter(audit => !ineligibleReason(audit, date));
 }

 async function inspectPair(auditA, auditB) {
  if (!auditA || !auditB || auditA === auditB) throw Error('SWAP_DIAGNOSTIC_PAIR_INVALID');
  const date = today();
  const ids = [auditA, auditB];
  const audits = await store.batchGetAudits(ids);
  return Promise.all(ids.map(async auditId => {
   const audit = audits.find(record => record.auditId === auditId)?.value;
   const reason = ineligibleReason(audit, date);
   if (reason) return {auditId, reason};
   const claims = await store.inspectAuditClaimIndex(auditId, {expectedRevision: audit.revision, exactSchedule: true});
   return claims.ok ? {auditId, audit} : {auditId, reason: claims.reason};
  }));
 }

 return Object.freeze({listCandidates, inspectPair});
}
