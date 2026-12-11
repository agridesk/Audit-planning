import {listAllPlanningAudits20} from './planning-firestore-grid-projection-20.js';
import {listWeeklyAuditorSwapReminders20} from './notification-weekly-auditor-swaps-20.js';
import {renderWeeklyNotificationHtml20} from './notification-template-preview-20.js';
import {weeklyDigestEventKeys20} from './planning-model-c-dev-resend-delivery-20.js';
import {createHash} from 'node:crypto';

const dayMs=86_400_000;
const yes=value=>['YES','TRUE','1'].includes(String(value).trim().toUpperCase());
const clean=value=>String(value??'').trim();
const sections=()=>({critical:[],urgent:[],upcoming:[],pendingApproval:[],pendingAcceptance:[],comingUp:[],pendingCompletion:[],swaps:[],transfers:[]});

function day(value){
 if(typeof value==='number'&&Number.isInteger(value)&&value>0&&value<100000)return value-25569;
 const input=clean(value);
 const dmy=/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(input);
 const iso=dmy?`${dmy[3]}-${dmy[2].padStart(2,'0')}-${dmy[1].padStart(2,'0')}`:input;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
 const ms=Date.parse(iso+'T00:00:00Z');
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===iso?ms/dayMs:null;
}

function tableRows(table){
 return new Map(table.rows.map(({key,cells})=>[key,Object.fromEntries(table.headers.map((header,i)=>[header,cells[i]]))]));
}

function eventLevels(event){
 if(!yes(event?.ACTIVE))return [];
 return [...new Set([1,2,3].map(n=>event[`LEVEL${n}_DAYS`]).filter(x=>clean(x)!=='').map(Number)
  .filter(n=>Number.isSafeInteger(n)&&n>=0))].sort((a,b)=>a-b);
}

function bucket(days,levels){
 if(days===null)return null;
 if(days<=levels[0])return 'critical';
 if(days<=(levels[1]??levels[0]))return 'urgent';
 return days<=levels.at(-1)?'upcoming':null;
}

export async function buildWeeklyFirestoreDigests20({store,references,today}){
 const date=day(today);
 if(date===null)throw Error('WEEKLY_DIGEST_DATE_INVALID');
 const [audits,directory,config,rules]=await Promise.all([
  listAllPlanningAudits20(store),references.readTable('auditors'),
  references.readTable('notification_config'),references.readTable('notification_rules')
 ]);
 const activeColumn=directory.headers.findIndex(header=>['active','isactive'].includes(clean(header).toLowerCase().replace(/[_ ]/g,'')));
 if(activeColumn<0)throw Error('WEEKLY_DIGEST_AUDITOR_ACTIVE_FIELD_MISSING');
 const auditors=new Map(directory.rows.filter(row=>yes(row.cells[activeColumn])).map(row=>[row.key,sections()]));
 const reminders=await listWeeklyAuditorSwapReminders20({store,auditorUids:auditors.keys()});
 for(const [uid,swaps] of reminders)auditors.get(uid).swaps=swaps;
 const events=tableRows(config), settings=tableRows(rules);
 const manager=sections();
 const managerLevels=eventLevels(events.get('WEEKLY_MANAGER_PENDING_PLANNING'));
 const auditorLevels=eventLevels(events.get('PLANNING_WINDOW_ALERT'));
 const comingLevels=['UPCOMING_AUDIT','WEEKLY_AUDITOR_COMING_UP','WEEKLY_MANAGER_COMING_UP']
  .map(key=>eventLevels(events.get(key))).find(levels=>levels.length);
 const comingRule=settings.get('COMING_UP_DAYS')?.VALUE;
 const comingDays=comingLevels?.at(-1)??(clean(comingRule)===''?14:Number(comingRule));
 if(!Number.isSafeInteger(comingDays)||comingDays<0)throw Error('WEEKLY_DIGEST_COMING_UP_DAYS_INVALID');
 const auditCompanies=new Map();
 for(const audit of audits){
  if(audit.removed&&!audit.snapshot?.transferFollowup?.acceptanceOperationId)continue;
  const {headers,row}=audit.snapshot;
  const field=key=>row[headers.indexOf(key)];
  const status=clean(field('Status')).toUpperCase().replaceAll('_',' ');
  const company=clean(field('Company'));
  if(!company)continue;
  const transfer=audit.snapshot.transferFollowup;
  if(transfer&&(transfer.acceptanceOperationId||status==='APPROVED')){
   let nextAction='Awaiting auditor acceptance';
   if(transfer.acceptanceOperationId){
    const source=await store.readNativeModelCEvent(transfer.acceptanceOperationId);
    const job=source?.batchOperationId?await store.readNativeModelCEvent(source.batchOperationId):source;
    const eventIndex=source?.events?.findIndex(event=>event.payload?.eventType==='ECAS_AUDIT_APPROVAL_DIGEST');
    const delivered=source?.batchOperationId?job?.state==='PROVIDER_ACCEPTED':eventIndex>=0&&Boolean(job?.deliveryReceipts?.[eventIndex]);
    nextAction=delivered?'':!job||['BLOCKED','SUPPRESSED','DELIVERY_UNCONFIRMED','PROCESSED'].includes(job.state)||
     job.suppressedEvents?.includes(eventIndex)?'Check ECAS delivery':'ECAS update pending';
   }
   if(nextAction)manager.transfers.push({company,planned:day(transfer.plannedDate),fromUid:transfer.fromUid,toUid:transfer.toUid,nextAction});
  }
  if(audit.removed)continue;
  auditCompanies.set(audit.auditId,company);
  const blocks=audit.blocks??[];
  const planned=blocks.map(block=>day(block.date)).filter(value=>value!==null).sort((a,b)=>a-b)[0]??day(field('Date - Planned'));
  const end=day(field('Planning window to'));
  const daysLeft=end===null?null:end-date;
  const item={auditId:audit.auditId,company,companyUid:field('Company_UID'),status,
   scopeCodes:clean(field('Scopes_List')).split(/[,;\n]/).map(clean).filter(Boolean),
   auditorUid:audit.auditorId,preassignedAuditorUid:audit.preassignment?.auditorUid,
   windowFrom:field('Planning window from'),windowTo:field('Planning window to'),
   expiry:field('Extended Expiration Date')||field('Date - Will Expire'),
   allowSelfPlanning:yes(field('Allow self planning')),blocks,planned,daysLeft};
  const assigned=auditors.get(audit.auditorId);
  if(status==='PENDING PLANNING'){
   const managerBucket=bucket(daysLeft,managerLevels.length?managerLevels:[60,90,120]);
   if(managerBucket)manager[managerBucket].push(item);
   const auditorBucket=bucket(daysLeft,auditorLevels.length?auditorLevels:[30,60,90]);
   const preassigned=auditors.get(audit.preassignment?.auditorUid);
   if(auditorBucket&&preassigned&&yes(field('Allow self planning')))preassigned[auditorBucket].push(item);
  }
  const action={
   'PENDING APPROVAL':'pendingApproval',APPROVED:'pendingAcceptance',
   ACCEPTED:planned===null?null:planned<date?'pendingCompletion':planned<=date+comingDays?'comingUp':null
  }[status];
  if(action)manager[action].push(item);
  if(action&&action!=='pendingApproval'&&assigned)assigned[action].push(item);
 }
 for(const group of [manager,...auditors.values()])for(const [name,items] of Object.entries(group)){
  if(name==='swaps')continue;
  const sortField=['critical','urgent','upcoming'].includes(name)?'daysLeft':'planned';
  items.sort((a,b)=>(a[sortField]??Infinity)-(b[sortField]??Infinity)||a.company.localeCompare(b.company));
 }
 return {manager,auditors,directory,auditCompanies,managerLevels:managerLevels.length?managerLevels:[60,90,120],
  auditorLevels:auditorLevels.length?auditorLevels:[30,60,90]};
}

