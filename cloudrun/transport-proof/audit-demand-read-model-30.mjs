import {auditBusinessIdentity30} from './audit-business-identity-30.mjs';

const ACTIVE_OBLIGATIONS = new Set(['OPEN', 'LINKED_TO_VISIT', 'PENDING_CERTIFICATE_FOLLOW_UP']);
const TERMINAL_OBLIGATIONS = new Set(['COMPLETED', 'CANCELLED', 'REJECTED', 'CLOSED']);
const ACTIVE_VISITS = new Set(['PENDING_PLANNING', 'PENDING_APPROVAL', 'APPROVED', 'ACCEPTED', 'READY']);
const TERMINAL_VISITS = new Set(['COMPLETED', 'CANCELLED', 'REJECTED']);
const SCENARIO_KINDS = new Set(['FORECAST', 'POTENTIAL']);
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

const clean = value => String(value ?? '').trim();
const status = value => clean(value).toUpperCase().replace(/[-\s]+/g, '_');
function day(value) {
  if (typeof value !== 'string' || !isoDay.test(value)) return '';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? '' : value;
}
const month = value => value.slice(0, 7);
const hours = value => Number.isFinite(value) && value >= 0 ? value : null;

function snapshotField(snapshot, field) {
  const index = snapshot.headers?.indexOf(field) ?? -1;
  return index >= 0 && snapshot.headers.lastIndexOf(field) === index ? snapshot.row?.[index] : undefined;
}

function sourceDay(value) {
  if (typeof value !== 'string') return '';
  return day(value) || (/^\d{4}-\d{2}-\d{2}T/.test(value) ? day(value.slice(0, 10)) : '');
}
const monthDate = (value, offset, last = false) => {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset + (last ? 1 : 0));
  if (last) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
};

export function resolveAuditDemandPeriod30({asOf, mode = 'ROLLING_12_MONTHS', year, from, through} = {}) {
  if (!day(asOf)) throw Error('DEMAND_AS_OF_REQUIRED');
  if (mode === 'ROLLING_12_MONTHS') {
    from = monthDate(asOf, 0);
    through = monthDate(asOf, 11, true);
  } else if (mode === 'CALENDAR_YEAR') {
    if (!Number.isInteger(year) || year < 1000 || year > 9999) throw Error('DEMAND_YEAR_INVALID');
    from = year + '-01-01';
    through = year + '-12-31';
  } else if (mode !== 'CUSTOM') {
    throw Error('DEMAND_PERIOD_MODE_INVALID');
  }
  if (!day(from) || !day(through) || from > through) throw Error('DEMAND_PERIOD_INVALID');
  return {mode, asOf, from, through};
}

function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = clean(keyOf(row));
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

function uniqueRows(rows, keyOf, kind, issues) {
  const valid = [];
  for (const row of rows) {
    if (clean(keyOf(row))) valid.push(row);
    else issues.push({code: kind + '_ID_MISSING'});
  }
  return [...groupBy(valid, keyOf)].flatMap(([id, entries]) => {
    if (entries.length === 1) return entries;
    issues.push({code: kind + '_DUPLICATE_ID', id});
    return [];
  });
}

function demandDate(record, period, issues) {
  const {id, windowFrom, windowTo, targetDate, conceptDate, plannedDate} = record;
  const from = day(windowFrom), to = day(windowTo);
  if (!from || !to || from > to) issues.push({code: 'DEMAND_WINDOW_UNKNOWN', id});
  const planned = day(plannedDate);
  if (planned && from && to && (planned < from || planned > to))
    issues.push({code:'DEMAND_PLANNED_OUTSIDE_WINDOW',id});
  const concept = day(conceptDate), target = day(targetDate);
  if (concept && from && to && (concept < from || concept > to))
    issues.push({code:'DEMAND_CONCEPT_OUTSIDE_WINDOW',id});
  if (target && from && to && (target < from || target > to))
    issues.push({code:'DEMAND_TARGET_OUTSIDE_WINDOW',id});
  if (to && to < period.asOf && from && from <= to)
    return {bucket:'OVERDUE', date:planned || concept || target || to, carryOver:to < period.from};
  const date = planned || (concept && (!from || concept >= from) && (!to || concept <= to) ? concept : '') ||
    (target && (!from || target >= from) && (!to || target <= to) ? target : '') || (from && from <= to ? to : '');
  if (!date) return {bucket:'UNALLOCATED', date:null};
  return {bucket:date >= period.from && date <= period.through ? month(date) : 'OUTSIDE_PERIOD', date};
}

