/** Read-only observation of this DEV script's current guard decisions only.
 * It does not establish coverage of other deployments, triggers or writers. */
function SYS_DEV_PLANNING_FENCE_ATTESTATION_20() {
  var actions = [
    'STATUS_PLAN', 'STATUS_APPROVE', 'STATUS_ACCEPT', 'STATUS_COMPLETE', 'STATUS_COMPLETE_HOURS',
    'STATUS_CANCEL', 'STATUS_DENY', 'STATUS_REJECT', 'STATUS_REOPEN', 'STATUS_LIFECYCLE_METADATA',
    'PLANNING_WRITE', 'PLANNING_AVAILABILITY_LEGACY', 'PLANNING_AVAILABILITY_RELEASE',
    'PLANNING_DIRECT_RESERVE', 'PLANNING_DIRECT_CLEAR', 'PLANNING_RESTORE', 'PLANNING_RECONCILE',
    'PLANNING_MODEL_C_EXTENSION', 'PLANNING_MODEL_C_ANNUAL_CYCLE', 'PLANNING_MODEL_C_FINALIZE',
    'PLANNING_SWAP20_LEGACY', 'REJECT_ARCHIVE', 'REJECT_MODEL_C_LINK_CLOSE'
  ];
  var result = {verified:false, readOnly:true, guardBuild:null, code:'ATTESTATION_UNAVAILABLE', decisions:[]};
  if (typeof SYS_WRITE_GUARD_BUILD !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(SYS_WRITE_GUARD_BUILD) ||
      typeof SYS_WRITE_GUARD_READ_ONLY_DECISION_BUILD_20 !== 'string' || SYS_WRITE_GUARD_READ_ONLY_DECISION_BUILD_20 !== 'DEV_FENCE_READ_ONLY_V1' ||
      typeof SYS_WRITE_GUARD_DECIDE_ !== 'function' || typeof SYS_WRITE_GUARD_READ_ONLY_CONFIG_ !== 'function' ||
      typeof SYS_getConfig_ !== 'function' || typeof SYS_getEnv_ !== 'function') return result;
  result.guardBuild = SYS_WRITE_GUARD_BUILD;
  try {
    var props = PropertiesService.getScriptProperties();
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ScriptApp.getScriptId() !== '1AcQe5wV9uGwABV-Tv1ZXVaSEgXGHuI_au-WFzN3fh4M0L8ezHnfH93xb' ||
        !ss || ss.getId() !== '1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs' ||
        props.getProperty('AUDIT_RUNTIME_ENV') !== 'DEV' || SYS_getEnv_() !== 'DEV' ||
        props.getProperty('AMS_DEV_PLANNING_CANONICAL_OWNER_20') !== 'CLOUD_RUN') {
      result.code = 'ATTESTATION_CONTEXT_UNVERIFIED'; return result;
    }
    var codes = ['DEV_LEGACY_PLANNING_WRITER_RETIRED', 'DEV_WRITE_BLOCKED', 'DEV_CANONICAL_OWNER_FENCE_UNAVAILABLE', 'SYSTEM_CONFIG_UNAVAILABLE', 'INVALID_ENV'];
    var modes = ['CLOUD_RUN_CANONICAL_OWNER', 'CANONICAL_OWNER_UNVERIFIED', 'FAIL_CLOSED', 'BLOCK', 'ALLOW', 'ALLOW_ALL', 'TEST_PREFIX_ONLY', 'UNKNOWN', 'PROD'];
    var allFenced = true;
    for (var i = 0; i < actions.length; i++) {
      var decision = null;
      try { decision = SYS_WRITE_GUARD_DECIDE_(actions[i], '', {readOnly:true}); } catch (ignored) {}
      var code = decision && codes.indexOf(decision.code) >= 0 ? decision.code :
        decision && decision.allowed === true ? 'WRITE_ALLOWED' : 'DECISION_UNAVAILABLE';
      var mode = decision && modes.indexOf(decision.mode) >= 0 ? decision.mode : 'UNRECOGNIZED';
      result.decisions.push({action:actions[i], code:code, mode:mode});
      if (!decision || decision.allowed !== false || decision.env !== 'DEV' || decision.action !== actions[i] ||
          decision.code !== 'DEV_LEGACY_PLANNING_WRITER_RETIRED' || decision.mode !== 'CLOUD_RUN_CANONICAL_OWNER') allFenced = false;
    }
    if (props.getProperty('AUDIT_RUNTIME_ENV') !== 'DEV' || SYS_getEnv_() !== 'DEV' ||
        props.getProperty('AMS_DEV_PLANNING_CANONICAL_OWNER_20') !== 'CLOUD_RUN') {
      result.code = 'ATTESTATION_CONTEXT_CHANGED'; return result;
    }
    result.verified = allFenced;
    result.code = allFenced ? 'DEV_CANONICAL_OWNER_GUARD_VERIFIED' : 'DEV_CANONICAL_OWNER_GUARD_UNVERIFIED';
  } catch (ignored) {}
  return result;
}
