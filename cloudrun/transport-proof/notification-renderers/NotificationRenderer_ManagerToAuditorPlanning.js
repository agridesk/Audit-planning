/***********************************************************************
 * FILE: NotificationRenderer_ManagerToAuditorPlanning.gs
 * BUILD: 2026-05-23_RENDERER_MANAGER_TO_AUDITOR_PLANNING_CONSTRAINTS_R2
 *
 * PURPOSE
 * - Renders manager-planned audit mails to auditors. Detailed operational planning package with GPS, planning days, calendar links, scopes and acceptance CTA.
 * - Shared badge/table/date helpers live in NotificationRenderer_SharedHtmlHelpers.gs.
 * - No queue writes.
 * - No status decisions.
 * - No delivery logic.
 ***********************************************************************/

/* ============================================================
 * Renderer: manager to auditor planning
 * ============================================================ */

function NB_renderRichOperational_(n) {
  var subject = NB_managerToAuditorMailSubject_(n);
  var lines = [];
  lines.push('Event: ' + n.eventCode);
  if (n.company) lines.push('Company: ' + n.company);
  if (NB_mpsNumber_(n)) lines.push('MPS Number: ' + NB_mpsNumber_(n));
  if (n.displayStatus) lines.push('Status result: ' + n.displayStatus);
  if (n.scopes && n.scopes.length) lines.push('Scopes: ' + n.scopes.join(', '));
  if (n.country) lines.push('Country: ' + n.country);
  if (n.region) lines.push('Region: ' + n.region);
  if (n.plannedHours !== '' && n.plannedHours !== null) lines.push('Total planned hours: ' + n.plannedHours);

  var managerToAuditorBlocks = NB_managerToAuditorEnrichedBlocks_(n);

  if (managerToAuditorBlocks && managerToAuditorBlocks.length) {
    lines.push('');
    lines.push('Planning days:');
    for (var i = 0; i < managerToAuditorBlocks.length; i++) {
      var b = managerToAuditorBlocks[i];
      lines.push('- ' + NB_blockLineText_(b));
    }
  }

  if (n.locations && n.locations.length) {
    lines.push('');
    lines.push('Locations / GPS:');
    for (var j = 0; j < n.locations.length; j++) {
      var l = n.locations[j];
      lines.push('- ' + (l.code ? l.code + ': ' : '') + (l.name || 'Location') + (l.gps ? ' | GPS: ' + l.gps : '') + (l.comment ? ' | ' + l.comment : ''));
    }
  }

  if (n.companyComments) {
    lines.push('');
    lines.push('Comments:');
    lines.push(n.companyComments);
  }

  if (n.nextSteps && n.nextSteps.length) {
    lines.push('');
    lines.push('What happens next:');
    for (var k = 0; k < n.nextSteps.length; k++) lines.push(n.nextSteps[k]);
  }

  return {
    subject: subject,
    body: lines.join('\n'),
    htmlBody: NB_renderRichOperationalHtml_(n)
  };
}

