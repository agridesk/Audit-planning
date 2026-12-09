function requireCondition(condition, code) {
 if (!condition) throw Error(code);
}

export function prepareReadyAdjustment20({audit, proposalId, baseRevision, blocks, scopes, auditorUid, externalReason, now}) {
 requireCondition(audit?.snapshot?.status === 'Accepted', 'ADJUSTMENT_REQUIRES_READY_AUDIT');
 requireCondition(typeof baseRevision === 'string' && baseRevision.length > 0 && audit.snapshot.sourceRevision === baseRevision, 'ADJUSTMENT_BOOKING_CHANGED');
 requireCondition(!['AWAITING_ACCEPTANCE', 'ECAS_PENDING'].includes(audit.snapshot.readyAdjustment?.state), 'ADJUSTMENT_ALREADY_OPEN');
 requireCondition(proposalId && auditorUid && Array.isArray(blocks) && blocks.length && Array.isArray(scopes) && now,
  'ADJUSTMENT_INPUT_INVALID');
 requireCondition(audit.auditorId === auditorUid, 'ADJUSTMENT_USE_AUDITOR_TRANSFER');
 const reason = typeof externalReason === 'string' ? externalReason.trim() : '';
 requireCondition(reason.length > 0 && reason.length <= 1500, 'ADJUSTMENT_ECAS_REASON_REQUIRED');
 return {proposalId, baseRevision, bookingRevision: audit.revision, blocks, scopes, auditorUid, externalReason: reason,
  state: 'AWAITING_ACCEPTANCE', createdAt: now};
}

export function resolveReadyAdjustment20({audit, proposalId, actorUid, decision, now}) {
 const proposal = audit?.snapshot?.readyAdjustment;
 requireCondition(proposal && proposal.proposalId === proposalId && proposal.state === 'AWAITING_ACCEPTANCE', 'ADJUSTMENT_NOT_PENDING');
 requireCondition(actorUid && actorUid === proposal.auditorUid, 'ADJUSTMENT_WRONG_AUDITOR');
 requireCondition(audit.snapshot.status === 'Accepted' && audit.snapshot.sourceRevision === proposal.baseRevision &&
  audit.revision === proposal.bookingRevision, 'ADJUSTMENT_BOOKING_CHANGED');
 requireCondition(now && ['ACCEPT', 'DECLINE'].includes(decision), 'ADJUSTMENT_DECISION_INVALID');
 return {...proposal, state: decision === 'ACCEPT' ? 'ECAS_PENDING' : 'DECLINED', decidedAt: now};
}
