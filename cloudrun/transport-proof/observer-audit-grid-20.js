import {completedPlannedHours20} from './planning-model-c-native-complete-20.js';

const text=value=>String(value??'').trim();
const escape=value=>text(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const key=value=>text(value).toUpperCase();
const column=value=>key(value).replace(/[^A-Z0-9]/g,'');
const iso=value=>/^\d{4}-\d{2}-\d{2}$/.test(text(value))?text(value):'';
const clockTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const hexColor=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(text(value))?text(value):fallback;
const statusLabels={PENDING_PLANNING:'Pending planning',PENDING_APPROVAL:'Pending approval',APPROVED:'Pending acceptance',ACCEPTED:'Ready'};

// Only the signed, device-bound session can grant access. This hint can restrict routing.
export function observerSessionHint20(raw){
 return String(raw??'').split(';').some(fragment=>{
  const [name,token]=fragment.trim().split('=');
  if(!['ams_dev_session','ams_prod_session'].includes(name)||!token||token.length>4096)return false;
  try{return text(JSON.parse(Buffer.from(token.split('.')[0],'base64url')).role).toLowerCase()==='observer';}
  catch{return false;}
 });
}

function parseJson(value){
 try{return JSON.parse(value||'null');}
 catch{return null;}
}
function readCoordinates(value){
 const normalized=Array.isArray(value)?value.join(','):
  value&&typeof value==='object'?[value.lat??value.latitude,value.lng??value.lon??value.longitude].join(','):text(value);
 const parts=normalized.match(/^\s*([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)\s*$/);
 if(!parts)return '';
 const [,lat,lon]=parts;
 return Math.abs(Number(lat))<=90&&Math.abs(Number(lon))<=180?lat+', '+lon:'';
}
function indexCompanies(values){
 const headers=(values[0]??[]).map(column);
 const index=new Map();
 const cell=(row,...aliases)=>text(row[headers.findIndex(name=>aliases.includes(name))]);
 for(const row of values.slice(1)){
  const id=cell(row,'COMPANYUID','UID');
  if(!id)continue;
  if(index.has(id)){index.set(id,null);continue;}
  const json=parseJson(cell(row,'LOCATIONSJSON'));
  const entries=Array.isArray(json)?json:json?.locations??json?.Locations??json?.items??json?.sites??json?.points;
  const locations=[];
  if(Array.isArray(entries)){
   for(const site of entries){
    if(!site||['FALSE','NO','0'].includes(key(site.active)))continue;
    const code=text(site.code||site.Code||site.locationCode||site.location_code);
    const label=text(site.name||site.Name||site.location||site.Location||site.label||site.Label||code);
    if(!code&&!label)continue;
    const gps=readCoordinates(site.gps||site.GPS||site.gpsData||site['GPS-data']||site.gps_data||site.coordinates||site.Coordinates||site.latLng||site.latlng||
     (key(code)==='HQ'?cell(row,'GPSDATA','GPS','GPSHQ','HQGPS'):''));
    locations.push({code,label,gps});
   }
  }else if(!cell(row,'LOCATIONSJSON')){
   const label=cell(row,'LOCATION')||'HQ';
   locations.push({code:'HQ',label,gps:readCoordinates(cell(row,'GPSDATA','GPS','GPSHQ','HQGPS'))});
  }
  index.set(id,{region:cell(row,'REGION'),locations});
 }
 return index;
}

function visitLocations(row,blocks,company){
 const onsite=blocks.filter(block=>!['OFFSITE','REMOTE'].includes(column(block?.executionType||block?.workType)));
 const selected=[...new Set(onsite.map(block=>text(block?.execLoc||block?.locationCode||block?.location)).filter(Boolean))];
 if(!selected.length&&(!blocks.length||onsite.length)&&text(row.location))selected.push(text(row.location));
 const sites=selected.map(label=>{
  const found=(company?.locations||[]).filter(site=>[site.code,site.label].some(value=>key(value)===key(label)));
  if(found.length!==1)return {label,gps:''};
  return found[0];
 });
 return [...new Map(sites.map(site=>[key(site.code||site.label),site])).values()];
}
function nameOnly(value){
 const candidate=text(value);
 return candidate.includes('@')?'':candidate;
}
function hours(value){
 const raw=text(value).replace(',','.');
 return /^\d+(?:\.\d+)?$/.test(raw)&&Number(raw)>0?new Intl.NumberFormat('en',{maximumFractionDigits:2}).format(Number(raw)):'';
}

export function observerGridRows20(rows,scopeValues,scopeCodes,companyValues=[],bookingBlocks=new Map()){
 const headers=(scopeValues[0]??[]).map(column);
 const codeIndex=headers.indexOf('SCOPECODE'),nameIndex=headers.indexOf('DISPLAYNAME'),slotIndex=headers.indexOf('SLOTKEY');
 const aliases=new Map(),styles=new Map();
 const bgIndex=headers.indexOf('COLOR'),fgIndex=headers.indexOf('TEXTCOLOR');
 for(const row of scopeValues.slice(1)){
  const code=key(row[codeIndex]);
  if(!code)continue;
  styles.set(code,{label:text(row[nameIndex])||code,background:hexColor(row[bgIndex],'#f1f5f9'),color:hexColor(row[fgIndex],'#334155')});
  for(const alias of [code,key(row[nameIndex]),key(row[slotIndex])]){
   if(!alias)continue;
   if(!aliases.has(alias))aliases.set(alias,code);
   else if(aliases.get(alias)!==code)aliases.set(alias,'');
  }
 }
 const allowed=new Set(scopeCodes.map(key)),companies=indexCompanies(companyValues);
 const visible=[];
 for(const row of rows){
  const visitScopes=(row.scopes??[]).map(name=>aliases.get(key(name)));
  const scopes=[...new Set(visitScopes.filter(code=>allowed.has(code)))];
  const status=statusLabels[row.statusKey];
  if(!scopes.length||!status)continue;
  const company=companies.get(row.companyUid),partial=visitScopes.some(code=>!allowed.has(code));
  const entry={company:text(row.company),region:company?.region||'',scopes,scopeStyles:scopes.map(code=>styles.get(code)),status,partial,dates:[],timesByDate:new Map(),locations:[]};
  // The legacy grid exposes visit totals, not individual scope bookings.
  if(!partial){
   const plan=parseJson(row.planningJson);
   const saved=bookingBlocks.get(row.auditId);
   const hasSchedule=row.statusKey!=='PENDING_PLANNING';
   const blocks=hasSchedule?(saved?.length?saved:Array.isArray(plan)?plan:Array.isArray(plan?.blocks)?plan.blocks:[]):[];
   if(hasSchedule){
    entry.dates=[...new Set([iso(row.datePlanned),...blocks.map(block=>iso(block?.date))].filter(Boolean))].sort();
    for(const block of blocks){
     const date=iso(block?.date),start=text(block?.start),end=text(block?.end);
     if(!date||!clockTime.test(start)||!(clockTime.test(end)||end==='24:00')||start>=end)continue;
     if(!entry.timesByDate.has(date))entry.timesByDate.set(date,new Set());
     entry.timesByDate.get(date).add(start+'–'+end);
    }
    entry.plannedHours=hours(row.hoursPlanned)||hours(completedPlannedHours20({},blocks));
   }
   entry.locations=visitLocations(row,blocks,company);
   const locationCount=Number(row.locationCount);
   if(Number.isSafeInteger(locationCount)&&locationCount>0)entry.locationCount=locationCount;
   entry.expiry=iso(row.expirationDate);
   entry.window=[iso(row.planningWindowFrom),iso(row.planningWindowTo)].filter(Boolean).join(' → ');
   entry.requiredHours=hours(row.requiredHours);
   const assigned=nameOnly(row.assignedToDisplayName);
   const preassigned=nameOnly(row.preassignedAuditorDisplayName);
   entry.auditor=assigned||(preassigned?preassigned+' (preassigned)':'');
  }
  visible.push(entry);
 }
 return visible.sort((a,b)=>(a.dates[0]||'9999').localeCompare(b.dates[0]||'9999')||a.company.localeCompare(b.company));
}

const columns=[
 ['company','Company',r=>r.company],
 ['locations','Locations',r=>r.locationCount],
 ['region','Region',r=>r.region],
 ['gps','GPS / Map'],
 ['scopes','Scopes',r=>r.scopeStyles.map(s=>s.label).join(', ')],
 ['status','Status',r=>r.status],
 ['expiry','Valid until',r=>r.expiry],
 ['window','Planning window',r=>r.window],
 ['planned','Date planned',r=>r.dates[0]],
 ['required','To be planned',r=>r.requiredHours?Number(r.requiredHours.replaceAll(',','')):null],
 ['hours','Hours planned',r=>r.plannedHours?Number(r.plannedHours.replaceAll(',','')):null],
 ['auditor','Auditor',r=>r.auditor]
];
const compareText=new Intl.Collator('en',{numeric:true,sensitivity:'base'});

function sortedRows(rows,get,dir){
 const order=dir==='desc'?-1:1;
 return [...rows].sort((a,b)=>{
  const left=get(a),right=get(b);
  if(left==null||left==='')return right==null||right===''?0:1;
  if(right==null||right==='')return -1;
  const compared=typeof left==='number'&&typeof right==='number'?left-right:compareText.compare(left,right);
  return order*compared;
 });
}

function renderHeader(query,[key,label],sortKey,dir){
 if(key==='gps')return '<th scope="col" class="map-head" title="GPS / Map" aria-label="GPS / Map"><span class="map-heading" aria-hidden="true"></span></th>';
 const selected=key===sortKey;
 const next=selected&&dir==='asc'?'desc':'asc';
 const params=new URLSearchParams({sort:key,dir:next});
 if(query)params.set('q',query);
 const indicator=selected?'<span aria-hidden="true">'+(dir==='asc'?' ▲':' ▼')+'</span>':'';
 const order=selected?' aria-sort="'+(dir==='asc'?'ascending':'descending')+'"':'';
 const alignment=['locations','required','hours'].includes(key)?' class="center"':'';
 return '<th scope="col"'+alignment+order+'><a class="sort" href="/?'+escape(params.toString())+
  '" aria-label="Sort '+escape(label)+(next==='asc'?' ascending':' descending')+'">'+escape(label)+indicator+'</a></th>';
}

const optional=value=>escape(value)||'—';
const shortDate=value=>value?value.split('-').reverse().join('-'):'';
const compactObserverScopes20 = new Map([
 ['MPS-ABC','ABC'], ['MPS-GAP','GAP'], ['MPS-SQ','SQ'], ['MPS-COMPACT','Compact'],
 ['FLORIMARK_TRACE','Fl. Tracecert'], ['FLORIMARK_GTP','Fl. GTP']
]);
function renderAuditRow(row){
 const locationNames=row.locations.map(site=>site.label).join(', ');
 const maps=row.locations.filter(site=>site.gps).map(site=>'<a class="map-link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query='+
  encodeURIComponent(site.gps)+'" aria-label="'+escape('Open '+site.label+' in Google Maps')+'" title="'+escape(site.label+' · '+site.gps)+'">Map</a>').join('');
 const scopes=row.scopeStyles.map(({label,background,color},index)=>{
  const shortLabel=compactObserverScopes20.get(row.scopes[index]);
  const title=shortLabel?' title="'+escape(label)+'" tabindex="0"':'';
  const content=shortLabel?'<span class="scope-full20">'+escape(label)+'</span><span class="scope-short20" aria-hidden="true">'+escape(shortLabel)+'</span>':escape(label);
  return '<span class="grid4-scope-badge"'+title+' style="background:'+background+';color:'+color+'">'+content+'</span>';
 }).join(' ');
 const planned=row.dates.map(date=>{
  const times=[...(row.timesByDate?.get(date)??[])].sort();
  return '<div class="planned-day"><time datetime="'+escape(date)+'">'+escape(date)+'</time>'+
   times.map(time=>'<span class="planned-time">'+escape(time)+'</span>').join('')+'</div>';
 }).join('');
 return '<tr><th scope="row">'+escape(row.company)+'</th><td class="location-count"'+(locationNames?' title="'+escape(locationNames)+'"':'')+'>'+optional(row.locationCount)+'</td><td>'+optional(row.region)+'</td><td class="map-cell">'+(maps||'—')+
  '</td><td class="scopes-cell">'+scopes+'</td><td class="status-cell"><span class="status">'+escape(row.status)+'</span></td><td class="nowrap">'+optional(shortDate(row.expiry))+
  '</td><td class="nowrap">'+optional(row.window)+'</td><td>'+(planned||'—')+
  '</td><td class="number">'+optional(row.requiredHours)+'</td><td class="number">'+optional(row.plannedHours)+'</td><td>'+optional(row.auditor)+'</td></tr>';
}
export function renderObserverGrid20(rows,search='',selectedColumn,selectedDirection,accountName=''){
 const query=text(search).slice(0,120),needle=query.toLowerCase();
 const selected=columns.find(([key,,sort])=>key===selectedColumn&&sort)||columns.find(([key])=>key==='planned');
 const [sortKey,,sortValue]=selected,dir=selectedDirection==='desc'?'desc':'asc';
 const shown=sortedRows(rows.filter(row=>[row.company,row.region,row.auditor,row.expiry,shortDate(row.expiry),row.window,row.status,row.requiredHours,row.plannedHours,
  row.locationCount,...row.scopes,...row.scopeStyles.map(s=>s.label),...row.dates,...row.locations.flatMap(site=>[site.label,site.gps])]
  .some(value=>text(value).toLowerCase().includes(needle))),sortValue,dir);
 const empty=rows.length?'No audits match your search.':'No audits are available for your assigned client and scopes.';
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Observer · AMS 2.0</title>'+
  '<style>*{box-sizing:border-box}body{margin:0;background:#f1f5f9;color:#162338;font:14px system-ui,sans-serif}header{background:#121b2c;color:white;padding:16px 24px;display:flex;align-items:center;justify-content:space-between}nav{background:#e5edf8;padding:12px 24px;font-weight:650}main{padding:24px}h1{font-size:22px;margin-top:0}form{margin:0}.toolbar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:16px}.toolbar form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}input,button{font:inherit;border:1px solid #b6c8dd;border-radius:6px;padding:8px 11px;background:white;color:#163453}button{cursor:pointer}a{color:#174b80}.table{overflow-x:auto;border:1px solid #cbd7e8;border-radius:9px;background:white}table{width:100%;min-width:1220px;border-collapse:collapse;text-align:left}th,td{padding:10px 12px;border-bottom:1px solid #e3eaf3;vertical-align:top}thead th{background:#eaf0f8}.scope,.status{display:inline-block;white-space:nowrap;padding:2px 6px;border-radius:5px;background:#e7effb;color:#194575}.nowrap,.number{white-space:nowrap}.number{text-align:right;font-variant-numeric:tabular-nums}.hint,footer{color:#42546b}footer{padding:0 24px 24px}</style>'+
  '<style>.grid4-scope-badge{position:relative;display:inline-block;vertical-align:middle;white-space:nowrap;margin:5px 6px 4px 0;padding:2px 6px;border-radius:4px}.sort{display:block;color:inherit;text-decoration:none}.sort:hover,.sort:focus-visible{text-decoration:underline}.center,.location-count,.number{text-align:center}.map-cell,.map-head{width:34px;min-width:34px;text-align:center;padding-left:3px;padding-right:3px}.map-link{font-size:0;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;font-weight:650;text-decoration:none;color:#1d4ed8}.map-link::before,.map-heading::before{content:"📍";font-size:14px;line-height:1}.map-heading::before{font-size:13px}</style>'+
  '<style>.portal-header{background:#111827;color:#fff;padding:14px 22px;font-size:16px;gap:12px}.portal-meta{font-size:12px;color:#cbd5e1}.portal-header button{font:13.33px Arial,sans-serif;color:#111827;padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;white-space:nowrap}.portal-nav{padding:0;background:#e5edf8;border-bottom:1px solid #ccdbee;color:#284762}.portal-nav-inner{padding:8px 20px;min-height:54px;display:flex;align-items:center;gap:6px;font:650 13px/1.35 system-ui,Arial}.portal-nav a{display:inline-flex;padding:8px 12px;border:1px solid #244f7b;border-radius:6px;background:#244f7b;color:#fff;text-decoration:none}.portal-nav a:focus-visible{outline:2px solid #3777bc;outline-offset:2px}@media(max-width:640px){.portal-nav-inner{padding-inline:12px}}</style>'+
  '<style>.planned-day{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;font-variant-numeric:tabular-nums}.planned-day+.planned-day{margin-top:4px}.planned-day time,.planned-time{white-space:nowrap}.planned-time{color:#42546b}</style>'+
  '<style>.table{max-width:100%;min-width:0}.table:focus-visible{outline:2px solid #3777bc;outline-offset:-2px}'+
  '.table table{font-size:13px}.table th{font-size:12px;line-height:1.3}.table .scopes-cell{min-width:126px}.table .status-cell{min-width:108px}'+
  '.table .grid4-scope-badge,.table .status{max-width:100%;margin:2px 4px 2px 0;padding:3px 6px;white-space:normal;overflow-wrap:anywhere;font-size:12px;font-weight:650;line-height:1.35}'+
  '@media(max-width:1280px){main{padding:14px}.table th,.table td{padding:7px 8px}}@media(max-width:640px){.portal-header{padding-inline:14px}.toolbar input[type=search]{max-width:100%}}</style>'+
  '<style>.scope-short20{display:none}@media(max-width:1399px){.scope-short20{display:inline}'+
  '.grid4-scope-badge .scope-full20{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}'+
  '.grid4-scope-badge:focus-visible .scope-full20{top:100%;left:0;z-index:4;width:max-content;height:auto;clip-path:none;padding:3px 6px;border-radius:4px;background:#111827;color:white}}</style>'+
  '<header class="portal-header"><div><strong>Observer · Audit Grid 2.0</strong><div class="portal-meta">'+
  (text(accountName)?escape(accountName)+' · ':'')+'Observer</div></div><form method="post" action="/auth/logout"><button type="submit">Log out</button></form></header>'+
  '<nav class="portal-nav" aria-label="Portal sections"><div class="portal-nav-inner"><a href="/" aria-current="page">Grid</a><span>Active</span></div></nav>'+
  '<main><h1>Audit schedule</h1><div class="toolbar">'+
  '<form method="get" action="/"><label for="q">Search audits</label><input id="q" name="q" maxlength="120" type="search" value="'+escape(query)+'"><input type="hidden" name="sort" value="'+sortKey+'"><input type="hidden" name="dir" value="'+dir+'"><button>Search</button>'+(query?'<a href="/">Reset</a>':'')+'</form>'+
  (rows.length?'<span class="hint">'+shown.length+(query?' / '+rows.length:'')+' '+(rows.length===1?'audit':'audits')+'</span>':'')+'</div>'+
  (shown.some(row=>row.partial)?'<p class="hint">Visit details appear when your access covers every scope in the visit.</p>':'')+
  '<div class="table" tabindex="0" role="region" aria-label="Audit schedule"><table><thead><tr>'+
  columns.map(spec=>renderHeader(query,spec,sortKey,dir)).join('')+'</tr></thead><tbody>'+
  (shown.length?shown.map(renderAuditRow).join(''):'<tr><td colspan="'+columns.length+'">'+empty+'</td></tr>')+
  '</tbody></table></div></main><footer>Portal owner: <strong>René Rombouts</strong>. Agri Quality Assurance is authorised to use this portal until further notice.</footer></html>';
}