function NB_renderRichOperationalHtml_(n) {
  n=n||{};
  var blocks=NB_managerToAuditorEnrichedBlocks_(n);
  var html=[],mps=NB_mpsNumber_(n),locations=Array.isArray(n.locations)?n.locations:[];
  var company=NB_clean_(n.company||'Audit'),status=NB_clean_(n.displayStatus||'Pending acceptance');
  var scope=NB_managerToAuditorScopeTitle_(n),contact=NB_clean_(n.contactName||'');
  var contactEmail=NB_clean_(n.contactEmail||''),contactPhone=NB_clean_(n.contactPhone||''),first=blocks[0]||{};
  if(!contact)contact=NB_clean_(first.contactName||'');
  if(!contactEmail)contactEmail=NB_clean_(first.contactEmail||'');
  if(!contactPhone)contactPhone=NB_clean_(first.contactPhone||'');
  var gps=NB_clean_(first.gps||'');
  if(!gps && locations.length)gps=NB_clean_(locations[0].gps||'');
  var maps=NB_managerToAuditorMapsForBlock_(n,first);
  function item(label,value){return value?'<div style="margin:0 0 11px"><span style="font-size:11px;color:#64748b">'+NB_html_(label)+'</span><div style="font-size:13px;color:#172033;margin-top:2px">'+NB_html_(value)+'</div></div>':'';}
  html.push('<div style="font-family:Arial,Helvetica,sans-serif;color:#172033;max-width:690px;font-size:13px;line-height:1.5">');
  html.push('<div style="border:1px solid #dce5f0;border-radius:12px;padding:18px 20px;background:#fff">');
  html.push('<div style="font-size:20px;font-weight:700;color:#101d37;margin-bottom:5px">'+NB_html_(company)+'</div>');
  if(mps)html.push('<div style="font-size:12px;color:#64748b;margin-bottom:11px">MPS '+NB_html_(mps)+'</div>');
  html.push('<div style="font-size:12px;color:#2563eb;background:#eff6ff;border-radius:12px;display:inline-block;padding:3px 10px;margin-bottom:15px">'+NB_html_(status)+'</div>');
  html.push('<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top" style="width:53%;padding-right:18px">');
  if(scope)html.push(item('Scope',scope));
  if(blocks.length) {
    html.push('<div style="font-size:11px;color:#64748b;margin-bottom:5px">'+(blocks.length>1?'Planned days':'Planned day')+'</div>');
    for(var i=0;i<blocks.length;i++){
      var block=blocks[i],date=NB_prettyDate_(block.date),times=NB_externalTimeRangePlain_(block.start,block.end);
      html.push('<div style="font-size:12px;border-bottom:1px solid #eef2f7;padding:5px 0">'+NB_html_(date)+' &nbsp; '+NB_html_(times)+'</div>');
      // Each audit day is a separate event, never one all-day/multi-day calendar span.
      html.push('<div style="padding:5px 0 10px;font-size:11px">');
      var gc=NB_managerToAuditorGoogleCalendarUrl_(n,block),ac=NB_managerToAuditorAppleCalendarDataUrl_(n,block,i);
      if(gc)html.push('<a href="'+NB_htmlAttr_(gc)+'" target="_blank" style="color:#2563eb;margin-right:12px;text-decoration:none">📅 Google Calendar</a>');
      if(ac)html.push('<a href="'+NB_htmlAttr_(ac)+'" style="color:#2563eb;text-decoration:none">▣ Apple Calendar</a>');
      html.push('</div>');
    }
  }
  html.push('</td><td valign="top" style="width:47%;border-left:1px solid #e2e8f0;padding-left:18px">');
  if(maps)html.push('<div style="margin-bottom:11px"><div style="font-size:11px;color:#64748b">Location</div><a href="'+NB_htmlAttr_(maps)+'" target="_blank" style="font-size:13px;color:#2563eb">Open in Google Maps ↗</a></div>');
  else html.push('<div style="margin-bottom:11px"><div style="font-size:11px;color:#64748b">Location</div><div style="font-size:12px;color:#64748b">Google Maps location not available</div></div>');
  if(locations.length)html.push(item('Locations',String(locations.length)+(locations.length===1?' location':' locations')));
  if(contact||contactEmail||contactPhone) {
    html.push('<div style="margin-bottom:11px"><div style="font-size:11px;color:#64748b">Contact person</div>');
    if(contact)html.push('<div style="font-size:13px">'+NB_html_(contact)+'</div>');
    if(contactEmail)html.push('<a style="color:#2563eb;font-size:12px" href="mailto:'+NB_htmlAttr_(contactEmail)+'">'+NB_html_(contactEmail)+'</a>');
    if(contactPhone)html.push('<div><a style="color:#2563eb;font-size:12px" href="tel:'+NB_htmlAttr_(contactPhone.replace(/[^0-9+]/g,''))+'">'+NB_html_(contactPhone)+'</a></div>');
    html.push('</div>');
  }
  html.push('</td></tr></table>');
  var checks=n.validation||{},hasSoft=!!(n.companyConstraints||checks.companyConstraints||checks.companyConstraintMeta);
  if(hasSoft)html.push('<div style="background:#fff9ed;border-radius:8px;padding:9px 11px;color:#8a5a22;font-size:11px;margin-top:12px">Soft constraints are preferences only; review details in the Auditor Portal.</div>');
  html.push('</div></div>');
  return html.join('');
}

function NB_managerToAuditorSimpleRowHtml_(label, value) {
  value = NB_clean_(value);
  var shown = NB_html_(value || '-');
  if (label.toLowerCase().indexOf('mail') >= 0 && value.indexOf('@') >= 0) {
    shown = '<a href="mailto:' + NB_htmlAttr_(value) + '" style="color:#2563eb;text-decoration:underline">' + NB_html_(value) + '</a>';
  }
  return '<tr><td style="width:155px;color:#667085;padding:3px 10px 3px 0;vertical-align:top;font-size:11px">' + NB_html_(label) + '</td><td style="padding:3px 0;vertical-align:top;font-size:11px;font-weight:700;color:#0f172a">' + shown + '</td></tr>';
}

