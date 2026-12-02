/** Read-only configuration observation; this does not execute or attest a guard. */
function RUN_DEV_PLANNING_FENCE_OBSERVATION_20() {
  var result = SYS_DEV_PLANNING_FENCE_OBSERVATION_20();
  Logger.log(JSON.stringify(result));
  return result;
}

function SYS_DEV_PLANNING_FENCE_OBSERVATION_20() {
  var result = {
    code:'OBSERVATION_UNAVAILABLE', readOnly:true, guardDecisionObserved:false,
    writerFenceVerified:false, coversOtherDeployments:false, coversOtherWriters:false
  };
  function classify(value, allowed) {
    if (value === null || value === undefined || value === '') return 'UNSET';
    return allowed.indexOf(value) >= 0 ? value : 'OTHER';
  }
  try {
    if (ScriptApp.getScriptId() !== '1AcQe5wV9uGwABV-Tv1ZXVaSEgXGHuI_au-WFzN3fh4M0L8ezHnfH93xb') {
      result.code = 'OBSERVATION_CONTEXT_INVALID'; return result;
    }
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss || ss.getId() !== '1NhgaGxCU3BsEPMlKk14Iiz2XbPedS3e9sXI7OzeOJRs') {
      result.code = 'OBSERVATION_CONTEXT_INVALID'; return result;
    }
    var props = PropertiesService.getScriptProperties();
    function capture() {
      var keys = ['AUDIT_RUNTIME_ENV','ACTIVE_ENV','AUDIT_ACTIVE_ENV','ENV',
        'AMS_DEV_PLANNING_CANONICAL_OWNER_20','AMS_SWAP20_COMMIT_ENABLED','AMS_SWAP20_WRITE_AUTHORITY'];
      var values = keys.map(function(key) { return props.getProperty(key); });
      var sheet = ss.getSheetByName('System_Config');
      if (!sheet) throw new Error('CONFIG_MISSING');
      var rows = sheet.getLastRow(), cols = sheet.getLastColumn();
      if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || rows > 200 || cols < 2 || cols > 20)
        throw new Error('CONFIG_BOUNDS');
      var table = sheet.getRange(1,1,rows,cols).getValues();
      if (!Array.isArray(table) || table.length !== rows || table.some(function(row) {
        return !Array.isArray(row) || row.length !== cols;
      })) throw new Error('CONFIG_INCOMPLETE');
      var headers = table[0].map(function(value) { return String(value || '').trim().toUpperCase(); });
      var keyColumns = [], devColumns = [];
      headers.forEach(function(value,index) {
        if (['KEY','NAME','SETTING'].indexOf(value) >= 0) keyColumns.push(index);
        if (value === 'DEV') devColumns.push(index);
      });
      if (keyColumns.length !== 1 || devColumns.length !== 1) throw new Error('CONFIG_HEADERS');
      var config = {}, required = ['ALLOW_DEV_WRITES','DEV_WRITE_MODE'];
      table.slice(1).forEach(function(row) {
        var key = String(row[keyColumns[0]] || '').trim();
        if (required.indexOf(key) < 0) return;
        if (Object.prototype.hasOwnProperty.call(config,key)) throw new Error('CONFIG_DUPLICATE');
        var value = row[devColumns[0]];
        if (typeof value !== 'string' && typeof value !== 'boolean') throw new Error('CONFIG_VALUE');
        config[key] = String(value).trim().toUpperCase();
      });
      if (required.some(function(key) { return !Object.prototype.hasOwnProperty.call(config,key) || !config[key]; }))
        throw new Error('CONFIG_INCOMPLETE');
      return {properties:values, propertiesAfter:keys.map(function(key) { return props.getProperty(key); }),
        allow:config.ALLOW_DEV_WRITES, mode:config.DEV_WRITE_MODE};
    }
    var before = capture(), after = capture();
    if (JSON.stringify(before) !== JSON.stringify(after) ||
        JSON.stringify(before.properties) !== JSON.stringify(before.propertiesAfter) ||
        JSON.stringify(after.properties) !== JSON.stringify(after.propertiesAfter)) {
      result.code = 'OBSERVATION_CHANGED'; return result;
    }
    result.code = 'OBSERVATION_CAPTURED_UNVERIFIED';
    result.runtimeProperty = classify(after.properties[0],['DEV','PROD']);
    result.activeEnv = classify(after.properties[1],['DEV','PROD']);
    result.auditActiveEnv = classify(after.properties[2],['DEV','PROD']);
    result.envProperty = classify(after.properties[3],['DEV','PROD']);
    result.planningOwner = classify(after.properties[4],['CLOUD_RUN','SHEETS']);
    result.swapCommit = classify(after.properties[5],['true','false']);
    result.swapAuthority = classify(after.properties[6],['FIRESTORE','SHEETS']);
    result.allowDevWrites = classify(after.allow,['TRUE','FALSE','YES','NO','1','0','Y','N']);
    result.devWriteMode = classify(after.mode,['BLOCK','ALLOW','ALLOW_ALL','TEST_PREFIX_ONLY']);
    result.guardBuild = typeof SYS_WRITE_GUARD_BUILD === 'string' &&
      SYS_WRITE_GUARD_BUILD === '2026-09-22_SYSTEM_WRITE_GUARD_ALLOW_ALL_COMPAT' ? 'KNOWN_BUILD_LABEL' : 'UNKNOWN_BUILD_LABEL';
  } catch (ignored) {}
  return result;
}