function blockHours(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) return null;
  let total = 0;
  const minute = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null;
  const byDay = groupBy(blocks, block => day(block?.date));
  if ([...byDay.values()].reduce((sum, entries) => sum + entries.length, 0) !== blocks.length) return null;
  for (const entries of byDay.values()) {
    let last = -1;
    for (const block of [...entries].sort((a, b) => clean(a.start).localeCompare(clean(b.start)))) {
      const start = minute(block.start), end = block.end === '24:00' ? 1440 : minute(block.end);
      if (start === null || end === null || start >= end || start < last) return null;
      total += end - start;
      last = end;
    }
  }
  return total / 60;
}

function visitRecord(visit, linked, period, issues) {
  const snapshot = visit.snapshot ?? visit;
  const id = visit.auditId;
  const state = status(snapshot.status);
  if (!ACTIVE_VISITS.has(state) && !TERMINAL_VISITS.has(state)) {
    issues.push({code:'DEMAND_VISIT_STATUS_UNKNOWN', id});
    return null;
  }
  if ((visit.removed && state !== 'COMPLETED') || state === 'CANCELLED' || state === 'REJECTED') return null;
  const scopeHours = hours(snapshot.formalHours ?? snapshotField(snapshot,'Total audit time in hours'));
  if (scopeHours === null) issues.push({code:'DEMAND_VISIT_FORMAL_HOURS_UNKNOWN', id});
  const actualBlocks = visit.blocks ?? snapshot.blocks;
  const plannedBlockHours = blockHours(actualBlocks) ?? (state === 'COMPLETED' ? hours(snapshot.completedPlannedHours) : null);
  if (Array.isArray(actualBlocks) && actualBlocks.length && plannedBlockHours === null)
    issues.push({code:'DEMAND_PLANNED_BLOCK_HOURS_UNKNOWN', id});
  const plannedDate = day(snapshot.plannedDate) || (Array.isArray(actualBlocks)
    ? actualBlocks.map(block=>day(block?.date)).filter(Boolean).sort()[0] : '') || day(snapshotField(snapshot,'Date - Planned'));
  const starts = linked.map(item => day(item.windowFrom)).filter(Boolean).sort();
  const ends = linked.map(item => day(item.windowTo)).filter(Boolean).sort();
  const timing = {
    id, plannedDate, conceptDate:snapshot.conceptDate, targetDate:snapshot.targetDate,
    windowFrom:snapshot.windowFrom || snapshotField(snapshot,'Planning window from') || starts.at(-1),
    windowTo:snapshot.windowTo || snapshotField(snapshot,'Planning window to') || ends[0]
  };
  if (state === 'COMPLETED') {
    const finished = day(snapshot.auditEndDate) || day(snapshot.completedOn) ||
      sourceDay(snapshot.realizedAudit?.completedAt) || sourceDay(snapshot.completedAt);
    if (!finished) issues.push({code:'DEMAND_COMPLETION_DATE_UNKNOWN',id});
    return {
      id, kind:'REALIZED', bucket:finished && finished >= period.from && finished <= period.through
        ? month(finished) : finished ? 'OUTSIDE_PERIOD' : 'UNALLOCATED',
      date:finished || null, formalHours:scopeHours, plannedBlockHours, hoursDedicated:hours(snapshot.hoursDedicated),
      obligationIds:linked.map(item=>item.obligationId)
    };
  }
  return {
    id, status:state, plannedDate:plannedDate || null, windowFrom:timing.windowFrom ?? null,
    windowTo:timing.windowTo ?? null, kind:'CONFIRMED', ...demandDate(timing,period,issues), formalHours:scopeHours, plannedBlockHours,
    hoursDedicated:null, obligationIds:linked.map(item=>item.obligationId)
  };
}