function NB_miniLabelValue_(label, value, mode) {
  if (value === null || typeof value === 'undefined' || String(value).trim() === '') return '';
  var st = 'font-size:12px;font-weight:800;color:#0f172a;margin:2px 0 7px 0';
  if (mode === 'mps') st = 'font-size:16px;font-weight:900;color:#2563eb;margin:2px 0 7px 0;letter-spacing:.01em';
  if (mode === 'muted') st = 'font-size:10.5px;font-weight:700;color:#64748b;margin:2px 0 7px 0';
  return '<div style="font-size:10px;color:#64748b;font-weight:900;margin:0 0 1px 0">' + NB_html_(label) + '</div><div style="' + st + '">' + NB_html_(value) + '</div>';
}

function NB_miniLabelValueHtml_(label, htmlValue) {
  if (!htmlValue) return '';
  return '<div style="font-size:10px;color:#64748b;font-weight:900;margin:0 0 1px 0">' + NB_html_(label) + '</div><div style="font-size:12px;font-weight:800;color:#0f172a;margin:2px 0 7px 0">' + htmlValue + '</div>';
}

function NB_managerToAuditorLabelValue_(label, value, mode) {
  if (value === null || typeof value === 'undefined' || String(value).trim() === '') return '';
  var v = mode === 'html' ? String(value) : NB_html_(value);
  var valueStyle = 'font-size:10.5px;font-weight:800;color:#0f172a;margin-top:3px;margin-bottom:10px';
  if (mode === 'bigblue') valueStyle = 'font-size:16px;font-weight:900;color:#2563eb;margin-top:3px;margin-bottom:10px;letter-spacing:.01em';
  if (mode === 'muted') valueStyle = 'font-size:9px;font-weight:700;color:#64748b;margin-top:3px;margin-bottom:10px';
  return '<div style="font-size:9px;color:#64748b;font-weight:900;margin-bottom:2px">' + NB_html_(label) + '</div>' +
    '<div style="' + valueStyle + '">' + v + '</div>';
}

function NB_managerToAuditorMailtoMaybeHtml_(value) {
  value = NB_clean_(value);
  if (!value) return '';
  if (value.indexOf('@') >= 0) {
    return '<a href="mailto:' + NB_htmlAttr_(value) + '" style="color:#2563eb;text-decoration:underline;font-weight:800">' + NB_html_(value) + '</a>';
  }
  return NB_html_(value);
}

function NB_renderManagerToAuditorValidationHtml_(n) {
  n = n || {};
  var checks = n.validation || n.checks || {};

  var companyRows = NB_managerToAuditorOperationalConstraintRows_(n, checks);
  var rawAuditItems = NB_managerToAuditorValidationItems_(checks.auditConstraints || checks.audit || []);
  var constraintGroups = NB_operationalConstraintGroups_([], rawAuditItems);
  var auditorItems = NB_managerToAuditorValidationItems_(checks.auditorRotation || checks.auditor || checks.rotation || checks.qualification || checks.qualifications || checks.consecutive || []);

  if (!companyRows.length && !constraintGroups.audit.length && !auditorItems.length) return '';

  var html = [];
  html.push('<div style="font-size:14px;font-weight:900;color:#0f172a;margin:0 0 8px 0">Constraints & validation</div>');
  html.push('<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 14px 0"><tr>');

  html.push('<td valign="top" style="width:50%;padding-right:7px">');
  html.push('<div style="border:1px solid #fbbf24;border-radius:9px;background:#fffbeb;padding:8px 10px;min-height:86px">');
  html.push('<div style="font-size:11.5px;font-weight:900;color:#0f172a;margin:0 0 6px 0">Soft company constraints</div>');
  html.push(NB_managerToAuditorConstraintRowsHtml_(companyRows));
  if (constraintGroups.audit.length) {
    html.push('<div style="font-size:11.5px;font-weight:900;color:#0f172a;margin:8px 0 5px 0">Audit constraints</div>');
    html.push(NB_managerToAuditorValidationRowsHtml_(constraintGroups.audit));
  }
  html.push('<div style="font-size:10px;color:#92400e;margin-top:6px;line-height:1.35">Soft constraints are preferences only and do not block planning.</div>');
  html.push('</div>');
  html.push('</td>');

  html.push('<td valign="top" style="width:50%;padding-left:7px">');
  html.push('<div style="border:1px solid #86efac;border-radius:9px;background:#f0fdf4;padding:8px 10px;min-height:86px">');
  html.push('<div style="font-size:11.5px;font-weight:900;color:#0f172a;margin:0 0 6px 0">Auditor rotation & qualification</div>');
  html.push(NB_managerToAuditorValidationRowsHtml_(auditorItems));
  html.push('</div>');
  html.push('</td>');

  html.push('</tr></table>');
  return html.join('');
}