const displayDay=value=>value===null?'':new Date(value*dayMs).toISOString().slice(0,10).split('-').reverse().join('-');
const escape=value=>clean(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);

export async function previewWeeklyFirestoreDigests20({store,references,today}){
 const [digest,companyTable,scopeTable]=await Promise.all([
  buildWeeklyFirestoreDigests20({store,references,today}),references.readTable('companies'),references.readTable('config_scopes')
 ]);
 const companies=tableRows(companyTable),directory=tableRows(digest.directory);
 const name=uid=>directory.get(uid)?.Name||directory.get(uid)?.['Auditor name']||directory.get(uid)?.['Auditor Name']||'';
 const scopeStyles=Object.fromEntries([...tableRows(scopeTable)].flatMap(([slot,scope])=>[slot,scope.ScopeCode]
  .filter(Boolean).map(key=>[key,{label:scope.DisplayName||scope.ScopeCode,bg:scope.Color||'#e5e7eb',fg:scope.TextColor||'#111827'}])));
 const reportDate=displayDay(day(today));
 const render=(group,levels,uid)=>{
  if(!Object.values(group).some(items=>items.length))return null;
  const blocks=Object.fromEntries(Object.entries(group).filter(([key])=>!['swaps','transfers'].includes(key)).map(([key,items])=>[key,items.map(item=>{
   const company=companies.get(item.companyUid)??{};
   const plannedDays=item.blocks.map(block=>day(block.date)).filter(value=>value!==null).sort((a,b)=>a-b);
   const status={'PENDING PLANNING':'Pending Planning','PENDING APPROVAL':'Pending approval',APPROVED:'Pending acceptance',ACCEPTED:'Ready'}[item.status]||item.status;
   return {...item,status,number:company.Number,country:company.Country,assigned:name(item.auditorUid),preassigned:name(item.preassignedAuditorUid),
    allowSelfPlanning:item.allowSelfPlanning?'Yes':'No',scopes:item.scopeCodes,
    plannedDisplay:[...new Set([item.planned,plannedDays.at(-1)??null])].map(displayDay).filter(Boolean).join(' – '),
    planningWindowDisplay:[day(item.windowFrom),day(item.windowTo)].map(displayDay).filter(Boolean).join(' – '),
    expiryDisplay:displayDay(day(item.expiry))};
  })]));
  const auditorName=name(uid);
  const subject=uid?`Weekly audit actions - ${auditorName} - ${reportDate}`:`Weekly manager audit overview - ${reportDate}`;
  const thresholds={criticalDays:levels[0],urgentDays:levels[1]??levels[0],upcomingDays:levels.at(-1)};
  let htmlBody=renderWeeklyNotificationHtml20({manager:!uid,auditorName,blocks,thresholds,scopeStyles,reportDate});
  if(group.transfers.length){
   const html=group.transfers.map(item=>`<li>${escape(item.company)} · ${escape(displayDay(item.planned)||'Date unknown')} · ${escape(name(item.fromUid)||item.fromUid)} → ${escape(name(item.toUid)||item.toUid)} · ${escape(item.nextAction)}</li>`).join('');
   htmlBody+=`<section><h3>Pending issues</h3><ul>${html}</ul></section>`;
  }
  if(group.swaps.length){
   const formatBlocks=values=>(values??[]).map(block=>escape(`${block.date} ${block.start}–${block.end}`)).join(', ');
   const html=group.swaps.map(swap=>`<li>${escape(digest.auditCompanies.get(swap.auditA)||swap.auditA)} ${formatBlocks(swap.afterA)}<br>${escape(digest.auditCompanies.get(swap.auditB)||swap.auditB)} ${formatBlocks(swap.afterB)}</li>`).join('');
   htmlBody+=`<section><h3>Pending SWAP requests</h3><ul>${html}</ul><p>Confirm or decline in the Auditor Portal.</p></section>`;
  }
  return {subject,body:'See HTML version',htmlBody};
 };
 return {manager:render(digest.manager,digest.managerLevels),auditors:new Map([...digest.auditors]
  .map(([uid,group])=>[uid,render(group,digest.auditorLevels,uid)]).filter(([,mail])=>mail))};
}

