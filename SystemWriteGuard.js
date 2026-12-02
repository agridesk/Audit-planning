// FILE: SystemWriteGuard.gs
// BUILD: 2026-09-22_SYSTEM_WRITE_GUARD_ALLOW_ALL_COMPAT
// PURPOSE:
//   Central fail-closed DEV/PROD write guard for all business write entrypoints.
//   Additive file. Does not perform writes itself.
//
// GOVERNANCE:
//   - PROD allows writes.
//   - DEV blocks by default.
//   - DEV can allow writes only when System_Config explicitly permits it.
//   - Missing System_Config or missing config helpers => FAIL CLOSED.
//   - TEST_PREFIX_ONLY requires auditId to start with DEV_ALLOWED_AUDIT_PREFIX.
//   - ALLOW and ALLOW_ALL are explicit DEV full-write modes. ALLOW_ALL is retained
//     as compatibility with the canonical System_Config value already in use.
//
// MANUAL TEST FUNCTIONS:
//   - SYS_WRITE_GUARD_TEST_BLOCK
//   - SYS_WRITE_GUARD_TEST_TEST_PREFIX
//   - SYS_WRITE_GUARD_DIAGNOSTICS

var SYS_WRITE_GUARD_BUILD = '2026-09-22_SYSTEM_WRITE_GUARD_ALLOW_ALL_COMPAT';
var SYS_WRITE_GUARD_READ_ONLY_DECISION_BUILD_20 = 'DEV_FENCE_READ_ONLY_V1';

function SYS_ENFORCE_WRITE_ALLOWED(actionName, auditId) {
  var decision = SYS_WRITE_GUARD_DECIDE_(actionName, auditId);

  if (!decision.allowed) {
    throw new Error(decision.message || 'Write blocked by SystemWriteGuard');
  }

  return decision;
}

function SYS_REQUIRE_WRITE_ALLOWED(actionName, auditId) {
  return SYS_ENFORCE_WRITE_ALLOWED(actionName, auditId);
}

function SYS_IS_WRITE_ALLOWED(actionName, auditId) {
  try {
    SYS_ENFORCE_WRITE_ALLOWED(actionName, auditId);
    return true;
  } catch (e) {
    return false;
  }
}

function SYS_WRITE_GUARD_RESULT(actionName, auditId) {
  var decision = SYS_WRITE_GUARD_DECIDE_(actionName, auditId);

  if (decision.allowed) {
    return {
      success: true,
      ok: true,
      allowed: true,
      env: decision.env,
      action: decision.action,
      auditId: decision.auditId,
      mode: decision.mode,
      build: SYS_WRITE_GUARD_BUILD
    };
  }

  return {
    success: false,
    ok: false,
    allowed: false,
    code: decision.code || 'WRITE_BLOCKED',
    message: decision.message || 'Write blocked by SystemWriteGuard',
    env: decision.env,
    action: decision.action,
    auditId: decision.auditId,
    mode: decision.mode,
    build: SYS_WRITE_GUARD_BUILD
  };
}

