import {AVAILABILITY_STATES} from './availability-resolver-20.js';

const states = new Set(AVAILABILITY_STATES);
const dayMs = 86_400_000;
const identifier = value => typeof value === 'string' && value.trim().length > 0;

function date(value) {
 const time = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + 'T00:00:00Z') : NaN;
 if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw Error('CAPACITY_DATE_INVALID');
 return time;
}

function minute(value) {
 if (value === '24:00') return 1440;
 if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw Error('CAPACITY_TIME_INVALID');
 const [hour, part] = value.split(':').map(Number);
 return hour * 60 + part;
}

function nonNegative(value, code) {
 if (!Number.isSafeInteger(value) || value < 0) throw Error(code);
 return value;
}

function commitmentMinutes(commitment) {
 const multiplier = commitment.unit === 'hours' ? 60
  : commitment.unit === 'days' ? nonNegative(commitment.minutesPerDay, 'CAPACITY_DAY_CONVERSION_REQUIRED') : 0;
 if (!Number.isFinite(commitment.amount) || commitment.amount < 0 || !multiplier) throw Error('CAPACITY_COMMITMENT_INVALID');
 return nonNegative(commitment.amount * multiplier, 'CAPACITY_COMMITMENT_INVALID');
}

/** Aggregate confirmed/potential commitment, only for comparable whole periods. */
function commitmentTotals(commitments, fromDate, toDate) {
 const sorted = commitments.map(item => {
  const from = date(item.fromDate), to = date(item.toDate);
  if (!identifier(item.id) || !identifier(item.source) || !['CONFIRMED', 'UNCONFIRMED'].includes(item.status) || from > to)
   throw Error('CAPACITY_COMMITMENT_INVALID');
  const minutes = commitmentMinutes(item);
  if (!Array.isArray(item.clientAllocations)) throw Error('CAPACITY_CLIENT_ALLOCATION_INVALID');
  const clients = new Set();
  let allocated = 0;
  for (const allocation of item.clientAllocations) {
   if (!identifier(allocation.clientId) || clients.has(allocation.clientId)) throw Error('CAPACITY_CLIENT_ALLOCATION_INVALID');
   clients.add(allocation.clientId);
   allocated += nonNegative(allocation.minutes, 'CAPACITY_CLIENT_ALLOCATION_INVALID');
  }
  if (allocated > minutes) throw Error('CAPACITY_CLIENT_ALLOCATION_EXCEEDS_COMMITMENT');
  return {...item, minutes, allocated, from, to};
 }).sort((a, b) => a.from - b.from);
 if (new Set(sorted.map(item => item.id)).size !== sorted.length) throw Error('CAPACITY_COMMITMENT_ID_DUPLICATE');
 const from = date(fromDate), to = date(toDate);
 const inRange = sorted.filter(item => item.to >= from && item.from <= to);
 let expected = from;
 let coverage = inRange.length ? 'COMPLETE' : 'UNKNOWN';
 for (let i = 0; i < inRange.length; i++) {
  const item = inRange[i];
  if (i > 0 && item.from <= inRange[i - 1].to) throw Error('CAPACITY_COMMITMENT_OVERLAP');
  if (item.from !== expected || item.to > to) coverage = 'PARTIAL';
  expected = item.to + dayMs;
 }
 if (coverage === 'COMPLETE' && expected !== to + dayMs) coverage = 'PARTIAL';
 const comparable = coverage === 'COMPLETE';
 const allocations = new Map();
 let confirmed = 0, unconfirmed = 0, sharedConfirmed = 0, sharedUnconfirmed = 0;
 if (comparable) {
  for (const item of inRange) {
   const isConfirmed = item.status === 'CONFIRMED';
   if (isConfirmed) {
    confirmed += item.minutes;
    sharedConfirmed += item.minutes - item.allocated;
   } else {
    unconfirmed += item.minutes;
    sharedUnconfirmed += item.minutes - item.allocated;
   }
   for (const allocation of item.clientAllocations) {
    const current = allocations.get(allocation.clientId) ?? {clientId:allocation.clientId,confirmedMinutes:0,unconfirmedMinutes:0};
    current[isConfirmed ? 'confirmedMinutes' : 'unconfirmedMinutes'] += allocation.minutes;
    allocations.set(allocation.clientId, current);
   }
  }
 }
 return {
  coverage,
  evidence:inRange.map(({id,source,status,fromDate,toDate,minutes}) => ({id,source,status,fromDate,toDate,minutes})),
  confirmedMinutes:comparable ? confirmed : null,
  unconfirmedMinutes:comparable ? unconfirmed : null,
  sharedConfirmedMinutes:comparable ? sharedConfirmed : null,
  sharedUnconfirmedMinutes:comparable ? sharedUnconfirmed : null,
  clientAllocations:comparable ? [...allocations.values()] : null
 };
}