function NB_operationalConstraintGroups_(companyItems, auditItems) {
  companyItems = companyItems || [];
  auditItems = auditItems || [];
  var company = [];
  var audit = [];

  for (var i = 0; i < companyItems.length; i++) {
    var it = companyItems[i] || {};
    var text = NB_clean_(it.text);
    var key = text.toLowerCase();
    var out = { text: text, level: it.level || 'ok' };

    if (key.indexOf('time window') >= 0 || key.indexOf('preferred time') >= 0 || key.indexOf('outside preferred time') >= 0) {
      out.text = key.indexOf('conflict') >= 0 || key.indexOf('outside') >= 0 ? 'Time window conflict' : text;
      company.push(out);
      continue;
    }

    if (key.indexOf('company availability') >= 0 || key.indexOf('blocked weekday') >= 0 || key.indexOf('company unavailable') >= 0 || key.indexOf('non-preferred day') >= 0) {
      out.text = (key.indexOf('conflict') >= 0 || key.indexOf('blocked') >= 0 || key.indexOf('unavailable') >= 0 || key.indexOf('non-preferred') >= 0)
        ? 'Company availability conflict'
        : text;
      company.push(out);
      continue;
    }

    company.push(out);
  }

  for (var j = 0; j < auditItems.length; j++) {
    var ai = auditItems[j] || {};
    var aText = NB_clean_(ai.text);
    var aKey = aText.toLowerCase();
    var aOut = { text: aText, level: ai.level || 'ok' };
    if (aKey.indexOf('planning window') >= 0 || aKey.indexOf('outside planning window') >= 0) {
      aOut.text = aKey.indexOf('conflict') >= 0 || aKey.indexOf('outside') >= 0 ? 'Planning window conflict' : aText;
    }
    audit.push(aOut);
  }

  return {
    company: company,
    audit: audit,
    hasAny: company.length > 0 || audit.length > 0
  };
}


function NB_managerToAuditorOperationalConstraintRows_(n, checks) {
  n = n || {};
  checks = checks || {};
  var rows = [];

  function firstClean_() {
    for (var i = 0; i < arguments.length; i++) {
      var v = NB_clean_(arguments[i]);
      if (v && v !== '-') return v;
    }
    return '';
  }

  function push_(label, value) {
    value = NB_clean_(value);
    if (!value) value = '-';
    rows.push({ label: label, value: value });
  }

  var company = n.companyConstraints || n.companyConstraintMeta || n.companyMeta || {};
  var validation = n.validation || n.checks || {};
  var companyValidation = validation.companyConstraintMeta || validation.companyConstraintsMeta || {};

  var blocked = firstClean_(
    n.companyBlockedWeekdays,
    n.blockedWeekdays,
    n.companyLessAvailableOn,
    n.companyUnavailableWeekdays,
    company.blockedWeekdays,
    company.avoidDays,
    company.companyBlockedWeekdays,
    companyValidation.blockedWeekdays,
    companyValidation.avoidDays
  );

  var windowValue = firstClean_(
    n.companyTimeWindow,
    n.timeWindow,
    n.companyPreferredTimeWindow,
    n.companyPrefersAuditsBetween,
    company.timeWindow,
    company.companyTimeWindow,
    companyValidation.timeWindow
  );

  var from = firstClean_(n.companyTimeFrom, n.timeFrom, company.timeFrom, companyValidation.timeFrom);
  var to = firstClean_(n.companyTimeTo, n.timeTo, company.timeTo, companyValidation.timeTo);
  if (!windowValue && (from || to)) windowValue = (from || '-') + ' – ' + (to || '-');

  var preferredMonths = firstClean_(
    n.preferredAuditMonths,
    n.preferredAuditPeriod,
    n.preferred_audit_months,
    n.preferred_audit_period,
    company.preferredAuditMonths,
    company.preferredAuditPeriod,
    companyValidation.preferredAuditMonths,
    companyValidation.preferredAuditPeriod
  );

  var auditorUnavailable = firstClean_(
    n.auditorBlockedWeekdays,
    n.auditorUnavailableWeekdays,
    n.auditorLessAvailableOn,
    n.auditorDefaultBlockedWeekdays,
    company.auditorBlockedWeekdays,
    companyValidation.auditorBlockedWeekdays
  );

  push_('Company is less available on', blocked);
  push_('Company prefers audits between', windowValue);
  if (preferredMonths) push_('Preferred audit period', preferredMonths);
  push_('Auditor is less available on', auditorUnavailable);

  return rows;
}