function resolveIdentity(item) {
  if (clean(item?.businessIdentity)) return clean(item.businessIdentity);
  // Only fully specified upstream occurrence contracts produce a matchable identity.
  if (!item?.companyScopeId || !item?.occurrenceKind || !item?.occurrenceKey) return '';
  try {
    return auditBusinessIdentity30(item);
  } catch {
    return '';
  }
}

function summarize(obligations, visits) {
  const counts = {};
  const add = (record, field) => {
    if (record.bucket === 'OUTSIDE_PERIOD') return;
    const categories = counts[record.bucket] ??= {};
    const entry = categories[record.kind] ??= {
      obligations:0, visits:0, knownVisitFormalHours:0, knownUnlinkedObligationHours:0,
      knownPlannedBlockHours:0, knownRealizedDedicatedHours:0, unknownFormalHours:0, unknownDedicatedHours:0
    };
    entry[field]++;
    if (field === 'visits') {
      entry.knownVisitFormalHours += record.formalHours ?? 0;
      entry.knownPlannedBlockHours += record.plannedBlockHours ?? 0;
      entry.knownRealizedDedicatedHours += record.hoursDedicated ?? 0;
      if (record.formalHours === null) entry.unknownFormalHours++;
      if (record.kind === 'REALIZED' && record.hoursDedicated === null) entry.unknownDedicatedHours++;
    } else if (!record.visitId) {
      entry.knownUnlinkedObligationHours += record.formalHours ?? 0;
      if (record.formalHours === null) entry.unknownFormalHours++;
    }
  };
  for (const row of obligations) add(row,'obligations');
  for (const row of visits) add(row,'visits');
  return counts;
}