/** Intersect the existing Availability resolver output with an explicit work schedule. */
function calendarTotals(days, workingHours, fromDate, toDate) {
 if (days == null || workingHours == null) return null;
 if (!Array.isArray(days) || !Array.isArray(workingHours)) throw Error('CAPACITY_CALENDAR_SOURCE_INVALID');
 const policy = new Map();
 for (const {weekday, start, end} of workingHours) {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw Error('CAPACITY_WORKING_DAY_INVALID');
  const a = minute(start), b = minute(end);
  if (b <= a) throw Error('CAPACITY_WORKING_INTERVAL_INVALID');
  const intervals = policy.get(weekday) ?? [];
  if (intervals.some(([x,y]) => a < y && x < b)) throw Error('CAPACITY_WORKING_INTERVAL_OVERLAP');
  policy.set(weekday,[...intervals,[a,b]]);
 }
 const from = date(fromDate), to = date(toDate), seen = new Set();
 const result = Object.fromEntries([...states].map(state => [state, 0]));
 for (const day of days) {
  const time = date(day.date);
  if (time < from || time > to || seen.has(time) || !Array.isArray(day.segments)) throw Error('CAPACITY_CALENDAR_SOURCE_INVALID');
  seen.add(time);
  const weekday = (new Date(time).getUTCDay()+6)%7;
  let previousEnd = 0;
  for (const segment of day.segments) {
   const start = minute(segment.start), end = minute(segment.end);
   if (!states.has(segment.state) || start !== previousEnd || end <= start) throw Error('CAPACITY_CALENDAR_PARTITION_INVALID');
   previousEnd = end;
   for (const [a,b] of policy.get(weekday) ?? []) {
    result[segment.state] += Math.max(0, Math.min(b,end) - Math.max(a,start));
   }
  }
  if (previousEnd !== 1440) throw Error('CAPACITY_CALENDAR_PARTITION_INVALID');
 }
 if (seen.size !== (to - from) / dayMs + 1) return null;
 return {...result, unoccupiedMinutes:result.FREE + result.SOFT};
}

/**
 * Strategic read model built from canonical capacity, assignment and Availability inputs.
 * Dates are inclusive, planner-local calendar dates and weekdays follow the resolver (Monday = 0).
 * Working hours come from explicit policy. A missing day in that policy means no agreed work hours.
 * assignedMinutes is the comparable assigned workload excluding provisional reservations.
 * eligibleUnoccupiedMinutes is the subset of FREE/SOFT calculated by upstream eligibility checks.
 * Workload percentage compares assigned minutes to confirmed commitment. Shared allocations appear once.
 * Partial calendar or contract coverage is unknown; missing days are not prorated or assumed available.
 */
export function buildAuditorCapacityReadModel30({fromDate,toDate,auditors}) {
 const from = date(fromDate), to = date(toDate);
 if (to < from || !Array.isArray(auditors)) throw Error('CAPACITY_PERIOD_INVALID');
 const seen = new Set();
 return {fromDate,toDate,auditors:auditors.map(auditor => {
  const {auditorId,commitments,workingHours,resolvedDays,calendarConfirmation,assignedMinutes,eligibleUnoccupiedMinutes} = auditor;
  if (!identifier(auditorId) || seen.has(auditorId) || !Array.isArray(commitments)) throw Error('CAPACITY_AUDITOR_INVALID');
  seen.add(auditorId);
  const commitment = commitmentTotals(commitments,fromDate,toDate);
  const calendar = calendarTotals(resolvedDays,workingHours,fromDate,toDate);
  const assigned = assignedMinutes == null ? null : nonNegative(assignedMinutes,'CAPACITY_ASSIGNED_INVALID');
  const eligible = eligibleUnoccupiedMinutes == null ? null
   : nonNegative(eligibleUnoccupiedMinutes,'CAPACITY_ELIGIBILITY_INVALID');
  if (eligible !== null && calendar && eligible > calendar.unoccupiedMinutes) throw Error('CAPACITY_ELIGIBILITY_EXCEEDS_CALENDAR');
  const confirmed = commitment.confirmedMinutes;
  return {
   auditorId, commitment, calendar, calendarConfirmation:calendarConfirmation ?? 'UNKNOWN', assignedMinutes:assigned,
   eligibleUnoccupiedMinutes:eligible,
   workloadPercent:confirmed > 0 && assigned !== null ? assigned * 100 / confirmed : null,
   remainingConfirmedMinutes:confirmed !== null && assigned !== null && eligible !== null && calendar &&
    calendarConfirmation === 'CONFIRMED' ? Math.min(eligible, Math.max(0, confirmed - assigned - calendar.PROVISIONAL)) : null
  };
 })};
}