function SYS_WRITE_GUARD_DECIDE_(actionName, auditId, options) {
  var action = String(actionName || 'WRITE').trim().toUpperCase();
  var id = String(auditId || '').trim();

  var unavailable = SYS_WRITE_GUARD_CONFIG_UNAVAILABLE_(action, id);
  if (unavailable) return unavailable;

  var cfg;
  if (options && options.readOnly === true) {
    try {
      cfg = SYS_WRITE_GUARD_READ_ONLY_CONFIG_();
    } catch (configError) {
      return {
        allowed: false, env: 'UNKNOWN', action: action, auditId: id,
        mode: 'FAIL_CLOSED', code: 'SYSTEM_CONFIG_UNAVAILABLE'
      };
    }
  } else {
    cfg = SYS_getConfig_();
  }
  var env = String(SYS_getEnv_() || '').trim().toUpperCase();

  // DEV-only cutover fence. The legacy GAS script property must be set to
  // CLOUD_RUN only after independent exclusive-writer verification. Once set,
  // legacy SWAP is not an exception: a second planning writer is unsafe. Missing
  // property preserves existing legacy DEV behavior.
  if (env === 'DEV') {
    try {
      if (PropertiesService.getScriptProperties().getProperty('AMS_DEV_PLANNING_CANONICAL_OWNER_20') === 'CLOUD_RUN' &&
          /^(STATUS_|PLANNING_|REJECT_)/.test(action)) {
        return {
          allowed: false, env: env, action: action, auditId: id,
          mode: 'CLOUD_RUN_CANONICAL_OWNER',
          code: 'DEV_LEGACY_PLANNING_WRITER_RETIRED',
          message: 'DEV legacy planning/status write retired; Cloud Run is the canonical owner.'
        };
      }
    } catch (fenceError) {
      return {
        allowed: false, env: env, action: action, auditId: id,
        mode: 'CANONICAL_OWNER_UNVERIFIED',
        code: 'DEV_CANONICAL_OWNER_FENCE_UNAVAILABLE',
        message: 'DEV canonical owner fence could not be verified.'
      };
    }
  }

  if (env === 'PROD') {
    return {
      allowed: true,
      env: env,
      action: action,
      auditId: id,
      mode: 'PROD',
      message: 'PROD write allowed.'
    };
  }

  if (env !== 'DEV') {
    return {
      allowed: false,
      env: env || 'UNKNOWN',
      action: action,
      auditId: id,
      mode: 'UNKNOWN',
      code: 'INVALID_ENV',
      message: 'Write blocked: ENV must be DEV or PROD.'
    };
  }

  var allowDevWrites = SYS_WRITE_GUARD_BOOL_(cfg.ALLOW_DEV_WRITES);
  var mode = String(cfg.DEV_WRITE_MODE || 'BLOCK').trim().toUpperCase();
  var prefix = String(cfg.DEV_ALLOWED_AUDIT_PREFIX || 'TEST_').trim();

  if (!allowDevWrites) {
    return {
      allowed: false,
      env: env,
      action: action,
      auditId: id,
      mode: mode || 'BLOCK',
      code: 'DEV_WRITE_BLOCKED',
      message: 'DEV write blocked: ALLOW_DEV_WRITES is not TRUE.'
    };
  }

  if (!mode || mode === 'BLOCK') {
    return {
      allowed: false,
      env: env,
      action: action,
      auditId: id,
      mode: 'BLOCK',
      code: 'DEV_WRITE_BLOCKED',
      message: 'DEV write blocked: DEV_WRITE_MODE = BLOCK.'
    };
  }

  if (mode === 'TEST_PREFIX_ONLY') {
    if (!id) {
      return {
        allowed: false,
        env: env,
        action: action,
        auditId: id,
        mode: mode,
        code: 'DEV_WRITE_BLOCKED',
        message: 'DEV write blocked: missing auditId for TEST_PREFIX_ONLY.'
      };
    }

    if (prefix && id.indexOf(prefix) !== 0) {
      return {
        allowed: false,
        env: env,
        action: action,
        auditId: id,
        mode: mode,
        code: 'DEV_WRITE_BLOCKED',
        message: 'DEV write blocked: auditId must start with ' + prefix + '.'
      };
    }

    return {
      allowed: true,
      env: env,
      action: action,
      auditId: id,
      mode: mode,
      message: 'DEV write allowed for test-prefix audit.'
    };
  }

  if (mode === 'ALLOW' || mode === 'ALLOW_ALL') {
    return {
      allowed: true,
      env: env,
      action: action,
      auditId: id,
      mode: mode,
      message: 'DEV write allowed because DEV_WRITE_MODE = ' + mode + '.'
    };
  }

  return {
    allowed: false,
    env: env,
    action: action,
    auditId: id,
    mode: mode,
    code: 'DEV_WRITE_BLOCKED',
    message: 'DEV write blocked: unsupported DEV_WRITE_MODE = ' + mode + '.'
  };
}

// Do not use SYS_getConfig_ here: it can create System_Config when absent.
function SYS_WRITE_GUARD_READ_ONLY_CONFIG_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss && ss.getSheetByName('System_Config');
  if (!sheet) throw new Error('SYSTEM_CONFIG_UNAVAILABLE');
  var values = sheet.getDataRange().getValues();
  if (!Array.isArray(values) || !values.length || !Array.isArray(values[0])) throw new Error('SYSTEM_CONFIG_UNAVAILABLE');
  var headers = values[0].map(function(x) { return String(x || '').trim().toUpperCase(); });
  var keyHeaders = headers.filter(function(h) { return ['KEY', 'NAME', 'SETTING'].indexOf(h) >= 0; });
  if (keyHeaders.length !== 1 || headers.filter(function(h) { return h === 'DEV'; }).length > 1 ||
      headers.filter(function(h) { return h === 'VALUE'; }).length > 1) throw new Error('SYSTEM_CONFIG_UNAVAILABLE');
  var keyColumn = -1;
  ['KEY', 'NAME', 'SETTING'].some(function(name) {
    var i = headers.indexOf(name);
    if (i < 0) return false;
    keyColumn = i; return true;
  });
  var valueColumn = headers.indexOf('DEV');
  if (valueColumn < 0) valueColumn = headers.indexOf('VALUE');
  if (keyColumn < 0 || valueColumn < 0 || keyColumn === valueColumn) throw new Error('SYSTEM_CONFIG_UNAVAILABLE');
  var cfg = Object.create(null), seen = Object.create(null);
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (!Array.isArray(row)) throw new Error('SYSTEM_CONFIG_UNAVAILABLE');
    var name = String(row[keyColumn] || '').trim();
    if (!name) continue;
    if (Object.prototype.hasOwnProperty.call(seen, name)) throw new Error('SYSTEM_CONFIG_UNAVAILABLE');
    seen[name] = true; cfg[name] = row[valueColumn];
  }
  if (!Object.prototype.hasOwnProperty.call(cfg, 'ALLOW_DEV_WRITES') ||
      !Object.prototype.hasOwnProperty.call(cfg, 'DEV_WRITE_MODE') ||
      String(cfg.ALLOW_DEV_WRITES == null ? '' : cfg.ALLOW_DEV_WRITES).trim() === '' ||
      String(cfg.DEV_WRITE_MODE == null ? '' : cfg.DEV_WRITE_MODE).trim() === '') throw new Error('SYSTEM_CONFIG_UNAVAILABLE');
  return cfg;
}

