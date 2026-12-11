const text = value => String(value ?? '').trim();
const countries = new Map([
  ['spain', 'Spain'], ['españa', 'Spain'], ['es', 'Spain'], ['esp', 'Spain'],
  ['portugal', 'Portugal'], ['pt', 'Portugal'], ['prt', 'Portugal'],
]);

function coordinates(value) {
  const raw = text(value);
  const decimal = raw.match(/^([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)$/);
  const dms = raw.match(/^(\d+)°\s*(\d+)['′]\s*(\d+(?:\.\d+)?)["″]\s*([NS])\s*[,;]?\s*(\d+)°\s*(\d+)['′]\s*(\d+(?:\.\d+)?)["″]\s*([EW])$/i);
  const degrees = (d, m, s, h) => Number(m) < 60 && Number(s) < 60
    ? (Number(d) + Number(m) / 60 + Number(s) / 3600) * (/[SW]/i.test(h) ? -1 : 1)
    : NaN;
  const lat = decimal ? Number(decimal[1]) : dms ? degrees(...dms.slice(1, 5)) : NaN;
  const lng = decimal ? Number(decimal[2]) : dms ? degrees(...dms.slice(5, 9)) : NaN;
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0) ? {lat, lng} : null;
}

export function companyMapLocations20([headers = [], ...rows]) {
  const column = name => headers.indexOf(name);
  if (['Company_UID', 'Company', 'Country', 'Locations_JSON'].some(name => column(name) < 0))
    throw Error('COMPANY_MAP_SCHEMA_MISSING');
  const locations = [];
  const issues = [];
  for (const row of rows) {
    const cell = name => text(row[column(name)]);
    const companyUid = cell('Company_UID');
    const company = cell('Company');
    if (!companyUid || !company) continue;
    const country = countries.get(cell('Country').toLowerCase());
    const region = cell('Region');
    const active = /^(active|yes|true|1)$/i.test(cell('Status'));
    let sites;
    try { sites = JSON.parse(cell('Locations_JSON') || '[]'); } catch { sites = null; }
    if (!Array.isArray(sites) || sites.some(site => !site || typeof site !== 'object')) {
      if (country) issues.push({company, country, region, reason:'Invalid company locations'});
      continue;
    }
    if (!sites.length && cell('GPS-data')) sites = [{code:'HQ', name:cell('Location'), gps:cell('GPS-data')}];
    if (!sites.length && country) issues.push({company, country, region, reason:'No registered locations'});
    for (const site of sites) {
      const siteCountry = countries.get(text(site.country).toLowerCase() || cell('Country').toLowerCase());
      if (!siteCountry) continue;
      const code = text(site.code);
      const hq = site.hq === true || site.isHQ === true || code.toUpperCase() === 'HQ';
      const location = {companyUid, company, code, locationUid:text(site.locationUid || site.uid || code),
        country:siteCountry, region:text(site.region) || region, name:text(site.name || site.label) || code,
        hq, active:active && !/^(false|no|0|inactive)$/i.test(text(site.active))};
      const point = coordinates(site.gps || (hq ? cell('GPS-data') : ''));
      locations.push({...location, point});
    }
  }
  return {locations, issues};
}

export function companyMapWorkload20(locations, audits, actor, today) {
  const companyLocations = new Map();
  for (const location of locations) {
    if (!companyLocations.has(location.companyUid)) companyLocations.set(location.companyUid, []);
    companyLocations.get(location.companyUid).push(location);
  }
  const visits = [];
  for (const audit of audits) {
    const snapshot = audit?.snapshot;
    if (!snapshot || audit.removed || snapshot.identityRetired || audit.pendingOperationId) continue;
    const own = ['manager','auditor'].includes(actor.role) && !!actor.auditorId &&
      [audit.auditorId, audit.preassignment?.auditorUid].includes(actor.auditorId);
    if (actor.role !== 'manager' && !own) continue;
    const cell = name => text(snapshot.row?.[snapshot.headers?.indexOf(name) ?? -1]);
    const candidates = companyLocations.get(cell('Company_UID')) ?? [];
    const scheduled = ['Pending Approval','Approved','Accepted'].includes(snapshot.status);
    const upcoming = scheduled ? (audit.blocks ?? []).filter(block => block.date >= today) : [];
    const blocks = upcoming.length ? upcoming :
      own && snapshot.status === 'Pending Planning' && cell('Planning window to') >= today ? [{}] : [];
    for (const block of blocks) {
      const code = text(block.execLoc || cell('Location')).toLowerCase();
      const matching = code ? candidates.filter(location =>
        [location.code, location.locationUid, location.name].some(value => value.toLowerCase() === code))
        : candidates.filter(location => location.hq);
      if (matching.length !== 1) continue;
      visits.push({...matching[0], auditId:audit.auditId, layer:own?'own':'other',
        status:snapshot.status === 'Accepted' ? 'Ready' : snapshot.status === 'Approved' ? 'Pending acceptance' : snapshot.status,
        date:block.date || '', start:block.start || '', end:block.end || ''});
    }
  }
  return visits;
}
