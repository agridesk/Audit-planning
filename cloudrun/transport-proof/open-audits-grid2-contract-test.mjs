import fs from 'node:fs';
const manager=fs.readFileSync(new URL('./manager-portal.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('./manager-portal.html',import.meta.url),'utf8');
const r10=fs.readFileSync(new URL('./server-r10.js',import.meta.url),'utf8');
const r12=fs.readFileSync(new URL('./server-r12.js',import.meta.url),'utf8');
const r4=fs.readFileSync(new URL('./server-r4.js',import.meta.url),'utf8');
const singleStart=manager.indexOf('async function runSingleScopeExtension20(button){');
const singleEnd=manager.indexOf('function grid4ScopeBadges(r){',singleStart);
const singleExtensionBody=singleStart>=0&&singleEnd>singleStart?manager.slice(singleStart,singleEnd):'';
const multiStart=manager.indexOf('async function extAction(o,command,button){');
const multiEnd=manager.indexOf('function showExtObligations(data){',multiStart);
const multiExtensionBody=multiStart>=0&&multiEnd>multiStart?manager.slice(multiStart,multiEnd):'';
const checks=[
['Open audits columns include the Valid until date', ['Company','Locations','Region','GPS / Map','Scopes','Status','Valid until','Planning window','Self planning','Date planned','To be planned','Hours planned','Auditor','Actions'].every(x=>manager.includes(x))&&manager.includes('["expirationDate","Valid until","date"]')],
['single planning entry only',!manager.includes('<th>Planning 2.0</th>')&&!manager.includes('class=\"planning2-cell\"')&&manager.includes('ui.push({key:"plan",label:"Plan"})')&&manager.includes('if(action==="plan"){var w=window.open("/planning?auditId="')],
['focused single planning link',manager.includes('/planning?auditId=')&&manager.includes('Single Planning 2.0')],
['broken overview route not exposed',!html.includes('id="planningWorkspace"')&&!manager.includes('getElementById("planningWorkspace")')&&!manager.includes('window.location.href="/planning"')],
['concept explicitly non committed',manager.includes('Concept only — not committed')],
['provisional explicitly non committed',manager.includes('Provisional workload — not committed planning')],
['gps supports legacy lat lon projection',manager.includes('r.lat!=null?r.lat:r.latitude')&&manager.includes('r.lon!=null?r.lon:(r.lng!=null?r.lng:r.longitude)')],
['first paint locations from Companies canonical data',r4.includes('function managerCompanyGridMeta(companyValues)')&&r4.includes("Locations_JSON")&&r4.includes('activeLocations')&&r4.includes('locationsToPlan:activeLocations')],
['first paint HQ GPS from Companies canonical data',r4.includes('hqGps')&&r4.includes('gps:hqGps')&&r4.includes('gpsData:hqGps')],
['late enrichment cannot mutate locations or HQ map',manager.includes('delete p.locationsToPlan')&&manager.includes('delete p.locs')&&manager.includes('delete p.locationCount')&&manager.includes('delete p.gps')&&manager.includes('delete p.gpsData')],
['HQ map is compact accessible pin',html.includes(".map-link:before{content:'📍'")&&manager.includes('aria-label=\\\"Open headquarters in Google Maps\\\"')],
['bulk enrichment single endpoint',manager.includes("fetch('/api/v1/manager/open-enrichment'")&&manager.includes('auditIds:ids')],
['no per audit enrichment loop fetch',!manager.includes('/api/v1/manager/open-enrichment?auditId=')],
['enrichment preserves scroll',manager.includes('var ids=all.map')&&manager.includes('window.scrollTo(sx,sy)')],
['Manager Grid does not consume Config_Scopes scheduling delta as planning truth',!r10.includes("schedulingTargetOwner:'CONFIG_SCOPES'")&&!r10.includes('r.schedulingHoursTarget=')],
['Manager Grid shows one Hours planned value only',manager.includes('function hoursPlannedCell(r){return esc(text(r.hoursPlanned))}')&&!manager.includes('scheduled "+esc(Number(scheduled))+" h')&&!html.includes('.scheduled-hours{')],
['Manager first paint has no scheduled-hours display contract',!r4.includes('scheduledHours:committedScheduledHours')&&!r4.includes('schedulingHoursTarget:schedulingTarget')],
['Manager Pending Planning clears Hours planned only',r10.includes("r.statusKey==='PENDING_PLANNING'")&&r10.includes("r.hoursPlanned='';r.plannedHours=''")&&!r10.includes("r.scheduledHours=''")],
['Manager committed Hours planned resolves from committed Planning JSON blocks only',r10.includes("plannedSource:'PLANNING_JSON_COMMITTED_BLOCKS'")&&r10.includes("formalField:'formalHours'")&&!r10.includes("formalField:'hoursPlanned'")&&!r10.includes('r.hoursPlanned=Math.round(formal*100)/100')],
['Manager detail Hours planned resolves from blocks, never Required or sheet column',r12.includes('const blocksHours=plannedHoursFromBlocks(planningJson)')&&!r10.includes("hoursPlanned:formal==null")],
...(()=>{const load=(src,name)=>{const s=src.indexOf('function '+name+'(');const e=src.indexOf('\nfunction ',s+1);return new Function(src.slice(s,e)+';return '+name)();};
const p10=load(r10,'plannedHoursFromBlocks'),p12=load(r12,'plannedHoursFromBlocks');
const blocks={formalHours:8,blocks:[{date:'2026-03-02',start:'08:00',end:'12:15'},{date:'2026-03-03',start:'13:00',end:'14:00'}]};
return[
['blocks sum to Hours planned (r10)',p10(blocks)===5.25&&p10([{date:'2026-03-02',start:'09:00',end:'10:30'}])===1.5],
['Pending Approval without blocks has no Hours planned, even with formalHours (r10)',p10({formalHours:8})===null&&p10(null)===null&&p10({blocks:[]})===null],
['invalid or zero-length blocks ignored (r10)',p10({blocks:[{date:'2026-03-02',start:'10:00',end:'10:00'},{start:'08:00',end:'09:00'}]})===null],
['detail parser matches grid parser (r12)',p12(JSON.stringify(blocks))===5.25&&p12('')===null&&p12('{bad')===null&&p12(JSON.stringify({formalHours:8}))===null]];})(),

['multi-day Date planned hover uses Planning JSON blocks',manager.includes('function planningBlocks(r)')&&manager.includes('function plannedDateCell(r)')&&manager.includes('b.date+" "+b.start+"–"+b.end')],
['slot comments are included in Date planned hover',manager.includes('if(b.slotComment)line+=" · "+b.slotComment')],

['multi-day Date planned shows compact icon',manager.includes('class="multi-day-icon"')&&manager.includes('>▦</span>')&&manager.includes('bs.length>1')],['first-paint Manager rows expose Planning JSON for hover',r4.includes('planningJson:val(row,cpj)')],['extension controls use canonical active obligation linkage after enrichment',r10.includes('function managerExtensionCatalog')&&r10.includes('managerExtensionMonthsForAudit')&&r10.includes('function managerExtensionLinkedAuditIds')&&r10.includes("r.canExtend=r.statusKey==='PENDING_PLANNING'&&extMonths>0&&extensionLinked.has(clean(r.auditId))")],

['multi-day icon shares full planning tooltip',manager.includes("class=\"multi-day-icon\"'+(tip?' title=\"'+esc(tip)+'\"':'')")],['non-recurring annual planning window comes from Model C plus Config_Scopes',r10.includes('function managerAnnualWindowCatalog')&&r10.includes('managerResolvedVisitWindow')&&r10.includes("'Audit_Obligations!A1:Z1024'")&&r10.includes("'Audit_Visit_Obligations!A1:Z1024'")&&r10.includes("cfg.obligationCycle!=='ANNUAL'")],
['auditor UI uses display-name projection',manager.includes('assignedToDisplayName||r.auditorDisplayName')&&r10.includes('managerAuditorDisplayMap')],
['extension apply undo controls',manager.includes('function extensionControls(r){')&&manager.includes('ext-single')&&manager.includes('ext-manage')&&manager.includes("command==='undo'?'Undo':'EXT")],
['undo remains available after canonical apply',manager.includes("applied?'↶':'+'")&&singleExtensionBody.includes("obligation.extensionApplied===true?'undo':'apply'")&&multiExtensionBody.includes("if(command==='undo')body.extensionTransactionId=o.extensionTransactionId")],
['extension uses canonical endpoint',singleExtensionBody.includes("fetch('/api/v1/manager/extension-obligation-command'")&&multiExtensionBody.includes("extPost('/api/v1/manager/extension-obligation-command'")&&!singleExtensionBody.includes("fetch('/api/v1/manager/extension-direct'")],
['extension scope-specific refresh',multiExtensionBody.includes('await loadExtObligations()')&&singleExtensionBody.includes('mergeRowInPlace(auditId,patch)')&&singleExtensionBody.includes('mergeRowInPlace(auditId,{extensionApplied:')&&!singleExtensionBody.includes('window.location.reload()')],
['extension ambiguous response recovery',multiExtensionBody.includes('var committed=false')&&multiExtensionBody.includes('Do not resubmit')&&singleExtensionBody.includes('do not retry before reconciliation')],
['extension recovery never repeats write',!singleExtensionBody.includes('recoverExtension(')&&multiExtensionBody.includes("var requestId=window.crypto.randomUUID()")&&multiExtensionBody.includes('projection requires recovery')],
['extension reload only after verified projection',singleExtensionBody.indexOf("projected?.state!=='PROJECTED'")>=0&&singleExtensionBody.indexOf('mergeRowInPlace(auditId,{extensionApplied:')>singleExtensionBody.indexOf("projected?.state!=='PROJECTED'")&&!singleExtensionBody.includes('window.location.reload()')],
['server bulk enrichment endpoint',r10.includes("u.pathname==='/api/v1/manager/open-enrichment'")],
['server extension endpoint',r10.includes("u.pathname==='/api/v1/manager/extension'")],
['server enrichment bridge',r10.includes("'externalmanageropenenriched'")],
['direct action layer caches Google access token',r4.includes("let accessTokenCache={token:'',expiresAt:0}")&&r4.includes("now<accessTokenCache.expiresAt-60000")&&r4.includes("Number(j.expires_in)||300")],
['manager enrichment layer caches Google access token',r10.includes("let accessTokenCache={token:'',expiresAt:0}")&&r10.includes("now<accessTokenCache.expiresAt-60000")&&r10.includes("Number(j.expires_in)||300")],
['base open grid is not synchronously enriched by r10',!r10.includes("u.pathname==='/api/v1/manager/open'&&ct.includes('application/json')")&&manager.includes("role==='manager'?loadOpenEnrichment(seq):Promise.resolve()")&&manager.includes('enrichment.then(function(){return loadSwap20CanonicalGridDates(seq,role)}')],
['SWAP overlay receives the role verified for the open grid',r4.includes("{...grid,actorRole:role==='auditor'?'Auditor':'Manager'}")&&manager.includes('String(x.actorRole||actorRole).toLowerCase()')&&manager.includes('function loadSwap20CanonicalGridDates(seq,role)')],
['base open grid is not synchronously enriched by r12',!r12.includes("u.pathname==='/api/v1/manager/open'&&ct.includes('application/json')")&&!r12.includes('await enrichOpen(j)')],
['manager first paint excludes Model C extension-link reads',r4.includes("sheetsBatchGet(['Audit planning!A1:BW2000','Config_Scopes!A1:Z128','Companies!A1:AZ1024','Auditors!A1:Z256'])")&&r4.includes('out.fastFirstPaint=true')&&!r4.includes("managerOpenRead(email){const t=Date.now(),actorEmail=clean(email).toLowerCase(),vr=await sheetsBatchGet(['Audit planning!A1:BW2000','Config_Scopes!A1:Z128','Companies!A1:AZ1024','Auditors!A1:Z256','Audit_Obligations!A1:Z1000'")],
['server extension direct writer',r10.includes("/api/v1/manager/extension-direct")&&r10.includes('DIRECT_EXTENSION_PROXY_FAILED')],
['direct extension owns Model C obligation plus projection write',r4.includes('CLOUD_RUN_DIRECT_MODEL_C_EXTENSION')&&r4.includes("put('Audit_Obligations'")&&r4.includes("put('Audit planning'")&&r4.includes("u.pathname==='/api/v1/manager/extension-direct'")],
['bridge key never in browser',!manager.includes('bridgeKey')&&!html.includes('bridgeKey')],
['stable runtime chain',r10.includes("await import('./server-r9.js')")&&!r10.includes("await import('./server-r11.js')")],
['dense grid styling',html.includes('min-width:1900px')&&html.includes('.planning-chip')]
];
const failed=checks.filter(([,ok])=>!ok);
for(const [name,ok] of checks)console.log(`${ok?'PASS':'FAIL'} ${name}`);
if(failed.length)process.exit(1);
console.log('open-audits-grid2-contract-test passed');
