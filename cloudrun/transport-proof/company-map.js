const byId = id => document.getElementById(id);
const choice = 'ams20_google_maps_choice';
const mapElement = byId('map');
let data = {locations:[], issues:[], workload:[]};
let map, infoWindow, markers = [], mainlandMarkers = [], idleLoad, visible = [], preference;
let markersByPoint = new Map();
const pointKey = point => point.lat + ',' + point.lng;
try { preference = localStorage.getItem(choice); } catch {}

function choose(value) {
  preference = value;
  try { localStorage.setItem(choice, value); } catch {}
}

function inIberianMainland({country, point:{lat,lng}}) {
  if ((country !== 'Spain' && country !== 'Portugal') || lat < 35.95 || lat > 44 || lng < -10 || lng > 4) return false;
  // The Balearic Islands overlap the mainland's bounding box east of the coast.
  return !(lat < 40.4 && lng > 0.9);
}

function fit({mainland = false} = {}) {
  if (!map || preference !== 'allow') return;
  const points = mainland ? mainlandMarkers : markers;
  if (!points.length) {
    if (mainland) byId('mapStatus').textContent = 'No mainland locations in Spain or Portugal match the current filters.';
    return;
  }
  infoWindow.close();
  const bounds = new google.maps.LatLngBounds();
  for (const marker of points) bounds.extend(marker.getPosition());
  if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
    map.setCenter(bounds.getCenter());
    map.setZoom(13);
  } else {
    map.fitBounds(bounds, 36);
  }
  if (mainland) {
    byId('mapStatus').textContent = points.length === 1
      ? 'Map centred on the selected mainland location.'
      : 'Mainland view · ' + points.length + ' map points.';
  }
}

function renderMap() {
  if (!map || preference !== 'allow') return;
  infoWindow.close();
  for (const marker of markers) marker.setMap(null);
  markersByPoint = new Map();
  mainlandMarkers = [];
  const byPoint = new Map();
  for (const location of visible.filter(item => item.point)) {
    const key = pointKey(location.point);
    if (!byPoint.has(key)) byPoint.set(key, []);
    byPoint.get(key).push(location);
  }
  markers = [...byPoint.values()].map(group => {
    const color = group.some(item => item.layer==='own') ? '#cb7400' :
      group.some(item => item.layer==='other') ? '#7946ad' : group.some(item => item.hq) ? '#2867dd' : '#18865a';
    const marker = new google.maps.Marker({map, position:group[0].point,
      icon:{path:google.maps.SymbolPath.CIRCLE,scale:group.length>1?10:7,fillColor:color,fillOpacity:1,strokeColor:'#fff',strokeWeight:1},
      label:group.length > 1 ? {text:String(group.length),color:'#fff'} : '',
      title:group.map(item => item.company + ' · ' + item.name).join(' / ')});
    markersByPoint.set(pointKey(group[0].point),marker);
    if (group.some(inIberianMainland)) mainlandMarkers.push(marker);
    marker.addListener('click', () => {
      const content = document.createElement('ul');
      for (const item of group) {
        const li = document.createElement('li');
        li.textContent = [item.company, item.name, auditDetails(item)].filter(Boolean).join(' · ');
        content.append(li);
      }
      infoWindow.setContent(content);
      infoWindow.open({map, anchor:marker});
    });
    return marker;
  });
  byId('fit').disabled = markers.length === 0;
  byId('mapStatus').textContent = markers.length ? '' : 'No map points match the current filters.';
  fit();
}

function auditDetails(item) {
  if (!item.layer) return '';
  return [item.status, item.date, item.start && item.end ? item.start + '–' + item.end : ''].filter(Boolean).join(' · ');
}

function render() {
  const query = byId('search').value.trim().toLocaleLowerCase();
  const country = byId('country').value;
  const region = byId('region').value;
  const type = byId('type').value;
  const entries = [...(byId('companies').checked ? data.locations : []),...data.workload.filter(item =>
    item.layer==='own' ? byId('workload').checked : data.showOtherAudits && byId('otherWorkload').checked)];
  visible = entries.filter(item =>
    (!country || country === item.country) && (!region || region === item.region) &&
    (!type || item.hq === (type === 'hq')) && (!byId('active').checked || item.active) &&
    [item.company, item.name, item.region].join(' ').toLocaleLowerCase().includes(query));
  const list = byId('locations');
  list.replaceChildren();
  const companyGroups = new Map();
  for (const item of visible) {
    if (!companyGroups.has(item.companyUid)) {
      const card = document.createElement('li');
      const heading = document.createElement('h2');
      heading.textContent = item.company;
      const sites = document.createElement('ul');
      sites.className = 'sites';
      card.append(heading,sites);
      companyGroups.set(item.companyUid,sites);
      list.append(card);
    }
    const li = document.createElement('li');
    const title = document.createElement(item.point && map && preference === 'allow' ? 'button' : 'span');
    title.className = 'location-name';
    title.textContent = item.name || (item.hq ? 'HQ' : 'Site');
    if(title.tagName==='BUTTON'){
      title.type='button';
      title.onclick=()=>{
        map.panTo(item.point);
        if(map.getZoom()<10)map.setZoom(10);
        const marker=markersByPoint.get(pointKey(item.point));
        if(marker)google.maps.event.trigger(marker,'click');
      };
    }
    li.append(title, [item.hq ? 'HQ' : 'Site', item.region, item.country].filter(Boolean).join(' · '));
    if (item.layer) li.append(' · ', auditDetails(item));
    if (item.point) {
      const link = document.createElement('a');
      link.href = 'https://www.google.com/maps/search/?api=1&query=' +
        encodeURIComponent(item.point.lat + ',' + item.point.lng);
      link.textContent = 'Open in Google Maps';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      li.append(' · ', link);
    } else li.append(' · GPS missing or invalid');
    companyGroups.get(item.companyUid).append(li);
  }
  const issues = data.issues.filter(item => (!country || country === item.country) &&
    (!region || region === item.region) && item.company.toLocaleLowerCase().includes(query));
  byId('issueList').replaceChildren(...issues.map(item => {
    const li = document.createElement('li');
    li.textContent = item.company + ' · ' + item.reason;
    return li;
  }));
  byId('issues').hidden = !issues.length;
  const locations = visible.filter(item => !item.layer).length;
  const auditCount = new Set(visible.filter(item => item.layer).map(item => item.auditId)).size;
  byId('ownAuditLegend').hidden = !byId('workload').checked;
  byId('otherAuditLegend').hidden = !data.showOtherAudits || !byId('otherWorkload').checked;
  byId('status').textContent = locations + ' locations · ' + new Set(visible.map(item => item.companyUid)).size +
    ' companies' + (byId('workload').checked || byId('otherWorkload').checked ? ' · ' + auditCount + ' audits' : '');
  renderMap();
}