/** Pure strategic read model. Source adapters provide canonical identities and policy-evaluated scenario rows. */
export function buildAuditDemandReadModel30({period, obligations, visits, scenarios = []} = {}) {
  const range = resolveAuditDemandPeriod30(period);
  if (![obligations, visits, scenarios].every(Array.isArray)) throw Error('DEMAND_SOURCES_INCOMPLETE');
  const issues = [];
  const canonical = uniqueRows(obligations, item=>item?.obligationId, 'OBLIGATION', issues);
  const knownIdentity = groupBy(obligations,resolveIdentity);
  const conflicted = new Set([...knownIdentity].filter(([, rows])=>rows.length > 1).map(([identity])=>identity));
  for (const id of conflicted) issues.push({code:'DEMAND_BUSINESS_IDENTITY_CONFLICT',id});
  const linked = groupBy(canonical.filter(item=>!conflicted.has(resolveIdentity(item))),item=>item.auditId);
  const conflictedVisitIds = new Set([...conflicted].flatMap(identity=>knownIdentity.get(identity))
    .map(item=>clean(item.auditId)).filter(Boolean));
  const visitRows = [];
  for (const visit of uniqueRows(visits,item=>item?.auditId,'VISIT',issues)) {
    if (conflictedVisitIds.has(visit.auditId)) {
      issues.push({code:'DEMAND_VISIT_IDENTITY_CONFLICT',id:visit.auditId});
      continue;
    }
    const row = visitRecord(visit,linked.get(visit.auditId) ?? [],range,issues);
    if (row) visitRows.push(row);
  }
  const visitById = new Map(visitRows.map(row=>[row.id,row]));
  const obligationRows = [];
  for (const item of canonical) {
    const id = item.obligationId, state = status(item.obligationState);
    const identity = resolveIdentity(item);
    if (conflicted.has(identity)) continue;
    if (!identity) issues.push({code:'DEMAND_OBLIGATION_IDENTITY_UNKNOWN',id});
    const visit = visitById.get(item.auditId);
    if (state === 'COMPLETED') {
      if (visit?.kind === 'REALIZED') obligationRows.push({
        id, scopeCode:item.scopeCode ?? null, companyUid:item.companyUid ?? null, businessIdentity:identity || null, visitId:visit.id, kind:'REALIZED', bucket:visit.bucket,
        date:visit.date, formalHours:hours(item.formalHours)
      });
      else issues.push({code:'DEMAND_COMPLETED_OBLIGATION_VISIT_MISSING',id});
      continue;
    }
    if (!ACTIVE_OBLIGATIONS.has(state)) {
      if (!TERMINAL_OBLIGATIONS.has(state)) issues.push({code:'DEMAND_OBLIGATION_STATUS_UNKNOWN',id});
      continue;
    }
    if (visit?.kind === 'REALIZED') {
      issues.push({code:'DEMAND_OPEN_OBLIGATION_WITH_COMPLETED_VISIT',id});
      continue;
    }
    if (item.auditId && !visit) issues.push({code:'DEMAND_OBLIGATION_VISIT_MISSING',id});
    if (item.auditId && conflictedVisitIds.has(item.auditId)) {
      issues.push({code:'DEMAND_OBLIGATION_LINKED_VISIT_IDENTITY_CONFLICT',id});
      continue;
    }
    const timing = visit ? {bucket:visit.bucket,date:visit.date,carryOver:visit.carryOver} : demandDate({...item,id},range,issues);
    obligationRows.push({id,scopeCode:item.scopeCode ?? null,companyUid:item.companyUid ?? null,
      windowFrom:day(item.windowFrom)||null,windowTo:day(item.windowTo)||null,businessIdentity:identity || null,visitId:visit?.id ?? null,
      kind:'CONFIRMED',...timing,formalHours:hours(item.formalHours)});
  }

  for (const [identity, entries] of groupBy(scenarios,resolveIdentity)) {
    if (knownIdentity.has(identity)) continue;
    if (entries.length !== 1) {
      issues.push({code:'DEMAND_SCENARIO_IDENTITY_CONFLICT',id:identity});
      continue;
    }
    const candidate = entries[0];
    const kind = status(candidate.kind);
    // Forecasts require source policy evidence. This model never extrapolates from an expiry date alone.
    if (!SCENARIO_KINDS.has(kind) || candidate.eligible !== true || !clean(candidate.policyEvidence)) {
      issues.push({code:'DEMAND_SCENARIO_POLICY_UNVERIFIED',id:identity});
      continue;
    }
    obligationRows.push({id:identity,scopeCode:candidate.scopeCode ?? null,companyUid:candidate.companyUid ?? null,
      windowFrom:day(candidate.windowFrom)||null,windowTo:day(candidate.windowTo)||null,businessIdentity:identity,visitId:null,kind,
      ...demandDate({...candidate,id:identity},range,issues),formalHours:hours(candidate.formalHours),
      policyEvidence:clean(candidate.policyEvidence)});
  }
  for (const record of scenarios) {
    if (!resolveIdentity(record)) issues.push({code:'DEMAND_SCENARIO_IDENTITY_UNKNOWN'});
  }
  const counted = new Set(obligationRows.map(row=>row.id));
  const review = obligations.filter(item=>!counted.has(item?.obligationId) &&
    !TERMINAL_OBLIGATIONS.has(status(item?.obligationState))).map(item=>({
    obligationId:item?.obligationId ?? null, auditId:item?.auditId ?? null,
    scopeCode:item?.scopeCode ?? null, companyUid:item?.companyUid ?? null,
    formalHours:hours(item?.formalHours), status:status(item?.obligationState) || 'UNKNOWN'
  }));
  return {period:range,obligations:obligationRows,visits:visitRows,summary:summarize(obligationRows,visitRows),
    issues,review,totalsComplete:issues.length===0};
}