const weekdays=['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];

export async function planDevWeeklyNotificationDelivery20({store,references,now,testRecipient,preview=previewWeeklyFirestoreDigests20}){
 const [delivery,config,rules]=await Promise.all([
  references.readTable('notification_delivery_settings'),references.readTable('notification_config'),references.readTable('notification_rules')
 ]);
 const settings=tableRows(delivery);
 if(!delivery.headers.includes('DEV'))throw Error('WEEKLY_DIGEST_DEV_POLICY_SCHEMA');
 const setting=key=>settings.get(key)?.DEV;
 const mode=clean(setting('DEV_NOTIFICATION_MODE')).toUpperCase();
 if(!['OFF','DRY_RUN','TEST_TO_SELF'].includes(mode))throw Error('WEEKLY_DIGEST_DEV_MODE_INVALID');
 if(mode!=='TEST_TO_SELF'||!yes(setting('SEND_NOTIFICATIONS')))return [];
 const recipient=clean(testRecipient).toLowerCase();
 if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient)||recipient!==clean(setting('DEV_TEST_EMAIL')).toLowerCase())
  throw Error('WEEKLY_DIGEST_TEST_RECIPIENT_MISMATCH');
 const clock=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Amsterdam',
  weekday:'long',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'})
  .formatToParts(now).map(({type,value})=>[type,value]));
 const today=`${clock.year}-${clock.month}-${clock.day}`;
 const eventConfig=tableRows(config),ruleConfig=tableRows(rules);
 const due=Object.entries(weeklyDigestEventKeys20).filter(([role,events])=>{
  if(!events.some(key=>{
   const event=eventConfig.get(key);
   return yes(event?.ACTIVE)&&yes(event?.SEND_EMAIL)&&!yes(event?.LOG_ONLY);
  }))return false;
  const prefix=`WEEKLY_${role}_SEND_`;
  const day=clean(ruleConfig.get(prefix+'DAY')?.VALUE).toUpperCase();
  const hour=clean(ruleConfig.get(prefix+'HOUR')?.VALUE);
  if(!weekdays.includes(day)||!/^\d{1,2}$/.test(hour)||Number(hour)>23)throw Error('WEEKLY_DIGEST_SCHEDULE_INVALID_'+role);
  return day===clock.weekday.toUpperCase()&&Number(clock.hour)>=Number(hour);
 }).map(([role])=>role);
 if(!due.length)return [];
 const digest=await preview({store,references,today});
 const planned=[];
 const add=(role,uid,mail)=>{
  const dedupeKey=createHash('sha256').update(JSON.stringify(['weekly-dev',role,uid,today])).digest('hex');
  planned.push({role,auditorUid:uid,date:today,dedupeKey,payload:{...mail,recipientEmail:recipient,subject:'[DEV TEST] '+mail.subject}});
 };
 if(due.includes('MANAGER')&&digest.manager)add('MANAGER',null,digest.manager);
 if(due.includes('AUDITOR'))for(const [uid,mail] of digest.auditors)add('AUDITOR',uid,mail);
 return planned;
}