async function loadLocations() {
  byId('refresh').disabled = true;
  try {
    const response = await fetch('/api/v1/company-map', {cache:'no-store'});
    if (!response.ok) throw Error();
    data = await response.json();
    byId('otherWorkloadToggle').hidden = !data.showOtherAudits;
    const region = byId('region');
    const previousRegion = region.value;
    region.replaceChildren(new Option('All regions', ''), ...[...new Set(
      data.locations.map(item => item.region).filter(Boolean))].sort().map(name => new Option(name, name)));
    if ([...region.options].some(option => option.value === previousRegion)) region.value = previousRegion;
    render();
  } catch {
    byId('status').textContent = 'Could not load company locations. Use Reload to try again.';
  } finally { byId('refresh').disabled = false; }
}

async function loadPortalNavigation() {
  try {
    const response = await fetch('/api/v1/session?displayName=1', {cache:'no-store'});
    if (!response.ok) return;
    const {identity} = await response.json();
    const roleKey = String(identity?.role ?? '').toLowerCase();
    const role = {manager:'Manager', auditor:'Auditor'}[roleKey];
    if (!role) return;
    byId('portalTitle').textContent = role + ' · Audit Grid 2.0';
    const name = identity.displayName || identity.email;
    byId('identity').textContent = name ? name + ' · ' + role : role;
    if (roleKey === 'manager') {
      byId('availabilityLink').href = '/availability-manager-20';
      for (const link of document.querySelectorAll('[data-manager-section]')) link.hidden = false;
    }
  } catch (error) {
    console.warn('[AMS_COMPANY_MAP_PORTAL_IDENTITY]', error);
  }
}

function mapUnavailable() {
  mapElement.hidden = byId('fit').hidden = true;
  byId('mapStatus').textContent = 'Google Maps is unavailable. You can still use the location list.';
}

async function showMap() {
  byId('mapStatus').textContent = 'Loading Google Maps…';
  try {
    if (!idleLoad) idleLoad = (async () => {
      const response = await fetch('/api/v1/manager/maps-config', {cache:'no-store'});
      if (!response.ok) throw Error();
      const {apiKey} = await response.json();
      if (!apiKey) throw Error();
      if (preference !== 'allow') return;
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        window.amsCompanyMapReady = resolve;
        window.gm_authFailure = () => { reject(Error()); if (preference === 'allow') mapUnavailable(); };
        script.src = 'https://maps.googleapis.com/maps/api/js?v=quarterly&loading=async&callback=amsCompanyMapReady&key=' +
          encodeURIComponent(apiKey);
        script.onerror = reject;
        document.head.append(script);
      });
    })();
    await idleLoad;
    if (preference !== 'allow') { idleLoad = undefined; return; }
    mapElement.hidden = byId('fit').hidden = false;
    if (!map) {
      map = new google.maps.Map(mapElement, {center:{lat:39, lng:-5}, zoom:5, streetViewControl:false});
      infoWindow = new google.maps.InfoWindow();
    }
    byId('mapStatus').textContent = '';
    render();
  } catch { idleLoad = undefined; if (preference === 'allow') mapUnavailable(); }
}

function hideMap() {
  infoWindow?.close();
  mapElement.hidden = byId('fit').hidden = true;
  byId('mapStatus').textContent = 'Google Maps is off.';
  render();
}

for (const id of ['search', 'country', 'region', 'type', 'active', 'companies', 'workload', 'otherWorkload'])
  byId(id).addEventListener('input', render);
byId('refresh').onclick = loadLocations;
byId('allow').onclick = () => {
  choose('allow');
  return showMap();
};
byId('fit').onclick = () => fit({mainland:true});
byId('decline').onclick = () => {
  choose('decline');
  hideMap();
};
window.addEventListener('storage', event => {
  if ((event.key !== choice && event.key !== null) || event.storageArea !== localStorage) return;
  preference = event.key === choice ? event.newValue : null;
  if (preference === 'allow') void showMap();
  else hideMap();
});
loadLocations();
loadPortalNavigation();
if (preference === 'allow') showMap();
else if (preference === 'decline') hideMap();