function SYS_WRITE_GUARD_CONFIG_UNAVAILABLE_(action, auditId) {
  var missing = [];

  if (typeof SYS_getConfig_ !== 'function') missing.push('SYS_getConfig_');
  if (typeof SYS_getEnv_ !== 'function') missing.push('SYS_getEnv_');

  if (!missing.length) return null;

  return {
    allowed: false,
    env: 'UNKNOWN',
    action: String(action || 'WRITE').trim().toUpperCase(),
    auditId: String(auditId || '').trim(),
    mode: 'FAIL_CLOSED',
    code: 'SYSTEM_CONFIG_UNAVAILABLE',
    message: 'Write blocked: System_Config helpers unavailable: ' + missing.join(', ')
  };
}

function SYS_WRITE_GUARD_BOOL_(value) {
  var s = String(value || '').trim().toUpperCase();
  return s === 'TRUE' || s === 'YES' || s === '1' || s === 'Y';
}

function SYS_WRITE_GUARD_DIAGNOSTICS() {
  var out = {
    ok: true,
    build: SYS_WRITE_GUARD_BUILD,
    generatedAt: new Date().toISOString(),
    configAvailable: false,
    env: 'UNKNOWN',
    cfg: {},
    decisions: {},
    warnings: [],
    errors: []
  };

  try {
    out.configAvailable = (typeof SYS_getConfig_ === 'function' && typeof SYS_getEnv_ === 'function');

    if (!out.configAvailable) {
      out.ok = false;
      out.errors.push('System_Config helpers unavailable. Guard will fail closed.');
    } else {
      var cfg = SYS_getConfig_();
      out.env = String(SYS_getEnv_() || '').trim().toUpperCase();
      out.cfg = {
        ENV: String(cfg.ENV || ''),
        ALLOW_DEV_WRITES: String(cfg.ALLOW_DEV_WRITES || ''),
        DEV_WRITE_MODE: String(cfg.DEV_WRITE_MODE || ''),
        DEV_ALLOWED_AUDIT_PREFIX: String(cfg.DEV_ALLOWED_AUDIT_PREFIX || '')
      };
    }

    out.decisions.realAudit = SYS_WRITE_GUARD_DECIDE_('DIAG_REAL_AUDIT', 'AUD_REAL_SAMPLE');
    out.decisions.testAudit = SYS_WRITE_GUARD_DECIDE_('DIAG_TEST_AUDIT', 'TEST_SAMPLE');

    if (out.env === 'DEV' && out.decisions.realAudit.allowed) {
      out.warnings.push('Real audit writes are allowed in DEV. Use only intentionally.');
    }

    if (out.env === 'DEV' && !out.decisions.testAudit.allowed) {
      out.warnings.push('TEST_ audit writes are blocked in DEV. This is safe but limits testing.');
    }

  } catch (e) {
    out.ok = false;
    out.errors.push(String(e && e.message ? e.message : e));
  }

  try { Logger.log(JSON.stringify(out, null, 2)); } catch (eLog) {}
  return out;
}

function SYS_WRITE_GUARD_TEST_BLOCK() {
  var result = SYS_WRITE_GUARD_RESULT('TEST_BLOCK', 'AUD_REAL_SAMPLE');
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function SYS_WRITE_GUARD_TEST_TEST_PREFIX() {
  var result = SYS_WRITE_GUARD_RESULT('TEST_PREFIX', 'TEST_SAMPLE');
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