function NB_managerToAuditorConstraintRowsHtml_(rows) {
  rows = rows || [];
  if (!rows.length) return '<div style="font-size:10.5px;line-height:1.55;color:#64748b">Not supplied</div>';

  var html = [];
  html.push('<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="border-collapse:collapse">');
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i] || {};
    html.push('<tr>');
    html.push('<td style="font-size:10.5px;line-height:1.45;color:#475569;padding:2px 7px 2px 0;vertical-align:top;width:58%">' + NB_html_(r.label || '') + '</td>');
    html.push('<td style="font-size:10.5px;line-height:1.45;color:#0f172a;font-weight:800;padding:2px 0;vertical-align:top;text-align:right">' + NB_html_(r.value || '-') + '</td>');
    html.push('</tr>');
  }
  html.push('</table>');
  return html.join('');
}


function NB_managerToAuditorValidationItems_(items) {
  if (!items) return [];
  if (!Array.isArray(items)) items = [items];
  var out = [];
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var text = '';
    var level = 'ok';
    var checked = true;
    var source = '';
    if (typeof item === 'string') {
      text = NB_clean_(item).replace(/^[✓⚠•✕]\s*/, '');
      var k = text.toLowerCase();
      if (item.indexOf('⚠') >= 0 || k.indexOf('not checked') >= 0 || k.indexOf('not configured') >= 0 || k.indexOf('unavailable') >= 0) level = 'warning';
      checked = !(k.indexOf('not checked') >= 0 || k.indexOf('not configured') >= 0 || k.indexOf('unavailable') >= 0);
    } else if (item && typeof item === 'object') {
      text = NB_clean_(item.label || item.message || item.text || item.name);
      level = NB_clean_(item.level || item.status || '').toLowerCase() || 'ok';
      checked = item.checked === false ? false : true;
      source = NB_clean_(item.source || '');
    }
    if (!text) continue;
    if (!checked && level === 'ok') level = 'info';
    out.push({ text:text, level:level, checked:checked, source:source });
  }
  return out;
}

function NB_managerToAuditorValidationRowsHtml_(items) {
  items = items || [];
  if (!items.length) return '<div style="font-size:11px;line-height:1.6;color:#64748b">Not checked / not supplied</div>';
  var html = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i] || {};
    var level = String(it.level || '').toLowerCase();
    var textKey = String(it.text || '').toLowerCase();
    var checked = it.checked !== false;
    var icon = '✓';
    var color = '#15803d';
    if (!checked || level === 'info' || level === 'unknown' || textKey.indexOf('not checked') >= 0 || textKey.indexOf('not configured') >= 0 || textKey.indexOf('unavailable') >= 0) {
      icon = '•';
      color = '#64748b';
    } else if (level.indexOf('warn') >= 0 || level.indexOf('fail') >= 0 || level.indexOf('issue') >= 0 || textKey.indexOf('conflict') >= 0) {
      icon = '⚠';
      color = '#92400e';
    }
    html.push('<div style="font-size:11px;line-height:1.6;color:#0f172a"><span style="color:' + color + ';font-weight:900">' + icon + '</span>&nbsp;&nbsp;' + NB_html_(it.text) + '</div>');
  }
  return html.join('');
}

function NB_managerToAuditorAcceptInPortalCtaHtml_(n) {
  if (n && n.templatePreviewOnly === true) return '<div style="font-size:11px;color:#64748b;font-weight:700">Template preview only — no audit action is available for this synthetic test record.</div>';
  var url = NB_portalUrlForOperational_(n || {});
  if (!url) return '<span style="font-size:11px;color:#64748b">Open Audit Grid 2.0 using your normal AMS bookmark.</span>';
  // Email is navigation only. The Auditor Portal owns authenticated ACCEPT.
  return '<a href="' + NB_htmlAttr_(url) + '" target="_self" rel="noopener noreferrer" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:8px 12px;border-radius:7px;font-size:11px;font-weight:900;line-height:1.1">Open pending acceptances in Auditor Portal</a>';
}

function NB_portalUrlForOperational_(n) {
  n = n || {};
  var url = NB_portalBaseUrl20_('AUDITOR');
  if (!url) try {
    url = NB_clean_(NB_getRuleValue_('AUDITOR_PORTAL_URL', '') || NB_getRuleValue_('PORTAL_URL', '') || NB_getRuleValue_('AUDIT_PORTAL_URL', '') || NB_getRuleValue_('APP_AUDITOR_PORTAL_URL', ''));
  } catch (e) {}
  // No arbitrary payload-provided destination: server-configured portal only.
  // Authentication 2.0 owns access; email navigation never commits a status change.
  if (!/^https:\/\/[^\s<>"']+$/.test(url)) return '';
  var match = url.match(/^(https:\/\/[^\/?#]+)/);
  return match ? match[1] + '/?status=APPROVED' : url;
}


/* ============================================================
 * Manager -> Auditor calendar / CTA helpers
 * Owner: this renderer only.
 * No queue writes, no status decisions, no delivery logic.
 * ============================================================ */

function NB_managerToAuditorMailSubject_(n) {
  n = n || {};
  var mps = NB_mpsNumber_(n);
  var company = NB_clean_(n.company || '');
  var scopes = NB_managerToAuditorScopeTitle_(n);
  var parts = ['Audit planned'];
  if (mps) parts.push(mps);
  if (company) parts.push(company);
  if (scopes) parts.push(scopes);
  return parts.join(' – ');
}

function NB_managerToAuditorScopeTitle_(n) {
  n = n || {};
  var scopes = [];
  try {
    if (n.scopes && n.scopes.length) scopes = NB_scopeDisplayList_(n.scopes,n.scopePresentation);
  } catch (e) {
    if (n.scopes && n.scopes.length) scopes = n.scopes.slice();
  }
  return scopes.join(' / ');
}

function NB_managerToAuditorCalendarTitle_(n, block) {
  n = n || {};
  block = block || {};
  var mps = NB_mpsNumber_(n) || NB_clean_(block.mpsNumber || block.auditNumber || '');
  var company = NB_clean_(n.company || block.company || block.companyName || '');
  var scopes = NB_managerToAuditorScopeTitle_(n);
  if (!scopes) scopes = NB_clean_(block.scopeText || block.scope || '');
  var parts = [];
  if (mps) parts.push(mps);
  if (company) parts.push(company);
  if (scopes) parts.push(scopes);
  return parts.length ? parts.join(' – ') : 'Audit planning';
}

function NB_managerToAuditorLocationText_(value) {
  var v = NB_clean_(value);
  if (!v) return '';
  if (/^hq$/i.test(v)) return '';
  return v;
}

function NB_managerToAuditorEnrichedBlocks_(n) {
  n = n || {};
  var blocks = n.blocks || [];
  var out = [];
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i] || {};
    var c = {};
    for (var k in b) {
      if (Object.prototype.hasOwnProperty.call(b, k)) c[k] = b[k];
    }

    c.company = NB_clean_(c.company || c.companyName || n.company || '');
    c.companyName = c.company;
    c.auditId = NB_clean_(c.auditId || n.auditId || '');
    c.mpsNumber = NB_clean_(c.mpsNumber || c.auditNumber || NB_mpsNumber_(n));
    c.auditNumber = c.mpsNumber;
    c.scopes = (c.scopes && c.scopes.length) ? c.scopes : ((n.scopes && n.scopes.length) ? n.scopes.slice() : []);
    c.scopeText = NB_managerToAuditorScopeTitle_(n);
    c.execLoc = NB_managerToAuditorLocationText_(c.execLoc || c.executionLocation || c.location || c.locationName || '');
    c.location = c.execLoc;
    c.companyComments = NB_clean_(c.companyComments || n.companyComments || '');
    c.locationComments = NB_clean_(c.locationComments || n.locationComments || '');
    c.contactName = NB_clean_(c.contactName || n.contactName || '');
    c.contactEmail = NB_clean_(c.contactEmail || n.contactEmail || '');
    c.contactPhone = NB_clean_(c.contactPhone || n.contactPhone || '');
    c.country = NB_clean_(c.country || n.country || '');
    c.region = NB_clean_(c.region || n.region || '');
    out.push(c);
  }
  return out;
}

function NB_managerToAuditorPlanningTableHtml_(n) {
  n = n || {};
  var blocks = NB_managerToAuditorEnrichedBlocks_(n);
  if (!blocks.length) return '';

  var html = [];
  var total = NB_sumBlockHours_(blocks);

  html.push('<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="border-collapse:collapse;width:100%;font-size:9px;border:1px solid #dbe4f0;margin:0 0 8px 0">');
  html.push('<tr style="background:#f8fbff;color:#0f172a">');
  html.push(NB_thSoft_('Date'));
  html.push(NB_thSoft_('Day'));
  html.push(NB_thSoft_('Time'));
  html.push(NB_thSoft_('Hours'));
  html.push(NB_thSoft_('Location'));
  html.push(NB_thSoft_('GPS'));
  html.push(NB_thSoft_('Comment'));
  html.push(NB_thSoft_('Add to calendar'));
  html.push('</tr>');

  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i] || {};
    var dateText = NB_prettyDate_(b.date);
    if (blocks.length > 1) dateText += '<br><span style="color:#64748b">Day ' + (i + 1) + '</span>';

    html.push('<tr>');
    html.push(NB_tdSoftHtml_(dateText));
    html.push(NB_tdSoft_(NB_dayDisplay_(b, i)));
    html.push(NB_tdSoft_(NB_externalTimeRangePlain_(b.start, b.end)));
    html.push(NB_tdSoft_(b.hours !== '' && b.hours !== null ? NB_formatHours_(b.hours) : ''));
    html.push(NB_tdSoft_(b.execLoc || '-'));
    html.push(NB_tdSoftHtml_(b.gps ? '<a href="' + NB_htmlAttr_(NB_googleMapsUrl_(b.gps)) + '" target="_blank" style="color:#2563eb;text-decoration:underline">' + NB_html_(b.gps) + '</a>' : '-'));
    html.push(NB_tdSoft_(b.slotComment || '-'));
    html.push(NB_tdSoftHtml_(NB_managerToAuditorCalendarLinksHtml_(n, b, i)));
    html.push('</tr>');
  }

  if (total !== '') {
    html.push('<tr style="background:#f8fbff;font-weight:900">');
    html.push('<td colspan="3" style="padding:6px 7px;border-top:1px solid #e2e8f0;color:#0f172a">Total planned hours</td>');
    html.push('<td colspan="5" style="padding:6px 7px;border-top:1px solid #e2e8f0;color:#0f172a">' + NB_html_(NB_formatHours_(total)) + '</td>');
    html.push('</tr>');
  }

  html.push('</table>');
  return html.join('');
}

function NB_managerToAuditorCalendarLinksHtml_(n, b, index) {
  var google = NB_managerToAuditorGoogleCalendarUrl_(n, b);
  var apple = NB_managerToAuditorAppleCalendarDataUrl_(n, b, index);
  return '<table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:collapse"><tr>' +
    '<td style="padding:0 7px 0 0">' + NB_googleCalendarIconLinkHtml_(google) + '</td>' +
    '<td style="padding:0">' + NB_appleCalendarIconLinkHtml_(apple) + '</td>' +
    '</tr></table>';
}

function NB_managerToAuditorMapsForBlock_(n,b) {
  n=n||{};b=b||{};
  var gps=NB_clean_(b.gps||''),locations=Array.isArray(n.locations)?n.locations:[];
  if(!gps&&locations.length){
    var code=NB_clean_(b.execLoc||b.location||'').toLowerCase();
    for(var i=0;i<locations.length;i++){
      var loc=locations[i]||{};
      if(code&&(NB_clean_(loc.code).toLowerCase()===code||NB_clean_(loc.name).toLowerCase()===code)){gps=NB_clean_(loc.gps);break;}
    }
    if(!gps&&locations.length===1)gps=NB_clean_(locations[0].gps);
  }
  if(!gps)return '';
  return /^https:\/\/(?:www\.)?(?:google\.[^/]+\/maps|maps\.google\.[^/]+\/)/i.test(gps)?gps:NB_googleMapsUrl_(gps);
}

function NB_managerToAuditorCalendarDescriptionLines_(n, b) {
  n = n || {};
  b = b || {};
  var locationName = NB_managerToAuditorLocationText_(b.execLoc || b.location || '');
  var gps = NB_clean_(b.gps || '');
  var mapsUrl = NB_managerToAuditorMapsForBlock_(n,b);
  var desc = [];

  if (NB_mpsNumber_(n) || b.mpsNumber || b.auditNumber) desc.push('MPS: ' + NB_clean_(NB_mpsNumber_(n) || b.mpsNumber || b.auditNumber));
  if (n.company || b.company) desc.push('Company: ' + NB_clean_(n.company || b.company));
  if (NB_managerToAuditorScopeTitle_(n)) desc.push('Scopes: ' + NB_managerToAuditorScopeTitle_(n));
  if (locationName && !mapsUrl) desc.push('Location: ' + locationName);
  if (mapsUrl) desc.push('Google Maps: ' + mapsUrl);
  var contactName=NB_clean_(n.contactName||b.contactName||'');
  var contactEmail=NB_clean_(n.contactEmail||b.contactEmail||'');
  var contactPhone=NB_clean_(n.contactPhone||b.contactPhone||'');
  if(contactName||contactEmail||contactPhone){
    desc.push('');
    if(contactName)desc.push('Contact person: '+contactName);
    if(contactEmail)desc.push('Email: '+contactEmail);
    if(contactPhone)desc.push('Mobile / phone: '+contactPhone);
  }
  var managerComment=NB_clean_(n.comment||n.reason||'');
  if(managerComment){desc.push('');desc.push('Manager comment: '+managerComment);}

  var slotComment=NB_clean_(b.slotComment||'');
  if(slotComment){desc.push('');desc.push('Audit day comment: '+slotComment);}
  var companyComment=NB_clean_(n.companyComments||b.companyComments||'');
  if(companyComment){desc.push('');desc.push('Company comments: '+companyComment);}

  return desc;
}

function NB_managerToAuditorGoogleCalendarUrl_(n, b) {
  b = b || {};
  var date = NB_calendarYmd_(b.date);
  if (!date) return '';

  var start = NB_calendarTime_(b.start || '09:00');
  var end = NB_calendarTime_(b.end || b.start || '10:00');

  var startStamp = date + 'T' + start + '00';
  var endStamp = date + 'T' + end + '00';

  var title = NB_managerToAuditorCalendarTitle_(n, b);
  var locationName = NB_managerToAuditorLocationText_(b.execLoc || b.location || '');
  var gps = NB_clean_(b.gps || '');
  var location = NB_managerToAuditorMapsForBlock_(n,b) || locationName;
  var details = NB_managerToAuditorCalendarDescriptionLines_(n, b);

  return 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    '&text=' + encodeURIComponent(title) +
    '&dates=' + encodeURIComponent(startStamp + '/' + endStamp) +
    '&details=' + encodeURIComponent(details.join('\n')) +
    '&location=' + encodeURIComponent(location);
}

function NB_managerToAuditorAppleCalendarDataUrl_(n, b, index) {
  b = b || {};
  var date = NB_calendarYmd_(b.date);
  if (!date) return '';

  var start = NB_calendarTime_(b.start || '09:00');
  var end = NB_calendarTime_(b.end || b.start || '10:00');
  var auditId = NB_clean_(n.auditId || b.auditId || 'audit');
  var uid = 'audit-planning-' + auditId + '-' + date + '-' + String(index || 0) + '@audit-planning-system';

  var title = NB_managerToAuditorCalendarTitle_(n, b);
  var locationName = NB_managerToAuditorLocationText_(b.execLoc || b.location || '');
  var gps = NB_clean_(b.gps || '');
  var location = NB_managerToAuditorMapsForBlock_(n,b) || locationName;
  var desc = NB_managerToAuditorCalendarDescriptionLines_(n, b);

  var ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Audit Planning System//ManagerToAuditorPlanning//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + NB_icsEscape_(uid),
    'DTSTAMP:' + date + 'T000000',
    'DTSTART:' + date + 'T' + start + '00',
    'DTEND:' + date + 'T' + end + '00',
    'SUMMARY:' + NB_icsEscape_(title),
    'LOCATION:' + NB_icsEscape_(location),
    'DESCRIPTION:' + NB_icsEscape_(desc.join('\n')),
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + NB_icsEscape_('Audit reminder: ' + title),
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  return 'data:text/calendar;charset=utf8,' + encodeURIComponent(ics);
}


/* ============================================================
 * Scope badge colors: Config_Scopes owner
 * ============================================================ */

/* ============================================================
 * APPROVAL_OPERATIONAL moved to NotificationRenderer_ApprovalOperational.gs
 * Operational digest routing moved with approval renderer.
 * This file owns RICH_OPERATIONAL only.
 * ============================================================ */
